import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, RotateCcw, Sparkles, X } from 'lucide-react';
import type { SlothSpecsProject, WorkItem } from '../../model/types';
import {
  buildAgentPrompt,
  PROMPT_MODE_META,
  suggestPromptMode,
  type PromptMode,
} from '../../engine/promptGenerator';

const MODES: PromptMode[] = [
  'fix_bugs',
  'spec_and_audit',
  'spec_audit_and_build',
  'formalize_drafts',
];

interface PromptPreviewModalProps {
  open: boolean;
  project: SlothSpecsProject;
  items: WorkItem[];
  onClose: () => void;
  onCopySuccess?: (itemIds: string[], markInProgress: boolean) => void;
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

export const PromptPreviewModal: React.FC<PromptPreviewModalProps> = ({
  open,
  project,
  items,
  onClose,
  onCopySuccess,
}) => {
  const [mode, setMode] = useState<PromptMode>('spec_and_audit');
  const [includeDeepLinks, setIncludeDeepLinks] = useState(true);
  const [includeConstraints, setIncludeConstraints] = useState(true);
  const [markInProgress, setMarkInProgress] = useState(false);
  const [editedText, setEditedText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const suggested = suggestPromptMode(items);
    setMode(suggested);
    setMarkInProgress(PROMPT_MODE_META[suggested].defaultMarkInProgress);
    setEditedText(null);
    setCopied(false);
  }, [open, items]);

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
      buildAgentPrompt(project, items, {
        mode,
        includeDeepLinks,
        includeConstraints,
      }),
    [project, items, mode, includeDeepLinks, includeConstraints],
  );

  if (!open) return null;

  const activeText = editedText ?? generated;
  const isEdited = editedText !== null && editedText !== generated;

  const handleModeChange = (nextMode: PromptMode) => {
    setMode(nextMode);
    setMarkInProgress(PROMPT_MODE_META[nextMode].defaultMarkInProgress);
    setEditedText(null);
  };

  const handleCopy = async () => {
    await copyText(activeText);
    setCopied(true);
    onCopySuccess?.(
      items.map((i) => i.id),
      markInProgress,
    );
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-preview-title"
      data-testid="prompt-preview-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border qs-border qs-panel shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b qs-border-subtle shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-400 shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="prompt-preview-title" className="text-sm font-bold truncate">
                Generate Agent Prompt ({items.length} item{items.length === 1 ? '' : 's'})
              </h2>
              <p className="text-[11px] qs-muted truncate">
                {PROMPT_MODE_META[mode].description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="qs-btn !p-1.5 shrink-0"
            aria-label="Close prompt preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b qs-border-subtle qs-surface-2/40 space-y-2.5 shrink-0">
          <div className="flex flex-wrap gap-1.5">
            {MODES.map((m) => {
              const active = mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  data-prompt-mode={m}
                  onClick={() => handleModeChange(m)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-cyan-500/20 border-cyan-500/60 text-cyan-700 dark:text-cyan-200'
                      : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
                  }`}
                >
                  {PROMPT_MODE_META[m].label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeDeepLinks}
                  onChange={(e) => {
                    setIncludeDeepLinks(e.target.checked);
                    setEditedText(null);
                  }}
                  className="accent-cyan-500"
                />
                <span>Include deep links</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeConstraints}
                  onChange={(e) => {
                    setIncludeConstraints(e.target.checked);
                    setEditedText(null);
                  }}
                  className="accent-cyan-500"
                />
                <span>Include Non-Negotiables, design rules &amp; scripts</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={markInProgress}
                  onChange={(e) => setMarkInProgress(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Mark selected as In Progress on copy</span>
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
            aria-label="Generated agent prompt"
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
              data-testid="copy-generated-prompt-btn"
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
