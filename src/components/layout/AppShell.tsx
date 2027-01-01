import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import { NavRail } from './NavRail';
import { TopBar } from './TopBar';
import { QuickSearchModal } from '../common/QuickSearchModal';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const { toasts, dismissToast } = useProjectStore();

  return (
    <div className="h-screen w-screen flex overflow-hidden">
      <NavRail mobileOpen={mobileNavOpen} onCloseMobile={() => setMobileNavOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <TopBar onOpenMobileNav={() => setMobileNavOpen(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden">{children}</main>
      </div>

      <QuickSearchModal />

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
