import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  GraduationCap,
  Plus,
  KeyRound,
  ChevronDown,
  LogOut,

  ShieldCheck
} from 'lucide-react';

export const Navbar = ({
  onOpenCreateCourse,
  onOpenJoinCourse,
  onOpenAuth,
  onOpenAdminSettings,
  onNavigateHome,
}) => {
  const { user, isAdmin, isAuthenticated, logout, loading: authLoading } = useAuth();
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const profileDropdownRef = useRef(null);

  useEffect(() => {
    if (!profileDropdownOpen) return;

    const handleClickOutside = (event) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target)) {
        setProfileDropdownOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setProfileDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileDropdownOpen]);

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[72px]">
          <button className="wordmark" onClick={onNavigateHome} aria-label="Magnenta home">
            <GraduationCap aria-hidden="true" />
            Magnenta
          </button>

          {/* Right Controls */}
          <div className="flex items-center space-x-1.5 sm:space-x-3">

            {/* Authenticated Action Buttons based on Role */}
            {isAuthenticated && (
              <>
                {isAdmin ? (
                  <button
                    onClick={onOpenCreateCourse}
                    className="inline-flex items-center space-x-1.5 sm:space-x-2 px-3 sm:px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs sm:text-sm font-semibold shadow-sm transition-all hover:shadow-md cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="hidden sm:inline">Create Course</span>
                    <span className="sm:hidden">Create</span>
                  </button>
                ) : (
                  <button
                    onClick={onOpenJoinCourse}
                    className="inline-flex items-center space-x-1.5 sm:space-x-2 px-3 sm:px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-lg text-xs sm:text-sm font-semibold shadow-sm transition-all hover:shadow-md cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    <span className="hidden sm:inline">Join Course</span>
                    <span className="sm:hidden">Join</span>
                  </button>
                )}
              </>
            )}

            {/* User Profile / Login Buttons */}
            {isAuthenticated ? (
              <div className="relative" ref={profileDropdownRef}>
                <button
                  onClick={() => setProfileDropdownOpen((prev) => !prev)}
                  className="flex items-center space-x-2.5 p-1.5 rounded-xl hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
                >
                  <img
                    src={
                      user?.avatar_url ||
                      `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(user?.full_name || 'User')}`
                    }
                    alt={user?.full_name}
                    className="w-8 h-8 rounded-lg object-cover ring-2 ring-white shadow-xs"
                  />
                  <div className="text-left hidden md:block">
                    <div className="text-xs font-bold text-slate-800 leading-tight">
                      {user?.full_name}
                    </div>
                    <div className="flex items-center space-x-1">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded-sm uppercase tracking-wider ${
                          isAdmin
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {isAdmin ? 'Admin' : 'Student'}
                      </span>
                    </div>
                  </div>
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                </button>

                {/* Profile Dropdown */}
                {profileDropdownOpen && (
                  <div
                    className="absolute right-0 mt-2 w-72 bg-white rounded-xl shadow-xl border border-slate-200 py-2 z-50 animate-in fade-in slide-in-from-top-2"
                  >
                    <div className="px-4 py-2.5 border-b border-slate-100">
                      <p className="text-xs text-slate-500 font-medium">Logged in as</p>
                      <p className="text-sm font-bold text-slate-800 truncate">{user?.full_name}</p>
                      <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                      <div className="mt-2 flex items-center space-x-1.5">
                        <span
                          className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                            isAdmin
                              ? 'bg-purple-100 text-purple-700 border border-purple-200'
                              : 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                          }`}
                        >
                          {isAdmin ? 'Admin' : 'Student'}
                        </span>
                      </div>
                      {isAdmin && user?.bio && (
                        <div className="mt-2 pt-2 border-t border-slate-100 text-xs">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Admin Bio</span>
                          <p className="text-xs text-slate-700 mt-0.5 italic leading-relaxed">{user.bio}</p>
                        </div>
                      )}
                    </div>

                    {/* Admin Settings Button (Ko Gyi credentials update) */}
                    {isAdmin && (
                      <div className="p-1 border-b border-slate-100">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setProfileDropdownOpen(false);
                            if (onOpenAdminSettings) onOpenAdminSettings();
                          }}
                          className="w-full flex items-center space-x-2 px-3 py-2 text-xs text-purple-700 bg-purple-50/70 hover:bg-purple-100 rounded-lg font-bold transition-colors cursor-pointer"
                        >
                          <ShieldCheck className="w-4 h-4 text-purple-600" />
                          <span>Admin Account Settings</span>
                        </button>
                      </div>
                    )}

                    {/* Sign Out Button */}
                    <div className="p-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setProfileDropdownOpen(false);
                          logout();
                          if (onNavigateHome) {
                            onNavigateHome();
                          }
                        }}
                        className="w-full flex items-center space-x-2 px-3 py-2 text-xs text-red-600 hover:bg-red-50 rounded-lg font-medium transition-colors cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : authLoading ? (
              /* AUTH LOADING STATE - Placeholder so Sign In is never shown to logged-in user */
              <div className="h-8 w-20 rounded-lg bg-slate-100 animate-pulse" />
            ) : (
              /* LOGGED OUT STATE */
              <div className="guest-nav">
                <button onClick={() => onOpenAuth('login')}>Sign in</button>
                <button className="action-primary" onClick={() => onOpenAuth('register')}>Register</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
