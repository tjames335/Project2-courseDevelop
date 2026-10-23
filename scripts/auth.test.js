import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { authHandler } from '../authServer.js';
import { requestRecovery, exchangeEmailCode, recoveryMessage } from '../src/lib/recovery.js';
import { sessionFetch, changeRequiredPassword, clearAuthTokensHttpOnlyCookie } from '../src/lib/authCookie.js';

test('Supabase SDK session, password and recovery boundaries', async t => {
  const project = 'https://class.example';
  const newPassword = 'synthetic PAßphrase +&=%! ';
  let changedPassword;
  const digest = createHash('sha1').update(newPassword).digest('hex').toUpperCase();
  const account = { id: 'test', email: 'test@example.invalid', factors: [] };
  const session = { user: account, access_token: 'short', refresh_token: 'private-value', expires_in: 3600 };
  let breached = true;
  let recoveryChallenge;
  let recovering = false;
  let upgraded = false;
  const calls = [];
  const handler = authHandler({ VITE_SUPABASE_URL: project, VITE_SUPABASE_ANON_KEY: 'public' },
    async (url, options) => {
      calls.push(url);
      if (url.endsWith('grant_type=password')) {
        const { password } = JSON.parse(options.body);
        if (password === 'wrong' || (changedPassword && password !== changedPassword)) {
          return Response.json({ code: 'invalid_credentials' }, { status: 400 });
        }
      }
      if (url.endsWith('/challenge')) return Response.json({ id: 'check' });
      if (url.endsWith('/verify')) {
        return JSON.parse(options.body).code === '123456'
          ? Response.json({ access_token: 'verified' })
          : Response.json({ code: 'invalid_mfa' }, { status: 400 });
      }
      if (url.startsWith('https://api.pwnedpasswords.com/')) {
        assert.equal(url, 'https://api.pwnedpasswords.com/range/' + digest.slice(0, 5));
        assert.equal(options.headers['Add-Padding'], 'true');
        return new Response(digest.slice(5) + ':' + (breached ? 2 : 0));
      }
      if (url.endsWith('grant_type=refresh_token')) {
        assert.equal(JSON.parse(options.body).refresh_token, session.refresh_token);
      }
      if (url.includes('/recover?')) {
        const body = JSON.parse(options.body);
        assert.equal(body.code_challenge_method, 's256');
        recoveryChallenge = body.code_challenge;
      }
      if (url.endsWith('grant_type=pkce')) {
        const { code_verifier, auth_code } = JSON.parse(options.body);
        if (auth_code === 'expired') return Response.json({code:'flow_state_expired'}, {status:400});
        assert.equal(createHash('sha256').update(code_verifier).digest('base64url'), recoveryChallenge);
        recovering = true;
      }
      if (url.endsWith('/user')) {
        if (account.factors.length) {
          assert.equal(options.headers.Authorization, 'Bearer verified');
          assert.deepEqual(JSON.parse(options.body), { current_password: 'old', password: newPassword });
          upgraded = true;
          return Response.json(account);
        }
        assert.equal(options.headers.Authorization, 'Bearer short');
        assert.equal(JSON.parse(options.body).current_password, recovering ? undefined : 'old');
        changedPassword = JSON.parse(options.body).password;
        return Response.json(account);
      }
      return Response.json(url.includes('/recover?') ? {} : session);
    });
  const server = http.createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const nativeFetch = globalThis.fetch;
  let cookie = '';
  let proof = '';
  let change = '';
  globalThis.location = new URL(origin);
  globalThis.fetch = async (path, init) => {
    assert.ok(path.startsWith('/api/auth/'), 'No actual external request in test');
    const headers = new Headers(init.headers);
    headers.set('origin', origin);
    headers.set('cookie', [cookie, proof, change].filter(Boolean).join('; '));
    const res = await nativeFetch(origin + path, { ...init, headers });
    for (const entry of res.headers.getSetCookie()) {
      assert.match(entry, /HttpOnly.*SameSite=Lax/);
      if (entry.startsWith('classroom_recovery=')) proof = entry.split(';')[0];
      if (entry.startsWith('sb_refresh_token=')) cookie = entry.split(';')[0];
      if (entry.startsWith('classroom_change=')) change = entry.split(';')[0];
    }
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.ok(!(await res.clone().text()).includes(session.refresh_token));
    return res;
  };
  t.after(() => {
    globalThis.fetch = nativeFetch;
    delete globalThis.location;
    server.close();
  });
  const sdk = createClient(project, 'public', {
    global: { fetch: (url, init) => sessionFetch(url, init, project) },
    auth: { autoRefreshToken: false, persistSession: false, flowType: 'pkce' }
  });
  const auth = sdk.auth;
  const post = { method: 'POST', headers: { 'x-classroom': '1', 'content-type': 'application/json' } };
  assert.equal((await nativeFetch(origin + '/api/auth/status',{ ...post,headers:{...post.headers,origin:'https://other.example'} })).status,403);
  assert.equal((await fetch('/api/auth/get-tokens',post)).status,404);
  assert.equal((await fetch('/api/auth/set-tokens',post)).status,404);
  assert.equal((await fetch('/api/auth/token?grant_type=refresh_token',{ ...post,body:'{}' })).status,400);
  const signIn = password => auth.signInWithPassword({ email: account.email, password });
  const status = async () => (await fetch('/api/auth/status', post)).json();
  assert.equal((await signIn('wrong')).error.code, 'invalid_credentials');
  assert.deepEqual(await status(), { present: false });
  const short = await signIn('abcdefghijk');
  assert.equal(short.error.code, 'change_password_required');
  assert.equal(short.data.session, null);
  assert.equal((await auth.getSession()).data.session, null);
  assert.deepEqual(await status(), { changeRequired: true, mfa: false });
  assert.equal(cookie, 'sb_refresh_token=');
  await assert.rejects(changeRequiredPassword('abcdefghijk', 'tiny'), { status: 422 });
  await clearAuthTokensHttpOnlyCookie();
  assert.deepEqual(await status(), { present: false });
  await assert.rejects(changeRequiredPassword('abcdefghijk', newPassword), { status: 401 });
  assert.equal((await signIn('old')).error.code, 'change_password_required');
  breached = false;
  await changeRequiredPassword('old', newPassword);
  assert.deepEqual(await status(), { present: false });
  await assert.rejects(changeRequiredPassword('old', newPassword), { status: 401 });
  assert.equal(changedPassword, newPassword);
  assert.equal((await signIn('old')).error.code, 'invalid_credentials');
  const afterChange = await signIn(newPassword);
  assert.ifError(afterChange.error);
  assert.equal(afterChange.data.user.id, account.id);
  assert.deepEqual(await status(), { present: true });
  await clearAuthTokensHttpOnlyCookie();
  changedPassword = undefined;
  breached = true;
  account.factors = [{ factor_type: 'totp', status: 'verified', id: 'authenticator' }];
  assert.equal((await signIn('old')).error.code, 'change_password_mfa');
  assert.deepEqual(await status(), { changeRequired: true, mfa: true });
  await assert.rejects(changeRequiredPassword('old', newPassword, '123456'), { code: 'weak_password' });
  breached = false;
  await assert.rejects(changeRequiredPassword('old', newPassword, '000000'), { code: 'invalid_mfa' });
  assert.equal(upgraded, false);
  await changeRequiredPassword('old', newPassword, '123456');
  assert.equal(upgraded, true);
  assert.deepEqual(await status(), { present: false });
  account.factors = [];
  breached = true;
  const { data, error } = await signIn('abcdefghijkl');
  assert.ifError(error);
  assert.equal(data.session.refresh_token,'cookie-session');
  assert.equal(cookie,'sb_refresh_token=private-value');
  assert.ifError((await auth.refreshSession()).error);
  assert.equal((await auth.signUp({ email: account.email, password: 'tiny' })).error.status,422);
  assert.equal((await auth.signUp({ email: account.email, password: newPassword })).error.status,422);
  breached = false;
  assert.ifError((await auth.signUp({ email: account.email, password: newPassword })).error);
  assert.ifError((await auth.updateUser({ password: newPassword, current_password: 'old' })).error);
  assert.ifError((await auth.resetPasswordForEmail(account.email, { redirectTo: origin + '/' })).error);
  assert.ok(calls.includes(project + '/auth/v1/recover?redirect_to=' + encodeURIComponent(origin + '/')));
  const result = await exchangeEmailCode(auth, 'synthetic-code');
  assert.equal(result.redirectType, 'recovery');

  // Simulate a fresh callback tab with only the cookies from the request.
  await requestRecovery(account.email);
  const pending = proof;
  assert.match(pending, /^classroom_recovery=[A-Za-z0-9_-]{64}$/);
  assert.ifError((await auth.refreshSession()).error);
  assert.equal(proof, pending);
  await assert.rejects(exchangeEmailCode({}, 'expired'), err => recoveryMessage(err).includes('expired'));
  assert.equal(proof, pending);
  const callback = await exchangeEmailCode({
    async setSession(tokens) {
      assert.deepEqual(tokens, { access_token: session.access_token, refresh_token: 'cookie-session' });
      return { data: { session: { ...tokens, user: account } } };
    }
  }, 'latest');
  assert.equal(callback.redirectType, 'recovery');
  assert.equal(proof, 'classroom_recovery=');
  breached = true;
  assert.equal((await auth.updateUser({ password: newPassword })).error.code, 'weak_password');
  breached = false;
  assert.ifError((await auth.updateUser({ password: newPassword })).error);
  assert.equal((await fetch('/api/auth/clear-tokens', post)).status,200);
  assert.equal(cookie,'sb_refresh_token=');
  for (let i=0;i<3;i++) await fetch('/api/auth/recover', { ...post,body:'{}' });
  assert.equal((await fetch('/api/auth/recover',{ ...post,body:'{}' })).status,429);
});
