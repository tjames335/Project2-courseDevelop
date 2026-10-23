import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { cleanErrorMessage } from '../lib/errorHandler';
import confetti from 'canvas-confetti';
import { KeyRound, X, AlertCircle, CheckCircle2, HelpCircle } from 'lucide-react';

export const JoinCourseModal = ({ isOpen, onClose, onCourseJoined }) => {
  const { user } = useAuth();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isErrorFading, setIsErrorFading] = useState(false);
  const [successInfo, setSuccessInfo] = useState(null);

  const errorTimerRef = useRef(null);
  const fadeTimerRef = useRef(null);

  const clearErrorTimers = () => {
    if (errorTimerRef.current) {
      clearTimeout(errorTimerRef.current);
      errorTimerRef.current = null;
    }
    if (fadeTimerRef.current) {
      clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (error) {
      setIsErrorFading(false);
      clearErrorTimers();

      // Start fade out after 3.5 seconds
      fadeTimerRef.current = setTimeout(() => {
        setIsErrorFading(true);
      }, 3500);

      // Completely remove error after 4 seconds (3.5s + 0.5s fade)
      errorTimerRef.current = setTimeout(() => {
        setError('');
        setIsErrorFading(false);
      }, 4000);
    } else {
      setIsErrorFading(false);
      clearErrorTimers();
    }

    return () => {
      clearErrorTimers();
    };
  }, [error]);

  useEffect(() => {
    if (!isOpen) {
      setCode('');
      setError('');
      setIsErrorFading(false);
      setSuccessInfo(null);
      clearErrorTimers();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!code.trim()) {
      setError('Please enter a course code.');
      return;
    }

    setLoading(true);
    setError('');
    setIsErrorFading(false);
    clearErrorTimers();
    setSuccessInfo(null);

    try {
      const result = await api.redeemInviteCode(code.trim(), user);

      // Trigger celebratory confetti!
      try {
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.6 },
        });
      } catch {
        // Safe confetti fallback
      }

      setSuccessInfo(result);
      if (onCourseJoined) {
        onCourseJoined(result.course_id);
      }

      setTimeout(() => {
        onClose();
        setCode('');
        setSuccessInfo(null);
      }, 1500);
    } catch (err) {
      setError(cleanErrorMessage(err, 'Failed to join course.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-emerald-50/40">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Join a Course</h3>
              <p className="text-xs text-slate-500">Enter your course code</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div
              role="alert"
              className={`p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start space-x-2.5 text-xs text-red-700 transition-all duration-500 ease-in-out ${
                isErrorFading
                  ? 'opacity-0 -translate-y-1 pointer-events-none'
                  : 'opacity-100 translate-y-0 animate-in shake'
              }`}
            >
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-semibold block mb-0.5">Could not join:</span>
                {error}
              </div>
            </div>
          )}

          {successInfo && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center space-x-2.5 text-xs text-emerald-800">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <span className="font-bold block">{successInfo.title || 'Enrolled Successfully!'}</span>
                <span>{successInfo.message} Opening course...</span>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Class Code
            </label>
            <input
              type="text"
              required
              autoFocus
              placeholder="e.g. MAG-XXXX-YYYY"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-center text-lg font-mono font-bold tracking-widest text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all uppercase placeholder:normal-case placeholder:font-sans placeholder:text-sm placeholder:tracking-normal placeholder:font-normal"
            />
            <p className="text-[11px] text-slate-500 mt-1.5 flex items-center space-x-1">
              <HelpCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>Ask the admin for the course code, then enter it here.</span>
            </p>
          </div>

          {/* Buttons */}
          <div className="pt-2 flex items-center justify-end space-x-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || Boolean(successInfo)}
              className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all hover:shadow-md disabled:opacity-50 cursor-pointer flex items-center space-x-1.5"
            >
              <KeyRound className="w-4 h-4" />
              <span>{loading ? 'Joining...' : 'Join Course'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
