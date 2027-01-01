import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import { EntityBadge } from './EntityBadge';

export const QuickSearchModal: React.FC = () => {
  const { searchOpen, setSearchOpen, activeProject, traceIndex, jumpToEntity } = useProjectStore();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (searchOpen) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [searchOpen]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = Array.from(traceIndex.entityMap.values()).filter(
      (e) => e.kind !== 'area' || e.id.includes('/'),
    );
    const filtered = items.filter(
      (e) =>
        !q ||
        e.id.toLowerCase().includes(q) ||
        e.title.toLowerCase().includes(q) ||
        e.kind.toLowerCase().includes(q),
    );
    return filtered.sort((a, b) => a.id.localeCompare(b.id)).slice(0, 40);
  }, [traceIndex, query]);

  if (!searchOpen || !activeProject) return null;

  const choose = (id: string) => {
    jumpToEntity(id);
    setSearchOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/60 backdrop-blur-xs p-4"
      onClick={() => setSearchOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick Search"
        className="w-full max-w-lg rounded-xl border qs-border qs-panel shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3 py-2.5 border-b qs-border-subtle">
          <Search className="w-4 h-4 qs-muted shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchOpen(false);
              } else if (e.key === 'ArrowDown' && results.length > 0) {
                e.preventDefault();
                setActiveIdx((i) => (i + 1) % results.length);
              } else if (e.key === 'ArrowUp' && results.length > 0) {
                e.preventDefault();
                setActiveIdx((i) => (i - 1 + results.length) % results.length);
              } else if (e.key === 'Enter' && results[activeIdx]) {
                e.preventDefault();
                choose(results[activeIdx].id);
              }
            }}
            placeholder="Jump to entity by ID, title, or type..."
            className="w-full bg-transparent text-sm outline-none"
          />
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            className="qs-muted hover:text-cyan-400 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5">
          {results.length === 0 ? (
            <div className="py-8 text-center text-xs qs-muted">No matching entities found.</div>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => choose(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-xs cursor-pointer ${
                  idx === activeIdx ? 'bg-cyan-500/20' : 'hover:bg-slate-500/15'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="truncate font-medium min-w-0">{item.title}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <EntityBadge id={item.id} idOnly />
                  <span className="text-[10px] uppercase tracking-wider qs-muted">
                    {item.kind.replace('_', ' ')}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
