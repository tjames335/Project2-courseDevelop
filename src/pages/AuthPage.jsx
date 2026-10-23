import { MIN_PASSWORD, validPassword } from '../lib/password';
import { requestRecovery } from '../lib/recovery';
import { Captcha, captchaEnabled } from '../components/Captcha';
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  GraduationCap,
  ShieldCheck,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  X,
  Eye,
  EyeOff
} from 'lucide-react';

export const AuthModal = ({ isOpen, onClose, initialMode = 'login' }) => {
  const { login, register, isAuthenticated } = useAuth();
  const [isRegister, setIsRegister] = useState(initialMode === 'register');
  const [recover, setRecover] = useState(false);
  const [captcha, setCaptcha] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');

  const prevIsOpenRef = useRef(false);

  const resetFields = () => {
    setError('');
    setSuccessNotice('');
    setShowPassword(false);
  };

  useEffect(() => {
    // Only reset fields when the modal opens freshly from closed state
    if (isOpen && !prevIsOpenRef.current) {
      if (isAuthenticated) {
        onClose();
        return;
      }
      setRecover(false);
      setCaptcha('');
      setIsRegister(initialMode === 'register');
      setError('');
      setSuccessNotice('');
      setShowPassword(false);
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen, initialMode, isAuthenticated, onClose]);

  const handleModeSwitch = (toRegister) => {
    setRecover(false);
    setShowPassword(false);
    setIsRegister(toRegister);
    setError('');
    setSuccessNotice('');
  };

  const handleClose = () => {
    resetFields();
    setRecover(false);
    setCaptcha('');
    onClose();
  };

  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [isOpen, isAuthenticated]);

  if (!isOpen || isAuthenticated) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessNotice('');
    const fields = new FormData(e.currentTarget);
    const email = fields.get('auth_credential_user_email') || '';
    const password = fields.get('auth_credential_user_password') || '';
    const fullName = fields.get('auth_registration_full_name') || '';
    setLoading(true);

    try {
      if (recover) {
        await requestRecovery(email.trim(), captcha);
        setSuccessNotice('If this address is eligible, open the newest email link in this browser. Use the same browser profile and device.');
        return;
      }
      if (isRegister) {
        if (!validPassword(password)) {
          setError('Use at least ' + MIN_PASSWORD + ' characters.');
          return;
        }
        if (!fullName.trim()) {
          setError('Signup failed');
          setLoading(false);
          return;
        }
        const result = await register(email, password, fullName, captcha || undefined);
        if (result?.requiresConfirmation) {
          setSuccessNotice(result.message);
          setLoading(false);
          return;
        }
      } else {
        await login(email, password, captcha || undefined);
      }
      // Only upon successful login/signup do we clear fields and close modal
      resetFields();
      onClose();
    } catch (err) {
      if (err.code === 'weak_password') return setError('This password appeared in a breach. Choose another.');
      if (err.code === 'screening_unavailable') return setError('Password checks unavailable. Try again shortly.');
      if (err.status === 429) return setError('Too many attempts. Please try again later.');
      if (recover) return setError('Unable to request a reset right now.');
      if (isRegister) return setError('Signup failed');
      if (err.code === 'invalid_credentials') {
        return setError('The email or password was not accepted. Check your email and enter your latest password.');
      }
      if (err.code === 'email_not_confirmed') return setError('Confirm your email before signing in.');
      if (err.code === 'captcha_failed') return setError('Please complete verification and try again.');
      if (err.code === 'profile_unavailable') return setError('Your password was accepted, but your profile could not load. Please retry.');
      if (err.code === 'admin_unavailable') return setError('Your password was accepted, but admin access could not be verified. Please retry.');
      if (err.status >= 500 || err.status === 0) return setError('The sign-in service is unavailable. Please try again shortly.');
      setError('Could not complete sign-in. Refresh the page and try again.');
    } finally {
      setCaptcha('');
      setAttempt(value => value + 1);
      setLoading(false);
    }
  };

  return (
    <dialog ref={dialogRef} className="auth-dialog" aria-labelledby="auth-title" onCancel={handleClose}>
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 bg-slate-50 relative shrink-0">
          <button
            aria-label="Close" onClick={handleClose}
            className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white/80 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h3 id="auth-title" className="text-lg font-extrabold text-slate-900">
                {recover ? 'Reset your password' : isRegister ? 'Create an Account' : 'Welcome to Magnenta'}
              </h3>
              <p className="text-xs text-slate-500">
                {recover ? 'Enter the email you used to sign in' : isRegister ? 'Join as a student' : 'Sign in to access your classroom'}
              </p>
            </div>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="mt-4 flex rounded-xl bg-slate-200/60 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => handleModeSwitch(false)}
              className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                !isRegister
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch(true)}
              className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                isRegister
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create account
            </button>
          </div>
        </div>

        {/* Content Form */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start space-x-2.5 text-xs text-red-700 font-bold animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {successNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start space-x-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{successNotice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {isRegister && (
              <>
                <div>
                  <label htmlFor="auth_registration_full_name" className="block text-xs font-bold text-slate-700 uppercase mb-1">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="auth_registration_full_name"
                    id="auth_registration_full_name"
                    autoComplete="name"
                    required
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                  />
                </div>

                {/* Student Registration Notice */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center space-x-2.5 text-xs text-slate-600">
                  <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span>
                    You can join a course with an invite code after you register.
                  </span>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth_credential_user_email" className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Email Address <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                name="auth_credential_user_email"
                id="auth_credential_user_email"
                autoComplete="username" autoCapitalize="none" spellCheck={false}
                required
                placeholder="your.email@example.com"
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
              />
            </div>

            {!recover && <div>
              <label htmlFor="auth_credential_user_password" className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="auth_credential_user_password"
                  id="auth_credential_user_password"
                  key={isRegister ? "signup" : "login"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  required
                  placeholder={isRegister ? 'At least ' + MIN_PASSWORD + ' characters' : 'Enter your password'}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 pr-9 font-medium"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => {
                    setShowPassword(!showPassword);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>}
            {!isRegister && !recover && <button type="button" className="text-sm text-indigo-700" onClick={() => {
              setShowPassword(false);
              setRecover(true);
              setError('');
              setSuccessNotice('');
            }}>Forgot password?</button>}
            <Captcha key={attempt} onToken={setCaptcha} />
            <button type="submit"
              disabled={loading || (captchaEnabled && !captcha)}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50 mt-2 flex items-center justify-center space-x-1.5"
            >
              <span>{loading ? 'Please wait…' : recover ? 'Send reset link' : isRegister ? 'Create account' : 'Sign in'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-xs">
          <span className="text-slate-500">
            {isRegister ? 'Already registered?' : 'Need an account?'}
          </span>
          <button
            type="button"
            onClick={() => handleModeSwitch(!isRegister)}
            className="text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer"
          >
            {isRegister ? 'Sign in' : 'Create account'}
          </button>
        </div>
      </div>
    </dialog>
  );
};
