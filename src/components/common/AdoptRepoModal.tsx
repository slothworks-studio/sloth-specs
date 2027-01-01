import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, FolderGit2, RotateCcw, X } from 'lucide-react';
import { buildAdoptRepoPrompt } from '../../engine/promptGenerator';
import { BRANDED_DOCS_DIR, DEFAULT_DOCS_DIR } from '../../model/ids';

interface AdoptRepoModalProps {
  open: boolean;
  defaultProjectName?: string;
  defaultDocsDir?: string;
  baseUrl?: string;
  onClose: () => void;
  onCopySuccess?: () => void;
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

export const AdoptRepoModal: React.FC<AdoptRepoModalProps> = ({
  open,
  defaultProjectName = '',
  defaultDocsDir = BRANDED_DOCS_DIR,
  baseUrl,
  onClose,
  onCopySuccess,
}) => {
  const [projectName, setProjectName] = useState(defaultProjectName);
  const [docsDir, setDocsDir] = useState(defaultDocsDir);
  const [includeDiscovery, setIncludeDiscovery] = useState(true);
  const [stageUncertain, setStageUncertain] = useState(true);
  const [editedText, setEditedText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProjectName(defaultProjectName);
    setDocsDir(defaultDocsDir || BRANDED_DOCS_DIR);
    setIncludeDiscovery(true);
    setStageUncertain(true);
    setEditedText(null);
    setCopied(false);
  }, [open, defaultProjectName, defaultDocsDir]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const generated = useMemo(
    () =>
      buildAdoptRepoPrompt({
        projectName,
        docsDir,
        baseUrl,
        includeCodebaseDiscovery: includeDiscovery,
        stageUncertainAsDrafts: stageUncertain,
      }),
    [projectName, docsDir, baseUrl, includeDiscovery, stageUncertain],
  );

  if (!open) return null;

  const activeText = editedText ?? generated;
  const isEdited = editedText !== null && editedText !== generated;

  const handleCopy = async () => {
    await copyText(activeText);
    setCopied(true);
    onCopySuccess?.();
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="adopt-repo-title"
      data-testid="adopt-repo-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border qs-border qs-panel shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b qs-border-subtle shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400 shrink-0">
              <FolderGit2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="adopt-repo-title" className="text-sm font-bold truncate">
                Adopt Existing Repo Prompt
              </h2>
              <p className="text-[11px] qs-muted truncate">
                Staged 3-pass prompt to wire an in-flight repo into Sloth Specs without overwriting existing docs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="qs-btn !p-1.5 shrink-0"
            aria-label="Close adopt repo dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b qs-border-subtle qs-surface-2/40 space-y-3 shrink-0 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="adopt-project-name"
                className="text-[10px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Project Name (optional)
              </label>
              <input
                id="adopt-project-name"
                type="text"
                value={projectName}
                onChange={(e) => {
                  setProjectName(e.target.value);
                  setEditedText(null);
                }}
                placeholder="e.g. Inventory Service"
                className="qs-input !py-1.5 !text-xs"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="adopt-docs-dir"
                className="text-[10px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Docs Folder Inside Repo
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="adopt-docs-dir"
                  type="text"
                  value={docsDir}
                  onChange={(e) => {
                    setDocsDir(e.target.value);
                    setEditedText(null);
                  }}
                  placeholder={BRANDED_DOCS_DIR}
                  className="qs-input !py-1.5 !text-xs font-mono flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => {
                    setDocsDir(BRANDED_DOCS_DIR);
                    setEditedText(null);
                  }}
                  className={`px-2 py-1 rounded border text-[10px] font-mono shrink-0 cursor-pointer ${
                    docsDir.trim() === BRANDED_DOCS_DIR
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
                  }`}
                >
                  docs/sloth-specs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDocsDir(DEFAULT_DOCS_DIR);
                    setEditedText(null);
                  }}
                  className={`px-2 py-1 rounded border text-[10px] font-mono shrink-0 cursor-pointer ${
                    docsDir.trim() === DEFAULT_DOCS_DIR
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-700 dark:text-cyan-300'
                      : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
                  }`}
                >
                  docs
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeDiscovery}
                  onChange={(e) => {
                    setIncludeDiscovery(e.target.checked);
                    setEditedText(null);
                  }}
                  className="accent-emerald-500"
                />
                <span>Include Pass 3: scan code for undocumented features</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={!includeDiscovery}
                  checked={stageUncertain}
                  onChange={(e) => {
                    setStageUncertain(e.target.checked);
                    setEditedText(null);
                  }}
                  className="accent-cyan-500 disabled:opacity-40"
                />
                <span>Stage uncertain discoveries as drafts in .sloth-specs/work-queue.json</span>
              </label>
            </div>
            {isEdited && (
              <button
                type="button"
                onClick={() => setEditedText(null)}
                className="qs-btn !py-1 !px-2 !text-[11px]"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 p-4 flex flex-col">
          <textarea
            aria-label="Adopt existing repo prompt"
            value={activeText}
            onChange={(e) => setEditedText(e.target.value)}
            className="qs-input flex-1 min-h-[280px] font-mono text-xs leading-relaxed resize-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t qs-border-subtle qs-surface-2/40 shrink-0">
          <span className="text-[11px] font-mono qs-muted">
            {activeText.length.toLocaleString()} chars • editable before copying
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="qs-btn !text-xs">
              Close
            </button>
            <button
              type="button"
              data-testid="copy-adopt-prompt-btn"
              onClick={() => void handleCopy()}
              className="qs-btn qs-btn-primary !text-xs"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Prompt'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
