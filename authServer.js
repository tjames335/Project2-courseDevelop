import { createHash, randomBytes } from 'node:crypto';
import { MIN_PASSWORD, needsPasswordChange, validPassword } from './src/lib/password.js';

// The range service uses SHA-1 only as a lookup identifier. Never store it.
async function breached(password, request) {
  const digest = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  const response = await request('https://api.pwnedpasswords.com/range/' + digest.slice(0, 5), {
    headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(8000), redirect: 'error'
  });
  if (!response.ok) throw new Error('Password check unavailable');
  const rows = (await response.text()).trim().split(/\r?\n/);
  if (!rows.every(row => /^[0-9a-f]{35}:\d+$/i.test(row))) throw new Error('Invalid range response');
  return rows.some(row => row.slice(0, 35).toUpperCase() === digest.slice(5) && Number(row.slice(36)) > 0);
}

const attempts = new Map();
function limited(ip, action) {
  const minute = Math.floor(Date.now() / 60000);
  const key = ip + ':' + action;
  if (attempts.size > 5000) {
    for (const [id, item] of attempts) if (item.minute !== minute) attempts.delete(id);
    if (attempts.size > 5000 && !attempts.has(key)) return true;
  }
  const entry = attempts.get(key);
  if (!entry || entry.minute !== minute) {
    attempts.set(key, { minute, count: 1 });
    return false;
  }
  return ++entry.count > (action === 'recover' ? 3 : 12);
}

export function authHandler(env, request = fetch) {
  const base = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY;
  // Short-password logins get only a temporary, password-change-only handle.
  // Neither the original password nor the provider refresh token is retained.
  const pending = new Map();
  const lifetime = 600;
  return async (req, res, next) => {
    if (!req.url.startsWith('/api/auth/')) return next();
    res.setHeader('X-Supabase-Api-Version', '2024-01-01');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, body) => {
      res.statusCode = status;
      res.end(JSON.stringify(body));
    };
    const fail = (status, msg) => send(status, { msg });
    try {
      const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host);
      const origin = env.APP_ORIGIN || ((local && !req.socket.encrypted ? 'http://' : 'https://') + req.headers.host);
      if (req.method !== 'POST' || req.headers.origin !== origin ||
          req.headers['x-classroom'] !== '1' || !/^application\/json\b/i.test(req.headers['content-type'] || '')) {
        return fail(403, 'Request rejected');
      }
      const secure = origin.startsWith('https://') ? '; Secure' : '';
      if (!secure && !local) return fail(403, 'HTTPS required');
      const cookie = (name, value, lifetime = 604800) => name + '=' + encodeURIComponent(value) +
        '; HttpOnly; Path=/; SameSite=Lax; Max-Age=' + (value ? lifetime : 0) + secure;
      const recoveryCookie = value => cookie('classroom_recovery', value, 3600);
      const handle = req.headers.cookie?.match(/(?:^|;\s*)classroom_change=([\w-]{43})(?:;|$)/)?.[1];
      const changeCookie = value => cookie('classroom_change', value, lifetime);
      const change = pending.get(handle);
      if (change && change.expires <= Date.now()) pending.delete(handle);
      const save = (value, clearRecovery = true) => res.setHeader('Set-Cookie', [
        cookie('sb_refresh_token', value), cookie('sb_access_token', ''),
        ...(clearRecovery ? [recoveryCookie('')] : [])
      ]);
      const url = new URL(req.url, origin);
      const action = url.pathname.slice('/api/auth/'.length);
      if (action === 'status') {
        if (pending.has(handle)) return send(200, { changeRequired: true, mfa: Boolean(change.factor) });
        return send(200, { present: /(?:^|;\s*)sb_refresh_token=[^;]+/.test(req.headers.cookie || '') });
      }
      if (action === 'clear-tokens') {
        pending.delete(handle);
        save('');
        res.appendHeader('Set-Cookie', changeCookie(''));
        return send(200, { ok: true });
      }
      const grant = url.searchParams.get('grant_type');
      const factor = /^factors\/[0-9a-f-]{36}\/verify$/i.test(action);
      const upgrading = action === 'change-required';
      if (!(factor || upgrading || ['signup', 'recover', 'password', 'recovery-session'].includes(action) ||
        (action === 'token' && ['refresh_token', 'password', 'pkce'].includes(grant)))) {
        return fail(404, 'Unknown action');
      }
      if (!base?.startsWith('https://') || !key) return fail(503, 'Authentication unavailable');
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16384) return fail(413, 'Request too large');
      }
      let input;
      try { input = JSON.parse(body); } catch { return fail(400, 'Invalid request'); }
      if (!input || typeof input !== 'object' || Array.isArray(input)) return fail(400, 'Invalid request');
      const refresh = action === 'token' && grant === 'refresh_token';
      if (refresh) {
        const token = req.headers.cookie?.match(/(?:^|;\s*)sb_refresh_token=([^;]+)/)?.[1];
        if (!token) return fail(400, 'No session');
        input = { refresh_token: decodeURIComponent(token) };
      } else if (limited(req.socket.remoteAddress, factor ? 'verify' : action)) {
        return fail(429, 'Too many requests. Try again later.');
      }
      // Keep PKCE state independent of the SDK's signup and session storage.
      // Only an accepted request replaces the pending verifier.
      let verifier;
      if (action === 'recover' && !input.code_challenge) {
        verifier = randomBytes(48).toString('base64url');
        input = {
          email: input.email,
          gotrue_meta_security: input.gotrue_meta_security,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 's256'
        };
      }
      if (action === 'recovery-session') {
        const stored = req.headers.cookie?.match(/(?:^|;\s*)classroom_recovery=([A-Za-z0-9_-]{64})(?:;|$)/)?.[1];
        if (!stored) return send(409, { code: 'missing_recovery_cookie' });
        if (typeof input.code !== 'string' || !input.code || input.code.length > 1024) {
          return fail(400, 'Invalid recovery link');
        }
        input = { auth_code: input.code, code_verifier: stored };
      }
      if (upgrading) {
        if (!pending.has(handle)) return fail(401, 'Sign in again');
        if (typeof input.current_password !== 'string' || !input.current_password) return fail(400, 'Current password required');
      }
      if (upgrading || action === 'signup' || action === 'password') {
        if (!validPassword(input.password)) return fail(422, 'Use at least ' + MIN_PASSWORD + ' characters.');
        try {
          if (await breached(input.password, request)) {
            return send(422, { code: 'weak_password', msg: 'This password appeared in a breach. Choose another.' });
          }
        } catch {
          return send(503, { code: 'screening_unavailable', msg: 'Password screening unavailable. Try again shortly.' });
        }
      }
      const headers = { apikey: key, 'Content-Type': 'application/json', 'X-Supabase-Api-Version': '2024-01-01' };
      const call = (path, data, method = 'POST') => request(base + '/auth/v1/' + path, {
        method, headers, body: JSON.stringify(data), redirect: 'error', signal: AbortSignal.timeout(15000)
      });
      if (upgrading) {
        headers.Authorization = 'Bearer ' + change.access;
        if (change.factor) {
          if (!/^\d{6}$/.test(input.code)) return fail(400, 'Authenticator code required');
          const path = 'factors/' + encodeURIComponent(change.factor);
          const challenge = await call(path + '/challenge', {});
          if (!challenge.ok) return fail(challenge.status, 'Challenge failed');
          const verified = await call(path + '/verify', {
            challenge_id: (await challenge.json()).id, code: input.code
          });
          const proof = await verified.json();
          if (!verified.ok || !proof.access_token) return send(verified.ok ? 502 : verified.status, { code: 'invalid_mfa' });
          headers.Authorization = 'Bearer ' + proof.access_token;
        }
        if (!pending.has(handle)) return fail(401, 'Sign in again');
        const update = await call('user', {
          current_password: input.current_password, password: input.password
        }, 'PUT');
        if (!update.ok) return send(update.status, await update.json());
        pending.delete(handle);
        res.setHeader('Set-Cookie', changeCookie(''));
        await call('logout?scope=local', {}).catch(() => {});
        return send(200, { ok: true });
      }
      if (factor || action === 'password') {
        if (!req.headers.authorization?.startsWith('Bearer ')) return fail(401, 'Sign in again');
        headers.Authorization = req.headers.authorization;
      }
      let path = action === 'recovery-session' ? 'token?grant_type=pkce' : action;
      if (action === 'token') path += '?grant_type=' + grant;
      if (action === 'signup' || action === 'recover') {
        const redirect = new URL(url.searchParams.get('redirect_to') || '/', origin);
        if (redirect.origin !== origin || redirect.pathname !== '/') return fail(400, 'Invalid redirect');
        path += '?redirect_to=' + encodeURIComponent(origin + '/');
      }
      if (action === 'password') path = 'user';
      const result = await call(path, input, action === 'password' ? 'PUT' : 'POST');
      const data = await result.json();
      if (action === 'token' && grant === 'password' && result.ok && data.access_token &&
          needsPasswordChange(input.password)) {
        const id = randomBytes(32).toString('base64url');
        const totp = data.user?.factors?.find(f => f.status === 'verified' && f.factor_type === 'totp');
        pending.delete(handle);
        pending.set(id, { access: data.access_token, factor: totp?.id, expires: Date.now() + lifetime * 1000 });
        setTimeout(() => pending.delete(id), lifetime * 1000).unref();
        save('');
        res.appendHeader('Set-Cookie', changeCookie(id));
        return send(403, { code: totp ? 'change_password_mfa' : 'change_password_required', msg: 'Password change required' });
      }
      if (action === 'signup' && result.ok) res.setHeader('Set-Cookie', recoveryCookie(''));
      if (verifier && result.ok) res.setHeader('Set-Cookie', recoveryCookie(verifier));
      if (action === 'recovery-session' && result.ok && (!data.access_token || !data.refresh_token)) {
        return fail(502, 'Incomplete session');
      }
      if (refresh && [400, 401].includes(result.status)) save('', false);
      if (data.refresh_token) {
        if (!result.ok || !data.access_token) return fail(502, 'Invalid session');
        save(data.refresh_token, !refresh);
        if (!refresh) {
          pending.delete(handle);
          res.appendHeader('Set-Cookie', changeCookie(''));
        }
        // The browser SDK requires a nonempty value. Only the server can redeem the cookie.
        data.refresh_token = 'cookie-session';
      }
      send(result.status, data);
    } catch {
      fail(502, 'Authentication unavailable');
    }
  };
}
