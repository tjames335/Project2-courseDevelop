import React from 'react';
import { AlertTriangle } from 'lucide-react';

export const ConfirmModal = ({
  isOpen,
  title = 'Delete this course?',
  message,
  confirmText = 'Delete course',
  cancelText = 'Cancel',
  onConfirm,
  onClose,
  loading = false,
  danger = true,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-150">
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="flex items-start space-x-3.5">
            <div
              className={`p-3 rounded-2xl shrink-0 ${
                danger ? 'bg-red-50 text-red-600' : 'bg-indigo-50 text-indigo-600'
              }`}
            >
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 leading-snug">
                {title}
              </h3>
              {message && (
                <p className="text-xs text-slate-500 leading-relaxed">
                  {message}
                </p>
              )}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end space-x-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {cancelText}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={onConfirm}
              className={`px-5 py-2 rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center space-x-1.5 disabled:opacity-50 ${
                danger
                  ? 'bg-red-600 hover:bg-red-700 text-white shadow-red-200'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-200'
              }`}
            >
              {loading ? (
                <span>Deleting...</span>
              ) : (
                <span>{confirmText}</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
