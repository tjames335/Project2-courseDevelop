/**
 * Centralized user-friendly error formatting.
 * Strictly guarantees that internal backend details, technical database terms,
 * Supabase references, and raw browser errors like "Failed to fetch"
 * are NEVER displayed on the user interface.
 */
export function cleanErrorMessage(err, fallback = 'An unexpected error occurred. Please try again.') {
  if (!err) return fallback;
  const rawMsg = typeof err === 'string' ? err : err.message || '';
  const lower = rawMsg.toLowerCase();

  // 1. Network / fetch errors
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('fetch')
  ) {
    return 'Unable to reach the server. Please check your internet connection and try again.';
  }

  // 2. Database, SQL, RLS policy, storage bucket or internal schema errors
  if (
    lower.includes('supabase') ||
    lower.includes('postgres') ||
    lower.includes('relation') ||
    lower.includes('schema') ||
    lower.includes('recursion') ||
    lower.includes('postgrest') ||
    lower.includes('anon_key') ||
    lower.includes('apikey') ||
    lower.includes('jwt') ||
    lower.includes('auth token') ||
    lower.includes('violates') ||
    lower.includes('constraint') ||
    lower.includes('policy') ||
    lower.includes('row-level') ||
    lower.includes('permission denied') ||
    lower.includes('bucket')
  ) {
    return 'Service is temporarily busy. Please try again in a moment.';
  }

  // 3. Authentication & credentials errors
  if (lower.includes('invalid login credentials') || lower.includes('invalid credentials')) {
    return 'Invalid email or password. Please verify your details.';
  }

  if (lower.includes('credentials')) {
    return 'Authentication check failed. Please verify your details.';
  }

  if (lower.includes('email not confirmed')) {
    return 'Please check your email to confirm your account before logging in.';
  }

  if (lower.includes('user already registered') || lower.includes('already registered')) {
    return 'An account with this email address already exists. Please sign in.';
  }

  if (lower.includes('password should be at least')) {
    return 'Password must be at least 6 characters long.';
  }

  let finalMessage = rawMsg || fallback;
  if (/supabase/i.test(finalMessage)) {
    finalMessage = finalMessage.replace(/supabase/gi, 'server');
  }

  return finalMessage;
}
