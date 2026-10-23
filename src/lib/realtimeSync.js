// ==============================================================================
// REALTIME SYNCHRONIZATION ENGINE FOR MAGNENTA CLASSROOM
// Supports multi-tab, multi-browser, and multi-user synchronization for:
// 1. Admin uploads/updates assignments (real-time notification & auto-refresh)
// 2. Student submits/unsubmits assignments (real-time notification & auto-refresh for admin)
// 3. Admin grades submissions (real-time notification & auto-refresh for student)
// ==============================================================================

import { supabase, isSupabaseConfigured } from './supabase';

// Event Types
export const REALTIME_EVENTS = {
  PROFILE_UPDATED: 'PROFILE_UPDATED',
  ANNOUNCEMENT_CREATED: 'ANNOUNCEMENT_CREATED',
  ANNOUNCEMENT_UPDATED: 'ANNOUNCEMENT_UPDATED',
  ANNOUNCEMENT_DELETED: 'ANNOUNCEMENT_DELETED',
  ASSIGNMENT_CREATED: 'ASSIGNMENT_CREATED',
  ASSIGNMENT_UPDATED: 'ASSIGNMENT_UPDATED',
  ASSIGNMENT_DELETED: 'ASSIGNMENT_DELETED',
  ASSIGNMENT_SUBMITTED: 'ASSIGNMENT_SUBMITTED',
  ASSIGNMENT_UNSUBMITTED: 'ASSIGNMENT_UNSUBMITTED',
  ASSIGNMENT_GRADED: 'ASSIGNMENT_GRADED',
  MATERIAL_CREATED: 'MATERIAL_CREATED',
  MATERIAL_UPDATED: 'MATERIAL_UPDATED',
  COURSE_DELETED: 'COURSE_DELETED',
};

// Registered listeners
const listeners = new Set();
const toastListeners = new Set();

// Browser BroadcastChannel for instant same-browser cross-tab messaging
let broadcastChannel = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    broadcastChannel = new BroadcastChannel('magnenta_classroom_realtime');
    broadcastChannel.onmessage = (event) => {
      if (event?.data?.type) {
        dispatchToListeners(event.data);
      }
    };
  }
} catch {
  // handled
}

// Supabase Realtime Channel for cross-device & cross-browser WebSocket syncing
let supabaseChannel = null;

const initSupabaseRealtime = () => {
  if (!isSupabaseConfigured || !supabase || supabaseChannel) return;

  try {
    supabaseChannel = supabase.channel('magnenta_classroom_realtime', {
      config: {
        broadcast: { self: false },
      },
    });

    // 1. Listen to broadcast events
    supabaseChannel.on('broadcast', { event: 'classroom_event' }, ({ payload }) => {
      if (payload?.type) {
        dispatchToListeners(payload);
      }
    });

    // 2. Listen to postgres table changes on announcements
    supabaseChannel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'announcements' },
      (payload) => {
        const eventType =
          payload.eventType === 'INSERT'
            ? REALTIME_EVENTS.ANNOUNCEMENT_CREATED
            : payload.eventType === 'DELETE'
            ? REALTIME_EVENTS.ANNOUNCEMENT_DELETED
            : REALTIME_EVENTS.ANNOUNCEMENT_UPDATED;

        dispatchToListeners({
          type: eventType,
          payload: {
            courseId: payload.new?.course_id || payload.old?.course_id,
            announcementId: payload.new?.id || payload.old?.id,
            record: payload.new,
            authorId: payload.new?.author_id || payload.old?.author_id,
            title: payload.new?.title || null,
          },
        });
      }
    );

    // 3. Listen to postgres table changes on assignments
    supabaseChannel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'assignments' },
      (payload) => {
        const eventType =
          payload.eventType === 'INSERT'
            ? REALTIME_EVENTS.ASSIGNMENT_CREATED
            : payload.eventType === 'DELETE'
            ? REALTIME_EVENTS.ASSIGNMENT_DELETED
            : REALTIME_EVENTS.ASSIGNMENT_UPDATED;

        dispatchToListeners({
          type: eventType,
          payload: {
            courseId: payload.new?.course_id || payload.old?.course_id,
            assignmentId: payload.new?.id || payload.old?.id,
            record: payload.new,
          },
        });
      }
    );

    // 4. Listen to postgres table changes on submissions
    supabaseChannel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'submissions' },
      (payload) => {
        const isGraded = payload.new?.status === 'graded';
        const isUnsubmitted = payload.new?.status === 'unsubmitted';
        const eventType = isGraded
          ? REALTIME_EVENTS.ASSIGNMENT_GRADED
          : isUnsubmitted
          ? REALTIME_EVENTS.ASSIGNMENT_UNSUBMITTED
          : REALTIME_EVENTS.ASSIGNMENT_SUBMITTED;

        dispatchToListeners({
          type: eventType,
          payload: {
            submissionId: payload.new?.id || payload.old?.id,
            assignmentId: payload.new?.assignment_id || payload.old?.assignment_id,
            studentId: payload.new?.student_id || payload.old?.student_id,
            record: payload.new,
          },
        });
      }
    );

    supabaseChannel.subscribe();
  } catch {
    // handled
  }
};

// Initialize Supabase realtime if active
if (typeof window !== 'undefined') {
  initSupabaseRealtime();
}

/**
 * Dispatch event to all registered listeners in current client window
 */
const dispatchToListeners = (eventObj) => {
  listeners.forEach((callback) => {
    try {
      callback(eventObj);
    } catch {
      // handled
    }
  });

  toastListeners.forEach((callback) => {
    try {
      callback(eventObj);
    } catch {
      // handled
    }
  });
};

/**
 * Broadcast a real-time event across active channels
 * (Supabase WebSockets & browser BroadcastChannel)
 */
export const emitRealtimeEvent = (type, payload = {}) => {
  const eventObj = {
    type,
    payload,
    timestamp: Date.now(),
    id: `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
  };

  // 1. Dispatch locally in current window
  dispatchToListeners(eventObj);

  // Public channels carry invalidation IDs only. Fetch content through row policies.
  const { courseId, assignmentId, announcementId, submissionId, materialId, profileId, studentId, authorId } = payload;
  const signal = { ...eventObj, payload: {
    courseId, assignmentId, announcementId, submissionId, materialId, profileId, studentId, authorId
  } };

  // 2. Dispatch via browser BroadcastChannel (same browser cross-tab)
  if (broadcastChannel) {
    try {
      broadcastChannel.postMessage(signal);
    } catch {
      // handled
    }
  }

  // 3. Dispatch via Supabase Realtime Broadcast (cross-browser and remote devices)
  if (supabaseChannel) {
    try {
      supabaseChannel.send({
        type: 'broadcast',
        event: 'classroom_event',
        payload: signal,
      });
    } catch {
      // handled
    }
  }
};

/**
 * Subscribe to real-time events
 * @param {Function} callback (eventObj) => void
 * @returns {Function} unsubscribe function
 */
export const subscribeToRealtime = (callback) => {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
};

/**
 * Subscribe to toast notification events
 * @param {Function} callback (eventObj) => void
 * @returns {Function} unsubscribe function
 */
export const subscribeToToastNotifications = (callback) => {
  toastListeners.add(callback);
  return () => {
    toastListeners.delete(callback);
  };
};
