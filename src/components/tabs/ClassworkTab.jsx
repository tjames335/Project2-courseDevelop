import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../lib/api';
import { cleanErrorMessage } from '../../lib/errorHandler';
import { subscribeToRealtime, REALTIME_EVENTS } from '../../lib/realtimeSync';
import { ConfirmModal } from '../ConfirmModal';
import { MediaAttachmentList } from '../MediaAttachmentList';
import { FileUploadInput } from '../FileUploadInput';
import {
  ClipboardList,
  Plus,
  BookOpen,
  Calendar,
  Award,
  ChevronRight,
  Trash2,
  CheckCircle,
  Clock,
  Layers,
  Paperclip,
  Upload,
  Edit3,
  Save,
  X,
  AlertCircle
} from 'lucide-react';

export const ClassworkTab = ({ course, onOpenAssignment }) => {
  const { user, isAdmin } = useAuth();
  const [assignments, setAssignments] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [submissionsMap, setSubmissionsMap] = useState({}); // { [asgId]: submission }
  const [loading, setLoading] = useState(true);

  // Creation modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createType, setCreateType] = useState('assignment'); // 'assignment' | 'material'
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newTopic, setNewTopic] = useState('General');
  const [newPoints, setNewPoints] = useState(100);
  const [newDueDate, setNewDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [stagedFiles, setStagedFiles] = useState([]);
  const [uploadProgress, setUploadProgress] = useState('');

  // Edit modal state
  const [editingItem, setEditingItem] = useState(null); // { type: 'assignment'|'material', item }
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editTopic, setEditTopic] = useState('General');
  const [editPoints, setEditPoints] = useState(100);
  const [editDueDate, setEditDueDate] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  const handleOpenEditAssignment = (asg, e) => {
    if (e) e.stopPropagation();
    setEditingItem({ type: 'assignment', item: asg });
    setEditTitle(asg.title || '');
    setEditDesc(asg.instructions || '');
    setEditTopic(asg.topic || 'General');
    setEditPoints(asg.points || 100);
    setEditDueDate(asg.due_date ? asg.due_date.split('T')[0] : '');
    setEditError('');
  };

  const handleOpenEditMaterial = (mat, e) => {
    if (e) e.stopPropagation();
    setEditingItem({ type: 'material', item: mat });
    setEditTitle(mat.title || '');
    setEditDesc(mat.description || '');
    setEditTopic(mat.topic || 'General');
    setEditError('');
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
      if (editingItem.type === 'assignment') {
        await api.updateAssignment(
          editingItem.item.id,
          {
            title: editTitle.trim(),
            instructions: editDesc.trim(),
            topic: editTopic.trim() || 'General',
            points: Number(editPoints) || 100,
            due_date: editDueDate || null,
          },
          user
        );
      } else {
        await api.updateMaterial(
          editingItem.item.id,
          {
            title: editTitle.trim(),
            description: editDesc.trim(),
            topic: editTopic.trim() || 'General',
          },
          user
        );
      }
      setEditingItem(null);
      await loadClasswork(true);
    } catch (err) {
      setEditError(cleanErrorMessage(err, 'Failed to update coursework.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const courseId = course?.id;

  const hasLoadedRef = useRef(false);
  const classworkCacheRef = useRef('');
  const materialsRef = useRef([]);

  const loadClasswork = async (silent = false) => {
    if (!courseId) return;
    try {
      if (!silent && !hasLoadedRef.current) {
        setLoading(true);
      }

      // STRICT USER REQUIREMENT:
      // "Uploaded materials and the image(s),video(s),document(s) uploaded in it do not need to synchronize
      // and ui update related to them does not need to happen simultaneously on the enrolled student side...
      // it does not reach the enrolled student side immediately when the enrolled student is at classwork tab.
      // Also for delete case... when admin deletes material or just deletes thing or things uploaded in material,
      // the ui update that is resulted after delete action must not happen simultaneously when the enrolled student is at classwork tab.
      // Similar behavior for edit material case(s)."
      //
      // For Admin: always fetch latest materials on actions/refresh.
      // For Enrolled Student: materials are fetched ONCE when opening the tab, and NEVER re-fetched or updated
      // during background polling or realtime syncs while the student is at the classwork tab.
      const shouldFetchMaterials = isAdmin || !hasLoadedRef.current;

      const [asgData, matData] = await Promise.all([
        api.getAssignments(courseId),
        shouldFetchMaterials ? api.getMaterials(courseId) : Promise.resolve(null),
      ]);

      if (shouldFetchMaterials && matData) {
        materialsRef.current = matData;
      }

      // If student, fetch their submission status for each assignment in parallel
      let subMap = {};
      if (!isAdmin && asgData && asgData.length > 0 && user?.id) {
        const subResults = await Promise.all(
          asgData.map(async (asg) => {
            try {
              const sub = await api.getStudentSubmission(asg.id, user.id);
              return [asg.id, sub || null];
            } catch {
              return [asg.id, null];
            }
          })
        );
        for (const [id, s] of subResults) {
          if (s) subMap[id] = s;
        }
      }

      const activeMaterials = shouldFetchMaterials ? (matData || []) : materialsRef.current;
      const snapshot = JSON.stringify({ a: asgData || [], m: activeMaterials, s: subMap });
      if (snapshot !== classworkCacheRef.current) {
        classworkCacheRef.current = snapshot;
        setAssignments(asgData || []);
        if (shouldFetchMaterials) {
          setMaterials(activeMaterials);
        }
        if (!isAdmin && user?.id) {
          setSubmissionsMap(subMap);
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
    if (!courseId) return;

    hasLoadedRef.current = false;
    materialsRef.current = [];
    loadClasswork(false);

    // Real-time synchronization subscription for instant UI updates without manual refresh
    const unsubscribe = subscribeToRealtime((eventObj) => {
      const { type, payload } = eventObj;
      if (!type) return;

      if (
        type === REALTIME_EVENTS.ASSIGNMENT_CREATED ||
        type === REALTIME_EVENTS.ASSIGNMENT_UPDATED ||
        type === REALTIME_EVENTS.ASSIGNMENT_DELETED ||
        type === REALTIME_EVENTS.ASSIGNMENT_SUBMITTED ||
        type === REALTIME_EVENTS.ASSIGNMENT_UNSUBMITTED ||
        type === REALTIME_EVENTS.ASSIGNMENT_GRADED
      ) {
        if (!payload?.courseId || payload.courseId === courseId) {
          loadClasswork(true);
        }
      }
    });

    // Background synchronization interval every 4 seconds (no manual refresh needed)
    const interval = setInterval(() => {
      loadClasswork(true);
    }, 4000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [courseId, isAdmin, user?.id]);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    setSaving(true);
    try {
      let uploadedAttachments = [];
      if (stagedFiles.length > 0) {
        setUploadProgress(`Uploading 1 of ${stagedFiles.length} file(s)...`);
        for (let i = 0; i < stagedFiles.length; i++) {
          setUploadProgress(`Uploading ${i + 1} of ${stagedFiles.length}: ${stagedFiles[i].name}...`);
          const att = await api.uploadMediaFile(
            stagedFiles[i],
            createType === 'assignment' ? 'assignments' : 'materials'
          );
          uploadedAttachments.push(att);
        }
      }

      if (createType === 'assignment') {
        await api.createAssignment(
          course.id,
          {
            title: newTitle.trim(),
            instructions: newDesc.trim(),
            topic: newTopic.trim() || 'General',
            points: Number(newPoints) || 100,
            due_date: newDueDate || null,
            attachments: uploadedAttachments,
          },
          user
        );
      } else {
        await api.createMaterial(
          course.id,
          {
            title: newTitle.trim(),
            description: newDesc.trim(),
            topic: newTopic.trim() || 'General',
            links: uploadedAttachments,
          },
          user
        );
      }

      setShowCreateModal(false);
      setNewTitle('');
      setNewDesc('');
      setNewDueDate('');
      setStagedFiles([]);
      setUploadProgress('');
      await loadClasswork(true);
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to create coursework'));
    } finally {
      setSaving(false);
      setUploadProgress('');
    }
  };

  const [itemToDelete, setItemToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const handleDeleteAssignment = (asg, e) => {
    e.stopPropagation();
    setItemToDelete({ type: 'assignment', id: asg.id, title: asg.title });
  };

  const handleDeleteMaterial = (mat, e) => {
    e.stopPropagation();
    setItemToDelete({ type: 'material', id: mat.id, title: mat.title });
  };

  const handleDeleteMaterialAttachment = (materialId, attachment) => {
    setItemToDelete({
      type: 'material_attachment',
      materialId,
      attachment,
      title: attachment.name || 'this file',
    });
  };

  const handleAddMaterialFile = async (materialId, e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    try {
      for (const file of files) {
        const att = await api.uploadMediaFile(file, 'materials');
        await api.addMaterialAttachment(materialId, att, user);
      }
      await loadClasswork(true);
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to add attachment'));
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmDeleteItem = async () => {
    if (!itemToDelete) return;
    setDeleting(true);
    try {
      if (itemToDelete.type === 'assignment') {
        await api.deleteAssignment(itemToDelete.id, user);
      } else if (itemToDelete.type === 'material') {
        await api.deleteMaterial(itemToDelete.id, user);
      } else if (itemToDelete.type === 'material_attachment') {
        const updatedMat = await api.deleteMaterialAttachment(
          itemToDelete.materialId,
          itemToDelete.attachment.id || itemToDelete.attachment.url,
          user
        );
        if (updatedMat) {
          setMaterials((prev) =>
            prev.map((m) => (m.id === itemToDelete.materialId ? updatedMat : m))
          );
        }
      }
      setItemToDelete(null);
      await loadClasswork(true);
    } catch (err) {
      alert(cleanErrorMessage(err, 'Failed to delete'));
    } finally {
      setDeleting(false);
    }
  };

  // Group items by topic
  const topics = Array.from(
    new Set([
      ...assignments.map((a) => a.topic || 'General'),
      ...materials.map((m) => m.topic || 'General'),
    ])
  );

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Classwork & Coursework</h2>
          <p className="text-xs text-slate-500">Assignments, projects, resources, and materials</p>
        </div>

        {isAdmin && (
          <div className="flex items-center flex-wrap gap-2">
            <button
              onClick={() => {
                setStagedFiles([]);
                setUploadProgress('');
                setCreateType('assignment');
                setShowCreateModal(true);
              }}
              className="inline-flex items-center space-x-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Assignment</span>
            </button>
            <button
              onClick={() => {
                setStagedFiles([]);
                setUploadProgress('');
                setCreateType('material');
                setShowCreateModal(true);
              }}
              className="inline-flex items-center space-x-1.5 px-3.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
              <span>Add Material</span>
            </button>
          </div>
        )}
      </div>

      {/* Main Content */}
      {loading ? (
        <div className="text-center py-12 text-xs text-slate-400">Loading classwork...</div>
      ) : topics.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-slate-200">
          <ClipboardList className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-slate-800">No coursework yet</h3>
          <p className="text-xs text-slate-400 mt-1">
            {isAdmin ? 'Click "Create Assignment" to post coursework for your students.' : 'The admin has not assigned any work yet.'}
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {topics.map((topic) => {
            const topicAssignments = assignments.filter((a) => (a.topic || 'General') === topic);
            const topicMaterials = materials.filter((m) => (m.topic || 'General') === topic);

            return (
              <div key={topic} className="space-y-3">
                {/* Topic Header */}
                <div className="flex items-center space-x-2 border-b border-indigo-100 pb-2">
                  <Layers className="w-4 h-4 text-indigo-600" />
                  <h3 className="text-sm font-extrabold text-slate-800 uppercase tracking-wider">
                    {topic}
                  </h3>
                  <span className="text-xs text-slate-400">
                    ({topicAssignments.length + topicMaterials.length} items)
                  </span>
                </div>

                {/* Items in Topic */}
                <div className="space-y-2.5">
                  {/* Assignments */}
                  {topicAssignments.map((asg) => {
                    const studentSub = submissionsMap[asg.id];
                    const isGraded = studentSub?.status === 'graded';
                    const isSubmitted = studentSub?.status === 'submitted';

                    return (
                      <div
                        key={asg.id}
                        onClick={() => onOpenAssignment(asg)}
                        className="p-4 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl shadow-xs transition-all flex items-center justify-between cursor-pointer group hover:border-indigo-300"
                      >
                        <div className="flex items-center space-x-3.5 min-w-0 flex-1 mr-2">
                          <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors shrink-0">
                            <ClipboardList className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-sm font-bold text-slate-900 group-hover:text-indigo-600 transition-colors truncate">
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

                        {/* Status Badge & Controls */}
                        <div className="flex items-center space-x-3">
                          {!isAdmin && (
                            <div>
                              {isGraded ? (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-800 border border-purple-200">
                                  <span>Graded: {studentSub.grade} / {asg.points}</span>
                                </span>
                              ) : isSubmitted ? (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  <CheckCircle className="w-3.5 h-3.5" />
                                  <span>Turned In</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>Assigned</span>
                                </span>
                              )}
                            </div>
                          )}

                          {isAdmin && (
                            <div className="flex items-center space-x-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={(e) => handleOpenEditAssignment(asg, e)}
                                className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer"
                                title="Edit Assignment"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => handleDeleteAssignment(asg, e)}
                                className="p-1.5 text-slate-300 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                                title="Delete Assignment"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}

                          <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-indigo-600 transition-transform group-hover:translate-x-0.5" />
                        </div>
                      </div>
                    );
                  })}

                  {/* Materials */}
                  {topicMaterials.map((mat) => (
                    <div
                      key={mat.id}
                      className="p-4 bg-white border border-slate-200/80 rounded-2xl shadow-xs space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-3.5 min-w-0 flex-1 mr-2">
                          <div className="p-2.5 rounded-xl bg-teal-50 text-teal-600 shrink-0">
                            <BookOpen className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h4 className="text-sm font-bold text-slate-800 truncate">{mat.title}</h4>
                            {mat.description && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{mat.description}</p>}
                          </div>
                        </div>

                        <div className="flex items-center space-x-2 shrink-0">
                          <span className="text-[11px] font-semibold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full border border-teal-200">
                            Material
                          </span>
                          {isAdmin && (
                            <div className="flex items-center space-x-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEditMaterial(mat)}
                                className="p-1.5 text-slate-400 hover:text-teal-600 rounded-lg hover:bg-teal-50 transition-colors cursor-pointer"
                                title="Edit Material"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => handleDeleteMaterial(mat, e)}
                                className="p-1.5 text-slate-300 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                                title="Delete Material"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Attachments (Images, Videos, Documents) */}
                      {mat.links && mat.links.length > 0 && (
                        <div className="pt-2 border-t border-slate-100">
                          <MediaAttachmentList
                            attachments={mat.links}
                            canDelete={isAdmin}
                            onDeleteAttachment={(att) => handleDeleteMaterialAttachment(mat.id, att)}
                          />
                        </div>
                      )}

                      {/* Admin Quick Add Attachment to Existing Material */}
                      {isAdmin && (
                        <div className="pt-1 flex items-center justify-end">
                          <label className="inline-flex items-center space-x-1.5 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 bg-indigo-50/70 hover:bg-indigo-100/70 px-2.5 py-1 rounded-lg cursor-pointer transition-colors">
                            <Upload className="w-3 h-3" />
                            <span>Add Attachment</span>
                            <input
                              type="file"
                              multiple
                              accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
                              className="hidden"
                              onChange={(e) => handleAddMaterialFile(mat.id, e)}
                            />
                          </label>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Coursework Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <h3 className="text-base font-bold text-slate-900">
                {createType === 'assignment' ? 'Create Assignment' : 'Add Course Material'}
              </h3>
              <button
                onClick={() => {
                  setStagedFiles([]);
                  setUploadProgress('');
                  setShowCreateModal(false);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Assignment 1: Course Project Proposal"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Topic / Module
                </label>
                <input
                  type="text"
                  placeholder="e.g. Database Systems, Week 1, General"
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Instructions / Description
                </label>
                <textarea
                  rows={3}
                  placeholder="Provide instructions or resources for students..."
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              {createType === 'assignment' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Points
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={newPoints}
                      onChange={(e) => setNewPoints(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Due Date
                    </label>
                    <input
                      type="date"
                      value={newDueDate}
                      onChange={(e) => setNewDueDate(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              )}

              {/* File Upload Section (Images, Videos, Documents) */}
              <div className="pt-1">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Attachments (Images, Videos, Documents)
                </label>
                <FileUploadInput
                  files={stagedFiles}
                  onFilesChange={setStagedFiles}
                  disabled={saving}
                />
              </div>

              {uploadProgress && (
                <div className="flex items-center space-x-2 text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 p-2.5 rounded-xl font-medium animate-pulse">
                  <div className="w-3.5 h-3.5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                  <span>{uploadProgress}</span>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setStagedFiles([]);
                    setUploadProgress('');
                    setShowCreateModal(false);
                  }}
                  className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {saving ? (uploadProgress || 'Saving...') : 'Save & Post'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Coursework Modal (Assignment or Material) */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center space-x-2.5">
                <div className={`p-2 rounded-xl ${editingItem.type === 'assignment' ? 'bg-indigo-100 text-indigo-700' : 'bg-teal-100 text-teal-700'}`}>
                  {editingItem.type === 'assignment' ? <ClipboardList className="w-5 h-5" /> : <BookOpen className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingItem.type === 'assignment' ? 'Edit Assignment' : 'Edit Material'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Update details and replace values stored in database
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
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
                  placeholder="Enter title"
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
                  {editingItem.type === 'assignment' ? 'Instructions / Description' : 'Description'}
                </label>
                <textarea
                  rows={4}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Provide instructions or description..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              {editingItem.type === 'assignment' && (
                <div className="grid grid-cols-2 gap-3">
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
              )}

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2.5">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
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

      {/* Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(itemToDelete)}
        title={
          itemToDelete?.type === 'material_attachment'
            ? 'Are u sure u want to delete?This will be permanently deleted?'
            : itemToDelete?.type === 'assignment'
            ? 'Are u sure you want to delete?This will be permanently deleted?'
            : 'Are u sure u want to delete this material?'
        }
        message={
          itemToDelete?.type === 'material_attachment' || itemToDelete?.type === 'assignment'
            ? ''
            : itemToDelete
            ? `"${itemToDelete.title}" will be permanently deleted.`
            : ''
        }
        confirmText="yes"
        cancelText="No"
        loading={deleting}
        onConfirm={handleConfirmDeleteItem}
        onClose={() => !deleting && setItemToDelete(null)}
      />
    </div>
  );
};
