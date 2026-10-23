import React, { useRef } from 'react';
import {
  Upload,
  Image as ImageIcon,
  FileText,
  Video,
  X
} from 'lucide-react';

export const FileUploadInput = ({
  files = [],
  onFilesChange,
  disabled = false,
  maxFiles = 10,
}) => {
  const fileInputRef = useRef(null);

  const getFileType = (file) => {
    const mime = file.type?.toLowerCase() || '';
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (
      mime.startsWith('image/') ||
      ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(ext)
    ) {
      return 'image';
    }
    if (
      mime.startsWith('video/') ||
      ['mp4', 'webm', 'mov', 'ogg', 'mkv'].includes(ext)
    ) {
      return 'video';
    }
    return 'document';
  };

  const formatSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleFileSelect = (e) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;

    // Append new files without duplicates by name and size
    const newFiles = [...files];
    selected.forEach((newF) => {
      const exists = newFiles.some(
        (f) => f.name === newF.name && f.size === newF.size
      );
      if (!exists && newFiles.length < maxFiles) {
        newFiles.push(newF);
      }
    });

    onFilesChange(newFiles);
    // Reset input so same file could be selected again if needed
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemoveFile = (index) => {
    const newFiles = files.filter((_, i) => i !== index);
    onFilesChange(newFiles);
  };

  return (
    <div className="space-y-3">
      {/* Hidden native input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        disabled={disabled}
        onChange={handleFileSelect}
        accept="image/*,video/*,.pdf,.doc,.docx,.txt,.ppt,.pptx,.xls,.xlsx"
        className="hidden"
      />

      {/* Upload action bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center space-x-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer border border-slate-200 disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5 text-indigo-600" />
          <span>Upload Media or Documents</span>
        </button>

        <span className="text-[11px] text-slate-400">
          Upload single or multiple images, documents, or videos
        </span>
      </div>

      {/* Staged files preview */}
      {files.length > 0 && (
        <div className="space-y-1.5 bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
          <div className="flex items-center justify-between px-1 text-[11px] font-bold text-slate-600">
            <span>Selected Files ({files.length})</span>
            <button
              type="button"
              onClick={() => onFilesChange([])}
              className="text-red-500 hover:text-red-700 text-[10px] cursor-pointer"
            >
              Clear All
            </button>
          </div>

          <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
            {files.map((file, idx) => {
              const fType = getFileType(file);
              return (
                <div
                  key={`${file.name}-${idx}`}
                  className="py-1.5 px-2 flex items-center justify-between text-xs hover:bg-white rounded-lg transition-colors gap-2"
                >
                  <div className="flex items-center space-x-2 truncate">
                    {fType === 'image' ? (
                      <span className="p-1 rounded bg-blue-100 text-blue-700 shrink-0">
                        <ImageIcon className="w-3.5 h-3.5" />
                      </span>
                    ) : fType === 'video' ? (
                      <span className="p-1 rounded bg-purple-100 text-purple-700 shrink-0">
                        <Video className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <span className="p-1 rounded bg-emerald-100 text-emerald-700 shrink-0">
                        <FileText className="w-3.5 h-3.5" />
                      </span>
                    )}

                    <span className="truncate font-medium text-slate-800" title={file.name}>
                      {file.name}
                    </span>

                    <span className="text-[10px] text-slate-400 shrink-0">
                      ({formatSize(file.size)})
                    </span>

                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.2 rounded uppercase shrink-0 ${
                        fType === 'image'
                          ? 'bg-blue-50 text-blue-700'
                          : fType === 'video'
                          ? 'bg-purple-50 text-purple-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {fType}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveFile(idx)}
                    className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                    title="Remove file"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
