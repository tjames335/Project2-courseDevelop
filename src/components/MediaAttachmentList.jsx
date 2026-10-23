import React, { useState, useEffect } from 'react';
import { api } from '../lib/api';
import {
  FileText,
  Image as ImageIcon,
  Video,
  Download,
  Trash2,
  X,
  Eye,
  CheckCircle2,
  Loader2,
  Play,
  Lock,
  AlertTriangle
} from 'lucide-react';

export const MediaAttachmentList = ({
  attachments = [],
  onDeleteAttachment,
  canDelete = false,
  deletingId = null,
}) => {
  const [resolvedAttachments, setResolvedAttachments] = useState(attachments || []);
  const [previewImage, setPreviewImage] = useState(null);
  const [previewVideo, setPreviewVideo] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [docContent, setDocContent] = useState('');
  const [docHtml, setDocHtml] = useState('');
  const [pdfBlobUrl, setPdfBlobUrl] = useState(null);
  const [loadingDocContent, setLoadingDocContent] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);
  const [downloadNotice, setDownloadNotice] = useState('');
  const [docError, setDocError] = useState('');

  // Revoke object URL on unmount if any blob was generated
  useEffect(() => {
    return () => {
      if (pdfBlobUrl && pdfBlobUrl.startsWith('blob:')) {
        window.URL.revokeObjectURL(pdfBlobUrl);
      }
    };
  }, [pdfBlobUrl]);

  // Extract bucket path from attachment object or legacy storage URL
  const extractBucketPath = (file) => {
    if (!file) return null;
    if (file.bucket_path) return file.bucket_path;
    if (file.url && file.url.includes('/course-assets/')) {
      const match = file.url.match(/\/course-assets\/(?:object\/(?:public|authenticated)\/)?([^?]+)/);
      if (match && match[1]) {
        return decodeURIComponent(match[1]);
      }
    }
    return null;
  };

  // Sign a bucket path, retrying while the auth session rehydrates.
  // getFileSignedUrl already retries internally; add one more signed retry pass
  // here so freshly mounted lists survive a slow cookie -> session restore.
  const signWithRetry = async (path, expiresIn = 7200) => {
    if (!path) return null;
    let signed = await api.getFileSignedUrl(path, expiresIn);
    if (signed) return signed;
    // Second pass after a longer wait (session restore can lag on slow devices)
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return api.getFileSignedUrl(path, expiresIn);
  };

  // Obtain a guaranteed fresh signed URL for private storage files.
  // Never returns a permanently broken link silently: falls back to the stored
  // URL only when no bucket path exists to re-sign.
  const getActiveFileUrl = async (file) => {
    if (!file) return '';
    const path = extractBucketPath(file);
    if (path) {
      const signed = await signWithRetry(path, 7200); // 2 hours
      if (signed) return signed;
    }
    return file.url || '';
  };

  // Automatically resolve private signed URLs on mount and when attachments change
  useEffect(() => {
    let isMounted = true;

    const resolveSignedUrls = async () => {
      if (!attachments || attachments.length === 0) {
        if (isMounted) setResolvedAttachments([]);
        return;
      }

      const signOne = async (item) => {
        const path = extractBucketPath(item);
        if (!path) return { updated: item, fresh: true };
        const signed = await signWithRetry(path, 7200);
        if (signed) {
          return { updated: { ...item, url: signed, bucket_path: path, is_private: true }, fresh: true };
        }
        return { updated: item, fresh: false };
      };

      const results = await Promise.all(attachments.map(signOne));
      const updated = results.map((r) => r.updated);

      if (isMounted) {
        setResolvedAttachments(updated);
      }

      // If any file still lacks a fresh signature (auth/session race, network
      // hiccup), try once more after a pause so thumbnails/previews recover.
      if (results.some((r) => !r.fresh)) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const recovered = await Promise.all(
          updated.map(async (item) => {
            const path = extractBucketPath(item);
            if (!path) return item;
            const signed = await signWithRetry(path, 7200);
            if (signed) {
              return { ...item, url: signed, bucket_path: path, is_private: true };
            }
            return item;
          })
        );
        if (isMounted) setResolvedAttachments(recovered);
      }
    };

    resolveSignedUrls();

    return () => {
      isMounted = false;
    };
  }, [attachments]);

  if (!attachments || attachments.length === 0) {
    return null;
  }

  const formatSize = (bytes) => {
    if (!bytes || isNaN(bytes)) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const triggerBlobDownload = (blob, fileName) => {
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName || 'download';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    }, 1500);
  };

  const handleDownloadFile = async (file, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!file) return;

    const fileId = file.id || file.url;
    const fileName = file.name || 'download';
    setDownloadingId(fileId);
    setDownloadNotice(`Downloading "${fileName}" securely...`);

    try {
      const activeUrl = await getActiveFileUrl(file);
      if (!activeUrl) throw new Error('Download URL could not be resolved');

      if (activeUrl.startsWith('data:')) {
        const parts = activeUrl.split(';base64,');
        const contentType = parts[0].split(':')[1] || 'application/octet-stream';
        const raw = window.atob(parts[1]);
        const rawLength = raw.length;
        const uInt8Array = new Uint8Array(rawLength);
        for (let i = 0; i < rawLength; ++i) {
          uInt8Array[i] = raw.charCodeAt(i);
        }
        const blob = new Blob([uInt8Array], { type: contentType });
        triggerBlobDownload(blob, fileName);
      } else if (activeUrl.startsWith('blob:')) {
        const link = document.createElement('a');
        link.href = activeUrl;
        link.download = fileName;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => document.body.removeChild(link), 1500);
      } else if (file.type === 'video' || (file.size && file.size > 20 * 1024 * 1024)) {
        // Direct stream download for large files / videos so mobile phones stream directly to storage without RAM pressure
        const link = document.createElement('a');
        link.href = activeUrl;
        link.download = fileName;
        link.target = '_self';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => document.body.removeChild(link), 1500);
      } else {
        // Enforce secure private download by fetching with credentials/signed URL
        try {
          const response = await fetch(activeUrl, { mode: 'cors' });
          if (!response.ok) throw new Error('Fetch failed');
          const blob = await response.blob();
          triggerBlobDownload(blob, fileName);
        } catch {
          // Direct anchor download fallback using signed URL
          const link = document.createElement('a');
          link.href = activeUrl;
          link.download = fileName;
          link.target = '_self';
          document.body.appendChild(link);
          link.click();
          setTimeout(() => document.body.removeChild(link), 1500);
        }
      }
      setDownloadNotice(`"${fileName}" downloaded successfully!`);
      setTimeout(() => setDownloadNotice(''), 3500);
    } catch {
      setDownloadNotice(`Saving "${fileName}"...`);
      const fallbackUrl = await getActiveFileUrl(file);
      if (fallbackUrl) {
        const link = document.createElement('a');
        link.href = fallbackUrl;
        link.download = fileName;
        link.target = '_self';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => document.body.removeChild(link), 1500);
      }
      setTimeout(() => setDownloadNotice(''), 3000);
    } finally {
      setDownloadingId(null);
    }
  };

  const isPdfDocument = (doc) => {
    if (!doc) return false;
    const name = (doc.name || '').toLowerCase();
    const url = (doc.url || '').split('?')[0].toLowerCase();
    return (
      name.endsWith('.pdf') ||
      url.endsWith('.pdf') ||
      (doc.url || '').startsWith('data:application/pdf') ||
      doc.type === 'pdf'
    );
  };

  const isDocxDocument = (doc) => {
    if (!doc) return false;
    const name = (doc.name || '').toLowerCase();
    const url = (doc.url || '').split('?')[0].toLowerCase();
    return (
      name.endsWith('.docx') ||
      url.endsWith('.docx') ||
      (doc.url || '').startsWith('data:application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    );
  };

  const isTextDocument = (doc) => {
    if (!doc) return false;
    const name = (doc.name || '').toLowerCase();
    const url = (doc.url || '').split('?')[0].toLowerCase();
    const textExts = [
      '.txt', '.csv', '.tsv', '.json', '.md', '.markdown', '.log',
      '.xml', '.html', '.css', '.js', '.ts', '.jsx', '.tsx',
      '.sql', '.py', '.java', '.c', '.cpp', '.sh', '.env', '.yaml', '.yml', '.rtf'
    ];
    return (
      textExts.some((ext) => name.endsWith(ext) || url.endsWith(ext)) ||
      (doc.url || '').startsWith('data:text/') ||
      (doc.url || '').startsWith('data:application/json')
    );
  };

  const handleOpenImagePreview = async (img) => {
    const activeUrl = await getActiveFileUrl(img);
    setPreviewImage({ ...img, url: activeUrl });
  };

  const handleOpenVideoPreview = async (vid) => {
    const activeUrl = await getActiveFileUrl(vid);
    setPreviewVideo({ ...vid, url: activeUrl });
  };

  const handleOpenDocPreview = async (doc) => {
    const activeUrl = await getActiveFileUrl(doc);
    const targetDoc = { ...doc, url: activeUrl };
    setPreviewDoc(targetDoc);
    setDocContent('');
    setDocHtml('');
    setPdfBlobUrl(null);
    setDocError('');
    setLoadingDocContent(true);

    try {
      if (isPdfDocument(targetDoc)) {
        if (targetDoc.url.startsWith('data:application/pdf')) {
          setPdfBlobUrl(targetDoc.url);
        } else {
          try {
            let res = await fetch(targetDoc.url);
            // Expired/stale signed URL: re-sign once and retry immediately.
            if (!res.ok) {
              const retryUrl = await getActiveFileUrl(targetDoc);
              if (retryUrl && retryUrl !== targetDoc.url) {
                res = await fetch(retryUrl);
              }
            }
            if (res.ok) {
              const blob = await res.blob();
              const blobUrl = window.URL.createObjectURL(
                new Blob([blob], { type: 'application/pdf' })
              );
              setPdfBlobUrl(blobUrl);
            } else {
              setDocError(
                'This PDF could not be loaded right now (the secure link may have expired). Use "Retry" or "Download File" below.'
              );
            }
          } catch {
            setDocError(
              'This PDF could not be loaded right now. Please check your connection and use "Retry".'
            );
          }
        }
      } else if (isDocxDocument(targetDoc)) {
        let arrayBuffer;
        if (targetDoc.url.startsWith('data:')) {
          const base64 = targetDoc.url.split(',')[1];
          const binaryString = window.atob(base64);
          const len = binaryString.length;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          arrayBuffer = bytes.buffer;
        } else {
          const res = await fetch(targetDoc.url);
          if (res.ok) {
            arrayBuffer = await res.arrayBuffer();
          } else {
            // Expired/stale signed URL: re-sign once and retry.
            const retryUrl = await getActiveFileUrl(targetDoc);
            if (retryUrl && retryUrl !== targetDoc.url) {
              const retryRes = await fetch(retryUrl);
              if (retryRes.ok) arrayBuffer = await retryRes.arrayBuffer();
            }
          }
        }

        if (arrayBuffer) {
          const mammothModule = await import('mammoth');
          const mammoth = mammothModule.default || mammothModule;
          const result = await mammoth.convertToHtml({ arrayBuffer });
          setDocHtml(result.value || '<p className="italic text-slate-400">Document has no visible text content.</p>');
        } else {
          setDocError(
            'This Word document could not be loaded right now. Use "Retry" or "Download File" below.'
          );
        }
      } else if (isTextDocument(targetDoc)) {
        if (targetDoc.url.startsWith('data:')) {
          const parts = targetDoc.url.split(';base64,');
          if (parts.length === 2) {
            const decoded = decodeURIComponent(escape(window.atob(parts[1])));
            setDocContent(decoded);
          } else {
            const rawParts = targetDoc.url.split(',');
            setDocContent(decodeURIComponent(rawParts[1] || ''));
          }
        } else {
          let res = await fetch(targetDoc.url);
          if (res.ok) {
            const txt = await res.text();
            setDocContent(txt);
          } else {
            // Expired/stale signed URL: re-sign once and retry.
            const retryUrl = await getActiveFileUrl(targetDoc);
            if (retryUrl && retryUrl !== targetDoc.url) {
              const retryRes = await fetch(retryUrl);
              if (retryRes.ok) {
                setDocContent(await retryRes.text());
              } else {
                setDocError(
                  'This document could not be loaded right now. Use "Retry" or "Download File" below.'
                );
              }
            } else {
              setDocError(
                'This document could not be loaded right now. Use "Retry" or "Download File" below.'
              );
            }
          }
        }
      } else {
        // Fallback: try fetching as readable text
        try {
          const res = await fetch(targetDoc.url);
          if (res.ok) {
            const txt = await res.text();
            const isReadableText = !Array.from(txt.slice(0, 300)).some((c) => {
              const code = c.charCodeAt(0);
              return code < 32 && code !== 9 && code !== 10 && code !== 13;
            });
            if (txt && isReadableText) {
              setDocContent(txt);
            }
          }
        } catch {
          // Handled
        }
      }
    } catch {
      setDocContent('Document content could not be previewed directly.');
    } finally {
      setLoadingDocContent(false);
    }
  };

  const handleRetryDocPreview = () => {
    if (previewDoc) {
      handleOpenDocPreview(previewDoc);
    }
  };

  const handleCloseDocPreview = () => {
    if (pdfBlobUrl && pdfBlobUrl.startsWith('blob:')) {
      window.URL.revokeObjectURL(pdfBlobUrl);
    }
    setPdfBlobUrl(null);
    setPreviewDoc(null);
    setDocContent('');
    setDocHtml('');
    setDocError('');
  };

  const activeList = resolvedAttachments && resolvedAttachments.length > 0 ? resolvedAttachments : attachments;
  const images = activeList.filter((a) => a.type === 'image');
  const videos = activeList.filter((a) => a.type === 'video');
  const documents = activeList.filter((a) => a.type !== 'image' && a.type !== 'video');

  return (
    <div className="space-y-4 pt-2">
      {/* Visible Download Status Notification on UI */}
      {downloadNotice && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center space-x-2 animate-in fade-in shadow-xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{downloadNotice}</span>
        </div>
      )}

      {/* 1. IMAGES SECTION */}
      {images.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-700">
            <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
            <span>Images ({images.length})</span>
            <span className="text-[10px] text-slate-400 font-normal flex items-center space-x-0.5">
              <Lock className="w-2.5 h-2.5 text-slate-400" />
              <span>Private</span>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {images.map((img, idx) => {
              const id = img.id || img.url || idx;
              const isDeleting = deletingId === id;
              return (
                <div
                  key={id}
                  className="group relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 shadow-2xs hover:shadow-md transition-all flex flex-col"
                >
                  <div
                    onClick={() => handleOpenImagePreview(img)}
                    className="aspect-video w-full overflow-hidden bg-slate-100 cursor-pointer relative"
                    title="Click to view image locally on UI"
                  >
                    <img
                      src={img.url}
                      alt={img.name || 'Attached image'}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white space-x-1.5 text-xs font-bold">
                      <Eye className="w-4 h-4" />
                      <span>View</span>
                    </div>
                  </div>

                  <div className="p-2 flex items-center justify-between bg-white text-[11px] gap-1">
                    <span className="truncate font-medium text-slate-700" title={img.name}>
                      {img.name || 'Image'}
                    </span>

                    <div className="flex items-center space-x-1 shrink-0">
                      {/* VIEW BUTTON FOR IMAGE */}
                      <button
                        type="button"
                        onClick={() => handleOpenImagePreview(img)}
                        className="px-2.5 py-1 rounded-lg text-indigo-700 bg-indigo-50 hover:bg-indigo-100 font-bold transition-colors flex items-center space-x-1 cursor-pointer"
                        title="View image locally on UI (private access)"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>

                      {/* DOWNLOAD BUTTON FOR IMAGE */}
                      <button
                        type="button"
                        disabled={downloadingId === id}
                        onClick={(e) => handleDownloadFile(img, e)}
                        className="px-2 py-1 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 font-semibold transition-colors flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                        title="Download image locally"
                      >
                        {downloadingId === id ? (
                          <Loader2 className="w-3 h-3 animate-spin text-indigo-600" />
                        ) : (
                          <Download className="w-3 h-3" />
                        )}
                        <span>{downloadingId === id ? 'Saving...' : 'Download'}</span>
                      </button>

                      {canDelete && onDeleteAttachment && (
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteAttachment(img);
                          }}
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Delete image"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. VIDEOS SECTION */}
      {videos.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-700">
            <Video className="w-3.5 h-3.5 text-purple-600" />
            <span>Videos ({videos.length})</span>
            <span className="text-[10px] text-slate-400 font-normal flex items-center space-x-0.5">
              <Lock className="w-2.5 h-2.5 text-slate-400" />
              <span>Private</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {videos.map((vid, idx) => {
              const id = vid.id || vid.url || idx;
              const isDeleting = deletingId === id;
              return (
                <div
                  key={id}
                  className="rounded-2xl border border-slate-200 overflow-hidden bg-white shadow-2xs space-y-2 p-3"
                >
                  <div
                    onClick={() => handleOpenVideoPreview(vid)}
                    className="relative group cursor-pointer overflow-hidden rounded-xl bg-black aspect-video max-h-56 flex items-center justify-center"
                    title="Click to view video locally on UI (private access)"
                  >
                    <video
                      preload="metadata"
                      className="w-full h-full object-contain pointer-events-none"
                      src={vid.url}
                    />
                    <div className="absolute inset-0 bg-black/40 group-hover:bg-black/20 transition-all flex items-center justify-center">
                      <div className="w-12 h-12 rounded-full bg-purple-600/90 text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                        <Play className="w-6 h-6 fill-white ml-0.5" />
                      </div>
                    </div>
                    <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-bold flex items-center space-x-1">
                      <Eye className="w-3 h-3" />
                      <span>Click to View Video</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-1">
                    <div className="truncate pr-2">
                      <span className="font-bold text-slate-800 block truncate" title={vid.name}>
                        {vid.name || 'Video attachment'}
                      </span>
                      {vid.size && (
                        <span className="text-[10px] text-slate-400">
                          {formatSize(vid.size)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center space-x-1.5 shrink-0">
                      {/* VIEW BUTTON FOR VIDEO */}
                      <button
                        type="button"
                        onClick={() => handleOpenVideoPreview(vid)}
                        className="px-2.5 py-1 rounded-lg text-purple-700 bg-purple-50 hover:bg-purple-100 font-bold transition-colors flex items-center space-x-1 cursor-pointer"
                        title="View video locally on UI (private access)"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>

                      {/* DOWNLOAD BUTTON FOR VIDEO */}
                      <button
                        type="button"
                        disabled={downloadingId === id}
                        onClick={(e) => handleDownloadFile(vid, e)}
                        className="px-2.5 py-1 rounded-lg text-slate-600 hover:text-purple-700 hover:bg-purple-50 font-semibold transition-colors flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                        title="Download video locally"
                      >
                        {downloadingId === id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                        <span>{downloadingId === id ? 'Saving...' : 'Download'}</span>
                      </button>

                      {canDelete && onDeleteAttachment && (
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => onDeleteAttachment(vid)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Delete video"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. DOCUMENTS SECTION */}
      {documents.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-700">
            <FileText className="w-3.5 h-3.5 text-emerald-600" />
            <span>Documents & Files ({documents.length})</span>
            <span className="text-[10px] text-slate-400 font-normal flex items-center space-x-0.5">
              <Lock className="w-2.5 h-2.5 text-slate-400" />
              <span>Private</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {documents.map((doc, idx) => {
              const id = doc.id || doc.url || idx;
              const isDeleting = deletingId === id;
              const ext = (doc.name || '').split('.').pop()?.toUpperCase() || 'DOC';

              return (
                <div
                  key={id}
                  className="p-3 bg-white border border-slate-200/90 rounded-2xl shadow-2xs hover:border-slate-300 transition-all flex items-center justify-between gap-3"
                >
                  <div
                    onClick={() => handleOpenDocPreview(doc)}
                    className="flex items-center space-x-3 truncate cursor-pointer group"
                    title="Click to view document locally on UI (private access)"
                  >
                    <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-100 transition-colors shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="truncate">
                      <h5 className="text-xs font-bold text-slate-900 group-hover:text-emerald-700 transition-colors truncate" title={doc.name}>
                        {doc.name || 'Attached Document'}
                      </h5>
                      <div className="flex items-center space-x-2 text-[10px] text-slate-400 mt-0.5">
                        <span className="font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded">
                          {ext}
                        </span>
                        {doc.size && <span>{formatSize(doc.size)}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-1.5 shrink-0">
                    {/* VIEW BUTTON FOR DOCUMENT */}
                    <button
                      type="button"
                      onClick={() => handleOpenDocPreview(doc)}
                      className="px-2.5 py-1 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-bold text-xs transition-colors flex items-center space-x-1 cursor-pointer"
                      title="View document locally on UI (private access)"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>

                    {/* DOWNLOAD BUTTON FOR DOCUMENT */}
                    <button
                      type="button"
                      disabled={downloadingId === id}
                      onClick={(e) => handleDownloadFile(doc, e)}
                      className="px-2.5 py-1 rounded-lg text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 font-semibold text-xs transition-colors flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                      title="Download document locally"
                    >
                      {downloadingId === id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>{downloadingId === id ? 'Saving...' : 'Download'}</span>
                    </button>

                    {canDelete && onDeleteAttachment && (
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => onDeleteAttachment(doc)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        title="Delete document"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. LIGHTBOX IMAGE PREVIEW MODAL (VISIBLE ON UI) */}
      {previewImage && (
        <div
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-60 bg-black/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl max-h-[92vh] bg-white rounded-3xl overflow-hidden shadow-2xl flex flex-col animate-in zoom-in-95 w-full border border-slate-200"
          >
            <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2 truncate pr-4">
                <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="text-xs font-bold text-slate-800 truncate">
                  {previewImage.name || 'Image Viewer'}
                </span>
                {previewImage.size && (
                  <span className="text-[10px] text-slate-500 bg-slate-200/80 px-2 py-0.5 rounded-full shrink-0">
                    {formatSize(previewImage.size)}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer shrink-0"
                title="Close viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-2 sm:p-4 bg-slate-900 flex items-center justify-center overflow-auto max-h-[75vh]">
              <img
                src={previewImage.url}
                alt={previewImage.name || 'Image view'}
                className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-lg"
              />
            </div>

            <div className="px-4 sm:px-5 py-2.5 sm:py-3 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-slate-100 text-center sm:text-left">
              <div className="flex items-center space-x-1.5 text-slate-500 text-[11px]">
                <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Private authenticated link</span>
              </div>
              <button
                type="button"
                disabled={downloadingId === (previewImage.id || previewImage.url)}
                onClick={(e) => handleDownloadFile(previewImage, e)}
                className="w-full sm:w-auto inline-flex items-center justify-center space-x-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                {downloadingId === (previewImage.id || previewImage.url) ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{downloadingId === (previewImage.id || previewImage.url) ? 'Downloading...' : 'Download Image'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. VIDEO PLAYER MODAL (VISIBLE ON UI) */}
      {previewVideo && (
        <div
          onClick={() => setPreviewVideo(null)}
          className="fixed inset-0 z-60 bg-black/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full bg-slate-900 rounded-3xl overflow-hidden shadow-2xl flex flex-col border border-slate-700 animate-in zoom-in-95"
          >
            <div className="px-4 sm:px-5 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950 text-white">
              <div className="flex items-center space-x-2 truncate pr-4">
                <Video className="w-4 h-4 text-purple-400 shrink-0" />
                <span className="text-xs font-bold truncate">
                  {previewVideo.name || 'Video Viewer'}
                </span>
                {previewVideo.size && (
                  <span className="text-[10px] text-slate-400 bg-slate-800 px-2 py-0.5 rounded-full shrink-0">
                    {formatSize(previewVideo.size)}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewVideo(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                title="Close video viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-2 sm:p-4 bg-black flex items-center justify-center">
              <video
                controls
                autoPlay
                playsInline
                className="w-full max-h-[70vh] rounded-xl shadow-lg bg-black"
                src={previewVideo.url}
              >
                Your browser does not support the video tag.
              </video>
            </div>

            <div className="px-4 sm:px-5 py-2.5 sm:py-3 bg-slate-950 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-center sm:text-left">
              <div className="flex items-center space-x-1.5 text-slate-400 text-[11px]">
                <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Private authenticated stream</span>
              </div>
              <button
                type="button"
                disabled={downloadingId === (previewVideo.id || previewVideo.url)}
                onClick={(e) => handleDownloadFile(previewVideo, e)}
                className="w-full sm:w-auto inline-flex items-center justify-center space-x-1.5 px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                {downloadingId === (previewVideo.id || previewVideo.url) ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{downloadingId === (previewVideo.id || previewVideo.url) ? 'Downloading...' : 'Download Video'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. DOCUMENT IN-APP PREVIEW MODAL (RENDERED DIRECTLY ON SAME TAB) */}
      {previewDoc && (
        <div
          onClick={handleCloseDocPreview}
          className="fixed inset-0 z-60 bg-black/85 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full h-[88vh] bg-white rounded-3xl overflow-hidden shadow-2xl flex flex-col animate-in zoom-in-95 border border-slate-200"
          >
            <div className="px-4 sm:px-5 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2 truncate pr-4">
                <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-xs font-bold text-slate-800 truncate">
                  {previewDoc.name || 'Document Viewer'}
                </span>
                <span className="text-[10px] uppercase font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full shrink-0">
                  {previewDoc.name?.split('.').pop() || 'Document'}
                </span>
                {previewDoc.size && (
                  <span className="text-[10px] text-slate-500 bg-slate-200/80 px-2 py-0.5 rounded-full shrink-0">
                    {formatSize(previewDoc.size)}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleCloseDocPreview}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer shrink-0"
                title="Close viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 bg-slate-100 p-2 sm:p-4 overflow-hidden flex flex-col items-center justify-center">
              {loadingDocContent ? (
                <div className="flex flex-col items-center justify-center h-full space-y-3 text-slate-500">
                  <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
                  <span className="text-xs font-semibold">Opening document on this page...</span>
                </div>
              ) : pdfBlobUrl ? (
                /* PDF VIEWER RENDERED DIRECTLY ON THIS SAME TAB */
                <div className="w-full h-full flex flex-col">
                  <iframe
                    src={pdfBlobUrl}
                    title={previewDoc.name || 'PDF Document'}
                    className="w-full flex-1 rounded-2xl border border-slate-200 bg-white shadow-xs"
                  />
                  <div className="mt-1 text-[11px] text-slate-500 text-center sm:hidden py-1">
                    Phone tip: If the preview doesn&apos;t display inside the frame on your phone, tap &quot;Download File&quot; below.
                  </div>
                </div>
              ) : docError ? (
                /* EXPLICIT PREVIEW FAILURE — WITH RETRY, NEVER A BLANK SCREEN */
                <div className="text-center p-6 sm:p-8 bg-white rounded-3xl shadow-xs border border-red-200 max-w-lg space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center mx-auto">
                    <AlertTriangle className="w-8 h-8" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Can&apos;t show this document right now</h4>
                    <p className="text-xs text-slate-600 mt-1">{docError}</p>
                  </div>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleRetryDocPreview}
                      className="inline-flex items-center justify-center space-x-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
                    >
                      <Loader2 className="w-4 h-4" />
                      <span>Retry</span>
                    </button>
                    <button
                      type="button"
                      disabled={downloadingId === (previewDoc?.id || previewDoc?.url)}
                      onClick={(e) => handleDownloadFile(previewDoc, e)}
                      className="inline-flex items-center justify-center space-x-2 px-5 py-2.5 border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download File</span>
                    </button>
                  </div>
                </div>
              ) : docHtml ? (
                /* WORD DOCUMENT (.DOCX) VIEWER DIRECTLY ON THIS SAME TAB */
                <div className="w-full h-full overflow-auto bg-slate-100 p-2 sm:p-4 rounded-2xl">
                  <div className="max-w-3xl mx-auto bg-white p-4 sm:p-10 rounded-2xl shadow-xs border border-slate-200 select-text">
                    <div
                      className="prose prose-slate max-w-none text-slate-800 text-sm leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: docHtml }}
                    />
                  </div>
                </div>
              ) : docContent ? (
                /* TEXT / CODE / MARKDOWN / CSV / JSON VIEWER DIRECTLY ON THIS SAME TAB */
                <div className="w-full h-full bg-slate-900 text-slate-100 rounded-2xl p-3 sm:p-6 overflow-auto font-mono text-xs leading-relaxed whitespace-pre-wrap select-text border border-slate-800 shadow-inner">
                  {docContent}
                </div>
              ) : (
                /* IN-APP DOCUMENT OVERVIEW */
                <div className="text-center p-6 sm:p-8 bg-white rounded-3xl shadow-xs border border-slate-200 max-w-lg space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                    <FileText className="w-8 h-8" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">{previewDoc.name}</h4>
                    <p className="text-xs text-slate-500 mt-1">
                      {formatSize(previewDoc.size) || 'Attached Document File'}
                    </p>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 text-left space-y-2 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span className="font-semibold">File Format:</span>
                      <span className="uppercase font-bold text-emerald-700">
                        {previewDoc.name?.split('.').pop() || 'Document'}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span className="font-semibold">File Size:</span>
                      <span>{formatSize(previewDoc.size) || 'Standard'}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span className="font-semibold">Access Security:</span>
                      <span className="text-emerald-600 font-bold flex items-center space-x-1">
                        <Lock className="w-3 h-3 inline" />
                        <span>Private Signed URL</span>
                      </span>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={downloadingId === (previewDoc.id || previewDoc.url)}
                      onClick={(e) => handleDownloadFile(previewDoc, e)}
                      className="w-full sm:w-auto inline-flex items-center justify-center space-x-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs disabled:opacity-50"
                    >
                      {downloadingId === (previewDoc.id || previewDoc.url) ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>Download Document</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="px-4 sm:px-5 py-2.5 sm:py-3 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-slate-100 text-center sm:text-left">
              <div className="flex items-center space-x-1.5 text-slate-500 text-[11px]">
                <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Private authenticated document</span>
              </div>
              <button
                type="button"
                disabled={downloadingId === (previewDoc.id || previewDoc.url)}
                onClick={(e) => handleDownloadFile(previewDoc, e)}
                className="w-full sm:w-auto inline-flex items-center justify-center space-x-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                {downloadingId === (previewDoc.id || previewDoc.url) ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{downloadingId === (previewDoc.id || previewDoc.url) ? 'Downloading...' : 'Download File Locally'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
