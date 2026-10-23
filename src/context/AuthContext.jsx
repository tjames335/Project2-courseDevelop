import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { supabase, isSupabaseConfigured, memoryStorage } from '../lib/supabase';
import { api } from '../lib/api';
import { clearAuthTokensHttpOnlyCookie } from '../lib/authCookie';
import { SecurityStep } from '../components/SecurityStep';
import { exchangeEmailCode, recoveryMessage } from '../lib/recovery';
import { validPassword } from '../lib/password';

const AuthContext = createContext(null);

async function restoreSession() {
  const url = new URL(location.href);
  const code = url.searchParams.get('code');
  const fragment = new URLSearchParams(url.hash.slice(1));
  if (url.searchParams.has('error') || fragment.has('error')) {
    history.replaceState(null, '', location.pathname);
    throw new Error('email_link_expired');
  }
  if (code) {
    history.replaceState(null, '', location.pathname);
    return exchangeEmailCode(supabase.auth, code);
  }
  const existing = await supabase.auth.getSession();
  if (existing.data.session) return existing.data;
  const response = await fetch('/api/auth/status', {
    method: 'POST', headers: { 'X-Classroom': '1', 'Content-Type': 'application/json' }
  });
  if (!response.ok) throw new Error('Session unavailable');
  const status = await response.json();
  if (status.changeRequired) return status;
  if (!status.present) return existing.data;
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: 'cookie-session' });
  if (error) throw error;
  return data;
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [allProfiles, setAllProfiles] = useState([]);
  const [step, setStep] = useState(null);
  const [notice, setNotice] = useState('');
  const revision = useRef(0);
  const recovery = useRef(false);

  const refreshProfiles = async () => {
    const current = revision.current;
    const profiles = await api.getProfiles();
    if (current === revision.current) setAllProfiles(profiles);
  };

  async function activate(session) {
    const current = ++revision.current;
    if (!session) {
      setUser(null);
      setAllProfiles([]);
      setStep(null);
      recovery.current = false;
      return;
    }
    const factor = session.user.factors?.find(f => f.status === 'verified' && f.factor_type === 'totp');
    if (factor) {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (current !== revision.current) return;
      if (error || data.currentLevel !== 'aal2') {
        setUser(null);
        setStep({ factorId: factor.id });
        return;
      }
    }
    if (recovery.current) {
      setUser(null);
      setStep({ recovery: true, email: session.user.email });
      return;
    }
    const profile = await api.getProfile(session.user.id);
    if (current !== revision.current) return;
    if (!profile) throw Object.assign(new Error('Profile unavailable'), { code: 'profile_unavailable' });
    if (profile.role === 'admin') {
      const { data, error } = await supabase.rpc('is_admin');
      if (current !== revision.current) return;
      if (error || data !== true) throw Object.assign(new Error('Administrator verification required'), { code: 'admin_unavailable' });
    }
    setStep(null);
    setNotice('');
    setUser(profile);
    await refreshProfiles();
    return profile;
  }

  useEffect(() => {
    if (!isSupabaseConfigured) { setLoading(false); return; }
    let active = true;
    let listener;
    async function start() {
      try {
        const data = await restoreSession();
        if (!active) return;
        if (data.changeRequired) {
          setStep({ upgrade: true, mfa: data.mfa });
          return;
        }
        recovery.current = data.redirectType === 'recovery';
        await activate(data.session);
      } catch (error) {
        if (active) setNotice(recoveryMessage(error));
      } finally {
        if (active) {
          setLoading(false);
          listener = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT') void activate(null);
            if (event === 'TOKEN_REFRESHED' && session) {
              const before = revision.current;
              setTimeout(() => {
                if (active && before === revision.current) {
                  activate(session).catch(() => setNotice('Could not refresh your profile. Please sign in again.'));
                }
              }, 0);
            }
          });
        }
      }
    }
    // Skip React's discarded development mount before exchanging a single-use code.
    queueMicrotask(() => { if (active) void start(); });
    return () => {
      active = false;
      revision.current++;
      listener?.data.subscription.unsubscribe();
    };
  }, []);

  const login = async (email, password, captchaToken) => {
    setLoading(true);
    setNotice('');
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(), password, options: { captchaToken }
      });
      if (error?.code === 'change_password_required' || error?.code === 'change_password_mfa') {
        setStep({ upgrade: true, email: email.trim(), mfa: error.code === 'change_password_mfa' });
        return;
      }
      if (error) throw error;
      return await activate(data.session);
    } finally { setLoading(false); }
  };

  const register = async (email, password, fullName, captchaToken) => {
    if (!email.trim() || !validPassword(password) || !fullName.trim()) throw new Error('Invalid signup');
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(), password,
        options: { data: { full_name: fullName.trim() }, emailRedirectTo: location.origin + '/', captchaToken },
      });
      if (error) throw error;
      if (data.session) return { profile: await activate(data.session), requiresConfirmation: false };
      return { requiresConfirmation: true, message: 'Check your email and open the confirmation link in this browser.' };
    } finally { setLoading(false); }
  };

  // Admin Credentials Update (Password change)
  const updateAdminCredentials = async (credentials) => {
    if (!user || user.role !== 'admin') {
      throw new Error('Unauthorized: Only the platform administrator can update admin credentials.');
    }
    setLoading(true);
    try {
      const updated = await api.updateAdminCredentials(user.id, credentials);
      setUser((prev) => ({ ...prev, ...updated }));
      await refreshProfiles();
      return updated;
    } finally {
      setLoading(false);
    }
  };

  // Admin Info Update (Name and Bio)
  const updateAdminInfo = async (info) => {
    if (!user || user.role !== 'admin') {
      throw new Error('Unauthorized: Only the platform administrator can update admin information.');
    }
    setLoading(true);
    try {
      const updated = await api.updateAdminInfo(user.id, info);
      setUser((prev) => ({ ...prev, ...updated }));
      await refreshProfiles();
      return updated;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch {
      setNotice('Could not sign out remotely. Please check your connection.');
    } finally {
      memoryStorage.clear();
      await activate(null);
      window.location.hash = '#/';
      try { await clearAuthTokensHttpOnlyCookie(); }
      catch { setNotice('Session cleanup failed. Please clear site data before leaving this device.'); }
    }
  };

  const finishChange = async (completed = false) => {
    if (!step.upgrade) {
      if (completed) setNotice('Password changed. Sign in with your new password.');
      await logout();
      return;
    }
    if (!completed) await clearAuthTokensHttpOnlyCookie();
    await activate(null);
    setNotice(completed ? 'Password changed. Sign in with your new password.' : '');
  };

  if (step) return <SecurityStep key={step.factorId || 'password'} step={step}
    onCancel={() => finishChange(false)} onVerified={activate}
    onReset={async () => {
      await finishChange(true);
    }} />;
  return (
    <AuthContext.Provider
      value={{
        user,
        role: user?.role || null,
        isAdmin: user?.role === 'admin',
        isStudent: user?.role === 'student',
        isAuthenticated: Boolean(user),
        loading,
        allProfiles,
        login,
        register,
        updateAdminCredentials,
        updateAdminInfo,
        logout,
        refreshProfiles,
      }}
    >
      {notice && <div role="alert" className="bg-amber-50 p-3 text-center text-sm">{notice}</div>}
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
