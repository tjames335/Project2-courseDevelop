import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { cleanErrorMessage } from '../lib/errorHandler';
import { UserPlus, X, AlertCircle, CheckCircle2 } from 'lucide-react';

export const AddStudentModal = ({ isOpen, onClose, course, onStudentAdded }) => {
  const { user, isAdmin } = useAuth();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isErrorFading, setIsErrorFading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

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

      fadeTimerRef.current = setTimeout(() => {
        setIsErrorFading(true);
      }, 3500);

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
      setEmail('');
      setError('');
      setIsErrorFading(false);
      setSuccessMessage('');
      clearErrorTimers();
    }
  }, [isOpen]);

  if (!isOpen || !course) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('Please provide a valid student email.');
      return;
    }

    if (!isAdmin) {
      setError('Only the admin can enroll students.');
      return;
    }

    setLoading(true);
    setError('');
    setIsErrorFading(false);
    clearErrorTimers();
    setSuccessMessage('');

    try {
      const result = await api.addStudentByEmail(course.id, email.trim(), user);
      setSuccessMessage(`Successfully enrolled ${result.student_name} (${email})!`);
      if (onStudentAdded) onStudentAdded();
      setTimeout(() => {
        onClose();
        setEmail('');
        setSuccessMessage('');
      }, 1500);
    } catch (err) {
      setError(cleanErrorMessage(err, 'Failed to add student.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Enroll Student</h3>
              <p className="text-xs text-slate-500">Add a student by email address</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div
              role="alert"
              className={`p-3 rounded-xl bg-red-50 border border-red-200 flex items-start space-x-2 text-xs text-red-700 transition-all duration-500 ease-in-out ${
                isErrorFading
                  ? 'opacity-0 -translate-y-1 pointer-events-none'
                  : 'opacity-100 translate-y-0'
              }`}
            >
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMessage && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center space-x-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Student Email
            </label>
            <input
              type="email"
              required
              placeholder="e.g. student@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-medium"
            />
          </div>

          {/* Buttons */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all hover:shadow-md disabled:opacity-50 cursor-pointer flex items-center space-x-1.5"
            >
              <UserPlus className="w-4 h-4" />
              <span>{loading ? 'Adding...' : 'Enroll Student'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
