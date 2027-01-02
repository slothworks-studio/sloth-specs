import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode,
  FileJson,
  FileText,
  FolderArchive,
  FolderGit2,
  FolderSync,
  Home,
  LogOut,
  RefreshCw,
  Search,
  Unlink,
} from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import {
  buildWikiZipBlob,
  generateSingleFileMarkdown,
  generateWikiFiles,
  type ExportFile,
} from '../engine/exporters';
import { DEFAULT_SPEC_APP_URL } from '../model/deepLinks';
import { BRANDED_DOCS_DIR, DEFAULT_DOCS_DIR, normalizeDocsDir } from '../model/ids';
import { triggerDownload } from '../store/storage';
import { supportsDirectoryAccess } from '../store/folderSync';
import { headingAnchor, WikiDocPreview } from '../components/common/WikiDocPreview';
import { EjectModal } from '../components/common/EjectModal';
import { AdoptRepoModal } from '../components/common/AdoptRepoModal';

const SINGLE_FILE_KEY = '__SINGLE_FILE_MARKDOWN__';

interface FileGroup {
  label: string;
  files: ExportFile[];
}

function groupWikiFiles(files: ExportFile[]): FileGroup[] {
  const groups: Record<string, ExportFile[]> = {
    Root: [],
    'Core Docs': [],
    Features: [],
    Pages: [],
    'Wireframes & Graphs': [],
    Assets: [],
    'Canonical Spec': [],
  };

  for (const f of files) {
    if (f.path === 'AGENTS.md') {
      groups.Root.push(f);
    } else if (
      f.path === 'sloth-specs.json' ||
      f.path.endsWith('/sloth-specs.json') ||
      (f.kind === 'json' &&
        (f.path.includes('/features/') || f.path.includes('/components/') || f.path.includes('/shells/')))
    ) {
      groups['Canonical Spec'].push(f);
    } else if (f.path.includes('/features/')) {
      groups.Features.push(f);
    } else if (f.path.includes('/pages/')) {
      groups.Pages.push(f);
    } else if (f.path.includes('/wireframes/')) {
      groups['Wireframes & Graphs'].push(f);
    } else if (f.path.includes('/assets/')) {
      groups.Assets.push(f);
    } else {
      groups['Core Docs'].push(f);
    }
  }

  return Object.entries(groups)
    .filter(([, list]) => list.length > 0)
    .map(([label, list]) => ({ label, files: list }));
}

export const ExportView: React.FC = () => {
  const {
    project,
    updateProject,
    jumpToEntity,
    pushToast,
    folderStatus,
    folderName,
    lastFolderSyncAt,
    linkProjectFolder,
    reconnectProjectFolder,
    syncFolderNow,
    reloadFolderNow,
    unlinkProjectFolder,
    ejectProjectFolder,
  } = useProjectStore();

  const hasDirAccess = supportsDirectoryAccess();
  const wikiFiles = useMemo(() => generateWikiFiles(project), [project]);
  const singleMd = useMemo(() => generateSingleFileMarkdown(project), [project]);

  const [history, setHistory] = useState<string[]>(['AGENTS.md']);
  const [histIdx, setHistIdx] = useState(0);
  const [docMode, setDocMode] = useState<'preview' | 'raw'>('preview');
  const [showRawSvg, setShowRawSvg] = useState(false);
  const [fileFilter, setFileFilter] = useState('');
  const [copied, setCopied] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [ejectModalOpen, setEjectModalOpen] = useState(false);
  const [ejecting, setEjecting] = useState(false);
  const [adoptOpen, setAdoptOpen] = useState(false);
  const previewPaneRef = useRef<HTMLDivElement | null>(null);
  const effectiveDocsDir = normalizeDocsDir(project.docsDir);

  const selectedPath = history[histIdx] ?? 'AGENTS.md';

  const selectedFile = useMemo(() => {
    if (selectedPath === SINGLE_FILE_KEY) {
      return {
        path: `${project.slug || 'project'}-spec.md (Combined Single-File)`,
        content: singleMd,
        kind: 'markdown' as const,
      };
    }
    return wikiFiles.find((f) => f.path === selectedPath) ?? wikiFiles[0];
  }, [selectedPath, wikiFiles, singleMd, project.slug]);

  const filteredGroups = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    const list = q
      ? wikiFiles.filter((f) => f.path.toLowerCase().includes(q))
      : wikiFiles;
    return groupWikiFiles(list);
  }, [wikiFiles, fileFilter]);

  const navigateTo = (path: string, anchor: string | null = null) => {
    setShowRawSvg(false);
    if (path !== selectedPath) {
      setHistory((prev) => [...prev.slice(0, histIdx + 1), path]);
      setHistIdx((prev) => prev + 1);
    }
    window.setTimeout(() => {
      const container = previewPaneRef.current;
      if (!container) return;
      if (anchor) {
        const cleanAnchor = headingAnchor(anchor);
        const targetEl =
          container.querySelector(`#wiki-h-${CSS.escape(cleanAnchor)}`) ??
          container.querySelector(`[id*="${CSS.escape(cleanAnchor)}"]`);
        if (targetEl instanceof HTMLElement) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
      container.scrollTop = 0;
    }, 40);
  };

  const canGoBack = histIdx > 0;
  const canGoForward = histIdx < history.length - 1;

  const handleDownloadZip = async () => {
    setZipping(true);
    try {
      const blob = await buildWikiZipBlob(project);
      triggerDownload(blob, `${project.slug || 'project'}-specs.zip`, 'application/zip');
      pushToast(`Downloaded ${project.slug || 'project'}-specs.zip (${wikiFiles.length} files)`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'ZIP export failed', 'error');
    } finally {
      setZipping(false);
    }
  };

  const handleDownloadEjectedZip = async () => {
    setEjecting(true);
    try {
      const blob = await buildWikiZipBlob(project, { standalone: true });
      triggerDownload(blob, `${project.slug || 'project'}-docs-standalone.zip`, 'application/zip');
      pushToast(`Downloaded standalone docs ZIP (ejected)`, 'success');
      setEjectModalOpen(false);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Ejected ZIP export failed', 'error');
    } finally {
      setEjecting(false);
    }
  };

  const handleDownloadSingleMd = () => {
    triggerDownload(singleMd, `${project.slug || 'project'}-spec.md`, 'text/markdown;charset=utf-8');
    pushToast(`Downloaded ${project.slug || 'project'}-spec.md`, 'success');
  };

  const handleCopySingleMd = async () => {
    try {
      await navigator.clipboard.writeText(singleMd);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = singleMd;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    pushToast('Copied single-file Markdown to clipboard', 'success');
    window.setTimeout(() => setCopied(false), 2000);
  };

  const ejectMode: 'folder' | 'zip' =
    hasDirAccess && folderStatus !== 'unlinked' ? 'folder' : 'zip';

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Header actions */}
      <div className="shrink-0 p-4 border-b qs-border-subtle qs-panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Export Studio</h2>
            <p className="text-xs qs-muted">
              {wikiFiles.length} wiki bundle files — browse rendered docs interactively or export
              100% client-side.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleCopySingleMd} className="qs-btn">
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied MD' : 'Copy Single-File MD'}
            </button>
            <button type="button" onClick={handleDownloadSingleMd} className="qs-btn">
              <Download className="w-4 h-4" />
              Download .md
            </button>
            <button
              type="button"
              disabled={zipping}
              onClick={handleDownloadZip}
              className="qs-btn qs-btn-primary"
            >
              <FolderArchive className="w-4 h-4" />
              {zipping ? 'Building ZIP...' : 'Download Wiki ZIP'}
            </button>
          </div>
        </div>

        {/* Repo Folder Sync, Deep Links, Docs Folder & Eject strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t qs-border-subtle text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <label
                htmlFor="spec-app-base-url"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted shrink-0"
              >
                Deep-Link URL
              </label>
              <input
                id="spec-app-base-url"
                type="text"
                aria-label="Spec App Base URL"
                value={project.specAppUrl ?? ''}
                placeholder={DEFAULT_SPEC_APP_URL}
                onChange={(e) =>
                  updateProject(
                    (prev) => ({
                      ...prev,
                      specAppUrl: e.target.value,
                    }),
                    { coalesceKey: 'spec-app-url' },
                  )
                }
                className="qs-input !py-1 !text-xs font-mono max-w-[220px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <label
                htmlFor="spec-docs-dir"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted shrink-0"
              >
                Docs Folder
              </label>
              <input
                id="spec-docs-dir"
                type="text"
                aria-label="Docs folder path"
                value={project.docsDir ?? ''}
                placeholder={DEFAULT_DOCS_DIR}
                onChange={(e) =>
                  updateProject(
                    (prev) => ({
                      ...prev,
                      docsDir: e.target.value,
                    }),
                    { coalesceKey: 'spec-docs-dir' },
                  )
                }
                className="qs-input !py-1 !text-xs font-mono w-36"
              />
              <button
                type="button"
                data-docs-dir-preset={DEFAULT_DOCS_DIR}
                onClick={() =>
                  updateProject((prev) => ({ ...prev, docsDir: undefined }))
                }
                className={`px-2 py-1 rounded border text-[10px] font-mono shrink-0 cursor-pointer ${
                  effectiveDocsDir === DEFAULT_DOCS_DIR
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-700 dark:text-cyan-300'
                    : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
                }`}
              >
                docs
              </button>
              <button
                type="button"
                data-docs-dir-preset={BRANDED_DOCS_DIR}
                onClick={() =>
                  updateProject((prev) => ({ ...prev, docsDir: BRANDED_DOCS_DIR }))
                }
                className={`px-2 py-1 rounded border text-[10px] font-mono shrink-0 cursor-pointer ${
                  effectiveDocsDir === BRANDED_DOCS_DIR
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                    : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
                }`}
              >
                docs/sloth-specs
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAdoptOpen(true)}
              className="qs-btn !py-1 !px-2.5 !text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              Adopt Repo Prompt
            </button>
            {hasDirAccess && (
              folderStatus === 'unlinked' ? (
                <button
                  type="button"
                  onClick={() => void linkProjectFolder()}
                  className="qs-btn !py-1 !px-2.5 !text-xs"
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  Link Repo Folder
                </button>
              ) : folderStatus === 'needs-permission' ? (
                <button
                  type="button"
                  onClick={() => void reconnectProjectFolder()}
                  className="qs-btn !py-1 !px-2.5 !text-xs border-amber-500/50 text-amber-700 dark:text-amber-300"
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  Reconnect {folderName}
                </button>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-mono">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    {folderName}
                    {lastFolderSyncAt ? ` · ${lastFolderSyncAt}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => void syncFolderNow()}
                    className="qs-btn !py-1 !px-2 !text-xs"
                  >
                    <FolderSync className="w-3.5 h-3.5" />
                    Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => void reloadFolderNow()}
                    className="qs-btn !py-1 !px-2 !text-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reload
                  </button>
                  <button
                    type="button"
                    onClick={() => void unlinkProjectFolder()}
                    className="qs-btn !py-1 !px-2 !text-xs"
                    aria-label="Unlink repo folder"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                  </button>
                </>
              )
            )}

            <button
              type="button"
              data-testid="eject-trigger-btn"
              onClick={() => setEjectModalOpen(true)}
              className="qs-btn qs-btn-danger !py-1 !px-2.5 !text-xs"
            >
              <LogOut className="w-3.5 h-3.5" />
              {ejectMode === 'folder' ? 'Eject Sloth Specs' : 'Eject as Standalone ZIP'}
            </button>
          </div>
        </div>
      </div>

      {/* Split tree + live preview */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <aside className="w-full md:w-80 shrink-0 border-b md:border-b-0 md:border-r qs-border-subtle qs-panel overflow-y-auto p-2 space-y-2 max-h-64 md:max-h-none">
          <div className="relative">
            <Search className="w-3.5 h-3.5 qs-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Filter export files"
              value={fileFilter}
              onChange={(e) => setFileFilter(e.target.value)}
              placeholder="Filter docs..."
              className="qs-input !pl-8 !py-1 !text-xs"
            />
          </div>

          <button
            type="button"
            onClick={() => navigateTo(SINGLE_FILE_KEY)}
            className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-2 text-xs cursor-pointer border ${
              selectedPath === SINGLE_FILE_KEY
                ? 'bg-emerald-500/15 border-emerald-500/40 font-semibold'
                : 'border-transparent hover:bg-slate-500/10 qs-muted'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">Combined Single-File Markdown</span>
          </button>

          {filteredGroups.map((group) => (
            <div key={group.label} className="space-y-0.5">
              <div className="px-2 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider qs-muted">
                {group.label} ({group.files.length})
              </div>
              {group.files.map((file) => {
                const active = selectedPath === file.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => navigateTo(file.path)}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-xs font-mono cursor-pointer border ${
                      active
                        ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-700 dark:text-cyan-200'
                        : 'border-transparent hover:bg-slate-500/10 qs-muted'
                    }`}
                  >
                    {file.kind === 'svg' || file.kind === 'html' ? (
                      <FileCode className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    ) : file.kind === 'json' ? (
                      <FileJson className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate">{file.path}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        <section className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <div className="px-3 sm:px-4 py-2 border-b qs-border-subtle qs-surface-2/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <button
                type="button"
                disabled={!canGoBack}
                onClick={() => setHistIdx((i) => Math.max(0, i - 1))}
                aria-label="Previous doc"
                className="qs-btn !p-1 shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canGoForward}
                onClick={() => setHistIdx((i) => Math.min(history.length - 1, i + 1))}
                aria-label="Next doc"
                className="qs-btn !p-1 shrink-0"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo('AGENTS.md')}
                aria-label="Go to AGENTS.md"
                title="Home (AGENTS.md)"
                className="qs-btn !p-1 shrink-0"
              >
                <Home className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-xs font-semibold truncate ml-1">
                {selectedFile.path}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-mono qs-muted hidden sm:inline">
                {selectedFile.content.length.toLocaleString()} chars
              </span>
              {(selectedFile.kind === 'markdown' || selectedFile.kind === 'html') && (
                <div className="inline-flex rounded-lg border qs-border-subtle overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setDocMode('preview')}
                    className={`px-2 py-1 text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                      docMode === 'preview'
                        ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-200'
                        : 'qs-muted hover:bg-slate-500/10'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocMode('raw')}
                    className={`px-2 py-1 text-[11px] font-medium flex items-center gap-1 cursor-pointer border-l qs-border-subtle ${
                      docMode === 'raw'
                        ? 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-200'
                        : 'qs-muted hover:bg-slate-500/10'
                    }`}
                  >
                    <Code2 className="w-3 h-3" />
                    Raw
                  </button>
                </div>
              )}
              {selectedFile.kind === 'html' && (
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([selectedFile.content], { type: 'text/html;charset=utf-8' });
                    const url = URL.createObjectURL(blob);
                    window.open(url, '_blank', 'noopener,noreferrer');
                    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
                  }}
                  className="qs-btn !py-1 !px-2 !text-[11px]"
                >
                  <ExternalLink className="w-3 h-3" />
                  Open in New Tab
                </button>
              )}
              {selectedFile.kind === 'svg' && (
                <button
                  type="button"
                  onClick={() => setShowRawSvg((v) => !v)}
                  className="qs-btn !py-1 !px-2 !text-[11px]"
                >
                  {showRawSvg ? <Eye className="w-3 h-3" /> : <Code2 className="w-3 h-3" />}
                  {showRawSvg ? 'Render SVG' : 'Raw SVG'}
                </button>
              )}
            </div>
          </div>

          <div ref={previewPaneRef} className="flex-1 overflow-auto p-4 qs-blueprint-bg">
            {selectedFile.kind === 'binary' && selectedFile.dataUrl ? (
              <div
                data-testid="export-image-preview"
                className="inline-block rounded-lg border qs-border qs-panel shadow-xl p-3 max-w-full"
              >
                <img
                  src={selectedFile.dataUrl}
                  alt={selectedFile.path}
                  className="max-w-full max-h-[70vh] object-contain rounded"
                />
              </div>
            ) : selectedFile.kind === 'svg' && !showRawSvg ? (
              <div
                data-testid="export-svg-preview"
                className="w-full max-w-5xl overflow-auto [&_svg]:block [&_svg]:max-w-full [&_svg]:h-auto [&_svg]:bg-white [&_svg]:rounded-lg [&_svg]:shadow-xl [&_svg]:p-2 [&_svg]:border [&_svg]:border-slate-300/60 [&_svg:not([width])]:w-full"
                dangerouslySetInnerHTML={{ __html: selectedFile.content }}
              />
            ) : selectedFile.kind === 'html' && docMode === 'preview' ? (
              <iframe
                sandbox="allow-scripts"
                srcDoc={selectedFile.content}
                title={selectedFile.path}
                data-testid="export-html-preview"
                className="w-full h-[70vh] max-w-5xl rounded-lg border qs-border shadow-xl bg-white"
              />
            ) : selectedFile.kind === 'markdown' && docMode === 'preview' ? (
              <WikiDocPreview
                currentPath={selectedPath === SINGLE_FILE_KEY ? 'AGENTS.md' : selectedFile.path}
                content={selectedFile.content}
                wikiFiles={wikiFiles}
                projectSlug={project.slug}
                onNavigate={navigateTo}
                onDeepLink={(entityId) => jumpToEntity(entityId)}
              />
            ) : (
              <pre
                data-testid="export-code-preview"
                className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words qs-panel rounded-lg p-4 max-w-5xl"
              >
                {selectedFile.content}
              </pre>
            )}
          </div>
        </section>
      </div>

      <AdoptRepoModal
        open={adoptOpen}
        defaultProjectName={project.name}
        defaultDocsDir={project.docsDir}
        baseUrl={project.specAppUrl}
        onClose={() => setAdoptOpen(false)}
        onCopySuccess={() => pushToast('Copied Adopt Existing Repo prompt to clipboard', 'success')}
      />

      <EjectModal
        open={ejectModalOpen}
        mode={ejectMode}
        folderName={folderName}
        busy={ejecting}
        onCancel={() => setEjectModalOpen(false)}
        onConfirm={async (strategy) => {
          if (ejectMode === 'folder') {
            setEjecting(true);
            try {
              const ok = await ejectProjectFolder(strategy);
              if (ok) setEjectModalOpen(false);
            } finally {
              setEjecting(false);
            }
          } else {
            await handleDownloadEjectedZip();
          }
        }}
      />
    </div>
  );
};
