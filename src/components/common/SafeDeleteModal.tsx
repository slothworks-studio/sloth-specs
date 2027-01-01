import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import { EntityBadge } from './EntityBadge';

interface SafeDeleteModalProps {
  entityId: string | null;
  entityTitle?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export const SafeDeleteModal: React.FC<SafeDeleteModalProps> = ({
  entityId,
  entityTitle,
  onCancel,
  onConfirm,
}) => {
  const { traceIndex } = useProjectStore();
  if (!entityId) return null;

  const backlinks = traceIndex.incoming.get(entityId) ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-xl border qs-border qs-panel shadow-2xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-rose-500/15 text-rose-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold">
                Delete {entityId}
                {entityTitle ? ` — ${entityTitle}` : ''}?
              </h3>
              <p className="text-xs qs-muted">IDs are never reused after deletion.</p>
            </div>
          </div>
          <button type="button" onClick={onCancel} className="qs-muted hover:text-cyan-400 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {backlinks.length > 0 ? (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
            <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
              Warning: {backlinks.length} incoming reference{backlinks.length === 1 ? '' : 's'} will become broken references in Health Audit:
            </p>
            <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
              {backlinks.map((edge, idx) => (
                <EntityBadge
                  key={`${edge.fromId}-${edge.field}-${idx}`}
                  id={edge.fromId}
                  label={edge.field}
                />
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs qs-muted">No other entities currently reference this item.</p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} className="qs-btn">
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className="qs-btn qs-btn-danger">
            <Trash2 className="w-3.5 h-3.5" />
            Delete {entityId}
          </button>
        </div>
      </div>
    </div>
  );
};
