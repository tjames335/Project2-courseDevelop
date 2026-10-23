// Keep the SDK's short-lived access token in memory. Session renewal uses an
// HttpOnly cookie, never a refresh token supplied by the browser application.
export function sessionFetch(input, init = {}, project = import.meta.env.VITE_SUPABASE_URL) {
  const url = new URL(input instanceof Request ? input.url : input, location.origin);
  if (url.origin !== new URL(project).origin || !url.pathname.startsWith('/auth/v1/')) return fetch(input, init);
  const route = url.pathname.slice('/auth/v1/'.length);
  const password = route === 'user' && init.method === 'PUT' && Object.hasOwn(JSON.parse(init.body || '{}'), 'password');
  if (!(password || ['token', 'signup', 'recover'].includes(route) || /^factors\/[^/]+\/verify$/.test(route))) {
    return fetch(input, init);
  }
  const headers = new Headers(init.headers);
  headers.set('X-Classroom', '1');
  headers.set('Content-Type', 'application/json');
  return fetch('/api/auth/' + (password ? 'password' : route) + url.search, {
    ...init, method: 'POST', credentials: 'same-origin', headers
  });
}

export async function changeRequiredPassword(currentPassword, password, code) {
  const response = await fetch('/api/auth/change-required', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'X-Classroom': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ current_password: currentPassword, password, code }),
  });
  const result = await response.json();
  if (!response.ok || result.ok !== true) {
    throw Object.assign(new Error('Password change failed'), { status: response.status, code: result.code });
  }
}

export async function clearAuthTokensHttpOnlyCookie() {
  const result = await fetch('/api/auth/clear-tokens', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'X-Classroom': '1', 'Content-Type': 'application/json' },
  });
  if (!result.ok) throw new Error('Unable to clear the session. Please retry.');
}
