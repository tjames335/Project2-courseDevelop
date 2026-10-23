import { sessionFetch } from './authCookie';
import { createClient } from '@supabase/supabase-js';

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseAnonKey &&
  supabaseUrl.startsWith('http')
);

/**
 * In-memory storage adapter for Supabase client auth.
 * Ensures access and refresh tokens are NEVER saved to localStorage or sessionStorage.
 * Only short-lived PKCE verifiers persist across email redirects in browser storage.
 */
class MemoryStorage {
  constructor() {
    this.store = new Map();
  }

  getItem(key) {
    if (key.endsWith('-code-verifier')) return localStorage.getItem(key);
    return this.store.has(key) ? this.store.get(key) : null;
  }

  setItem(key, value) {
    if (key.endsWith('-code-verifier')) return localStorage.setItem(key, value);
    this.store.set(key, String(value));
  }

  removeItem(key) {
    if (key.endsWith('-code-verifier')) localStorage.removeItem(key);
    this.store.delete(key);
  }

  clear() {
    this.store.clear();
  }
}

export const memoryStorage = new MemoryStorage();

// Ensure any legacy or lingering auth tokens in localStorage are permanently removed
if (typeof window !== 'undefined' && window.localStorage) {
  try {
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (
        key &&
        (
          (key.startsWith('sb-') && key.endsWith('-auth-token')) ||
          key === 'access_token' ||
          key === 'refresh_token' ||
          key === 'sb_access_token' ||
          key === 'sb_refresh_token' ||
          key === 'supabase.auth.token'
        )
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Handled
  }
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      global: { fetch: sessionFetch },
      auth: {
        flowType: 'pkce',
        persistSession: true,
        storage: memoryStorage,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;
