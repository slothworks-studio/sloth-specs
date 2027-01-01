import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import { NavRail } from './NavRail';
import { TopBar } from './TopBar';
import { QuickSearchModal } from '../common/QuickSearchModal';
import { FolderLinkConflictModal } from '../common/FolderLinkConflictModal';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const {
    toasts,
    dismissToast,
    folderConflict,
    folderName,
    resolveFolderConflict,
    selectedIds,
  } = useProjectStore();

  useEffect(() => {
    const targetId = selectedIds.highlightEntityId;
    if (!targetId) return;
    const timer = window.setTimeout(() => {
      const escaped =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(targetId)
          : targetId.replace(/"/g, '\\"');
      const el = document.querySelector(`[data-entity-target="${escaped}"]`);
      if (el instanceof HTMLElement) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [selectedIds.highlightEntityId]);

  return (
    <div className="h-screen w-screen flex overflow-hidden">
      <NavRail mobileOpen={mobileNavOpen} onCloseMobile={() => setMobileNavOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopBar onOpenMobileNav={() => setMobileNavOpen(true)} />

        {folderConflict && (
          <div className="shrink-0 px-4 py-2 bg-amber-500/15 border-b border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>{folderName}/{folderConflict.path}</strong> changed on disk while you had
                unsaved local edits.
              </span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void resolveFolderConflict('disk')}
                className="qs-btn qs-btn-primary !py-1 !px-2 !text-[11px]"
              >
                Use Disk Version
              </button>
              <button
                type="button"
                onClick={() => void resolveFolderConflict('local')}
                className="qs-btn !py-1 !px-2 !text-[11px]"
              >
                Keep Local &amp; Overwrite
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto overflow-x-hidden">{children}</main>
      </div>

      <QuickSearchModal />
      <FolderLinkConflictModal />

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map((t) => {
          const toneCls =
            t.tone === 'error'
              ? 'border-rose-500/60 bg-rose-950/90 text-rose-100'
              : t.tone === 'warning'
                ? 'border-amber-500/60 bg-amber-950/90 text-amber-100'
                : t.tone === 'success'
                  ? 'border-emerald-500/60 bg-emerald-950/90 text-emerald-100'
                  : 'qs-border qs-panel';
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs shadow-xl ${toneCls}`}
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
