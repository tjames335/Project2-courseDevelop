async function post(action, body) {
  let response;
  try {
    response = await fetch('/api/auth/' + action, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Classroom': '1' },
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error('recovery_network');
  }
  const data = await response.json();
  if (!response.ok) {
    const error = new Error('Email request failed');
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

export async function requestRecovery(email, captchaToken) {
  await post('recover', { email, gotrue_meta_security: { captcha_token: captchaToken || undefined } });
}

export async function exchangeEmailCode(auth, code) {
  let session;
  try {
    session = await post('recovery-session', { code });
  } catch (error) {
    // Signup confirmations and links issued before the cookie migration
    // still use the browser SDK's original proof of possession.
    if (error.code !== 'missing_recovery_cookie') throw error;
    const result = await auth.exchangeCodeForSession(code);
    if (result.error) throw result.error;
    return result.data;
  }
  const result = await auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token
  });
  if (result.error) throw result.error;
  return { ...result.data, redirectType: 'recovery' };
}

export function recoveryMessage(error) {
  if (error.code === 'pkce_code_verifier_not_found') {
    return 'This browser cannot match that email link. Request a new link here and open it in this same browser profile.';
  }
  if (error.status === 429) return 'Too many attempts. Wait a few minutes before requesting another link.';
  if (error.message === 'recovery_network' || error.status >= 500) {
    return 'Could not reach the sign-in service. Check your connection and try again.';
  }
  if (error.status === 400 || error.status === 403 || error.status === 422 || error.message === 'email_link_expired') {
    return 'That email link is expired, already used, or does not match your latest request. Request a new link and open only the newest email.';
  }
  return 'Could not restore your session. Please sign in again.';
}
