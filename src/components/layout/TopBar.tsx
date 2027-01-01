import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  Download,
  FolderGit2,
  FolderOpen,
  FolderSync,
  HelpCircle,
  Menu,
  Moon,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Unlink,
  Upload,
} from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import {
  exportProjectJsonFile,
  importProjectJsonFile,
  openProjectFromFile,
  saveProjectToFile,
  supportsFileSystemAccess,
} from '../../store/storage';
import { supportsDirectoryAccess } from '../../store/folderSync';
import { QuickHelpModal } from '../common/QuickHelpModal';
import { CopyLinkButton } from '../common/CopyLinkButton';
import { EjectModal } from '../common/EjectModal';
import { AdoptRepoModal } from '../common/AdoptRepoModal';

interface TopBarProps {
  onOpenMobileNav: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({ onOpenMobileNav }) => {
  const {
    projects,
    activeProject,
    project,
    switchProject,
    createProject,
    duplicateActiveProject,
    renameActiveProject,
    deleteProject,
    loadSampleProject,
    importProject,
    canUndo,
    canRedo,
    undo,
    redo,
    theme,
    toggleTheme,
    setSearchOpen,
    fileHandle,
    setFileHandle,
    folderStatus,
    folderName,
    lastFolderSyncAt,
    linkProjectFolder,
    reconnectProjectFolder,
    syncFolderNow,
    reloadFolderNow,
    unlinkProjectFolder,
    ejectProjectFolder,
    lastSavedAt,
    storageBackend,
    pushToast,
  } = useProjectStore();

  const [menuOpen, setMenuOpen] = useState(false);
  const [folderMenuOpen, setFolderMenuOpen] = useState(false);
  const [ejectModalOpen, setEjectModalOpen] = useState(false);
  const [ejecting, setEjecting] = useState(false);
  const [adoptOpen, setAdoptOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [renameVal, setRenameVal] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasFsAccess = supportsFileSystemAccess();
  const hasDirAccess = supportsDirectoryAccess();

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

  const handleOpenFsFile = async () => {
    const res = await openProjectFromFile();
    if (!res.ok) {
      if (!res.cancelled) pushToast(res.error, 'error');
      return;
    }
    importProject(res.project);
    setFileHandle(res.handle);
    pushToast(`Opened local file ${res.handle.name ?? ''}`.trim(), 'success');
  };

  const handleSaveFsFile = async () => {
    const res = await saveProjectToFile(project, fileHandle);
    if (!res.ok) {
      if (!res.cancelled) pushToast(res.error, 'error');
      return;
    }
    setFileHandle(res.handle);
    pushToast(`Saved to local file ${res.handle.name ?? ''}`.trim(), 'success');
  };

  return (
    <header className="shrink-0 h-13 px-2.5 sm:px-4 border-b qs-border-subtle qs-panel flex items-center justify-between gap-2 z-30">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden qs-btn !p-2 min-h-[38px] min-w-[38px]"
          aria-label="Open menu"
        >
          <Menu className="w-4 h-4" />
        </button>

        {/* Project switcher */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setMenuOpen((v) => !v);
              setRenameVal(activeProject?.name ?? '');
            }}
            className="qs-btn !py-1.5 !px-2.5 max-w-[200px] sm:max-w-[260px]"
          >
            <span className="font-semibold truncate">{activeProject ? activeProject.name : 'No specs'}</span>
            <ChevronDown className="w-3.5 h-3.5 qs-muted shrink-0" />
          </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute left-0 mt-1.5 w-80 max-w-[90vw] z-50 rounded-xl border qs-border qs-panel shadow-2xl p-3 space-y-3">
                <div className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider qs-muted">
                    Projects ({projects.length})
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1">
                    {projects.length === 0 ? (
                      <div className="text-xs qs-muted px-2 py-2 italic">No specs yet.</div>
                    ) : (
                      projects.map((p) => (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-xs ${
                            activeProject?.id === p.id
                              ? 'bg-cyan-500/15 border border-cyan-500/35'
                              : 'hover:bg-slate-500/10'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              switchProject(p.id);
                              setMenuOpen(false);
                            }}
                            className="text-left flex-1 min-w-0 truncate font-medium cursor-pointer"
                          >
                            {p.name}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete project ${p.name}`}
                            onClick={() => deleteProject(p.id)}
                            className="p-1 qs-muted hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="border-t qs-border-subtle pt-2.5 space-y-2">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="New project name..."
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newName.trim()) {
                          createProject(newName);
                          setNewName('');
                          setMenuOpen(false);
                        }
                      }}
                      className="qs-input !py-1 !text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        createProject(newName || 'Untitled Spec');
                        setNewName('');
                        setMenuOpen(false);
                      }}
                      className="qs-btn qs-btn-primary !py-1 !px-2"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {activeProject && (
                    <>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="Rename active..."
                          value={renameVal}
                          onChange={(e) => setRenameVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && renameVal.trim()) {
                              renameActiveProject(renameVal);
                              setMenuOpen(false);
                            }
                          }}
                          className="qs-input !py-1 !text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            renameActiveProject(renameVal);
                            setMenuOpen(false);
                          }}
                          className="qs-btn !py-1 !px-2 !text-xs"
                        >
                          Rename
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          duplicateActiveProject();
                          setMenuOpen(false);
                        }}
                        className="qs-btn w-full !text-xs"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Duplicate Active Project
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setAdoptOpen(true);
                    }}
                    className="qs-btn w-full !text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                  >
                    <FolderGit2 className="w-3.5 h-3.5" />
                    Adopt Existing Repo Prompt...
                  </button>
                </div>

                <div className="text-[10px] font-mono qs-muted pt-1 border-t qs-border-subtle flex items-center justify-between">
                  <span>Store: {storageBackend}</span>
                  <span>{lastSavedAt ? `Saved ${lastSavedAt}` : 'Auto-save on'}</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Quick Search */}
        <button
          type="button"
          disabled={!activeProject}
          onClick={() => setSearchOpen(true)}
          className="qs-btn !py-1.5 !px-2.5 hidden sm:inline-flex"
          title="Quick Search (Ctrl/Cmd+K)"
        >
          <Search className="w-3.5 h-3.5 qs-muted" />
          <span className="qs-muted hidden md:inline">Search</span>
          <kbd className="hidden md:inline font-mono text-[10px] px-1 rounded qs-surface-2 border qs-border-subtle qs-muted">
            ⌘K
          </kbd>
        </button>
        <button
          type="button"
          disabled={!activeProject}
          onClick={() => setSearchOpen(true)}
          className="qs-btn !p-2 sm:hidden"
          aria-label="Quick Search"
        >
          <Search className="w-4 h-4" />
        </button>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="hidden md:flex items-center gap-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            className="qs-btn !p-1.5"
            title="Undo (Ctrl/Cmd+Z)"
            aria-label="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            className="qs-btn !p-1.5"
            title="Redo (Ctrl/Cmd+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={loadSampleProject}
          className="qs-btn !py-1.5 !px-2.5 border-cyan-500/40 text-cyan-700 dark:text-cyan-300"
          title="Load RustCalc sample project"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Load Sample</span>
        </button>

        {activeProject && (
          <CopyLinkButton size="sm" className="!px-2 hidden sm:inline-flex" />
        )}

        {activeProject && hasDirAccess && (
          <div className="relative hidden md:block">
            {folderStatus === 'unlinked' ? (
              <button
                type="button"
                onClick={() => void linkProjectFolder()}
                className="qs-btn !py-1.5 !px-2"
                title="Link local repo folder for docs/sloth-specs.json sync"
              >
                <FolderSync className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Link Folder</span>
              </button>
            ) : folderStatus === 'needs-permission' ? (
              <button
                type="button"
                onClick={() => void reconnectProjectFolder()}
                className="qs-btn !py-1.5 !px-2 border-amber-500/50 text-amber-700 dark:text-amber-300"
                title={`Reconnect to ${folderName ?? 'linked folder'}`}
              >
                <FolderSync className="w-3.5 h-3.5" />
                <span className="max-w-[110px] truncate hidden xl:inline">
                  Reconnect {folderName ?? ''}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setFolderMenuOpen((v) => !v)}
                  className={`qs-btn !py-1.5 !px-2 ${
                    folderStatus === 'error'
                      ? 'border-rose-500/50 text-rose-700 dark:text-rose-300'
                      : 'border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                  }`}
                  title={`Linked folder: ${folderName ?? ''} (${lastFolderSyncAt ?? 'synced'})`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      folderStatus === 'error'
                        ? 'bg-rose-400'
                        : folderStatus === 'syncing'
                          ? 'bg-cyan-400 animate-pulse'
                          : 'bg-emerald-400'
                    }`}
                  />
                  <span className="max-w-[100px] truncate hidden xl:inline">
                    {folderName ?? 'Folder'}
                  </span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>
                {folderMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setFolderMenuOpen(false)} />
                    <div className="absolute right-0 mt-1.5 w-60 z-50 rounded-xl border qs-border qs-panel shadow-2xl p-2 space-y-1 text-xs">
                      <div className="px-2 py-1 border-b qs-border-subtle">
                        <div className="font-semibold truncate">{folderName}</div>
                        <div className="text-[10px] font-mono qs-muted">
                          {folderStatus === 'syncing'
                            ? 'Syncing...'
                            : lastFolderSyncAt
                              ? `Synced ${lastFolderSyncAt}`
                              : 'docs/sloth-specs.json'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFolderMenuOpen(false);
                          void syncFolderNow();
                        }}
                        className="qs-btn w-full justify-start !text-xs !py-1.5"
                      >
                        <FolderSync className="w-3.5 h-3.5" />
                        Sync Now
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFolderMenuOpen(false);
                          void reloadFolderNow();
                        }}
                        className="qs-btn w-full justify-start !text-xs !py-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Reload from Disk
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFolderMenuOpen(false);
                          void unlinkProjectFolder();
                        }}
                        className="qs-btn w-full justify-start !text-xs !py-1.5"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        Unlink Folder
                      </button>
                      <div className="border-t qs-border-subtle pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setFolderMenuOpen(false);
                            setEjectModalOpen(true);
                          }}
                          className="qs-btn qs-btn-danger w-full justify-start !text-xs !py-1.5"
                        >
                          Eject Sloth Specs...
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {hasFsAccess && (
          <div className="hidden xl:flex items-center gap-1">
            <button
              type="button"
              onClick={handleOpenFsFile}
              className="qs-btn !py-1.5 !px-2"
              title="Open local .slothspecs.json file"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Open</span>
            </button>
            <button
              type="button"
              disabled={!activeProject}
              onClick={handleSaveFsFile}
              className="qs-btn !py-1.5 !px-2"
              title={fileHandle?.name ? `Save to ${fileHandle.name}` : 'Save to local file'}
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          </div>
        )}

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
          className="qs-btn !p-1.5 sm:!px-2"
          title="Import .slothspecs.json (or legacy .quickspecs.json)"
          aria-label="Import JSON"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Import</span>
        </button>
        <button
          type="button"
          disabled={!activeProject}
          onClick={() => {
            if (!activeProject) return;
            exportProjectJsonFile(project);
            pushToast(`Exported ${project.slug}.slothspecs.json`, 'success');
          }}
          className="qs-btn !p-1.5 sm:!px-2"
          title="Export .slothspecs.json"
          aria-label="Export JSON"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">JSON</span>
        </button>

        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="qs-btn !p-1.5"
          title="Help & Shortcuts"
          aria-label="Help & Shortcuts"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="qs-btn !p-1.5"
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
      <QuickHelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      <AdoptRepoModal
        open={adoptOpen}
        defaultProjectName={activeProject?.name ?? ''}
        defaultDocsDir={activeProject?.docsDir}
        baseUrl={activeProject?.specAppUrl}
        onClose={() => setAdoptOpen(false)}
        onCopySuccess={() => pushToast('Copied Adopt Existing Repo prompt to clipboard', 'success')}
      />
      <EjectModal
        open={ejectModalOpen}
        mode="folder"
        folderName={folderName}
        busy={ejecting}
        onCancel={() => setEjectModalOpen(false)}
        onConfirm={async (strategy) => {
          setEjecting(true);
          try {
            const ok = await ejectProjectFolder(strategy);
            if (ok) setEjectModalOpen(false);
          } finally {
            setEjecting(false);
          }
        }}
      />
    </header>
  );
};
