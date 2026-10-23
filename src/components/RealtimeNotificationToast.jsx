import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { subscribeToToastNotifications, REALTIME_EVENTS } from '../lib/realtimeSync';
import {
  ClipboardList,
  CheckCircle2,
  Award,
  Bell,
  X,
  ExternalLink,
  Megaphone,
} from 'lucide-react';

export const RealtimeNotificationToast = () => {
  const { user, isAdmin } = useAuth();
  const [toasts, setToasts] = useState([]);
  const seenEventsRef = useRef(new Map());

  useEffect(() => {
    const unsubscribe = subscribeToToastNotifications((eventObj) => {
      const { type, payload } = eventObj || {};
      if (!type || !payload) return;

      const now = Date.now();

      // Clean up old entries from seenEventsRef periodically
      if (seenEventsRef.current.size > 50) {
        for (const [key, timestamp] of seenEventsRef.current.entries()) {
          if (now - timestamp > 30000) {
            seenEventsRef.current.delete(key);
          }
        }
      }

      let toastItem = null;
      let dedupKey = null;

      // 0. Announcement created -> Notify admin (once) and students (once, no duplicate)
      if (type === REALTIME_EVENTS.ANNOUNCEMENT_CREATED) {
        const announcementId =
          payload.announcementId ||
          payload.announcement?.id ||
          payload.record?.id;
        const authorId =
          payload.authorId ||
          payload.announcement?.author_id ||
          payload.record?.author_id;
        const authorName =
          payload.authorName ||
          payload.announcement?.author?.full_name ||
          'Admin';
        const titleText = payload.title || payload.announcement?.title;

        dedupKey = announcementId
          ? `announcement_${announcementId}`
          : `announcement_${payload.courseId || ''}_${(payload.content || '').substring(0, 30)}`;

        const lastSeen = seenEventsRef.current.get(dedupKey);
        if (lastSeen && now - lastSeen < 15000) {
          return; // Strictly ignore duplicate announcement notifications
        }
        seenEventsRef.current.set(dedupKey, now);

        const isAuthor = Boolean(user?.id && authorId && user.id === authorId);

        if (isAuthor) {
          // Admin who posted announcement receives a single confirmation toast
          toastItem = {
            id: dedupKey,
            icon: Megaphone,
            iconBg: 'bg-indigo-100 text-indigo-700',
            badge: 'Class Stream',
            title: titleText || 'Announcement Posted',
            message: titleText
              ? `"${titleText}" has been published to the stream.`
              : 'Your announcement has been published to the stream.',
            actionUrl: payload.courseId ? `#/course/${payload.courseId}` : null,
            actionLabel: 'View in Stream',
          };
        } else {
          // Others (e.g. students) receive the notification
          toastItem = {
            id: dedupKey,
            icon: Megaphone,
            iconBg: 'bg-indigo-100 text-indigo-700',
            badge: 'Class Stream',
            title: titleText || 'New Announcement Posted',
            message: `${authorName} published an announcement to the stream.`,
            actionUrl: payload.courseId ? `#/course/${payload.courseId}` : null,
            actionLabel: 'View in Stream',
          };
        }
      }

      // 1. Admin uploaded/created an assignment -> Notify Students!
      else if (type === REALTIME_EVENTS.ASSIGNMENT_CREATED) {
        if (!isAdmin) {
          const assignmentId = payload.assignmentId || payload.record?.id;
          dedupKey = assignmentId
            ? `assignment_${assignmentId}`
            : `assignment_${payload.courseId}_${payload.title || ''}`;

          const lastSeen = seenEventsRef.current.get(dedupKey);
          if (lastSeen && now - lastSeen < 15000) return;
          seenEventsRef.current.set(dedupKey, now);

          toastItem = {
            id: dedupKey,
            icon: ClipboardList,
            iconBg: 'bg-indigo-100 text-indigo-700',
            badge: 'New Assignment',
            title: payload.title || 'New Assignment Posted',
            message: 'Admin has just uploaded a new assignment to your course.',
            actionUrl: payload.courseId ? `#/course/${payload.courseId}` : null,
            actionLabel: 'View in Classwork',
          };
        }
      }

      // 2. Student submitted assignment -> Notify Admin!
      else if (type === REALTIME_EVENTS.ASSIGNMENT_SUBMITTED) {
        if (isAdmin) {
          const submissionId = payload.submissionId || payload.record?.id;
          dedupKey = submissionId
            ? `submission_${submissionId}`
            : `submission_${payload.assignmentId}_${payload.studentId}`;

          const lastSeen = seenEventsRef.current.get(dedupKey);
          if (lastSeen && now - lastSeen < 15000) return;
          seenEventsRef.current.set(dedupKey, now);

          toastItem = {
            id: dedupKey,
            icon: CheckCircle2,
            iconBg: 'bg-emerald-100 text-emerald-700',
            badge: 'Assignment Submitted',
            title: payload.assignmentTitle
              ? `Submission: ${payload.assignmentTitle}`
              : 'New Student Submission',
            message: `${payload.studentName || 'A student'} turned in coursework.`,
            actionUrl:
              payload.courseId && payload.assignmentId
                ? `#/course/${payload.courseId}/assignment/${payload.assignmentId}`
                : null,
            actionLabel: 'Review Submission',
          };
        }
      }

      // 3. Admin graded assignment -> Notify Student!
      else if (type === REALTIME_EVENTS.ASSIGNMENT_GRADED) {
        if (!isAdmin && user?.id && user.id === (payload.studentId || payload.record?.student_id)) {
          const submissionId = payload.submissionId || payload.record?.id;
          dedupKey = submissionId
            ? `grade_${submissionId}`
            : `grade_${payload.assignmentId}_${payload.studentId}`;

          const lastSeen = seenEventsRef.current.get(dedupKey);
          if (lastSeen && now - lastSeen < 15000) return;
          seenEventsRef.current.set(dedupKey, now);

          const scoreText =
            payload.grade !== undefined && payload.grade !== null
              ? `${payload.grade}${payload.maxPoints ? `/${payload.maxPoints}` : ''} pts`
              : 'Graded';

          toastItem = {
            id: dedupKey,
            icon: Award,
            iconBg: 'bg-purple-100 text-purple-700',
            badge: 'Grade Released',
            title: 'Your Assignment is Graded!',
            message: payload.assignmentTitle
              ? `Score: ${scoreText} for "${payload.assignmentTitle}"`
              : `Your grade (${scoreText}) has been posted.`,
            actionUrl:
              payload.courseId && payload.assignmentId
                ? `#/course/${payload.courseId}/assignment/${payload.assignmentId}`
                : null,
            actionLabel: 'View Grade',
          };
        }
      }

      if (toastItem) {
        setToasts((prev) => {
          if (prev.some((t) => t.id === toastItem.id)) {
            return prev;
          }
          return [toastItem, ...prev.slice(0, 4)];
        });

        // Auto dismiss after 7 seconds
        setTimeout(() => {
          setToasts((current) => current.filter((t) => t.id !== toastItem.id));
        }, 7000);
      }
    });

    return () => unsubscribe();
  }, [isAdmin, user?.id]);

  const removeToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const handleAction = (toast) => {
    if (toast.actionUrl) {
      window.location.hash = toast.actionUrl;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    removeToast(toast.id);
  };

  if (toasts.length === 0) return null;

  return (
    <aside
      aria-label="Real-time notifications"
      className="fixed top-20 right-4 z-50 flex flex-col space-y-3 max-w-sm w-full pointer-events-none"
    >
      {toasts.map((toast) => {
        const Icon = toast.icon || Bell;
        return (
          <div
            key={toast.id}
            role="status"
            className="pointer-events-auto bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-xl rounded-2xl p-4 transition-all duration-300 animate-in slide-in-from-top-3 flex items-start space-x-3.5"
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${toast.iconBg}`}
            >
              <Icon className="w-5 h-5" />
            </div>

            <div className="flex-1 min-w-0 pr-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                  {toast.badge}
                </span>
                <span className="text-[10px] text-slate-400">Just now</span>
              </div>

              <h4 className="text-xs font-bold text-slate-900 mt-1 truncate">
                {toast.title}
              </h4>

              <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                {toast.message}
              </p>

              {toast.actionUrl && (
                <button
                  type="button"
                  onClick={() => handleAction(toast)}
                  className="mt-2.5 inline-flex items-center space-x-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
                >
                  <span>{toast.actionLabel}</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition-colors cursor-pointer shrink-0"
              title="Close notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </aside>
  );
};
