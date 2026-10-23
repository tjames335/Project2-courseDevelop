import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { MIN_PASSWORD, validPassword } from '../lib/password';
import { changeRequiredPassword } from '../lib/authCookie';

const primary = 'rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white disabled:opacity-50';
const field = 'w-full rounded-xl border border-slate-300 p-3';

async function verify(factorId, code) {
  const { data, error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw error;
  return data;
}

function CodeInput() {
  return <input className={field} autoComplete="one-time-code" name="code" inputMode="numeric"
    aria-label="Authenticator code" placeholder="6-digit code" required pattern="[0-9]{6}" maxLength={6} />;
}

export function SecurityStep({ step, onCancel, onVerified, onReset }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showNew, setShowNew] = useState(false);
  const changingPassword = step.recovery || step.upgrade;
  async function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    try {
      if (changingPassword) {
        const password = values.get('password');
        if (!validPassword(password) || password !== values.get('repeat')) {
          setError('Use matching passwords of at least ' + MIN_PASSWORD + ' characters.');
          return;
        }
        if (step.upgrade) {
          await changeRequiredPassword(values.get('current'), password, values.get('code'));
        } else {
          const result = await supabase.auth.updateUser({ password });
          if (result.error) throw result.error;
        }
        await onReset();
      } else {
        await onVerified(await verify(step.factorId, values.get('code')));
      }
    } catch (err) {
      if (err.code === 'weak_password') return setError('This password appeared in a breach. Choose a different password.');
      if (err.code === 'same_password') return setError('Choose a password different from your current one.');
      if (err.status >= 500) return setError('The service is temporarily unavailable. Please try again.');
      if (err.status === 429) return setError('Too many attempts. Please try again later.');
      if (err.code === 'invalid_mfa') return setError('Check your authenticator code and try again.');
      if (step.upgrade && err.status === 401) return setError('This session expired. Cancel and sign in again.');
      if (step.upgrade) return setError('Could not change your password. Check your current password and try again.');
      setError(step.recovery ? 'Could not update password. Try a different password or request a new link.'
        : 'Verification failed. Check your code and try again.');
    } finally { setBusy(false); }
  }
  return <main className="m-auto w-full max-w-md p-6">
    <form className="space-y-4 rounded-2xl bg-white p-6 shadow-sm" onSubmit={submit}>
      <h1 className="text-xl font-bold">{changingPassword ? 'Set a new password' : 'Enter your authenticator code'}</h1>
      {changingPassword && step.email && <input type="email" autoComplete="username" name="username"
        aria-label="Account email" className="w-full text-sm text-slate-600" readOnly value={step.email} />}
      {step.upgrade && <>
        <p className="text-sm text-slate-600">Your password is shorter than {MIN_PASSWORD} characters. Change it to continue to your classroom.</p>
        <input type="password" name="current" autoComplete="current-password" className={field}
          required aria-label="Current password" placeholder="Current password" />
      </>}
      {changingPassword ? <>
        <input type={showNew ? 'text' : 'password'} name="password" autoComplete="new-password" className={field}
          required minLength={MIN_PASSWORD} aria-label="New password" placeholder={'At least ' + MIN_PASSWORD + ' characters'} />
        <input type={showNew ? 'text' : 'password'} name="repeat" autoComplete="new-password" className={field}
          required aria-label="Repeat new password" placeholder="Repeat new password" />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showNew} onChange={event => setShowNew(event.target.checked)} />
          Show new password
        </label>
        {step.mfa && <CodeInput />}
      </> : <CodeInput />}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className={primary}>{step.upgrade ? 'Change password' : step.recovery ? 'Save and sign out' : 'Verify'}</button>
      <button disabled={busy} type="button" className="ml-4" onClick={onCancel}>Cancel</button>
    </form>
  </main>;
}

export function AdminMfa() {
  const [factor, setFactor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function submit(event) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get('code');
    setBusy(true);
    setNotice('');
    try {
      if (factor) {
        await verify(factor.id, code);
        setFactor(null);
        setNotice('Two-factor authentication is enabled.');
      } else {
        const { data, error } = await supabase.auth.mfa.listFactors();
        if (error) throw error;
        if (data.totp.length) {
          setNotice('Two-factor authentication is already enabled.');
          return;
        }
        for (const item of data.all) {
          if (item.status === 'unverified' && item.friendly_name === 'Magnenta Classroom') {
            const result = await supabase.auth.mfa.unenroll({ factorId: item.id });
            if (result.error) throw result.error;
          }
        }
        const result = await supabase.auth.mfa.enroll({
          factorType: 'totp', friendlyName: 'Magnenta Classroom', issuer: 'Magnenta'
        });
        if (result.error) throw result.error;
        setFactor(result.data);
      }
    } catch {
      setNotice(factor ? 'Check the code and try again.' : 'Could not start setup. Try again later.');
    } finally { setBusy(false); }
  }
  return <form className="space-y-4 text-sm" onSubmit={submit}>
    <p>Use an authenticator app to protect your admin account. Keep a secure backup of your authenticator.</p>
    {factor && <>
      <p>Scan this private QR code and enter the code from your app.</p>
      <img src={factor.totp.qr_code} alt="Authenticator setup" className="mx-auto w-48" />
      <CodeInput />
    </>}
    {notice && <p role="status">{notice}</p>}
    <button className={primary} disabled={busy}>{factor ? 'Verify and enable' : 'Set up authenticator'}</button>
  </form>;
}
