import React from 'react';
import { FolderSync, X } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';

export const FolderLinkConflictModal: React.FC = () => {
  const { pendingFolderLink, activeProject, confirmPendingFolderLink } = useProjectStore();

  if (!pendingFolderLink || !activeProject) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="folder-conflict-title"
      onClick={() => void confirmPendingFolderLink('cancel')}
    >
      <div
        className="w-full max-w-md rounded-2xl border qs-border qs-panel shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b qs-border-subtle">
          <div className="flex items-center gap-2 min-w-0">
            <FolderSync className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2 id="folder-conflict-title" className="text-sm font-bold truncate">
              Existing Spec Found in Folder
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void confirmPendingFolderLink('cancel')}
            className="qs-btn !p-1.5"
            aria-label="Cancel folder link"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-3 text-xs leading-relaxed">
          <p>
            <strong>{pendingFolderLink.folderName}</strong> already contains{' '}
            <code className="font-mono">{pendingFolderLink.path}</code> (
            <strong>{pendingFolderLink.existingProject.name}</strong>).
          </p>
          <p className="qs-muted">
            Choose whether to load that folder&apos;s spec into{' '}
            <strong>{activeProject.name}</strong> or overwrite the folder with your current in-browser spec.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3 border-t qs-border-subtle qs-surface-2/40">
          <button
            type="button"
            onClick={() => void confirmPendingFolderLink('cancel')}
            className="qs-btn !text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void confirmPendingFolderLink('overwrite')}
            className="qs-btn qs-btn-danger !text-xs"
          >
            Overwrite Folder
          </button>
          <button
            type="button"
            onClick={() => void confirmPendingFolderLink('load')}
            className="qs-btn qs-btn-primary !text-xs"
          >
            Load from Folder
          </button>
        </div>
      </div>
    </div>
  );
};
