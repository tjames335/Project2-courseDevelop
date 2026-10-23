import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { cleanErrorMessage } from '../../lib/errorHandler';
import { subscribeToRealtime, REALTIME_EVENTS } from '../../lib/realtimeSync';
import { ConfirmModal } from '../ConfirmModal';
import { MediaAttachmentList } from '../MediaAttachmentList';
import {
  Megaphone,
  Send,
  MessageSquare,
  KeyRound,
  Copy,
  Check,
  Trash2,
  Paperclip,
  UploadCloud,
  FileText,
  Image as ImageIcon,
  Video,
  X,
  Pencil,
  AlertCircle,
  ClipboardList,
  Calendar,
  Award,
  ChevronRight,
  Loader2,
  Save,
} from 'lucide-react';

export const StreamTab = ({ course, onOpenInviteCodes, onOpenAssignment }) => {
  const { user, isAdmin, allProfiles } = useAuth();
  const [announcements, setAnnouncements] = useState([]);
  const [streamAssignments, setStreamAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCode, setActiveCode] = useState(null);
  const [copied, setCopied] = useState(false);

  // Resolve admin profile and bio for display to admin and enrolled students
  const adminProfile =
    (user?.role === 'admin' ? user : null) ||
    course?.created_by_profile ||
    allProfiles?.find((p) => p.role === 'admin' || p.id === course?.created_by);

  const adminName = adminProfile?.full_name || 'Ko Gyi';
  const adminBio = adminProfile?.bio || (user?.role === 'admin' ? user?.bio : '');

  // New announcement form state (Two input fields: announcement text and file upload)
  const [isPosting, setIsPosting] = useState(false);
  const [newContent, setNewContent] = useState('');
  const [stagedFiles, setStagedFiles] = useState([]);
  const [postingLoading, setPostingLoading] = useState(false);
  const [postError, setPostError] = useState('');
  const fileInputRef = useRef(null);

  // Edit announcement state (Only admin has edit and delete buttons)
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [editExistingAttachments, setEditExistingAttachments] = useState([]);
  const [editNewFiles, setEditNewFiles] = useState([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const editFileInputRef = useRef(null);

  // Deletion modals state
  const [announcementToDelete, setAnnouncementToDelete] = useState(null);
  const [deletingAnnouncement, setDeletingAnnouncement] = useState(false);
  const [commentToDelete, setCommentToDelete] = useState(null);
  const [deletingComment, setDeletingComment] = useState(false);

  // Comments state: { [announcementId]: commentText }
  const [commentInputs, setCommentInputs] = useState({});
  const [commentsMap, setCommentsMap] = useState({}); // { [announcementId]: array }

  const courseId = course?.id;

  const hasLoadedRef = useRef(false);
  const streamCacheRef = useRef('');

  const formatFileSize = (bytes) => {
    if (!bytes || isNaN(bytes)) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getFileIcon = (file) => {
    const type = file.type || '';
    const name = file.name || '';
    if (type.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(name)) {
      return <ImageIcon className="w-4 h-4 text-indigo-500 shrink-0" />;
    }
    if (type.startsWith('video/') || /\.(mp4|webm|ogg|mov|mkv)$/i.test(name)) {
      return <Video className="w-4 h-4 text-purple-500 shrink-0" />;
    }
    return <FileText className="w-4 h-4 text-emerald-500 shrink-0" />;
  };

  const loadStream = async (silent = false) => {
    if (!courseId) return;
    try {
      if (!silent && !hasLoadedRef.current) {
        setLoading(true);
      }
      const [data, asgData] = await Promise.all([
        api.getAnnouncements(courseId),
        api.getAssignments(courseId),
      ]);

      // If admin, also get latest active single-use code to show in banner
      if (isAdmin) {
        const codes = await api.getCourseInviteCodes(courseId, user);
        const latestUnused = codes.find((c) => !c.is_used);
        setActiveCode(latestUnused || null);
      }

      // Load comments for announcements in parallel
      let commentsMapResult = {};
      if (data && data.length > 0) {
        const commentsEntries = await Promise.all(
          data.map(async (ann) => {
            try {
              const comms = await api.getComments(ann.id, course.id);
              return [ann.id, comms || []];
            } catch {
              return [ann.id, []];
            }
          })
        );
        commentsMapResult = Object.fromEntries(commentsEntries);
      }

      const snapshot = JSON.stringify({ a: data || [], asg: asgData || [], c: commentsMapResult });
      if (snapshot !== streamCacheRef.current) {
        streamCacheRef.current = snapshot;
        setAnnouncements(data || []);
        setStreamAssignments(asgData || []);
        setCommentsMap(commentsMapResult);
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
    if (!courseId) return;

    hasLoadedRef.current = false;
    loadStream(false);

    // Instant real-time synchronization for announcements and coursework
    const unsubscribe = subscribeToRealtime((eventObj) => {
      const { type, payload } = eventObj;
      if (!type) return;

      if (
        type === REALTIME_EVENTS.PROFILE_UPDATED ||
        type === REALTIME_EVENTS.ANNOUNCEMENT_CREATED ||
        type === REALTIME_EVENTS.ANNOUNCEMENT_UPDATED ||
        type === REALTIME_EVENTS.ANNOUNCEMENT_DELETED ||
        type === REALTIME_EVENTS.ASSIGNMENT_CREATED ||
        type === REALTIME_EVENTS.ASSIGNMENT_UPDATED ||
        type === REALTIME_EVENTS.ASSIGNMENT_DELETED
      ) {
        if (!payload?.courseId || payload.courseId === courseId) {
          loadStream(true);
        }
      }
    });

    // Background fail-safe poll every 3 seconds so students see updates without manual refresh
    const interval = setInterval(() => {
      loadStream(true);
    }, 3000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [courseId, isAdmin]);

  const handleCopyCode = () => {
    if (activeCode) {
      navigator.clipboard.writeText(activeCode.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // -------------------------------------------------------------
  // CREATE ANNOUNCEMENT (Both Admin and Enrolled Students)
  // Submitting is successful only if one of the two input fields (text, file upload) is not empty
  // -------------------------------------------------------------
  const handleSelectFiles = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      setStagedFiles((prev) => [...prev, ...files]);
      setPostError('');
    }
    if (e.target) e.target.value = '';
  };

  const handleRemoveStagedFile = (index) => {
    setStagedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCreateAnnouncement = async (e) => {
    e.preventDefault();
    setPostError('');

    if (!isAdmin) {
      setPostError('Only the admin can post course announcements.');
      return;
    }

    const hasText = Boolean(newContent.trim());
    const hasFiles = stagedFiles.length > 0;

    if (!hasText && !hasFiles) {
      setPostError('Please enter announcement text or upload at least one file.');
      return;
    }

    setPostingLoading(true);
    try {
      // Upload files to storage bucket with private signed URLs
      let uploadedAttachments = [];
      if (stagedFiles.length > 0) {
        uploadedAttachments = await Promise.all(
          stagedFiles.map((file) => api.uploadMediaFile(file, 'announcements'))
        );
      }

      await api.createAnnouncement(
        course.id,
        {
          content: newContent.trim(),
          attachments: uploadedAttachments,
        },
        user
      );

      setNewContent('');
      setStagedFiles([]);
      setIsPosting(false);
      setPostError('');
      await loadStream(true);
    } catch (err) {
      setPostError(cleanErrorMessage(err, 'Failed to post announcement.'));
    } finally {
      setPostingLoading(false);
    }
  };

  // -------------------------------------------------------------
  // EDIT ANNOUNCEMENT (Only Admin)
  // -------------------------------------------------------------
  const handleStartEdit = (ann) => {
    setEditingId(ann.id);
    setEditText((ann.content || '').replace(/\u200B/g, '').trim());
    setEditExistingAttachments(ann.attachments || []);
    setEditNewFiles([]);
    setEditError('');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditText('');
    setEditExistingAttachments([]);
    setEditNewFiles([]);
    setEditError('');
  };

  const handleRemoveExistingAttachment = (attIdOrUrl) => {
    setEditExistingAttachments((prev) =>
      prev.filter((att) => (att.id || att.url) !== attIdOrUrl)
    );
  };

  const handleSelectEditFiles = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      setEditNewFiles((prev) => [...prev, ...files]);
      setEditError('');
    }
    if (e.target) e.target.value = '';
  };

  const handleRemoveEditNewFile = (index) => {
    setEditNewFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveEdit = async (annId) => {
    setEditError('');
    const hasText = Boolean(editText.trim());
    const hasFiles = editExistingAttachments.length > 0 || editNewFiles.length > 0;

    if (!hasText && !hasFiles) {
      setEditError('Announcement cannot be empty. Please enter text or keep/upload at least one file.');
      return;
    }

    setSavingEdit(true);
    try {
      let newUploaded = [];
      if (editNewFiles.length > 0) {
        newUploaded = await Promise.all(
          editNewFiles.map((f) => api.uploadMediaFile(f, 'announcements'))
        );
      }

      const finalAttachments = [...editExistingAttachments, ...newUploaded];

      await api.updateAnnouncement(
        annId,
        {
          content: editText.trim(),
          attachments: finalAttachments,
        },
        user
      );

      setEditingId(null);
      setEditText('');
      setEditExistingAttachments([]);
      setEditNewFiles([]);
      await loadStream(true);
    } catch (err) {
      setEditError(cleanErrorMessage(err, 'Failed to save announcement edits.'));
    } finally {
      setSavingEdit(false);
    }
  };

  // -------------------------------------------------------------
  // DELETE ANNOUNCEMENT (Only Admin with Confirmation Modal)
  // -------------------------------------------------------------
  const handleDeleteAnnouncement = (ann) => {
    setAnnouncementToDelete(ann);
  };

  const handleConfirmDeleteAnnouncement = async () => {
    if (!announcementToDelete) return;
    setDeletingAnnouncement(true);
    try {
      await api.deleteAnnouncement(announcementToDelete.id, user);
      setAnnouncementToDelete(null);
      await loadStream(true);
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to delete announcement.'));
    } finally {
      setDeletingAnnouncement(false);
    }
  };

  // -------------------------------------------------------------
  // COMMENTS
  // -------------------------------------------------------------
  const handleDeleteComment = (announcementId, commentId) => {
    setCommentToDelete({ announcementId, commentId });
  };

  const handleConfirmDeleteComment = async () => {
    if (!commentToDelete) return;
    setDeletingComment(true);
    try {
      await api.deleteComment(commentToDelete.commentId, user);
      const updatedComments = await api.getComments(commentToDelete.announcementId, course.id);
      setCommentsMap((prev) => ({ ...prev, [commentToDelete.announcementId]: updatedComments }));
      setCommentToDelete(null);
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to delete comment.'));
    } finally {
      setDeletingComment(false);
    }
  };

  const handleAddComment = async (announcementId) => {
    const text = commentInputs[announcementId]?.trim();
    if (!text) return;

    try {
      await api.createComment(announcementId, text, user);
      setCommentInputs({ ...commentInputs, [announcementId]: '' });
      const updatedComments = await api.getComments(announcementId, course.id);
      setCommentsMap((prev) => ({ ...prev, [announcementId]: updatedComments }));
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to post comment.'));
    }
  };

  return (
    <div className="space-y-6">
      {/* Course Banner Hero */}
      <div
        className={`p-5 sm:p-8 rounded-3xl bg-gradient-to-r ${
          course.banner_gradient || 'from-indigo-600 via-indigo-700 to-purple-800'
        } text-white shadow-lg relative overflow-hidden`}
      >
        <div className="relative z-10 max-w-2xl">
          <span className="text-xs uppercase tracking-widest font-extrabold text-white/70 block mb-1">
            {course.subject || 'Course Overview'}
          </span>
          <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-white drop-shadow-xs">
            {course.title}
          </h1>
          {course.section && (
            <p className="text-sm font-medium text-white/90 mt-1">{course.section}</p>
          )}
          {course.room && (
            <p className="text-xs text-white/80 mt-0.5">Location: {course.room}</p>
          )}

          {/* Admin Quick Invite Widget in Banner */}
          {isAdmin && (
            <div className="mt-4 sm:mt-5 inline-flex flex-wrap items-center gap-2 bg-black/25 backdrop-blur-md p-2 rounded-2xl border border-white/20 max-w-full">
              <div className="flex items-center space-x-2 px-2.5 py-1">
                <KeyRound className="w-4 h-4 text-purple-300" />
                <span className="text-xs font-semibold text-white/90">Class Code:</span>
                <span className="font-mono text-xs font-bold tracking-wider bg-white/20 px-2 py-0.5 rounded text-white">
                  {activeCode ? activeCode.code : 'None Available'}
                </span>
              </div>

              {activeCode ? (
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex items-center space-x-1 px-3 py-1 bg-white text-indigo-900 hover:bg-slate-100 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                  title="Copy class invite code"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied!' : 'Copy Code'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenInviteCodes(course)}
                  className="px-3 py-1 bg-indigo-500 hover:bg-indigo-600 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                >
                  Generate Code
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenInviteCodes(course)}
                className="text-xs text-white/80 hover:text-white underline px-2 cursor-pointer font-medium"
              >
                Manage Codes
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left Sidebar Info Card - appears below stream on mobile */}
        <div className="order-2 lg:order-1 space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              About This Class
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              {course.description || 'Welcome to this course on Magnenta LMS.'}
            </p>
            <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-500">
                <span>Admin</span>
                <span className="font-semibold text-slate-800">
                  {adminName}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-500">
                <span>Role</span>
                <span className="font-semibold text-indigo-600 capitalize">
                  {isAdmin ? 'Admin' : 'Enrolled Student'}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-500">
                <span>Students Enrolled</span>
                <span className="font-semibold text-slate-800">
                  {course.student_count ?? 0}
                </span>
              </div>

              {/* Admin Bio: Viewable by admin as well as enrolled students */}
              {adminBio ? (
                <div className="pt-2 border-t border-slate-100 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Admin Bio
                  </span>
                  <p className="text-xs text-slate-700 leading-relaxed italic bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    {adminBio}
                  </p>
                </div>
              ) : null}
            </div>
          </div>

          {/* Upcoming Assignments Card */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center space-x-1.5">
                <ClipboardList className="w-3.5 h-3.5 text-indigo-600" />
                <span>Upcoming Work</span>
              </h4>
              <span className="text-[11px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-100">
                {streamAssignments.length}
              </span>
            </div>

            {streamAssignments.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No assignments due soon.</p>
            ) : (
              <div className="space-y-2">
                {streamAssignments.slice(0, 4).map((asg) => (
                  <div
                    key={asg.id}
                    onClick={() => onOpenAssignment && onOpenAssignment(asg)}
                    className="p-2.5 rounded-xl bg-slate-50 hover:bg-indigo-50/60 border border-slate-200/70 hover:border-indigo-200 transition-all cursor-pointer group"
                  >
                    <h5 className="text-xs font-bold text-slate-800 group-hover:text-indigo-600 line-clamp-1">
                      {asg.title}
                    </h5>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1">
                      <span className="flex items-center space-x-1">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        <span>{asg.due_date ? new Date(asg.due_date).toLocaleDateString() : 'No due date'}</span>
                      </span>
                      <span className="font-semibold text-amber-600">{asg.points} pts</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Main Stream Posts */}
        <div className="order-1 lg:order-2 lg:col-span-3 space-y-4">
          {/* Announcement Creation Form: Only Admin can create announcements */}
          {isAdmin && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 transition-all">
              {!isPosting ? (
                <div
                  onClick={() => setIsPosting(true)}
                  className="flex items-center space-x-3 text-slate-400 hover:text-slate-600 cursor-pointer p-2 rounded-xl hover:bg-slate-50 transition-colors"
                >
                  <img
                    src={
                      (user?.avatar_url && !user.avatar_url.includes('1534528741775'))
                        ? user.avatar_url
                        : `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(
                            user?.full_name || 'Admin'
                          )}`
                    }
                    alt="avatar"
                    className="w-9 h-9 rounded-full object-cover border border-indigo-100 shadow-xs shrink-0"
                  />
                  <span className="text-xs sm:text-sm font-medium text-slate-500">
                    Announce something to your class...
                  </span>
                </div>
              ) : (
                <form onSubmit={handleCreateAnnouncement} className="space-y-3.5 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 text-xs font-bold text-slate-800">
                      <Megaphone className="w-4 h-4 text-indigo-600" />
                      <span>New Class Announcement</span>
                    </div>
                    <span className="text-[11px] font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200 uppercase tracking-wider">
                      Admin Post
                    </span>
                  </div>

                  {postError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start space-x-2">
                      <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      <span>{postError}</span>
                    </div>
                  )}

                  {/* Field 1: Announcement Text Input Field */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                      Announcement Text
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Write your announcement text here..."
                      value={newContent}
                      onChange={(e) => {
                        setNewContent(e.target.value);
                        setPostError('');
                      }}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs sm:text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none font-medium text-slate-800"
                    />
                  </div>

                  {/* Field 2: File Upload Input Field (Images, Videos, Documents) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-[11px] font-bold text-slate-600 uppercase">
                        File Upload (Image(s), Video(s), Document(s))
                      </label>
                      {stagedFiles.length > 0 && (
                        <span className="text-[11px] font-semibold text-indigo-600">
                          {stagedFiles.length} file{stagedFiles.length > 1 ? 's' : ''} selected
                        </span>
                      )}
                    </div>

                    <input
                      type="file"
                      ref={fileInputRef}
                      multiple
                      accept="image/*,video/*,.pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,.ppt,.pptx"
                      onChange={handleSelectFiles}
                      className="hidden"
                    />

                    {/* Upload Dropzone / Trigger */}
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-slate-200 hover:border-indigo-400 bg-slate-50/70 hover:bg-indigo-50/30 rounded-xl p-3 sm:p-4 text-center cursor-pointer transition-colors group flex flex-col items-center justify-center space-y-1"
                    >
                      <div className="p-2 rounded-lg bg-white border border-slate-200 text-indigo-600 group-hover:scale-105 transition-transform shadow-2xs">
                        <UploadCloud className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-bold text-slate-700">
                        Click to upload single or multiple files
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Images, videos, and documents stored securely in private storage buckets
                      </p>
                    </div>

                    {/* Staged Files Preview List */}
                    {stagedFiles.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        {stagedFiles.map((file, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-2 px-3 bg-white border border-slate-200 rounded-xl text-xs shadow-2xs"
                          >
                            <div className="flex items-center space-x-2 truncate pr-2">
                              {getFileIcon(file)}
                              <span className="truncate font-semibold text-slate-800" title={file.name}>
                                {file.name}
                              </span>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                ({formatFileSize(file.size)})
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveStagedFile(idx)}
                              className="p-1 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                              title="Remove file"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Submission Row */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="text-[11px] text-slate-500">
                      * Enter announcement text or upload at least 1 file
                    </span>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        disabled={postingLoading}
                        onClick={() => {
                          setIsPosting(false);
                          setNewContent('');
                          setStagedFiles([]);
                          setPostError('');
                        }}
                        className="px-3.5 py-1.5 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={postingLoading || (!newContent.trim() && stagedFiles.length === 0)}
                        className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-xs transition-all"
                      >
                        {postingLoading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Posting...</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>Post to Stream</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Active Course Assignments in Stream Feed */}
          {streamAssignments.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between pb-1 border-b border-slate-200">
                <div className="flex items-center space-x-2">
                  <ClipboardList className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
                    Coursework & Assignments ({streamAssignments.length})
                  </h3>
                </div>
              </div>

              <div className="space-y-2.5">
                {streamAssignments.map((asg) => (
                  <div
                    key={asg.id}
                    onClick={() => onOpenAssignment && onOpenAssignment(asg)}
                    className="p-4 bg-white hover:bg-slate-50 border border-slate-200 hover:border-indigo-300 rounded-2xl shadow-xs transition-all flex items-center justify-between cursor-pointer group"
                  >
                    <div className="flex items-center space-x-3.5 min-w-0 flex-1 mr-2">
                      <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors shrink-0">
                        <ClipboardList className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full uppercase tracking-wider">
                            {asg.topic || 'General'}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 group-hover:text-indigo-600 transition-colors mt-0.5 truncate">
                          {asg.title}
                        </h4>
                        <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500 mt-0.5">
                          {asg.due_date && (
                            <span className="flex items-center space-x-1">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              <span>Due {new Date(asg.due_date).toLocaleDateString()}</span>
                            </span>
                          )}
                          <span className="flex items-center space-x-1">
                            <Award className="w-3 h-3 text-amber-500" />
                            <span>{asg.points} points</span>
                          </span>
                          {asg.attachments && asg.attachments.length > 0 && (
                            <span className="flex items-center space-x-1 text-indigo-600 font-semibold bg-indigo-50 px-2 py-0.5 rounded-full">
                              <Paperclip className="w-3 h-3" />
                              <span>{asg.attachments.length} attachment{asg.attachments.length > 1 ? 's' : ''}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-bold text-indigo-600 group-hover:translate-x-0.5 transition-transform flex items-center space-x-1">
                        <span>View</span>
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Announcements Feed */}
          {loading ? (
            <div className="text-center py-10 text-xs text-slate-400">Loading announcements...</div>
          ) : announcements.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 shadow-xs">
              <Megaphone className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">No announcements yet</p>
              <p className="text-xs text-slate-400 mt-1">
                {isAdmin
                  ? 'Click above to post your first announcement to students.'
                  : 'Announcements from the admin or students will appear here.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {announcements.map((ann) => {
                const annComments = commentsMap[ann.id] || [];
                const isAuthorAdmin = ann.author?.role === 'admin' || !ann.author?.role;

                return (
                  <div
                    key={ann.id}
                    className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4 transition-all"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center space-x-3 min-w-0">
                        <img
                          src={
                            (ann.author?.avatar_url && !ann.author.avatar_url.includes('1534528741775'))
                              ? ann.author.avatar_url
                              : `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(
                                  ann.author?.full_name || (isAuthorAdmin ? 'Admin' : 'Student')
                                )}`
                          }
                          alt="author"
                          className="w-10 h-10 rounded-full object-cover shadow-xs border border-indigo-100 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {ann.author?.full_name || (isAuthorAdmin ? 'Admin' : 'Student')}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                                isAuthorAdmin
                                  ? 'bg-purple-100 text-purple-700 border border-purple-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {isAuthorAdmin ? 'Admin' : 'Student'}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400 block mt-0.5">
                            {new Date(ann.created_at).toLocaleString()}
                          </span>
                        </div>
                      </div>

                      {/* ONLY ADMIN HAS TWO BUTTONS: EDIT AND DELETE ANNOUNCEMENT */}
                      {isAdmin && (
                        <div className="flex items-center space-x-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEdit(ann)}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg text-xs font-semibold transition-colors cursor-pointer border border-slate-200 hover:border-indigo-200"
                            title="Edit announcement"
                          >
                            <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAnnouncement(ann)}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold transition-colors cursor-pointer border border-slate-200 hover:border-red-200"
                            title="Delete announcement"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-500" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Announcement Content & Output UI */}
                    {editingId === ann.id ? (
                      /* Admin Edit Mode */
                      <div className="space-y-3.5 bg-slate-50/70 p-4 rounded-xl border border-indigo-200 animate-in fade-in">
                        <div className="flex items-center justify-between text-xs font-bold text-indigo-900">
                          <span className="flex items-center space-x-1.5">
                            <Pencil className="w-3.5 h-3.5 text-indigo-600" />
                            <span>Editing Announcement</span>
                          </span>
                        </div>

                        {editError && (
                          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start space-x-2">
                            <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                            <span>{editError}</span>
                          </div>
                        )}

                        {/* 1. Edit Announcement Text Field */}
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                            Announcement Text
                          </label>
                          <textarea
                            rows={3}
                            value={editText}
                            onChange={(e) => {
                              setEditText(e.target.value);
                              setEditError('');
                            }}
                            placeholder="Edit announcement text..."
                            className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none font-medium"
                          />
                        </div>

                        {/* 2. Existing Attachments with removal */}
                        {editExistingAttachments.length > 0 && (
                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-bold text-slate-700 uppercase">
                              Current Files ({editExistingAttachments.length})
                            </label>
                            <div className="space-y-1.5">
                              {editExistingAttachments.map((att, idx) => (
                                <div
                                  key={att.id || att.url || idx}
                                  className="flex items-center justify-between p-2 px-3 bg-white border border-slate-200 rounded-xl text-xs shadow-2xs"
                                >
                                  <div className="flex items-center space-x-2 truncate pr-2">
                                    {getFileIcon(att)}
                                    <span className="truncate font-medium text-slate-800" title={att.name}>
                                      {att.name}
                                    </span>
                                    {att.size && (
                                      <span className="text-[10px] text-slate-400">
                                        ({formatFileSize(att.size)})
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveExistingAttachment(att.id || att.url)}
                                    className="p-1 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                                    title="Remove attachment"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 3. Add New Files Field */}
                        <div className="space-y-2">
                          <label className="block text-[11px] font-bold text-slate-700 uppercase">
                            Upload Additional Files (Images, Videos, Documents)
                          </label>
                          <input
                            type="file"
                            ref={editFileInputRef}
                            multiple
                            accept="image/*,video/*,.pdf,.doc,.docx,.txt,.csv,.xls,.xlsx,.ppt,.pptx"
                            onChange={handleSelectEditFiles}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => editFileInputRef.current?.click()}
                            className="w-full py-2 px-3 border border-dashed border-indigo-300 bg-white hover:bg-indigo-50/50 rounded-xl text-xs font-semibold text-indigo-600 flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                          >
                            <UploadCloud className="w-4 h-4" />
                            <span>Click to upload single or multiple files</span>
                          </button>

                          {editNewFiles.length > 0 && (
                            <div className="space-y-1.5">
                              {editNewFiles.map((file, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between p-2 px-3 bg-white border border-slate-200 rounded-xl text-xs shadow-2xs"
                                >
                                  <div className="flex items-center space-x-2 truncate pr-2">
                                    {getFileIcon(file)}
                                    <span className="truncate font-medium text-slate-800" title={file.name}>
                                      {file.name}
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                      ({formatFileSize(file.size)})
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveEditNewFile(idx)}
                                    className="p-1 text-slate-400 hover:text-red-500 rounded-lg hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                                    title="Remove file"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Save & Cancel Action Buttons */}
                        <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-200">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={handleCancelEdit}
                            className="px-3.5 py-1.5 border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={
                              savingEdit ||
                              (!editText.trim() &&
                                editExistingAttachments.length === 0 &&
                                editNewFiles.length === 0)
                            }
                            onClick={() => handleSaveEdit(ann.id)}
                            className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 cursor-pointer disabled:opacity-50 shadow-xs transition-all"
                          >
                            {savingEdit ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Saving...</span>
                              </>
                            ) : (
                              <>
                                <Save className="w-3.5 h-3.5" />
                                <span>Save Changes</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Display Mode: Stored values from database */
                      <div className="space-y-3">
                        {Boolean(ann.content && ann.content.replace(/\u200B/g, '').trim()) && (
                          <p className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line font-medium">
                            {ann.content.replace(/\u200B/g, '').trim()}
                          </p>
                        )}

                        {/* Output UI for Stored Bucket Attachments with Private Signed URLs */}
                        {ann.attachments && ann.attachments.length > 0 && (
                          <div className="pt-1">
                            <MediaAttachmentList attachments={ann.attachments} />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Comments Thread */}
                    <div className="pt-3 border-t border-slate-100 space-y-3">
                      <div className="flex items-center space-x-2 text-xs font-bold text-slate-600">
                        <MessageSquare className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Class Comments ({annComments.length})</span>
                      </div>

                      {annComments.length > 0 && (
                        <div className="space-y-2.5 pl-2 border-l-2 border-slate-100">
                          {annComments.map((c) => (
                            <div key={c.id} className="flex items-start space-x-2.5 text-xs">
                              <img
                                src={
                                  (c.author?.avatar_url && !c.author.avatar_url.includes('1534528741775'))
                                    ? c.author.avatar_url
                                    : `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(
                                        c.author?.full_name || 'User'
                                      )}`
                                }
                                alt="avatar"
                                className="w-6 h-6 rounded-full object-cover shrink-0 mt-0.5 border border-slate-200"
                              />
                              <div className="flex-1 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-slate-800">
                                    {c.author?.full_name}
                                  </span>
                                  <div className="flex items-center space-x-1.5">
                                    <span className="text-[10px] text-slate-400">
                                      {new Date(c.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    </span>
                                    {(isAdmin || c.author_id === user?.id) && (
                                      <button
                                        onClick={() => handleDeleteComment(ann.id, c.id)}
                                        className="text-slate-300 hover:text-red-500 transition-colors p-0.5 rounded cursor-pointer"
                                        title="Delete comment"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className="text-slate-600 mt-0.5">{c.content}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Add Comment Input */}
                      <div className="flex items-center space-x-2 pt-1">
                        <input
                          type="text"
                          placeholder="Add a class comment..."
                          value={commentInputs[ann.id] || ''}
                          onChange={(e) =>
                            setCommentInputs({ ...commentInputs, [ann.id]: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleAddComment(ann.id);
                          }}
                          className="flex-1 px-3.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <button
                          onClick={() => handleAddComment(ann.id)}
                          className="p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-colors cursor-pointer"
                          title="Send comment"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal for Deleting Announcement (Admin confirmation) */}
      <ConfirmModal
        isOpen={Boolean(announcementToDelete)}
        title="Are you sure you want to delete this announcement?This announcement and all associated media will be permanently deleted."
        confirmText="yes"
        cancelText="No"
        loading={deletingAnnouncement}
        onConfirm={handleConfirmDeleteAnnouncement}
        onClose={() => !deletingAnnouncement && setAnnouncementToDelete(null)}
      />

      {/* Confirmation Modal for Deleting Comment */}
      <ConfirmModal
        isOpen={Boolean(commentToDelete)}
        title="Are you sure you want to delete this comment?"
        confirmText="yes"
        cancelText="No"
        loading={deletingComment}
        onConfirm={handleConfirmDeleteComment}
        onClose={() => !deletingComment && setCommentToDelete(null)}
      />
    </div>
  );
};
