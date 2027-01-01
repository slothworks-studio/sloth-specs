import React, { useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import { EntityBadge } from './EntityBadge';

export interface LinkOption {
  id: string;
  label: string;
}

interface MultiLinkPickerProps {
  label?: string;
  selectedIds: string[];
  options: LinkOption[];
  onChange: (nextIds: string[]) => void;
  placeholder?: string;
  allowJump?: boolean;
  popoverAlign?: 'left' | 'right';
}

export const MultiLinkPicker: React.FC<MultiLinkPickerProps> = ({
  label,
  selectedIds,
  options,
  onChange,
  placeholder = 'Add link...',
  allowJump = true,
  popoverAlign,
}) => {
  const { traceIndex, jumpToEntity } = useProjectStore();
  const [open, setOpen] = useState(false);
  const [autoAlign, setAutoAlign] = useState<'left' | 'right'>(popoverAlign ?? 'left');
  const [query, setQuery] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const available = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter(
      (o) =>
        !selectedIds.includes(o.id) &&
        (!q || o.id.toLowerCase().includes(q) || o.label.toLowerCase().includes(q)),
    );
  }, [options, selectedIds, query]);

  const toggle = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((s) => s !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const handleOpenToggle = () => {
    if (!open) {
      if (popoverAlign) {
        setAutoAlign(popoverAlign);
      } else if (triggerRef.current && typeof window !== 'undefined') {
        const rect = triggerRef.current.getBoundingClientRect();
        setAutoAlign(rect.left + 264 > window.innerWidth - 16 ? 'right' : 'left');
      }
    }
    setOpen((v) => !v);
  };

  const align = popoverAlign ?? autoAlign;

  return (
    <div className="space-y-1.5 min-w-0" data-link-picker={label ?? ''}>
      {label && (
        <div className="text-[11px] font-semibold uppercase tracking-wider qs-muted truncate">
          {label}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {selectedIds.map((id) => {
          const broken = !traceIndex.entityMap.has(id);
          return (
            <span
              key={id}
              className="inline-flex items-center gap-0.5 rounded pr-1 bg-slate-500/10 border qs-border-subtle max-w-full min-w-0"
            >
              <EntityBadge
                id={id}
                broken={broken}
                onClick={allowJump && !broken ? () => jumpToEntity(id) : undefined}
                className="min-w-0"
              />
              <button
                type="button"
                aria-label={`Remove ${id}`}
                onClick={() => toggle(id)}
                className="p-0.5 qs-muted hover:text-rose-400 cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          );
        })}

        <div className="relative">
          <button
            ref={triggerRef}
            type="button"
            onClick={handleOpenToggle}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-dashed qs-border text-[11px] qs-muted hover:border-cyan-400 hover:text-cyan-400 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3 h-3 shrink-0" />
            <span>{placeholder}</span>
          </button>
          {open && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
              <div
                className={`absolute z-40 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-lg border qs-border qs-panel shadow-xl p-2 ${
                  align === 'right' ? 'right-0' : 'left-0'
                }`}
              >
                <input
                  type="text"
                  autoFocus
                  placeholder="Filter by name or ID..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setOpen(false);
                  }}
                  className="qs-input !py-1 !text-xs mb-1.5"
                />
                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {available.length === 0 ? (
                    <div className="text-xs qs-muted px-2 py-1.5 italic">No matching items.</div>
                  ) : (
                    available.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          toggle(opt.id);
                          setQuery('');
                          setOpen(false);
                        }}
                        className="w-full text-left flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs hover:bg-cyan-500/15 cursor-pointer min-w-0"
                      >
                        <span className="truncate font-medium flex-1 min-w-0">{opt.label}</span>
                        <EntityBadge id={opt.id} idOnly className="shrink-0" />
                      </button>
                    ))
                  )}
                </div>
                <div className="mt-1.5 pt-1.5 border-t qs-border-subtle flex justify-end">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="text-[11px] qs-muted hover:text-cyan-400 cursor-pointer px-1"
                  >
                    Close
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
