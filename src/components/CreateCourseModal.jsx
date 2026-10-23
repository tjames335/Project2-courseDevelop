import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { cleanErrorMessage } from '../lib/errorHandler';
import { Plus, X, Palette, BookOpen, AlertCircle } from 'lucide-react';

const GRADIENTS = [
  { name: 'Indigo Dream', gradient: 'from-indigo-600 via-indigo-700 to-purple-800', color: '#6366f1' },
  { name: 'Cyan Ocean', gradient: 'from-sky-600 via-cyan-700 to-teal-800', color: '#0ea5e9' },
  { name: 'Emerald Forest', gradient: 'from-emerald-600 via-teal-700 to-green-800', color: '#10b981' },
  { name: 'Sunset Amber', gradient: 'from-amber-600 via-orange-700 to-red-800', color: '#f59e0b' },
  { name: 'Rose Velvet', gradient: 'from-rose-600 via-pink-700 to-purple-800', color: '#f43f5e' },
  { name: 'Slate Midnight', gradient: 'from-slate-700 via-slate-800 to-zinc-900', color: '#475569' },
];

export const CreateCourseModal = ({ isOpen, onClose, onCourseCreated }) => {
  const { user, isAdmin } = useAuth();
  const [title, setTitle] = useState('');
  const [section, setSection] = useState('');
  const [subject, setSubject] = useState('');
  const [room, setRoom] = useState('');
  const [description, setDescription] = useState('');
  const [selectedTheme, setSelectedTheme] = useState(GRADIENTS[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Course title is required.');
      return;
    }

    if (!isAdmin) {
      setError('Only administrators can create courses.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      const created = await api.createCourse(
        {
          title,
          section,
          subject,
          room,
          description,
          theme_color: selectedTheme.color,
          banner_gradient: selectedTheme.gradient,
        },
        user
      );

      onCourseCreated(created);
      onClose();
      // Reset form
      setTitle('');
      setSection('');
      setSubject('');
      setRoom('');
      setDescription('');
    } catch (err) {
      setError(cleanErrorMessage(err, 'Failed to create course. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">Create New Course</h3>
              <p className="text-xs text-slate-500">Course Details</p>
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
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start space-x-2 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Course Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Introduction to Computer Science"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Section
              </label>
              <input
                type="text"
                placeholder="e.g. Fall 2026 - Sec A"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Subject
              </label>
              <input
                type="text"
                placeholder="e.g. Computer Science"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Room / Location
            </label>
            <input
              type="text"
              placeholder="e.g. Science Bldg - Hall 402 or Online"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Description / Objectives
            </label>
            <textarea
              rows={2}
              placeholder="Brief course overview for students..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all resize-none"
            />
          </div>

          {/* Theme Banner Palette */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center space-x-1.5">
              <Palette className="w-3.5 h-3.5 text-indigo-500" />
              <span>Course Banner Theme</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {GRADIENTS.map((g) => (
                <button
                  type="button"
                  key={g.name}
                  onClick={() => setSelectedTheme(g)}
                  className={`h-10 rounded-xl bg-gradient-to-r ${g.gradient} transition-transform flex items-center justify-center text-white text-xs font-semibold shadow-xs cursor-pointer ${
                    selectedTheme.name === g.name
                      ? 'ring-2 ring-indigo-600 ring-offset-2 scale-102'
                      : 'opacity-85 hover:opacity-100 hover:scale-101'
                  }`}
                >
                  {g.name}
                </button>
              ))}
            </div>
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
              <Plus className="w-4 h-4" />
              <span>{loading ? 'Creating...' : 'Create Course'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
