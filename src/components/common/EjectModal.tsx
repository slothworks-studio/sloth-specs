import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface EjectModalProps {
  open: boolean;
  mode: 'folder' | 'zip';
  folderName?: string | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export const EjectModal: React.FC<EjectModalProps> = ({
  open,
  mode,
  folderName,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (open) setConfirmed(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="eject-modal-title"
      onClick={() => !busy && onCancel()}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-amber-500/45 qs-panel shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b qs-border-subtle">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-amber-500/50 bg-amber-500/15 text-amber-400 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="eject-modal-title" className="text-sm font-bold truncate">
                {mode === 'folder'
                  ? `Eject Sloth Specs from ${folderName || 'folder'}`
                  : 'Eject as Standalone Docs ZIP'}
              </h2>
              <p className="text-[11px] qs-muted truncate">
                One-time transition to plain standalone Markdown docs
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="qs-btn !p-1.5 shrink-0"
            aria-label="Close eject dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs leading-relaxed">
          <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 space-y-1">
            <div className="font-semibold text-rose-700 dark:text-rose-300">What will be removed</div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              {mode === 'folder' ? (
                <li>
                  Deletes <code className="font-mono">docs/sloth-specs.json</code> (and root{' '}
                  <code className="font-mono">sloth-specs.json</code> or local{' '}
                  <code className="font-mono">.sloth-specs/work-queue.json</code> if present) and
                  unlinks this folder.
                </li>
              ) : (
                <li>
                  Omits <code className="font-mono">docs/sloth-specs.json</code> from the exported archive.
                </li>
              )}
              <li>
                Strips Sloth Specs marker comments, JSON editing instructions, and deep-link rules from{' '}
                <code className="font-mono">AGENTS.md</code>.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-1">
            <div className="font-semibold text-emerald-700 dark:text-emerald-300">What is preserved</div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              <li>
                All architecture docs, features, requirements, schemas, resources, roles, terminology,
                scripts (<code className="font-mono">docs/scripts.md</code>), additional pages (
                <code className="font-mono">docs/pages/*</code>), wireframes, and assets.
              </li>
              <li>
                Any custom project instructions written outside the Sloth Specs markers in{' '}
                <code className="font-mono">AGENTS.md</code>.
              </li>
              {mode === 'folder' && (
                <li>Your copy of this project stays safely stored in your browser.</li>
              )}
            </ul>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 accent-amber-500"
            />
            <span>
              I understand this removes Sloth Specs agent workflow rules and{' '}
              <code className="font-mono">docs/sloth-specs.json</code>{' '}
              {mode === 'folder' ? 'from this folder (one-way in the repo).' : 'from this download.'}
            </span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t qs-border-subtle qs-surface-2/40">
          <button type="button" disabled={busy} onClick={onCancel} className="qs-btn !text-xs">
            Cancel
          </button>
          <button
            type="button"
            disabled={!confirmed || busy}
            onClick={onConfirm}
            data-testid="confirm-eject-btn"
            className="qs-btn qs-btn-danger !text-xs font-semibold disabled:opacity-40"
          >
            {busy
              ? 'Ejecting...'
              : mode === 'folder'
                ? 'Eject Sloth Specs'
                : 'Download Ejected ZIP'}
          </button>
        </div>
      </div>
    </div>
  );
};
