import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { cleanErrorMessage } from '../../lib/errorHandler';
import { subscribeToRealtime, REALTIME_EVENTS } from '../../lib/realtimeSync';
import { ConfirmModal } from '../ConfirmModal';
import { MediaAttachmentList } from '../MediaAttachmentList';
import confetti from 'canvas-confetti';
import {
  ClipboardList,
  Calendar,
  Award,
  CheckCircle2,
  X,
  Send,
  RotateCcw,
  Sparkles,
  Upload,
  Paperclip
} from 'lucide-react';

export const AssignmentDetailModal = ({ isOpen, onClose, assignment, course, onUpdate }) => {
  const { user, isAdmin, isStudent } = useAuth();
  const [activeAssignment, setActiveAssignment] = useState(assignment);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [submission, setSubmission] = useState(null);
  const [allSubmissions, setAllSubmissions] = useState([]);
  const [enrolledStudents, setEnrolledStudents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setActiveAssignment(assignment);
  }, [assignment]);

  // Student submission form
  const [submissionText, setSubmissionText] = useState('');
  const [submissionLink, setSubmissionLink] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmUnsubmitOpen, setConfirmUnsubmitOpen] = useState(false);
  const [unsubmitting, setUnsubmitting] = useState(false);

  // Admin grading active student
  const [selectedStudentSubmission, setSelectedStudentSubmission] = useState(null);
  const [gradeInput, setGradeInput] = useState('');
  const [feedbackInput, setFeedbackInput] = useState('');
  const [gradingLoading, setGradingLoading] = useState(false);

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

  const handleAdminUploadAttachment = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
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
      alert(cleanErrorMessage(err, 'Failed to upload attachments'));
    } finally {
      setUploadingAttachment(false);
      setUploadStatus('');
      e.target.value = '';
    }
  };

  const hasLoadedRef = useRef(false);
  const modalCacheRef = useRef('');

  const loadData = async (silent = false) => {
    if (!assignment) return;
    try {
      if (!silent && !hasLoadedRef.current) {
        setLoading(true);
      }

      if (isAdmin) {
        // Admin loads all submissions and enrolled roster
        const [subs, students] = await Promise.all([
          api.getSubmissionsForAssignment(assignment.id),
          api.getCourseStudents(course.id, user),
        ]);
        const snapshot = JSON.stringify({ subs: subs || [], students: students || [] });
        if (snapshot !== modalCacheRef.current) {
          modalCacheRef.current = snapshot;
          setAllSubmissions(subs || []);
          setEnrolledStudents(students || []);
        }
      } else {
        // Student loads their own submission
        const sub = await api.getStudentSubmission(assignment.id, user.id);
        const snapshot = JSON.stringify(sub || null);
        if (snapshot !== modalCacheRef.current) {
          modalCacheRef.current = snapshot;
          setSubmission(sub);
          if (sub) {
            setSubmissionText(sub.content || '');
            const linkAtt = sub.attachments?.find((a) => a.type === 'link');
            if (linkAtt) setSubmissionLink(linkAtt.url || '');
          }
        }
      }
    } catch {
      // handled
    } finally {
      if (!hasLoadedRef.current) {
        setLoading(false);
      }
      hasLoadedRef.current = true;
    }
  };

  useEffect(() => {
    if (!isOpen || !assignment) return;

    hasLoadedRef.current = false;
    loadData(false);

    const unsubscribe = subscribeToRealtime((eventObj) => {
      const { type, payload } = eventObj;
      if (!type) return;

      if (
        type === REALTIME_EVENTS.ASSIGNMENT_SUBMITTED ||
        type === REALTIME_EVENTS.ASSIGNMENT_UNSUBMITTED ||
        type === REALTIME_EVENTS.ASSIGNMENT_GRADED ||
        type === REALTIME_EVENTS.ASSIGNMENT_UPDATED
      ) {
        if (!payload?.assignmentId || payload.assignmentId === assignment.id) {
          loadData(true);
        }
      }
    });

    const interval = setInterval(() => {
      loadData(true);
    }, 4000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [isOpen, assignment?.id, isAdmin, user?.id]);

  if (!isOpen || !assignment) return null;

  // Student Turn In
  const handleTurnIn = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const attachments = submissionLink.trim()
        ? [{ name: 'Project Link', url: submissionLink.trim(), type: 'link' }]
        : [];

      const result = await api.submitAssignment(
        assignment.id,
        {
          content: submissionText.trim(),
          attachments,
          courseId: course?.id || assignment.course_id,
          assignmentTitle: assignment.title,
        },
        user
      );

      setSubmission(result);

      // Trigger Confetti Celebration!
      try {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
        });
      } catch {
        // safe confetti fallback
      }

      if (onUpdate) onUpdate();
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to submit assignment'));
    } finally {
      setSubmitting(false);
    }
  };

  // Student Unsubmit
  const handleUnsubmit = () => {
    setConfirmUnsubmitOpen(true);
  };

  const handleConfirmUnsubmit = async () => {
    setUnsubmitting(true);
    try {
      await api.unsubmitAssignment(assignment.id, user);
      setConfirmUnsubmitOpen(false);
      await loadData(true);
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
          assignmentId: assignment?.id,
          courseId: course?.id || assignment?.course_id,
          assignmentTitle: assignment?.title,
          maxPoints: assignment?.points,
          studentId: selectedStudentSubmission?.student_id || selectedStudentSubmission?.user_id,
        },
        user
      );

      setSelectedStudentSubmission(null);
      setGradeInput('');
      setFeedbackInput('');
      await loadData(true);
      if (onUpdate) onUpdate();
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to save grade'));
    } finally {
      setGradingLoading(false);
    }
  };

  return (
    <div aria-busy={loading} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl shadow-2xl max-w-3xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600">
              <ClipboardList className="w-6 h-6" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-indigo-600 uppercase tracking-wider block">
                {assignment.topic || 'Assignment'}
              </span>
              <h3 className="text-lg font-extrabold text-slate-900 leading-tight">
                {assignment.title}
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Metadata Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200/80 rounded-2xl text-xs">
            <div className="flex items-center space-x-4">
              <span className="flex items-center space-x-1.5 font-semibold text-slate-700">
                <Award className="w-4 h-4 text-amber-500" />
                <span>{assignment.points} Points Max</span>
              </span>
              {assignment.due_date && (
                <span className="flex items-center space-x-1.5 font-medium text-slate-600">
                  <Calendar className="w-4 h-4 text-indigo-500" />
                  <span>Due: {new Date(assignment.due_date).toLocaleDateString()}</span>
                </span>
              )}
            </div>

            <span className="text-slate-500">
              Admin: <strong>{course?.created_by_profile?.full_name || 'Admin'}</strong>
            </span>
          </div>

          {/* Instructions */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Instructions
            </h4>
            <div className="p-4 bg-slate-50/50 border border-slate-200 rounded-2xl text-xs text-slate-700 leading-relaxed whitespace-pre-line">
              {activeAssignment.instructions || 'No specific instructions provided.'}
            </div>
          </div>

          {/* Assignment Attachments (Images, Videos, Documents) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-1.5">
                <Paperclip className="w-3.5 h-3.5 text-indigo-600" />
                <span>Materials & Attachments</span>
              </h4>
              {isAdmin && (
                <label className="inline-flex items-center space-x-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-xl cursor-pointer transition-colors shadow-2xs">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingAttachment ? uploadStatus || 'Uploading...' : 'Add File'}</span>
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
              <div className="flex items-center space-x-2 text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 p-2.5 rounded-xl font-medium animate-pulse">
                <div className="w-3.5 h-3.5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                <span>{uploadStatus}</span>
              </div>
            )}

            {activeAssignment.attachments && activeAssignment.attachments.length > 0 ? (
              <div className="p-3.5 bg-slate-50/60 rounded-2xl border border-slate-200/80">
                <MediaAttachmentList
                  attachments={activeAssignment.attachments}
                  canDelete={isAdmin}
                  onDeleteAttachment={handleDeleteAttachment}
                />
              </div>
            ) : (
              <div className="text-xs text-slate-400 italic bg-slate-50/40 p-3.5 rounded-2xl border border-dashed border-slate-200">
                No attachments uploaded for this assignment yet.
              </div>
            )}
          </div>

          {/* STUDENT VIEW */}
          {isStudent && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Your Work & Submission
                </h4>

                {/* Status indicator */}
                {submission?.status === 'graded' ? (
                  <span className="px-3 py-1 bg-purple-100 text-purple-800 font-bold text-xs rounded-full border border-purple-200 flex items-center space-x-1">
                    <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                    <span>Graded: {submission.grade} / {assignment.points}</span>
                  </span>
                ) : submission?.status === 'submitted' ? (
                  <span className="px-3 py-1 bg-emerald-100 text-emerald-800 font-bold text-xs rounded-full border border-emerald-200 flex items-center space-x-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Turned In</span>
                  </span>
                ) : (
                  <span className="px-3 py-1 bg-slate-100 text-slate-600 font-semibold text-xs rounded-full">
                    Assigned (Not submitted)
                  </span>
                )}
              </div>

              {/* Graded Feedback Banner */}
              {submission?.status === 'graded' && (
                <div className="p-4 bg-gradient-to-r from-purple-50 to-indigo-50 border border-purple-200 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-purple-900">
                      Grade: {submission.grade} / {assignment.points}
                    </span>
                    <span className="text-[11px] text-purple-600">
                      Graded on {new Date(submission.graded_at).toLocaleDateString()}
                    </span>
                  </div>
                  {submission.feedback && (
                    <div className="text-xs text-purple-800 bg-white/70 p-2.5 rounded-xl border border-purple-100">
                      <strong>Admin Feedback:</strong> {submission.feedback}
                    </div>
                  )}
                </div>
              )}

              {/* Submission Form */}
              <form onSubmit={handleTurnIn} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Your Response / Notes
                  </label>
                  <textarea
                    rows={3}
                    disabled={submission?.status === 'submitted' || submission?.status === 'graded'}
                    placeholder="Enter your solution explanation, notes, or response..."
                    value={submissionText}
                    onChange={(e) => setSubmissionText(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-500 resize-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Work Link / GitHub Repository URL (Optional)
                  </label>
                  <input
                    type="url"
                    disabled={submission?.status === 'submitted' || submission?.status === 'graded'}
                    placeholder="https://github.com/your-username/repo-name"
                    value={submissionLink}
                    onChange={(e) => setSubmissionLink(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-500"
                  />
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end space-x-2 pt-2">
                  {submission?.status === 'submitted' ? (
                    <button
                      type="button"
                      onClick={handleUnsubmit}
                      className="px-4 py-2 border border-slate-200 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Unsubmit</span>
                    </button>
                  ) : submission?.status !== 'graded' ? (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all hover:shadow-md flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{submitting ? 'Submitting...' : 'Turn In Assignment'}</span>
                    </button>
                  ) : null}
                </div>
              </form>
            </div>
          )}

          {/* ADMIN VIEW: STUDENT SUBMISSION GRADEBOOK */}
          {isAdmin && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Student Submissions & Grading
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Review and grade work submitted by enrolled students
                  </p>
                </div>
                <div className="text-xs font-bold text-slate-600">
                  {allSubmissions.filter((s) => s.status === 'graded').length} / {enrolledStudents.length} Graded
                </div>
              </div>

              {enrolledStudents.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-400 bg-slate-50 rounded-2xl">
                  No students are enrolled in this course yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
                  {enrolledStudents.map((student) => {
                    const sub = allSubmissions.find((s) => s.student_id === student.id);
                    const isGraded = sub?.status === 'graded';
                    const isSubmitted = sub?.status === 'submitted';

                    return (
                      <div
                        key={student.id}
                        className="p-4 bg-white hover:bg-slate-50/80 transition-colors space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center space-x-3 min-w-0 flex-1">
                            <img
                              src={
                                student.avatar_url ||
                                `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(
                                  student.full_name
                                )}`
                              }
                              alt="student"
                              className="w-8 h-8 rounded-full object-cover shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <span className="text-xs font-bold text-slate-800 block truncate">
                                {student.full_name}
                              </span>
                              <span className="text-[11px] text-slate-400 truncate block">{student.email}</span>
                            </div>
                          </div>

                          <div className="flex items-center space-x-2 shrink-0 self-end sm:self-auto">
                            {isGraded ? (
                              <span className="px-2.5 py-1 bg-purple-100 text-purple-800 font-bold text-xs rounded-full border border-purple-200">
                                {sub.grade} / {assignment.points}
                              </span>
                            ) : isSubmitted ? (
                              <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 font-bold text-xs rounded-full border border-emerald-200">
                                Turned In
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 bg-slate-100 text-slate-500 font-semibold text-xs rounded-full">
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
                                className="px-3 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                              >
                                {isGraded ? 'Edit Grade' : 'Grade'}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Student Submission Preview */}
                        {sub ? (
                          <div className="pl-0 sm:pl-11 text-xs text-slate-600 space-y-1">
                            <p className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 leading-relaxed">
                              {sub.content || 'No text submitted.'}
                            </p>
                            {sub.attachments && sub.attachments.length > 0 && (
                              <div className="pt-2">
                                <MediaAttachmentList attachments={sub.attachments} />
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="pl-0 sm:pl-11 text-[11px] text-slate-400 italic">
                            Student has not turned in work yet.
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Grade Input Modal for Selected Student */}
              {selectedStudentSubmission && (
                <div className="p-4 bg-indigo-50/60 border border-indigo-200 rounded-2xl space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-900">
                      Enter Grade & Feedback ({selectedStudentSubmission.student?.full_name || 'Student'})
                    </span>
                    <button
                      onClick={() => setSelectedStudentSubmission(null)}
                      className="text-xs text-slate-400 hover:text-slate-600"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-1">
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Score (Max {assignment.points})
                      </label>
                      <input
                        type="number"
                        min="0"
                        max={assignment.points}
                        value={gradeInput}
                        onChange={(e) => setGradeInput(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Private Admin Feedback
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Excellent solution! Minor typo in test 3."
                        value={feedbackInput}
                        onChange={(e) => setFeedbackInput(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      onClick={() => handleSaveGrade(selectedStudentSubmission.id)}
                      disabled={gradingLoading}
                      className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {gradingLoading ? 'Saving...' : 'Save Grade & Return to Student'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-100 bg-slate-50 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {/* Confirmation Modal */}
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
