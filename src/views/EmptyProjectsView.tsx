import React, { useRef, useState } from 'react';
import { FolderGit2, FolderOpen, FolderSync, Plus, Sparkles, Upload } from 'lucide-react';
import { AdoptRepoModal } from '../components/common/AdoptRepoModal';
import { useProjectStore } from '../store/ProjectStoreContext';
import {
  importProjectJsonFile,
  openProjectFromFile,
  supportsFileSystemAccess,
} from '../store/storage';
import { supportsDirectoryAccess } from '../store/folderSync';

export const EmptyProjectsView: React.FC = () => {
  const {
    createProject,
    loadSampleProject,
    importProject,
    setFileHandle,
    openProjectFromFolder,
    pushToast,
  } = useProjectStore();
  const [name, setName] = useState('');
  const [adoptOpen, setAdoptOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasFsAccess = supportsFileSystemAccess();
  const hasDirAccess = supportsDirectoryAccess();

  const handleCreate = () => {
    createProject(name.trim() || 'Untitled Spec');
    setName('');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await importProjectJsonFile(file);
    if (!res.ok) {
      pushToast(`Import failed: ${res.error}`, 'error');
      return;
    }
    importProject(res.project);
  };

  const handleOpenLocalFile = async () => {
    const res = await openProjectFromFile();
    if (!res.ok) {
      if (!res.cancelled) pushToast(res.error, 'error');
      return;
    }
    importProject(res.project);
    setFileHandle(res.handle);
    pushToast(`Opened local file ${res.handle.name ?? ''}`.trim(), 'success');
  };

  return (
    <div className="min-h-full flex items-center justify-center p-6 qs-blueprint-bg">
      <div className="w-full max-w-lg rounded-2xl border qs-border qs-panel shadow-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-2 text-center">
          <div className="mx-auto inline-flex items-center justify-center w-12 h-12 rounded-xl border border-cyan-500/50 bg-cyan-500/10 text-cyan-400 font-mono text-base font-bold">
            SS
          </div>
          <h1 className="text-xl font-bold tracking-tight">No specs yet</h1>
          <p className="text-xs sm:text-sm qs-muted">
            Create a blank specification, load the sample <strong>RustCalc</strong> project, open a
            linked repo folder, or import an existing <code className="font-mono">.slothspecs.json</code>{' '}
            (or legacy <code className="font-mono">.quickspecs.json</code>) file.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="empty-new-spec-name" className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
            New Spec
          </label>
          <div className="flex gap-2">
            <input
              id="empty-new-spec-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreate();
              }}
              placeholder="Spec name (e.g. Inventory Tracker)"
              className="qs-input"
            />
            <button type="button" onClick={handleCreate} className="qs-btn qs-btn-primary shrink-0">
              <Plus className="w-4 h-4" />
              Create Spec
            </button>
          </div>
        </div>

        <div className="pt-2 border-t qs-border-subtle flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={loadSampleProject}
            className="qs-btn border-cyan-500/40 text-cyan-700 dark:text-cyan-300"
          >
            <Sparkles className="w-4 h-4" />
            Load Sample Project
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportJson}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="qs-btn"
          >
            <Upload className="w-4 h-4" />
            Import JSON
          </button>

          {hasFsAccess && (
            <button type="button" onClick={handleOpenLocalFile} className="qs-btn">
              <FolderOpen className="w-4 h-4" />
              Open Local File
            </button>
          )}

          {hasDirAccess && (
            <button
              type="button"
              onClick={() => void openProjectFromFolder()}
              className="qs-btn"
            >
              <FolderSync className="w-4 h-4" />
              Open Repo Folder
            </button>
          )}

          <button
            type="button"
            data-testid="adopt-repo-btn"
            onClick={() => setAdoptOpen(true)}
            className="qs-btn border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
          >
            <FolderGit2 className="w-4 h-4" />
            Adopt Existing Repo
          </button>
        </div>
      </div>
      <AdoptRepoModal
        open={adoptOpen}
        defaultProjectName={name}
        onClose={() => setAdoptOpen(false)}
        onCopySuccess={() => pushToast('Copied Adopt Existing Repo prompt to clipboard', 'success')}
      />
    </div>
  );
};
