import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { cleanErrorMessage } from '../lib/errorHandler';
import {
  KeyRound,
  Plus,
  Copy,
  Check,
  X,
  ShieldCheck,
  AlertCircle,
  UserCheck
} from 'lucide-react';

export const InviteCodeManagerModal = ({ isOpen, onClose, course }) => {
  const { user } = useAuth();
  const [codes, setCodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [copiedCodeId, setCopiedCodeId] = useState(null);
  const [error, setError] = useState('');

  const loadCodes = async () => {
    if (!course) return;
    try {
      setLoading(true);
      const data = await api.getCourseInviteCodes(course.id, user);
      setCodes(data || []);
    } catch (err) {
      setError(cleanErrorMessage(err, 'Failed to load invite codes'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && course) {
      loadCodes();
    }
  }, [isOpen, course]);

  if (!isOpen || !course) return null;

  const handleGenerate = async () => {
    try {
      setGenerating(true);
      setError('');
      await api.generateInviteCode(course.id, user);
      await loadCodes();
    } catch (err) {
      setError(cleanErrorMessage(err, 'Failed to generate code'));
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = (codeRecord) => {
    navigator.clipboard.writeText(codeRecord.code);
    setCopiedCodeId(codeRecord.id);
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

  const unclaimedCount = codes.filter((c) => !c.is_used).length;
  const claimedCount = codes.filter((c) => c.is_used).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-purple-100 text-purple-700">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Course Invite Codes</h3>
              <p className="text-xs text-slate-500 truncate max-w-xs">{course.title}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Informative Banner */}
        <div className="px-6 py-3 bg-indigo-50/70 border-b border-indigo-100 flex items-start space-x-2.5">
          <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <p className="text-xs text-indigo-900 leading-relaxed">
            Share an invite code with a student to join this course. Each code is single-use for security.
          </p>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start space-x-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2 text-xs font-semibold">
              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800">
                {unclaimedCount} Available
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                {claimedCount} Claimed
              </span>
            </div>

            <button
              onClick={handleGenerate}
              disabled={generating}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{generating ? 'Generating...' : 'Generate Invite Code'}</span>
            </button>
          </div>

          {/* List of Codes */}
          {loading ? (
            <div className="text-center py-8 text-xs text-slate-400">Loading invite codes...</div>
          ) : codes.length === 0 ? (
            <div className="text-center py-8 border-2 border-dashed border-slate-200 rounded-xl">
              <KeyRound className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-700">No invite codes generated yet.</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Click 'Generate Invite Code' above to create one.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {codes.map((item) => (
                <div
                  key={item.id}
                  className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    item.is_used
                      ? 'bg-slate-50/70 border-slate-200 opacity-75'
                      : 'bg-white border-emerald-200 shadow-xs hover:border-emerald-300'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2.5">
                      <span className="font-mono text-sm font-bold tracking-wider text-slate-900 bg-slate-100 px-2.5 py-1 rounded-md">
                        {item.code}
                      </span>
                      {item.is_used ? (
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                          <UserCheck className="w-3 h-3" />
                          <span>CLAIMED</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          <span>AVAILABLE</span>
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-500 flex items-center space-x-3">
                      <span>Created {new Date(item.created_at).toLocaleDateString()}</span>
                      {item.is_used && (
                        <span className="text-rose-700 font-medium">
                          Claimed by {item.used_by_profile?.full_name || 'Enrolled Student'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  {!item.is_used ? (
                    <button
                      onClick={() => handleCopy(item)}
                      className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-semibold transition-all cursor-pointer shadow-xs"
                      title="Copy code to clipboard to send to student"
                    >
                      {copiedCodeId === item.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Copied!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Code</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-400 italic px-2">
                      Already redeemed
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
