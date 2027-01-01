import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, FileCode, FileText, FolderArchive } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import {
  buildWikiZipBlob,
  generateSingleFileMarkdown,
  generateWikiFiles,
} from '../engine/exporters';
import { triggerDownload } from '../store/storage';

const SINGLE_FILE_KEY = '__SINGLE_FILE_MARKDOWN__';

export const ExportView: React.FC = () => {
  const { project, pushToast } = useProjectStore();
  const wikiFiles = useMemo(() => generateWikiFiles(project), [project]);
  const singleMd = useMemo(() => generateSingleFileMarkdown(project), [project]);
  const [selectedPath, setSelectedPath] = useState<string>('AGENTS.md');
  const [showRawSvg, setShowRawSvg] = useState(false);
  const [copied, setCopied] = useState(false);
  const [zipping, setZipping] = useState(false);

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

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Header actions */}
      <div className="shrink-0 p-4 border-b qs-border-subtle qs-panel flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">Export Studio</h2>
          <p className="text-xs qs-muted">
            {wikiFiles.length} wiki bundle files ready — 100% client-side generation with zero network calls.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopySingleMd}
            className="qs-btn"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied MD' : 'Copy Single-File MD'}
          </button>
          <button
            type="button"
            onClick={handleDownloadSingleMd}
            className="qs-btn"
          >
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

      {/* Split tree + live preview */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        <aside className="w-full md:w-80 shrink-0 border-b md:border-b-0 md:border-r qs-border-subtle qs-panel overflow-y-auto p-2 space-y-1 max-h-60 md:max-h-none">
          <button
            type="button"
            onClick={() => {
              setSelectedPath(SINGLE_FILE_KEY);
              setShowRawSvg(false);
            }}
            className={`w-full text-left px-2.5 py-2 rounded-lg flex items-center gap-2 text-xs cursor-pointer border ${
              selectedPath === SINGLE_FILE_KEY
                ? 'bg-emerald-500/15 border-emerald-500/40 font-semibold'
                : 'border-transparent hover:bg-slate-500/10 qs-muted'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">Combined Single-File Markdown</span>
          </button>

          <div className="px-2 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider qs-muted">
            Wiki ZIP Bundle ({wikiFiles.length} files)
          </div>

          {wikiFiles.map((file) => {
            const active = selectedPath === file.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => {
                  setSelectedPath(file.path);
                  setShowRawSvg(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-xs font-mono cursor-pointer border ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-700 dark:text-cyan-200'
                    : 'border-transparent hover:bg-slate-500/10 qs-muted'
                }`}
              >
                {file.kind === 'svg' ? (
                  <FileCode className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span className="truncate">{file.path}</span>
              </button>
            );
          })}
        </aside>

        <section className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <div className="px-4 py-2 border-b qs-border-subtle qs-surface-2/50 flex items-center justify-between gap-2 shrink-0">
            <span className="font-mono text-xs font-semibold truncate">{selectedFile.path}</span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono qs-muted">
                {selectedFile.content.length.toLocaleString()} chars
              </span>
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

          <div className="flex-1 overflow-auto p-4 qs-blueprint-bg">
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
    </div>
  );
};
