import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { cleanErrorMessage } from '../lib/errorHandler';
import { subscribeToRealtime, REALTIME_EVENTS } from '../lib/realtimeSync';
import { StreamTab } from '../components/tabs/StreamTab';
import { ClassworkTab } from '../components/tabs/ClassworkTab';
import { PeopleTab } from '../components/tabs/PeopleTab';
import { GradesTab } from '../components/tabs/GradesTab';
import { AssignmentDetailPage } from './AssignmentDetailPage';
import { InviteCodeManagerModal } from '../components/InviteCodeManagerModal';
import { AddStudentModal } from '../components/AddStudentModal';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  ArrowLeft,
  KeyRound,
  UserPlus,
  MessageSquare,
  ClipboardList,
  Users,
  Award,
  Trash2
} from 'lucide-react';

export const CourseDetailPage = ({ course, onBack, onDeleteCourse }) => {
  const { user, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('stream'); // 'stream' | 'classwork' | 'people' | 'grades'
  const [currentCourse, setCurrentCourse] = useState(course);

  // Assignment selection & route state
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [showInviteCodes, setShowInviteCodes] = useState(false);
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingCourse, setDeletingCourse] = useState(false);
  const [classworkRefreshKey, setClassworkRefreshKey] = useState(0);

  useEffect(() => {
    if (course && course.id !== currentCourse?.id) {
      setCurrentCourse(course);
    }
  }, [course?.id, currentCourse?.id]);

  useEffect(() => {
    const unsubscribe = subscribeToRealtime(async (eventObj) => {
      if (eventObj?.type === REALTIME_EVENTS.PROFILE_UPDATED && currentCourse?.id) {
        try {
          const freshCourse = await api.getCourseById(currentCourse.id);
          if (freshCourse) {
            setCurrentCourse(freshCourse);
          }
        } catch {
          // handled
        }
      }
    });
    return () => unsubscribe();
  }, [currentCourse?.id]);

  const handleUpdateStudentCount = (count) => {
    if (typeof count !== 'number') return;
    setCurrentCourse((prev) => {
      if (!prev || prev.student_count === count) return prev;
      return { ...prev, student_count: count };
    });
  };

  // Synchronize with URL hash for persistent route: #/course/:courseId/assignment/:assignmentId
  useEffect(() => {
    let active = true;
    const handleHashSync = async () => {
      const hash = window.location.hash || '';
      const match = hash.match(/#\/course\/([^/]+)\/assignment\/([^/]+)/);
      if (match && match[1] === currentCourse.id) {
        const asgId = match[2];
        if (!selectedAssignment || selectedAssignment.id !== asgId) {
          const asg = await api.getAssignmentById(asgId);
          if (!active || window.location.hash !== hash) return;
          if (asg && asg.course_id === currentCourse.id) {
            setSelectedAssignment(asg);
          } else {
            window.location.hash = `#/course/${currentCourse.id}`;
            setSelectedAssignment(null);
          }
        }
      } else if (hash.includes(`/course/${currentCourse.id}`) && !hash.includes('/assignment/')) {
        if (selectedAssignment) {
          setSelectedAssignment(null);
        }
      }
    };

    handleHashSync();
    window.addEventListener('hashchange', handleHashSync);
    return () => {
      active = false;
      window.removeEventListener('hashchange', handleHashSync);
    };
  }, [currentCourse.id, selectedAssignment]);

  const handleOpenAssignment = (asg) => {
    if (!asg) return;
    setSelectedAssignment(asg);
    window.location.hash = `#/course/${course.id}/assignment/${asg.id}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackFromAssignment = () => {
    setSelectedAssignment(null);
    window.location.hash = `#/course/${course.id}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmDelete = async () => {
    setDeletingCourse(true);
    try {
      if (onDeleteCourse) {
        await onDeleteCourse(course.id);
      } else {
        await api.deleteCourse(course.id, user);
        onBack();
      }
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to delete course'));
    } finally {
      setDeletingCourse(false);
      setIsDeleteModalOpen(false);
    }
  };

  if (!currentCourse) {
    return (
      <div className="max-w-4xl mx-auto py-16 px-4 text-center space-y-4">
        <h3 className="text-base font-bold text-slate-800">Course not found</h3>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  // If an assignment is selected, show the full corresponding AssignmentDetailPage route!
  if (selectedAssignment) {
    return (
      <AssignmentDetailPage
        key={selectedAssignment.id}
        course={currentCourse}
        assignment={selectedAssignment}
        onBack={handleBackFromAssignment}
        onUpdate={() => setClassworkRefreshKey((prev) => prev + 1)}
      />
    );
  }

  const tabs = [
    { id: 'stream', label: 'Stream', icon: MessageSquare },
    { id: 'classwork', label: 'Classwork', icon: ClipboardList },
    { id: 'people', label: 'People', icon: Users },
    ...(isAdmin ? [{ id: 'grades', label: 'Grades', icon: Award }] : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50/60 pb-16">
      {/* Course Subheader Navigation Bar */}
      <div className="bg-white border-b border-slate-200 sticky top-16 z-30 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-1 py-1.5 lg:py-0">
            {/* Top / Left: Back button & Course Name & Mobile Admin Actions */}
            <div className="flex items-center justify-between gap-2 py-1 min-w-0">
              <div className="flex items-center space-x-2 sm:space-x-3 min-w-0 flex-1">
                <button
                  onClick={onBack}
                  className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  title="Back to all courses"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0 flex-1 truncate">
                  <div className="flex items-center space-x-2 truncate">
                    <h2 className="text-sm font-bold text-slate-900 truncate">
                      {currentCourse.title}
                    </h2>
                    <span
                      className="inline-flex items-center space-x-1 text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg border border-slate-200/80 shrink-0"
                      title="Total enrolled students"
                    >
                      <Users className="w-3 h-3 text-indigo-600" />
                      <span>{currentCourse.student_count ?? 0}</span>
                    </span>
                  </div>
                  {currentCourse.section && (
                    <p className="text-[11px] text-slate-400 truncate -mt-0.5">{currentCourse.section}</p>
                  )}
                </div>
              </div>

              {/* Mobile Admin Controls */}
              {isAdmin && (
                <div className="flex lg:hidden items-center space-x-1 shrink-0">
                  <button
                    onClick={() => setShowAddStudent(true)}
                    className="p-1.5 sm:px-2.5 sm:py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center space-x-1"
                    title="Enroll Student"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Enroll</span>
                  </button>
                  <button
                    onClick={() => setShowInviteCodes(true)}
                    className="p-1.5 sm:px-2.5 sm:py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-2xs flex items-center space-x-1"
                    title="Invite Codes"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Codes</span>
                  </button>
                  <button
                    onClick={() => setIsDeleteModalOpen(true)}
                    className="p-1.5 sm:px-2.5 sm:py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-2xs flex items-center space-x-1"
                    title="Permanently delete course"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Delete</span>
                  </button>
                </div>
              )}
            </div>

            {/* Center: Tabs */}
            <div className="flex space-x-1 sm:space-x-4 overflow-x-auto no-scrollbar border-t lg:border-t-0 border-slate-100 pt-1 lg:pt-0">
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center space-x-1.5 py-2.5 lg:py-3.5 px-3 sm:px-4 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-indigo-600 text-indigo-600'
                        : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Desktop: Admin Invite Shortcut */}
            {isAdmin && (
              <div className="hidden lg:flex items-center space-x-2 py-2 shrink-0">
                <button
                  onClick={() => setShowAddStudent(true)}
                  className="flex items-center space-x-1 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Enroll</span>
                </button>
                <button
                  onClick={() => setShowInviteCodes(true)}
                  className="flex items-center space-x-1 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Invite Codes</span>
                </button>
                <button
                  onClick={() => setIsDeleteModalOpen(true)}
                  className="flex items-center space-x-1 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-2xs"
                  title="Permanently delete course"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Course</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Tab Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'stream' && (
          <StreamTab
            key={classworkRefreshKey}
            course={currentCourse}
            onOpenInviteCodes={() => setShowInviteCodes(true)}
            onOpenAssignment={handleOpenAssignment}
          />
        )}

        {activeTab === 'classwork' && (
          <ClassworkTab
            key={classworkRefreshKey}
            course={currentCourse}
            onOpenAssignment={handleOpenAssignment}
          />
        )}

        {activeTab === 'people' && (
          <PeopleTab
            course={currentCourse}
            onOpenInviteCodes={() => setShowInviteCodes(true)}
            onOpenAddStudent={() => setShowAddStudent(true)}
            onUpdateStudentCount={handleUpdateStudentCount}
          />
        )}

        {activeTab === 'grades' && isAdmin && (
          <GradesTab
            course={currentCourse}
            onOpenAssignment={handleOpenAssignment}
          />
        )}
      </main>

      {/* Modals */}
      <InviteCodeManagerModal
        isOpen={showInviteCodes}
        onClose={() => setShowInviteCodes(false)}
        course={currentCourse}
      />

      <AddStudentModal
        isOpen={showAddStudent}
        onClose={() => setShowAddStudent(false)}
        course={currentCourse}
      />

      {/* Confirmation Modal for Course Deletion */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        title="Delete this course?"
        message="This action cannot be undone."
        confirmText="Delete course"
        cancelText="Cancel"
        loading={deletingCourse}
        onConfirm={handleConfirmDelete}
        onClose={() => !deletingCourse && setIsDeleteModalOpen(false)}
      />
    </div>
  );
};
