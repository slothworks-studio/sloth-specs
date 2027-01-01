import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { EjectStrategy } from '../../store/folderSync';

interface EjectModalProps {
  open: boolean;
  mode: 'folder' | 'zip';
  folderName?: string | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (strategy: EjectStrategy) => void | Promise<void>;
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
  const [strategy, setStrategy] = useState<EjectStrategy>('remove');

  useEffect(() => {
    if (open) {
      setConfirmed(false);
      setStrategy(mode === 'folder' ? 'remove' : 'detach');
    }
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const isRemove = mode === 'folder' && strategy === 'remove';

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
                {isRemove
                  ? 'Strip Sloth Specs instructions and generated files cleanly'
                  : 'One-time transition to plain standalone Markdown docs'}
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
          {mode === 'folder' && (
            <div className="space-y-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider qs-muted block">
                Eject Mode
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  data-eject-strategy="remove"
                  onClick={() => setStrategy('remove')}
                  className={`text-left rounded-lg border p-2.5 cursor-pointer transition-colors ${
                    strategy === 'remove'
                      ? 'border-rose-500/60 bg-rose-500/15'
                      : 'qs-border-subtle qs-surface-2/40 hover:border-slate-400/50'
                  }`}
                >
                  <div className="font-semibold text-xs">Remove completely</div>
                  <div className="text-[10px] qs-muted mt-0.5 leading-snug">
                    Delete only marker-tagged Sloth Specs files &amp; fenced <code className="font-mono">AGENTS.md</code> block.
                  </div>
                </button>
                <button
                  type="button"
                  data-eject-strategy="detach"
                  onClick={() => setStrategy('detach')}
                  className={`text-left rounded-lg border p-2.5 cursor-pointer transition-colors ${
                    strategy === 'detach'
                      ? 'border-cyan-500/60 bg-cyan-500/15'
                      : 'qs-border-subtle qs-surface-2/40 hover:border-slate-400/50'
                  }`}
                >
                  <div className="font-semibold text-xs">Detach to plain docs</div>
                  <div className="text-[10px] qs-muted mt-0.5 leading-snug">
                    Keep readable Markdown &amp; SVGs without Sloth Specs JSON or workflow markers.
                  </div>
                </button>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 space-y-1">
            <div className="font-semibold text-rose-700 dark:text-rose-300">What will be removed</div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              {mode === 'folder' ? (
                <li>
                  Deletes <code className="font-mono">sloth-specs.json</code> and local{' '}
                  <code className="font-mono">.sloth-specs/work-queue.json</code> (if present) and
                  unlinks this folder.
                </li>
              ) : (
                <li>
                  Omits <code className="font-mono">sloth-specs.json</code> and generated markers
                  from the exported archive.
                </li>
              )}
              {isRemove ? (
                <>
                  <li>
                    Removes only the fenced{' '}
                    <code className="font-mono">&lt;!-- sloth-specs:start/end --&gt;</code> block
                    from <code className="font-mono">AGENTS.md</code> (deletes{' '}
                    <code className="font-mono">AGENTS.md</code> only if nothing else remains).
                  </li>
                  <li>
                    Deletes only Markdown/SVG files marked{' '}
                    <code className="font-mono">&lt;!-- sloth-specs:generated --&gt;</code>.
                  </li>
                </>
              ) : (
                <li>
                  Strips Sloth Specs marker comments, JSON editing instructions, checklist, and
                  deep-link rules from <code className="font-mono">AGENTS.md</code>.
                </li>
              )}
            </ul>
          </div>

          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-1">
            <div className="font-semibold text-emerald-700 dark:text-emerald-300">What is preserved</div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              <li>
                Any custom rules, requirements, and documentation written outside the Sloth Specs
                markers in <code className="font-mono">AGENTS.md</code> or unmarked files in your repo.
              </li>
              {!isRemove && (
                <li>
                  All architecture docs, features, requirements, schemas, resources, roles,
                  terminology, scripts, additional pages, wireframes, and assets as plain docs.
                </li>
              )}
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
              {isRemove ? (
                <>
                  I understand this removes Sloth Specs instructions and generated files from this
                  folder while keeping non-Sloth-Specs rules and unmarked files intact.
                </>
              ) : (
                <>
                  I understand this removes Sloth Specs agent workflow rules and{' '}
                  <code className="font-mono">sloth-specs.json</code>{' '}
                  {mode === 'folder' ? 'from this folder (one-way in the repo).' : 'from this download.'}
                </>
              )}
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
            onClick={() => onConfirm(strategy)}
            data-testid="confirm-eject-btn"
            className="qs-btn qs-btn-danger !text-xs font-semibold disabled:opacity-40"
          >
            {busy
              ? 'Ejecting...'
              : isRemove
                ? 'Remove Sloth Specs'
                : mode === 'folder'
                  ? 'Detach to Plain Docs'
                  : 'Download Ejected ZIP'}
          </button>
        </div>
      </div>
    </div>
  );
};
