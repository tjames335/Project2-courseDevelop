import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { cleanErrorMessage } from '../lib/errorHandler';
import { subscribeToRealtime } from '../lib/realtimeSync';
import { CourseCard } from '../components/CourseCard';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  GraduationCap,
  Plus,
  KeyRound,
  ChartNoAxesColumn,
  BookOpen,
  Sparkles,
  ArrowRight,
} from 'lucide-react';

export const DashboardPage = ({
  onSelectCourse,
  onOpenCreateCourse,
  onOpenJoinCourse,
  onOpenInviteCodes,
  onOpenAuth,
}) => {
  const { user, isAdmin, isAuthenticated, loading: authLoading } = useAuth();
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [courseToDelete, setCourseToDelete] = useState(null);
  const [deletingCourse, setDeletingCourse] = useState(false);

  const hasLoadedRef = useRef(false);
  const coursesCacheRef = useRef('');

  const loadCourses = async (silent = false) => {
    if (!user) {
      setCourses([]);
      coursesCacheRef.current = '[]';
      setLoading(false);
      return;
    }
    try {
      if (!silent && !hasLoadedRef.current) {
        setLoading(true);
      }
      setError('');
      const data = await api.getCourses(user.id, user.role);
      const list = data || [];
      const serialized = JSON.stringify(list);
      if (serialized !== coursesCacheRef.current) {
        coursesCacheRef.current = serialized;
        setCourses(list);
      }
    } catch (err) {
      if (!silent) {
        setError(cleanErrorMessage(err, 'Unable to load courses at this time.'));
      }
    } finally {
      if (!hasLoadedRef.current) {
        setLoading(false);
      }
      hasLoadedRef.current = true;
    }
  };

  useEffect(() => {
    hasLoadedRef.current = false;
    loadCourses(false);

    const unsubscribe = subscribeToRealtime(() => {
      loadCourses(true);
    });

    const interval = setInterval(() => {
      loadCourses(true);
    }, 5000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [user?.id, user?.role]);

  const handleDeleteCourse = (courseOrId) => {
    const id = typeof courseOrId === 'object' && courseOrId !== null ? courseOrId.id : courseOrId;
    setCourseToDelete(id);
  };

  const handleConfirmDeleteCourse = async () => {
    if (!courseToDelete) return;
    const targetCourseId = courseToDelete;
    setDeletingCourse(true);
    try {
      await api.deleteCourse(targetCourseId, user);
      setCourses((prev) => prev.filter((c) => c.id !== targetCourseId));
      coursesCacheRef.current = '';
      setCourseToDelete(null);
      await loadCourses(true);
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to delete course'));
      setCourseToDelete(null);
    } finally {
      setDeletingCourse(false);
    }
  };

  // -------------------------------------------------------------
  // LOGGED OUT / GUEST VIEW
  // -------------------------------------------------------------
  if (authLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-500">Loading your classroom...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="welcome">
        <section className="welcome-hero">
          <div>
            <h1>Your classroom,<br />
              <em>in one place.
                <svg aria-hidden="true" viewBox="0 0 360 20">
                  <path d="M3 16Q140 -8 356 8Q361 10 353 13Q170 5 4 20Z" fill="#ffc44a" />
                </svg>
              </em>
            </h1>
            <p>Join your courses, keep up with assignments, and follow your progress in Magnenta Classroom.</p>
            <div className="welcome-actions">
              <button className="action-primary" onClick={() => onOpenAuth('login')}>
                Sign in <ArrowRight size={19} />
              </button>
              <button className="action-secondary" onClick={() => onOpenAuth('register')}>
                Create account
              </button>
            </div>
          </div>
          <img className="study-art" src="/classroom.svg" alt="" width="560" height="440" />
        </section>
        <section aria-label="Classroom features" className="features">
          <article>
            <BookOpen />
            <div><h2>Coursework</h2><p>Find class materials, announcements, and assignments together.</p></div>
          </article>
          <article>
            <KeyRound />
            <div><h2>Easy enrollment</h2><p>Use your class invite code to join a course.</p></div>
          </article>
          <article>
            <ChartNoAxesColumn />
            <div><h2>Grades &amp; feedback</h2><p>Review your scores and read feedback on your work.</p></div>
          </article>
        </section>
      </main>
    );
  }

  // -------------------------------------------------------------
  // AUTHENTICATED DASHBOARD VIEW
  // -------------------------------------------------------------
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Welcome Banner */}
      <div className="dashboard-banner rounded-3xl border border-indigo-100 p-6 sm:p-8 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6 relative overflow-hidden">
        <div className="max-w-2xl min-w-0 break-words space-y-2">
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-indigo-50 text-indigo-700 border border-indigo-100">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>{isAdmin ? 'Admin Dashboard' : 'Student Hub'}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Welcome back, {user?.full_name || 'Scholar'}!
          </h1>

          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            {isAdmin
              ? 'Manage courses, share assignments, and grade submissions.'
              : 'Check due dates, turn in work, and catch up with your classes.'}
          </p>
        </div>

        {/* Quick Action Button */}
        <div className="shrink-0 flex items-center space-x-3 w-full md:w-auto">
          {isAdmin ? (
            <button
              onClick={onOpenCreateCourse}
              className="w-full md:w-auto justify-center px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-md shadow-indigo-200 transition-all hover:shadow-lg flex items-center space-x-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create New Course</span>
            </button>
          ) : (
            <button
              onClick={onOpenJoinCourse}
              className="w-full md:w-auto justify-center px-5 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-2xl text-xs sm:text-sm font-bold shadow-md shadow-emerald-200 transition-all hover:shadow-lg flex items-center space-x-2 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Join Course</span>
            </button>
          )}
        </div>
      </div>

      {/* Courses Grid Header */}
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div className="flex items-center space-x-2">
          <BookOpen className="w-5 h-5 text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">
            {isAdmin ? 'Your Courses' : 'Enrolled Courses'}
          </h2>
          <span className="text-xs text-slate-500 font-semibold bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
            {courses.length} {courses.length === 1 ? 'course' : 'courses'}
          </span>
        </div>
      </div>

      {/* Courses Grid */}
      {loading ? (
        <div className="text-center py-20 text-xs text-slate-400">Loading courses...</div>
      ) : error ? (
        <div className="p-4 bg-red-50 text-red-700 text-xs rounded-2xl border border-red-200">
          {error}
        </div>
      ) : courses.length === 0 ? (
        <div className="text-center bg-white rounded-3xl border border-dashed border-slate-300 px-6 py-12 space-y-4">
          <div className="w-16 h-16 bg-indigo-50 text-indigo-600 rounded-3xl flex items-center justify-center mx-auto shadow-inner">
            <GraduationCap className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-800">
              {isAdmin ? 'Create your first course' : 'Join your first course'}
            </h3>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {isAdmin
                ? 'Create a new course to get started with your syllabus and invite codes.'
                : 'Enter the invite code you received to access your course.'}
            </p>
          </div>

          <div>
            {isAdmin ? (
              <button
                onClick={onOpenCreateCourse}
                className="inline-flex items-center space-x-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create course</span>
              </button>
            ) : (
              <button
                onClick={onOpenJoinCourse}
                className="inline-flex items-center space-x-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>Join Course</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {courses.map((course) => (
            <CourseCard
              key={course.id}
              course={course}
              onSelectCourse={onSelectCourse}
              onOpenInviteCodes={onOpenInviteCodes}
              onDeleteCourse={handleDeleteCourse}
            />
          ))}
        </div>
      )}

      {/* Confirmation Modal for Course Deletion */}
      <ConfirmModal
        isOpen={Boolean(courseToDelete)}
        title="Delete this course?"
        message="This action cannot be undone."
        confirmText="Delete course"
        cancelText="Cancel"
        loading={deletingCourse}
        onConfirm={handleConfirmDeleteCourse}
        onClose={() => !deletingCourse && setCourseToDelete(null)}
      />
    </div>
  );
};
