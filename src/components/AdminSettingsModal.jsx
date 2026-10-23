import { AdminMfa } from './SecurityStep';
import { validPassword, MIN_PASSWORD } from '../lib/password';
import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { cleanErrorMessage } from '../lib/errorHandler';
import {
  ShieldCheck,
  KeyRound,
  User,
  Lock,
  X,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Save,
  FileText
} from 'lucide-react';

export const AdminSettingsModal = ({ isOpen, onClose }) => {
  const { user, isAdmin, updateAdminCredentials, updateAdminInfo } = useAuth();
  const [activeTab, setActiveTab] = useState('password'); // 'password' | 'info'

  // Admin Info Change States (Order: 1. Name, 2. Bio)
  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');

  // Password Change States (Order: 1. Email, 2. Old Password, 3. New Password, 4. Confirm New Password)
  const [email, setEmail] = useState('');
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isOldPasswordReadOnly, setIsOldPasswordReadOnly] = useState(true);

  // Status States
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (user && isAdmin) {
      setFullName(user.full_name || 'Ko Gyi');
      setBio(user.bio || '');
      setEmail(user.email || '');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setIsOldPasswordReadOnly(true);
      setError('');
      setSuccess('');
    }
  }, [user, isAdmin, isOpen]);

  if (!isOpen || !isAdmin) return null;

  const handleTabSwitch = (tab) => {
    setActiveTab(tab);
    setError('');
    setSuccess('');
  };

  // 1. Password Change Form Submission
  const handleSubmitPassword = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!oldPassword) {
      setError('Please enter your old password.');
      return;
    }

    if (!newPassword) {
      setError('Please enter your new password.');
      return;
    }

    if (!validPassword(newPassword)) {
      setError('New password must be at least ' + MIN_PASSWORD + ' characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirm new password do not match.');
      return;
    }

    setLoading(true);
    try {
      await updateAdminCredentials({
        email: email.trim(),
        old_password: oldPassword,
        new_password: newPassword,
      });

      setSuccess('Password updated successfully!');
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setIsOldPasswordReadOnly(true);
      setTimeout(() => {
        setSuccess('');
      }, 2500);
    } catch (err) {
      setError(cleanErrorMessage(err, 'Failed to update password.'));
    } finally {
      setLoading(false);
    }
  };

  // 2. Admin Info Change Form Submission (Order: 1. Name, 2. Bio)
  const handleSubmitInfo = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!fullName.trim()) {
      setError('Admin name cannot be empty.');
      return;
    }

    setLoading(true);
    try {
      await updateAdminInfo({
        full_name: fullName.trim(),
        bio: bio.trim(),
      });

      setSuccess('Admin information updated successfully!');
      setTimeout(() => {
        setSuccess('');
      }, 2500);
    } catch (err) {
      setError(cleanErrorMessage(err, 'Failed to update admin information.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 bg-gradient-to-r from-purple-50 to-indigo-50 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600 flex items-center justify-center text-white shadow-sm">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Admin Account Settings</h3>
              <p className="text-xs text-purple-700 font-medium">Platform Administrator Control</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white/80 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Two Options Selector: 1. Password Change Settings, 2. Admin Info Change Settings */}
        <div className="px-6 pt-3 pb-0 bg-slate-50/60 border-b border-slate-200">
          <div className="flex space-x-2">
            <button
              type="button"
              onClick={() => handleTabSwitch('password')}
              className={`flex-1 flex items-center justify-center space-x-1.5 py-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer ${
                activeTab === 'password'
                  ? 'border-purple-600 text-purple-700 bg-white rounded-t-xl shadow-2xs'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Password</span>
            </button>
            <button
              type="button"
              onClick={() => handleTabSwitch('info')}
              className={`flex-1 flex items-center justify-center space-x-1.5 py-2.5 px-3 text-xs font-bold border-b-2 transition-all cursor-pointer ${
                activeTab === 'info'
                  ? 'border-purple-600 text-purple-700 bg-white rounded-t-xl shadow-2xs'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Profile</span>
            </button>
            <button type="button" onClick={() => handleTabSwitch('mfa')}
              className={activeTab === 'mfa' ? 'flex-1 text-xs font-bold text-purple-700 border-b-2 border-purple-600' : 'flex-1 text-xs font-bold text-slate-600'}>
              Two-factor
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start space-x-2 text-xs text-red-700 font-bold animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center space-x-2 text-xs text-emerald-800 font-bold animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {activeTab === 'mfa' && <AdminMfa />}
          {activeTab === 'password' && (
            <form onSubmit={handleSubmitPassword} autoComplete="off" className="space-y-4">
              {/* 1. Email (Uneditable) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase">
                    Admin Email Address
                  </label>
                  <span className="text-[10px] font-semibold text-slate-400 flex items-center space-x-1">
                    <Lock className="w-3 h-3 text-slate-400" />
                    <span>Uneditable</span>
                  </span>
                </div>
                <div
                  className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 cursor-not-allowed select-none flex items-center justify-between"
                  title="Email address cannot be modified"
                >
                  <span className="truncate">{email}</span>
                  <Lock className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
                </div>
              </div>

              {/* 2. Old Password (Must be manually typed - never prefilled) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Old Password
                </label>
                <div className="relative">
                  <input
                    type={showOldPassword ? 'text' : 'password'}
                    name="admin_manual_old_password_field"
                    id="admin_manual_old_password_field"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    readOnly={isOldPasswordReadOnly}
                    onFocus={() => setIsOldPasswordReadOnly(false)}
                    onClick={() => setIsOldPasswordReadOnly(false)}
                    required
                    placeholder="Enter current old password"
                    value={oldPassword}
                    onChange={(e) => setOldPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowOldPassword(!showOldPassword);
                      setIsOldPasswordReadOnly(false);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
                    title={showOldPassword ? 'Hide password' : 'Show password'}
                  >
                    {showOldPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* 3. New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  New Password
                </label>
                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    name="admin_new_password_field"
                    id="admin_new_password_field"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    required
                    placeholder={'At least ' + MIN_PASSWORD + ' characters'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
                    title={showNewPassword ? 'Hide password' : 'Show password'}
                  >
                    {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* 4. Confirm New Password */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    name="admin_confirm_password_field"
                    id="admin_confirm_password_field"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-form-type="other"
                    required
                    placeholder="Re-enter new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
                    title={showConfirmPassword ? 'Hide password' : 'Show password'}
                  >
                    {showConfirmPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all hover:shadow-md cursor-pointer disabled:opacity-50 flex items-center space-x-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{loading ? 'Updating...' : 'Save Settings'}</span>
                </button>
              </div>
            </form>
          )}

          {/* OPTION 2: ADMIN INFO CHANGE SETTINGS (Order: 1. Name, 2. Bio) */}
          {activeTab === 'info' && (
            <form onSubmit={handleSubmitInfo} autoComplete="off" className="space-y-4">
              {/* 1. Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Admin Name <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter admin name"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 pr-9"
                  />
                  <User className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {/* 2. Bio */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase">
                    Admin Bio
                  </label>
                  <span className="text-[10px] font-semibold text-slate-400">
                    Visible to all enrolled students
                  </span>
                </div>
                <div className="relative">
                  <textarea
                    rows={4}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Enter admin bio (e.g. Platform Administrator & Lead Researcher)..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 leading-relaxed resize-none"
                  />
                  <FileText className="w-4 h-4 text-slate-400 absolute right-3 bottom-3" />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all hover:shadow-md cursor-pointer disabled:opacity-50 flex items-center space-x-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{loading ? 'Updating...' : 'Save Settings'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
