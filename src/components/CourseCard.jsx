import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  MoreVertical,
  KeyRound,
  Users,
  Trash2,
  ExternalLink,
  Check,
} from 'lucide-react';

export const CourseCard = ({
  course,
  onSelectCourse,
  onOpenInviteCodes,
  onDeleteCourse,
}) => {
  const { isAdmin } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Close the quick menu when clicking anywhere outside of it
  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  }, [menuOpen]);

  const handleDeleteClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onDeleteCourse) {
      onDeleteCourse(course.id);
    }
    // Close menu after event completes so no click bleed-through can occur
    setTimeout(() => {
      setMenuOpen(false);
    }, 150);
  };

  const handleInviteCodesClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (onOpenInviteCodes) {
      onOpenInviteCodes(course);
    }
    setTimeout(() => {
      setMenuOpen(false);
    }, 150);
  };

  return (
    <div className="group bg-white rounded-2xl border border-slate-200/80 hover:border-slate-300 shadow-xs hover:shadow-md transition-shadow duration-200 flex flex-col relative">
      {/* Banner Header */}
      <div
        className={`h-36 p-5 bg-gradient-to-r ${course.banner_gradient || 'from-indigo-600 via-indigo-700 to-purple-800'} text-white flex flex-col justify-between relative rounded-t-2xl`}
      >
        {/* Subtle decorative glow */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full blur-xl pointer-events-none group-hover:scale-125 transition-transform duration-500" />

        <div className="flex items-start justify-between z-10">
          {/* Clickable Title Area to enter course */}
          <div
            onClick={() => onSelectCourse && onSelectCourse(course)}
            className="pr-2 cursor-pointer flex-1 min-w-0"
            title="Enter course"
          >
            <h3 className="font-bold text-lg text-white group-hover:underline line-clamp-1 drop-shadow-xs">
              {course.title}
            </h3>
            {course.section && (
              <p className="text-xs text-white/80 font-medium mt-0.5 line-clamp-1">
                {course.section}
              </p>
            )}
          </div>

          {/* Quick Menu - isolated from any card navigation */}
          {isAdmin && (
            <div
              ref={menuRef}
              className="relative shrink-0 ml-2 z-30"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setMenuOpen((prev) => !prev);
                }}
                className="p-1 rounded-lg hover:bg-white/20 text-white transition-colors cursor-pointer"
                title="More options"
                aria-label="Course options"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              {menuOpen && (
                <div
                  className="absolute right-0 mt-1 w-48 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 text-slate-700 animate-in fade-in"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={handleInviteCodesClick}
                    className="w-full flex items-center space-x-2 px-3 py-2 text-xs hover:bg-slate-100 font-medium text-slate-800 cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 text-purple-600" />
                    <span>Invite Codes</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDeleteClick}
                    className="w-full flex items-center space-x-2 px-3 py-2 text-xs hover:bg-red-50 text-red-600 font-medium cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete Course</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Admin info / Room */}
        <div className="flex items-end justify-between z-10 mt-auto select-none pointer-events-none">
          <div className="text-xs text-white/90">
            {course.subject && <span className="font-medium">{course.subject}</span>}
            {course.room && <span className="text-white/70 block text-[11px]">{course.room}</span>}
          </div>

          <img
            src={
              course.created_by_profile?.avatar_url ||
              `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(
                course.created_by_profile?.full_name || 'Admin'
              )}`
            }
            alt="Admin"
            className="w-10 h-10 rounded-full border-2 border-white/90 object-cover shadow-md shrink-0 pointer-events-auto"
            title={`${course.created_by_profile?.full_name || 'Admin'}${course.created_by_profile?.bio ? ` • ${course.created_by_profile.bio}` : ''}`}
          />
        </div>
      </div>

      {/* Course Body / Quick Actions */}
      <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
          {course.description || 'No description provided for this course.'}
        </p>

        {/* Bottom Bar */}
        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          {isAdmin ? (
            <div className="flex items-center flex-wrap gap-1.5">
              <span
                className="inline-flex items-center space-x-1 text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg border border-slate-200/60"
                title="Number of enrolled students"
              >
                <Users className="w-3.5 h-3.5 text-indigo-600" />
                <span>{course.student_count ?? 0} {course.student_count === 1 ? 'student' : 'students'}</span>
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onOpenInviteCodes) {
                    onOpenInviteCodes(course);
                  }
                }}
                className="inline-flex items-center space-x-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 px-2 py-0.5 sm:py-1 rounded-lg transition-all cursor-pointer"
                title="Manage Invite Codes"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Codes</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center flex-wrap gap-1.5">
              <span
                className="inline-flex items-center space-x-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg"
                title="Enrolled in this course"
              >
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Enrolled</span>
              </span>
              <span
                className="inline-flex items-center space-x-1 text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg border border-slate-200/60"
                title="Number of enrolled students"
              >
                <Users className="w-3.5 h-3.5 text-indigo-600" />
                <span>{course.student_count ?? 0}</span>
              </span>
            </div>
          )}

          <div
            role="button"
            tabIndex={0}
            onClick={() => onSelectCourse && onSelectCourse(course)}
            className="text-xs font-bold text-slate-700 group-hover:text-indigo-600 flex items-center space-x-1 transition-colors ml-auto cursor-pointer"
            title="Enter course"
          >
            <span>Enter Class</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>
    </div>
  );
};
