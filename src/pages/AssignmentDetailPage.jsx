import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { cleanErrorMessage } from '../lib/errorHandler';
import { subscribeToRealtime, REALTIME_EVENTS } from '../lib/realtimeSync';
import { MediaAttachmentList } from '../components/MediaAttachmentList';
import { ConfirmModal } from '../components/ConfirmModal';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  ClipboardList,
  Calendar,
  Award,
  CheckCircle2,
  Send,
  RotateCcw,
  Sparkles,
  Upload,
  Paperclip,
  ChevronRight,
  Edit3,
  Save,
  X,
  AlertCircle
} from 'lucide-react';

export const AssignmentDetailPage = ({
  course,
  assignment,
  assignmentId,
  onBack,
  onUpdate
}) => {
  const { user, isAdmin, isStudent } = useAuth();
  const [activeAssignment, setActiveAssignment] = useState(assignment);
  const [loadingAssignment, setLoadingAssignment] = useState(!assignment && Boolean(assignmentId));
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');

  // Edit Assignment Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editInstructions, setEditInstructions] = useState('');
  const [editTopic, setEditTopic] = useState('General');
  const [editPoints, setEditPoints] = useState(100);
  const [editDueDate, setEditDueDate] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  const handleOpenEdit = () => {
    if (!activeAssignment) return;
    setEditTitle(activeAssignment.title || '');
    setEditInstructions(activeAssignment.instructions || '');
    setEditTopic(activeAssignment.topic || 'General');
    setEditPoints(activeAssignment.points || 100);
    setEditDueDate(activeAssignment.due_date ? activeAssignment.due_date.split('T')[0] : '');
    setEditError('');
    setIsEditModalOpen(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editTitle.trim()) {
      setEditError('Title is required.');
      return;
    }
    setSavingEdit(true);
    setEditError('');
    try {
      const updated = await api.updateAssignment(
        activeAssignment.id,
        {
          title: editTitle.trim(),
          instructions: editInstructions.trim(),
          topic: editTopic.trim() || 'General',
          points: Number(editPoints) || 100,
          due_date: editDueDate || null,
        },
        user
      );
      if (updated) {
        setActiveAssignment(updated);
      }
      setIsEditModalOpen(false);
      if (onUpdate) onUpdate();
    } catch (err) {
      setEditError(cleanErrorMessage(err, 'Failed to update assignment.'));
    } finally {
      setSavingEdit(false);
    }
  };

  // Submissions state
  const [submission, setSubmission] = useState(null);
  const [allSubmissions, setAllSubmissions] = useState([]);
  const [enrolledStudents, setEnrolledStudents] = useState([]);
  const [loadingData, setLoadingData] = useState(true);

  // Student Turn In Form
  const [submissionText, setSubmissionText] = useState('');
  const [submissionLink, setSubmissionLink] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmUnsubmitOpen, setConfirmUnsubmitOpen] = useState(false);
  const [unsubmitting, setUnsubmitting] = useState(false);

  // Admin Grading Form
  const [selectedStudentSubmission, setSelectedStudentSubmission] = useState(null);
  const [gradeInput, setGradeInput] = useState('');
  const [feedbackInput, setFeedbackInput] = useState('');
  const [gradingLoading, setGradingLoading] = useState(false);

  // Load assignment if only ID was provided or on refresh
  useEffect(() => {
    const fetchAssignment = async () => {
      const id = assignment?.id || assignmentId;
      if (!id) return;
      try {
        setLoadingAssignment(true);
        const data = await api.getAssignmentById(id);
        if (data) {
          setActiveAssignment(data);
        }
      } catch {
        // handled
      } finally {
        setLoadingAssignment(false);
      }
    };

    if (!assignment && assignmentId) {
      fetchAssignment();
    } else if (assignment) {
      setActiveAssignment(assignment);
    }
  }, [assignment, assignmentId]);

  // Load submissions and student roster
  const hasLoadedRef = useRef(false);
  const submissionsCacheRef = useRef('');

  const loadSubmissions = async (silent = false) => {
    const asgId = activeAssignment?.id || assignment?.id || assignmentId;
    if (!asgId) return;

    try {
      if (!silent && !hasLoadedRef.current) {
        setLoadingData(true);
      }
      if (isAdmin) {
        const courseId = course?.id || activeAssignment?.course_id;
        const [subs, students] = await Promise.all([
          api.getSubmissionsForAssignment(asgId),
          courseId ? api.getCourseStudents(courseId, user) : Promise.resolve([]),
        ]);
        const snapshot = JSON.stringify({ subs: subs || [], students: students || [] });
        if (snapshot !== submissionsCacheRef.current) {
          submissionsCacheRef.current = snapshot;
          setAllSubmissions(subs || []);
          setEnrolledStudents((students || []).filter(Boolean));
        }
      } else if (user?.id) {
        const sub = await api.getStudentSubmission(asgId, user.id);
        const snapshot = JSON.stringify(sub || null);
        if (snapshot !== submissionsCacheRef.current) {
          submissionsCacheRef.current = snapshot;
          setSubmission(sub || null);
          if (sub) {
            setSubmissionText(sub.content || '');
            const linkAtt = (sub.attachments || []).find((a) => a.type === 'link');
            if (linkAtt) setSubmissionLink(linkAtt.url || '');
          }
        }
      }
    } catch {
      // handled
    } finally {
      if (!hasLoadedRef.current) {
        setLoadingData(false);
      }
      hasLoadedRef.current = true;
    }
  };

  useEffect(() => {
    const asgId = activeAssignment?.id || assignment?.id || assignmentId;
    if (!asgId) return;

    hasLoadedRef.current = false;
    loadSubmissions(false);

    // Real-time synchronization for submissions and grading
    const unsubscribe = subscribeToRealtime((eventObj) => {
      const { type, payload } = eventObj;
      if (!type) return;

      if (
        type === REALTIME_EVENTS.ASSIGNMENT_SUBMITTED ||
        type === REALTIME_EVENTS.ASSIGNMENT_UNSUBMITTED ||
        type === REALTIME_EVENTS.ASSIGNMENT_GRADED ||
        type === REALTIME_EVENTS.ASSIGNMENT_UPDATED
      ) {
        if (!payload?.assignmentId || payload.assignmentId === asgId) {
          loadSubmissions(true);
        }
      }
    });

    // Background fail-safe poll every 4 seconds
    const interval = setInterval(() => {
      loadSubmissions(true);
    }, 4000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [activeAssignment?.id, assignment?.id, assignmentId, user?.id, isAdmin]);

  // Admin Upload Attachment
  const handleAdminUploadAttachment = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !activeAssignment) return;
    setUploadingAttachment(true);
    try {
      let latest = activeAssignment;
      for (let i = 0; i < files.length; i++) {
        setUploadStatus(`Uploading ${i + 1} of ${files.length}: ${files[i].name}...`);
        const att = await api.uploadMediaFile(files[i], 'assignments');
        latest = await api.addAssignmentAttachment(activeAssignment.id, att, user);
      }
      if (latest) {
        setActiveAssignment(latest);
      }
      if (onUpdate) onUpdate();
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to upload attachments. Please try again.'));
    } finally {
      setUploadingAttachment(false);
      setUploadStatus('');
      e.target.value = '';
    }
  };

  // Admin Delete Attachment
  const [attachmentToDelete, setAttachmentToDelete] = useState(null);
  const [deletingAttachment, setDeletingAttachment] = useState(false);

  const handleDeleteAttachment = (attachment) => {
    setAttachmentToDelete(attachment);
  };

  const handleConfirmDeleteAttachment = async () => {
    if (!attachmentToDelete || !activeAssignment) return;
    setDeletingAttachment(true);
    try {
      const updated = await api.deleteAssignmentAttachment(
        activeAssignment.id,
        attachmentToDelete.id || attachmentToDelete.url,
        user
      );
      if (updated) {
        setActiveAssignment(updated);
      }
      setAttachmentToDelete(null);
      if (onUpdate) onUpdate();
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to remove attachment'));
    } finally {
      setDeletingAttachment(false);
    }
  };

  // Student Turn In
  const handleTurnIn = async (e) => {
    e.preventDefault();
    if (!activeAssignment || !user) return;
    setSubmitting(true);
    try {
      const attachments = submissionLink.trim()
        ? [{ name: 'Project Link', url: submissionLink.trim(), type: 'link' }]
        : [];

      const result = await api.submitAssignment(
        activeAssignment.id,
        {
          content: submissionText.trim(),
          attachments,
          courseId: course?.id || activeAssignment.course_id,
          assignmentTitle: activeAssignment.title,
        },
        user
      );

      setSubmission(result);
      try {
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.6 },
        });
      } catch {
        // confetti fallback
      }
      if (onUpdate) onUpdate();
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to submit assignment'));
    } finally {
      setSubmitting(false);
    }
  };

  // Student Unsubmit
  const handleConfirmUnsubmit = async () => {
    if (!activeAssignment || !user) return;
    setUnsubmitting(true);
    try {
      await api.unsubmitAssignment(activeAssignment.id, user);
      setConfirmUnsubmitOpen(false);
      await loadSubmissions(true);
      if (onUpdate) onUpdate();
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to unsubmit'));
    } finally {
      setUnsubmitting(false);
    }
  };

  // Admin Grade Submission
  const handleSaveGrade = async (subId) => {
    const score = Number(gradeInput);
    if (!gradeInput.trim() || !Number.isFinite(score) || score < 0) {
      alert('Please enter a valid numeric grade.');
      return;
    }

    setGradingLoading(true);
    try {
      await api.gradeSubmission(
        subId,
        {
          grade: score,
          feedback: feedbackInput.trim(),
          assignmentId: activeAssignment?.id,
          courseId: course?.id || activeAssignment?.course_id,
          assignmentTitle: activeAssignment?.title,
          maxPoints: activeAssignment?.points,
          studentId: selectedStudentSubmission?.student_id || selectedStudentSubmission?.user_id,
        },
        user
      );

      setSelectedStudentSubmission(null);
      setGradeInput('');
      setFeedbackInput('');
      await loadSubmissions(true);
      if (onUpdate) onUpdate();
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to save grade'));
    } finally {
      setGradingLoading(false);
    }
  };

  if (loadingAssignment) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-500">Loading assignment details...</p>
        </div>
      </div>
    );
  }

  if (!activeAssignment) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center max-w-md bg-white p-8 rounded-3xl border border-slate-200 shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <ClipboardList className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-800">Assignment Not Found</h3>
            <p className="text-xs text-slate-500 mt-1">
              This assignment may have been deleted by the admin or the link is invalid.
            </p>
          </div>
          <button
            onClick={onBack}
            className="inline-flex items-center space-x-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Course</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/60 pb-20">
      {/* Top Header / Breadcrumb Bar */}
      <div className="bg-white border-b border-slate-200 sticky top-16 z-20 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between">
          <div className="flex items-center space-x-3 truncate">
            <button
              onClick={onBack}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              title="Back to course"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="truncate">
              <div className="flex items-center space-x-2 text-xs text-slate-400">
                <span
                  onClick={onBack}
                  className="hover:text-indigo-600 cursor-pointer truncate max-w-[120px] sm:max-w-xs font-medium"
                >
                  {course?.title || 'Course'}
                </span>
                <ChevronRight className="w-3 h-3 shrink-0" />
                <span className="font-semibold text-indigo-600">Assignment</span>
              </div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate mt-0.5">
                {activeAssignment.title}
              </h1>
            </div>
          </div>

          <button
            onClick={onBack}
            className="hidden sm:inline-flex items-center space-x-1.5 px-3 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Course</span>
          </button>
        </div>
      </div>

      {/* Main Assignment Content Container */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Assignment Hero Card */}
        <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-6">
          {/* Header Info */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
            <div className="flex items-start space-x-4">
              <div className="p-3.5 rounded-2xl bg-indigo-50 text-indigo-600 shrink-0">
                <ClipboardList className="w-7 h-7" />
              </div>
              <div>
                <div className="flex items-center space-x-2">
                  <span className="text-[11px] font-extrabold text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                    {activeAssignment.topic || 'General'}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
                  {activeAssignment.title}
                </h2>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-2">
                  <span className="flex items-center space-x-1.5 font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-lg border border-amber-200/60">
                    <Award className="w-3.5 h-3.5 text-amber-600" />
                    <span>{activeAssignment.points || 100} Points</span>
                  </span>
                  {activeAssignment.due_date && (
                    <span className="flex items-center space-x-1.5 font-medium text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-lg">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span>Due {new Date(activeAssignment.due_date).toLocaleDateString()}</span>
                    </span>
                  )}
                  <span className="text-slate-400">
                    Course Admin: <strong>{course?.created_by_profile?.full_name || 'Admin'}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Student Quick Status Badge */}
            {!isAdmin && (
              <div className="shrink-0">
                {submission?.status === 'graded' ? (
                  <div className="p-3 bg-purple-50 border border-purple-200 rounded-2xl text-center space-y-0.5">
                    <span className="text-[11px] font-bold text-purple-600 uppercase tracking-wider block">Graded</span>
                    <span className="text-lg font-black text-purple-900">
                      {submission.grade} / {activeAssignment.points}
                    </span>
                  </div>
                ) : submission?.status === 'submitted' ? (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-center space-y-0.5">
                    <span className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider block flex items-center justify-center space-x-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Turned In</span>
                    </span>
                    <span className="text-xs text-emerald-800 font-medium">Awaiting Grade</span>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl text-center space-y-0.5">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Status</span>
                    <span className="text-xs font-bold text-slate-700">Assigned</span>
                  </div>
                )}
              </div>
            )}

            {isAdmin && (
              <div className="shrink-0 flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleOpenEdit}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/90 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Edit Assignment</span>
                </button>
              </div>
            )}
          </div>

          {/* Instructions */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Instructions & Problem Statement
            </h3>
            <div className="p-5 bg-slate-50/70 border border-slate-200/90 rounded-2xl text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line font-normal">
              {activeAssignment.instructions || 'No detailed instructions provided.'}
            </div>
          </div>

          {/* Uploaded Materials & Attachments (Images, Videos, Documents) */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center space-x-2">
                <Paperclip className="w-4 h-4 text-indigo-600" />
                <span>Uploaded Coursework & Attachments</span>
              </h3>

              {isAdmin && (
                <label className="inline-flex items-center space-x-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-xl cursor-pointer transition-colors shadow-2xs">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingAttachment ? uploadStatus || 'Uploading...' : 'Upload File'}</span>
                  <input
                    type="file"
                    multiple
                    disabled={uploadingAttachment}
                    accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
                    className="hidden"
                    onChange={handleAdminUploadAttachment}
                  />
                </label>
              )}
            </div>

            {uploadingAttachment && (
              <div className="flex items-center space-x-2 text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 p-3 rounded-2xl font-medium animate-pulse">
                <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                <span>{uploadStatus}</span>
              </div>
            )}

            {activeAssignment.attachments && activeAssignment.attachments.length > 0 ? (
              <div className="p-4 bg-slate-50/70 rounded-2xl border border-slate-200/90">
                <MediaAttachmentList
                  attachments={activeAssignment.attachments}
                  canDelete={isAdmin}
                  onDeleteAttachment={handleDeleteAttachment}
                />
              </div>
            ) : (
              <div className="p-5 text-center text-xs text-slate-400 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200">
                No attachments uploaded for this assignment yet.
              </div>
            )}
          </div>
        </div>

        {/* STUDENT VIEW: SUBMISSION SECTION */}
        {isStudent && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Your Work & Submission</h3>
                <p className="text-xs text-slate-500">Submit your coursework to the admin for grading</p>
              </div>

              {submission?.status === 'graded' ? (
                <span className="px-3 py-1 bg-purple-100 text-purple-800 font-bold text-xs rounded-full border border-purple-200 flex items-center space-x-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                  <span>Graded: {submission.grade} / {activeAssignment.points}</span>
                </span>
              ) : submission?.status === 'submitted' ? (
                <span className="px-3 py-1 bg-emerald-100 text-emerald-800 font-bold text-xs rounded-full border border-emerald-200 flex items-center space-x-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Turned In</span>
                </span>
              ) : (
                <span className="px-3 py-1 bg-slate-100 text-slate-600 font-semibold text-xs rounded-full">
                  Assigned (Not submitted)
                </span>
              )}
            </div>

            {/* Graded Feedback Card */}
            {submission?.status === 'graded' && (
              <div className="p-5 bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-200 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-sm text-purple-900">
                    Final Grade: {submission.grade} / {activeAssignment.points} pts
                  </span>
                  <span className="text-xs text-purple-600">
                    Graded on {submission.graded_at ? new Date(submission.graded_at).toLocaleDateString() : 'Recently'}
                  </span>
                </div>
                {submission.feedback && (
                  <div className="text-xs text-purple-900 bg-white/80 p-3 rounded-xl border border-purple-100 leading-relaxed">
                    <strong className="block text-purple-800 mb-0.5">Admin Feedback:</strong>
                    {submission.feedback}
                  </div>
                )}
              </div>
            )}

            {/* Submission Form */}
            <form onSubmit={handleTurnIn} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Your Answer / Solution Explanation
                </label>
                <textarea
                  rows={4}
                  disabled={submission?.status === 'submitted' || submission?.status === 'graded'}
                  placeholder="Enter your solution explanation, notes, or response here..."
                  value={submissionText}
                  onChange={(e) => setSubmissionText(e.target.value)}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-500 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Project Link / Repository URL (Optional)
                </label>
                <input
                  type="url"
                  disabled={submission?.status === 'submitted' || submission?.status === 'graded'}
                  placeholder="https://github.com/your-username/repo-name"
                  value={submissionLink}
                  onChange={(e) => setSubmissionLink(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs sm:text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end space-x-3 pt-2">
                {submission?.status === 'submitted' ? (
                  <button
                    type="button"
                    onClick={() => setConfirmUnsubmitOpen(true)}
                    className="px-4 py-2.5 border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Unsubmit Work</span>
                  </button>
                ) : submission?.status !== 'graded' ? (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all hover:shadow-md flex items-center space-x-2 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    <span>{submitting ? 'Submitting...' : 'Turn In Assignment'}</span>
                  </button>
                ) : null}
              </div>
            </form>
          </div>
        )}

        {/* ADMIN VIEW: STUDENT GRADEBOOK & SUBMISSIONS LIST */}
        {isAdmin && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Student Submissions & Grading</h3>
                <p className="text-xs text-slate-500">
                  Review student coursework, enter numeric grades, and provide feedback
                </p>
              </div>

              <div className="flex items-center space-x-2 text-xs font-bold text-slate-700 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200/80">
                <span>Graded:</span>
                <span className="text-indigo-600">
                  {(allSubmissions || []).filter((s) => s.status === 'graded').length} / {enrolledStudents.length}
                </span>
              </div>
            </div>

            {loadingData ? (
              <div className="text-center py-10 text-xs text-slate-400">Loading student roster...</div>
            ) : enrolledStudents.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-400 bg-slate-50 rounded-2xl">
                No students enrolled in this course yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                {enrolledStudents.map((student) => {
                  if (!student) return null;
                  const sub = (allSubmissions || []).find((s) => s.student_id === student.id);
                  const isGraded = sub?.status === 'graded';
                  const isSubmitted = sub?.status === 'submitted';

                  return (
                    <div
                      key={student.id}
                      className="p-4 sm:p-5 bg-white hover:bg-slate-50/70 transition-colors space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-3 min-w-0 flex-1">
                          <img
                            src={
                              student.avatar_url ||
                              `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(
                                student.full_name || student.email || 'Student'
                              )}`
                            }
                            alt="avatar"
                            className="w-9 h-9 rounded-full object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="text-xs font-bold text-slate-800 block truncate">
                              {student.full_name || student.email}
                            </span>
                            <span className="text-[11px] text-slate-400 block truncate">{student.email}</span>
                          </div>
                        </div>

                        <div className="flex items-center space-x-2 shrink-0 self-end sm:self-auto">
                          {isGraded ? (
                            <span className="px-3 py-1 bg-purple-100 text-purple-800 font-bold text-xs rounded-full border border-purple-200">
                              {sub.grade} / {activeAssignment.points}
                            </span>
                          ) : isSubmitted ? (
                            <span className="px-3 py-1 bg-emerald-100 text-emerald-800 font-bold text-xs rounded-full border border-emerald-200">
                              Turned In
                            </span>
                          ) : (
                            <span className="px-3 py-1 bg-slate-100 text-slate-500 font-semibold text-xs rounded-full">
                              Missing
                            </span>
                          )}

                          {sub && (
                            <button
                              onClick={() => {
                                setSelectedStudentSubmission(sub);
                                setGradeInput(sub.grade != null ? String(sub.grade) : '');
                                setFeedbackInput(sub.feedback || '');
                              }}
                              className="px-3 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                            >
                              {isGraded ? 'Edit Grade' : 'Grade'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Student Submitted Text & Links */}
                      {sub ? (
                        <div className="pl-0 sm:pl-12 text-xs text-slate-600 space-y-1.5">
                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 leading-relaxed">
                            {sub.content || <span className="text-slate-400 italic">No written notes.</span>}
                          </div>
                          {sub.attachments && sub.attachments.length > 0 && (
                            <div className="pt-2">
                              <MediaAttachmentList attachments={sub.attachments} />
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="pl-0 sm:pl-12 text-[11px] text-slate-400 italic">
                          Student has not turned in work yet.
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Admin Grading Modal / Dropdown Box */}
            {selectedStudentSubmission && (
              <div className="p-5 bg-indigo-50/70 border border-indigo-200 rounded-2xl space-y-4 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-indigo-900">
                    Grading Submission ({selectedStudentSubmission.student?.full_name || 'Student'})
                  </span>
                  <button
                    onClick={() => setSelectedStudentSubmission(null)}
                    className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                      Score (Max {activeAssignment.points})
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={activeAssignment.points}
                      value={gradeInput}
                      onChange={(e) => setGradeInput(e.target.value)}
                      className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                      Private Admin Feedback
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Great job! Code was clean and well organized."
                      value={feedbackInput}
                      onChange={(e) => setFeedbackInput(e.target.value)}
                      className="w-full px-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    onClick={() => handleSaveGrade(selectedStudentSubmission.id)}
                    disabled={gradingLoading}
                    className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 shadow-xs"
                  >
                    {gradingLoading ? 'Saving...' : 'Save Grade & Return to Student'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Edit Assignment Modal */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700">
                  <ClipboardList className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Edit Assignment</h3>
                  <p className="text-xs text-slate-500">
                    Update details and replace values stored in database
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4 overflow-y-auto">
              {editError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center space-x-2 text-xs text-red-700 font-medium">
                  <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Enter assignment title"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Topic
                </label>
                <input
                  type="text"
                  value={editTopic}
                  onChange={(e) => setEditTopic(e.target.value)}
                  placeholder="e.g., General, Module 1, Assignments"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Instructions / Description
                </label>
                <textarea
                  rows={4}
                  value={editInstructions}
                  onChange={(e) => setEditInstructions(e.target.value)}
                  placeholder="Provide instructions for students..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Points
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editPoints}
                    onChange={(e) => setEditPoints(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2.5">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50 flex items-center space-x-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingEdit ? 'Updating...' : 'Save Settings'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Unsubmit */}
      <ConfirmModal
        isOpen={confirmUnsubmitOpen}
        title="Are u sure u want to unsubmit this assignment?"
        message="Your submission will be marked as not turned in until you submit again."
        confirmText="yes"
        cancelText="No"
        loading={unsubmitting}
        onConfirm={handleConfirmUnsubmit}
        onClose={() => !unsubmitting && setConfirmUnsubmitOpen(false)}
      />

      {/* Confirmation Modal for Attachment Deletion */}
      <ConfirmModal
        isOpen={Boolean(attachmentToDelete)}
        title="Are u sure you want to delete?This will be permanently deleted?"
        confirmText="yes"
        cancelText="No"
        loading={deletingAttachment}
        onConfirm={handleConfirmDeleteAttachment}
        onClose={() => !deletingAttachment && setAttachmentToDelete(null)}
      />
    </div>
  );
};
