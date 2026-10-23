import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { cleanErrorMessage } from '../../lib/errorHandler';
import { subscribeToRealtime, REALTIME_EVENTS } from '../../lib/realtimeSync';
import { ConfirmModal } from '../ConfirmModal';
import {
  Users,
  UserPlus,
  KeyRound,
  Trash2,
  ShieldCheck
} from 'lucide-react';

export const PeopleTab = ({
  course,
  onOpenInviteCodes,
  onOpenAddStudent,
  onUpdateStudentCount,
}) => {
  const { user, isAdmin, allProfiles } = useAuth();
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [studentToRemove, setStudentToRemove] = useState(null);
  const [removing, setRemoving] = useState(false);

  const courseId = course?.id;

  // Resolve admin profile and bio accurately for both admin and enrolled students
  const adminProfile =
    (user?.role === 'admin' ? user : null) ||
    course?.created_by_profile ||
    allProfiles?.find((p) => p.role === 'admin' || p.id === course?.created_by);

  const adminName = adminProfile?.full_name || 'Ko Gyi';
  const adminEmail = adminProfile?.email || '';
  const adminBio = adminProfile?.bio || (user?.role === 'admin' ? user?.bio : '');

  const loadPeople = async () => {
    if (!courseId) return;
    try {
      if (students.length === 0) {
        setLoading(true);
      }
      const data = await api.getCourseStudents(courseId, user);
      const list = data || [];
      setStudents(list);
      if (
        onUpdateStudentCount &&
        typeof list.length === 'number' &&
        list.length !== course?.student_count
      ) {
        onUpdateStudentCount(list.length);
      }
    } catch {
      // handled
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (courseId) {
      loadPeople();
    }

    const unsubscribe = subscribeToRealtime((eventObj) => {
      if (eventObj?.type === REALTIME_EVENTS.PROFILE_UPDATED) {
        loadPeople();
      }
    });

    return () => unsubscribe();
  }, [courseId]);

  const handleRemoveStudent = (student) => {
    setStudentToRemove(student);
  };

  const handleConfirmRemoveStudent = async () => {
    if (!studentToRemove) return;
    setRemoving(true);
    try {
      await api.removeStudent(course.id, studentToRemove.id, user);
      setStudentToRemove(null);
      await loadPeople();
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to remove student'));
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Admin Section */}
      <div className="space-y-3">
        <div className="border-b-2 border-indigo-600 pb-2 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-5 h-5 text-indigo-600" />
            <h3 className="text-base font-bold text-slate-900">Admin</h3>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start space-x-3.5 flex-1 min-w-0">
              <img
                src={
                  adminProfile?.avatar_url ||
                  `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(adminName)}`
                }
                alt="Admin"
                className="w-11 h-11 rounded-full object-cover shadow-xs border-2 border-indigo-200 shrink-0 mt-0.5"
              />
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center space-x-2">
                  <h4 className="text-sm font-bold text-slate-900 truncate">
                    {adminName}
                  </h4>
                </div>
                <span className="text-[11px] text-slate-400 block truncate">
                  {adminEmail}
                </span>

                {/* Admin Bio: Viewable by admin as well as enrolled students */}
                {adminBio ? (
                  <div className="mt-2.5 pt-2 border-t border-slate-100">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-0.5">
                      Bio
                    </span>
                    <p className="text-xs text-slate-700 leading-relaxed font-normal bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                      {adminBio}
                    </p>
                  </div>
                ) : null}
              </div>
            </div>

            <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-purple-100 text-purple-800 border border-purple-200 shrink-0">
              Admin
            </span>
          </div>
        </div>
      </div>

      {/* Classmates / Students Section */}
      <div className="space-y-3">
        <div className="border-b-2 border-indigo-600 pb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Users className="w-5 h-5 text-indigo-600" />
            <h3 className="text-base font-bold text-slate-900">
              Students ({students.length})
            </h3>
          </div>

          {/* Admin Controls */}
          {isAdmin && (
            <div className="flex items-center flex-wrap gap-2">
              <button
                onClick={onOpenAddStudent}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                title="Directly add student by email"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Student</span>
              </button>
              <button
                onClick={() => onOpenInviteCodes(course)}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                title="Manage invite codes"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Invite Codes</span>
              </button>
            </div>
          )}
        </div>

        {loading && students.length === 0 ? (
          <div className="text-center py-8 text-xs text-slate-400">Loading student roster...</div>
        ) : students.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 p-6">
            <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">No students enrolled yet</p>
            <p className="text-xs text-slate-400 mt-1">
              {isAdmin
                ? 'Generate an invite code above to invite your students.'
                : 'You are the first student in this class!'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 bg-white rounded-2xl border border-slate-200 p-2 shadow-xs">
            {students.map((student) => (
              <div
                key={student.id}
                className="p-3.5 flex items-center justify-between hover:bg-slate-50/70 transition-colors rounded-xl"
              >
                <div className="flex items-center space-x-3.5 min-w-0 flex-1 mr-2">
                  <img
                    src={
                      student.avatar_url ||
                      `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(
                        student.full_name
                      )}`
                    }
                    alt="Student"
                    className="w-9 h-9 rounded-full object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-bold text-slate-900 truncate">{student.full_name || 'Student'}</h4>
                    <div className="flex items-center flex-wrap gap-x-2 text-[11px] text-slate-400 mt-0.5">
                      {isAdmin && student.email && (
                        <span className="truncate max-w-[200px] sm:max-w-none">{student.email}</span>
                      )}
                      {student.enrolled_at && (
                        <span>{isAdmin && student.email ? '• ' : ''}Enrolled {new Date(student.enrolled_at).toLocaleDateString()}</span>
                      )}
                    </div>
                  </div>
                </div>

                {isAdmin && (
                  <button
                    onClick={() => handleRemoveStudent(student)}
                    className="p-1.5 text-slate-300 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                    title="Remove from course"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(studentToRemove)}
        title="Are u sure u want to remove this student?"
        message={studentToRemove ? `"${studentToRemove.full_name}" (${studentToRemove.email}) will be removed from this course.` : ''}
        confirmText="yes"
        cancelText="No"
        loading={removing}
        onConfirm={handleConfirmRemoveStudent}
        onClose={() => !removing && setStudentToRemove(null)}
      />
    </div>
  );
};
