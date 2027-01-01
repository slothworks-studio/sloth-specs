import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, X } from 'lucide-react';
import { EntityBadge } from './EntityBadge';

export interface EditorDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  badgeId?: string;
  onDelete?: () => void;
  deleteLabel?: string;
  onAddAnother?: () => void;
  addAnotherLabel?: string;
  testId?: string;
  children: React.ReactNode;
}

export const EditorDrawer: React.FC<EditorDrawerProps> = ({
  open,
  onClose,
  title,
  eyebrow,
  badgeId,
  onDelete,
  deleteLabel = 'Delete item',
  onAddAnother,
  addAnotherLabel = 'Add Another',
  testId = 'editor-drawer',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <>
      <div
        className="lg:hidden fixed inset-0 z-30 bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        data-testid={testId}
        role="complementary"
        aria-label={title}
        className="fixed inset-y-0 right-0 z-40 w-full sm:w-[500px] lg:w-[560px] max-w-[96vw] qs-panel border-l qs-border shadow-[-8px_0_32px_rgba(0,0,0,0.3)] flex flex-col"
      >
        <div className="shrink-0 px-5 py-3.5 border-b qs-border-subtle flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            {eyebrow && (
              <div className="text-[10px] font-semibold uppercase tracking-wider qs-muted">
                {eyebrow}
              </div>
            )}
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-bold truncate">{title}</h3>
              {badgeId && <EntityBadge id={badgeId} idOnly className="shrink-0" />}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="qs-btn qs-btn-danger !p-1.5"
                aria-label={deleteLabel}
                title={deleteLabel}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="qs-btn !p-1.5"
              aria-label="Close editor"
              title="Close editor (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 min-w-0">{children}</div>

        <div className="shrink-0 px-5 py-3 border-t qs-border-subtle qs-surface-2/40 flex items-center justify-between gap-2">
          <span className="text-[11px] font-mono qs-muted">Auto-saved</span>
          <div className="flex items-center gap-2">
            {onAddAnother && (
              <button type="button" onClick={onAddAnother} className="qs-btn !text-xs">
                <Plus className="w-3.5 h-3.5" />
                {addAnotherLabel}
              </button>
            )}
            <button type="button" onClick={onClose} className="qs-btn qs-btn-primary !text-xs">
              Done
            </button>
          </div>
        </div>
      </aside>
    </>,
    document.body,
  );
};
