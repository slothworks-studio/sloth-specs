import React, { useEffect } from 'react';
import { Download, ExternalLink, HelpCircle, Keyboard, Layers, Shield, X } from 'lucide-react';

interface QuickHelpModalProps {
  open: boolean;
  onClose: () => void;
}

const isPwaBuild = typeof __BUILD_TARGET__ !== 'undefined' && __BUILD_TARGET__ === 'pwa';

export const QuickHelpModal: React.FC<QuickHelpModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-help-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border qs-border qs-panel shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b qs-border-subtle shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-cyan-500/40 bg-cyan-500/10 text-cyan-400 shrink-0">
              <HelpCircle className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="quick-help-title" className="text-sm font-bold truncate">
                Sloth Specs — Quick Help
              </h2>
              <p className="text-[11px] qs-muted truncate">
                100% offline • Local-first • Zero accounts or backend
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="qs-btn !p-1.5 shrink-0"
            aria-label="Close help"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider qs-muted">
              <Layers className="w-3.5 h-3.5 text-cyan-400" />
              Suggested Workflow
            </h3>
            <p>
              <strong>Overview</strong> (summary, tech stack, ADRs) → <strong>Terminology, Pages, Scripts &amp; Queue</strong> (local-only bugs, changes &amp; prompt generator) →{' '}
              <strong>Schemas, Resources &amp; Roles</strong> →{' '}
              <strong>Features &amp; Requirements</strong> (1-level sub-features + tags) →{' '}
              <strong>UI / UX &amp; Design System</strong> (square-grid wireframes, slot nesting, palette, tokens, mockups) →{' '}
              <strong>Module Map &amp; Health</strong> → <strong>Export Studio</strong> (interactive wiki preview, repo folder sync, Eject, or ZIP/Markdown).
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
              Inline <code className="font-mono">@ID</code> Traceability
            </h3>
            <p className="qs-muted">
              Type <code className="font-mono px-1 rounded qs-surface-2">@</code> inside descriptions, requirements, ADRs, or design rules to insert clickable cross-references that feed live <strong>Used by</strong> backlinks, graphs, and Health checks:
            </p>
            <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
              {['@SCH-01', '@RES-01.fn', '@ROLE-01', '@FEAT-01', '@REQ-01.1', '@SHL-01', '@CMP-01', '@MOD-01', '@RULE-01', '@AST-01', '@DOC-01', '@SCR-01'].map((tok) => (
                <span key={tok} className="px-2 py-0.5 rounded border qs-border-subtle qs-surface-2">
                  {tok}
                </span>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider qs-muted">
              <Keyboard className="w-3.5 h-3.5 text-sky-400" />
              Keyboard, Mouse, Touch &amp; Stylus
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="rounded-lg border qs-border-subtle qs-surface-2/40 p-2.5 flex items-center justify-between gap-2">
                <span>Quick Search</span>
                <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border qs-border qs-panel">Ctrl/Cmd+K</kbd>
              </div>
              <div className="rounded-lg border qs-border-subtle qs-surface-2/40 p-2.5 flex items-center justify-between gap-2">
                <span>Undo / Redo</span>
                <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border qs-border qs-panel">Ctrl/Cmd+Z / ⇧Z</kbd>
              </div>
              <div className="rounded-lg border qs-border-subtle qs-surface-2/40 p-2.5 flex items-center justify-between gap-2">
                <span>Wireframe Nudge</span>
                <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border qs-border qs-panel">Arrow Keys</kbd>
              </div>
              <div className="rounded-lg border qs-border-subtle qs-surface-2/40 p-2.5 flex items-center justify-between gap-2">
                <span>Wireframe Resize</span>
                <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border qs-border qs-panel">Shift+Arrow</kbd>
              </div>
            </div>
            <p className="qs-muted">
              Shell and Component canvases use unified <code className="font-mono">PointerEvents</code> so dragging, resizing, and drawing work smoothly with a mouse, finger, or stylus — paired with inspector <code className="font-mono">X/Y/W/H</code> steppers.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider qs-muted">
              <Shield className="w-3.5 h-3.5 text-emerald-400" />
              Storage &amp; Moving Between Devices
            </h3>
            <p className="qs-muted">
              Specs auto-save locally in your browser (scoped to the exact URL/origin — for example,{' '}
              <code className="font-mono">https://specs.slothworks.studio</code> and a local{' '}
              <code className="font-mono">file://</code> copy keep separate storage). Use{' '}
              <strong>Export / Import <code className="font-mono">.slothspecs.json</code></strong> (legacy{' '}
              <code className="font-mono">.quickspecs.json</code> files also open) or Chromium&apos;s{' '}
              <strong>Open / Save</strong> buttons to back up and transfer projects across devices. On Chromium browsers, you can also <strong>Link Repo Folder</strong> to sync{' '}
              <code className="font-mono">docs/sloth-specs.json</code>, generated docs, and deep links (<code className="font-mono">#p=&lt;slug&gt;&amp;id=&lt;ID&gt;</code>) directly inside a Git repository.
            </p>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t qs-border-subtle qs-surface-2/40 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {isPwaBuild && (
              <a
                href="/downloads/sloth-specs.html"
                download="sloth-specs.html"
                className="qs-btn !text-xs border-cyan-500/40 text-cyan-700 dark:text-cyan-300"
              >
                <Download className="w-3.5 h-3.5" />
                Offline Single-File HTML
              </a>
            )}
            <a
              href="https://github.com/slothworks-studio/sloth-specs/blob/main/docs/user-guide.md"
              target="_blank"
              rel="noopener noreferrer"
              className="qs-btn !text-xs"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Full User Guide (GitHub)
            </a>
          </div>
          <button type="button" onClick={onClose} className="qs-btn qs-btn-primary !text-xs">
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
