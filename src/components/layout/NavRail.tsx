import React, { useState } from 'react';
import {
  Activity,
  BookOpen,
  Boxes,
  ClipboardList,
  Cpu,
  Database,
  Download,
  Files,
  FileText,
  Layers,
  ListChecks,
  Network,
  Palette,
  Terminal,
  Users,
  X,
} from 'lucide-react';
import type { NavSection } from '../../model/types';
import { useProjectStore } from '../../store/ProjectStoreContext';

interface NavRailProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const NavRail: React.FC<NavRailProps> = ({ mobileOpen, onCloseMobile }) => {
  const { activeNav, setActiveNav, activeProject, project, traceIndex, workItems } = useProjectStore();
  const [collapsed, setCollapsed] = useState(false);

  const errorCount = traceIndex.audit.filter((a) => a.severity === 'error').length;
  const warningCount = traceIndex.audit.filter((a) => a.severity === 'warning').length;
  const totalIssues = errorCount + warningCount;
  const openWorkCount = workItems.filter((w) => w.status !== 'done').length;

  const ds = project.designSystem;
  const designCount = ds
    ? ds.colors.length + ds.tokens.length + ds.rules.length + ds.assets.length
    : 0;

  const items: Array<{
    id: NavSection;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: string | number;
    badgeTone?: 'neutral' | 'error' | 'warning' | 'ok';
  }> = [
    { id: 'overview', label: 'Overview', icon: FileText },
    { id: 'terminology', label: 'Terminology', icon: BookOpen, badge: (project.terminology ?? []).length },
    { id: 'pages', label: 'Pages', icon: Files, badge: (project.pages ?? []).length },
    { id: 'scripts', label: 'Scripts', icon: Terminal, badge: (project.scripts ?? []).length },
    { id: 'queue', label: 'Queue', icon: ClipboardList, badge: openWorkCount },
    { id: 'graph', label: 'System Graph', icon: Network, badge: traceIndex.totalEntities },
    { id: 'schemas', label: 'Schemas', icon: Database, badge: project.schemas.length },
    { id: 'resources', label: 'Resources', icon: Cpu, badge: project.resources.length },
    { id: 'roles', label: 'Roles', icon: Users, badge: project.roles.length },
    { id: 'features', label: 'Features', icon: ListChecks, badge: project.features.length },
    {
      id: 'uiux',
      label: 'UI / UX',
      icon: Layers,
      badge: project.shells.length + project.components.length,
    },
    { id: 'design', label: 'Design', icon: Palette, badge: designCount },
    { id: 'modules', label: 'Module Map', icon: Boxes, badge: project.modules.length },
    {
      id: 'health',
      label: 'Health',
      icon: Activity,
      badge: totalIssues,
      badgeTone: errorCount > 0 ? 'error' : warningCount > 0 ? 'warning' : 'ok',
    },
    { id: 'export', label: 'Export', icon: Download },
  ];

  const handleSelect = (id: NavSection) => {
    setActiveNav(id);
    onCloseMobile();
  };

  const renderBadge = (badge: string | number | undefined, tone: 'neutral' | 'error' | 'warning' | 'ok' = 'neutral') => {
    if (badge === undefined) return null;
    const toneCls =
      tone === 'error'
        ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
        : tone === 'warning'
          ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
          : tone === 'ok'
            ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
            : 'bg-slate-500/15 qs-muted border-transparent';
    return (
      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${toneCls}`}>
        {badge}
      </span>
    );
  };

  const content = (
    <div className="flex flex-col h-full qs-panel border-r qs-border-subtle border-t-0 border-b-0 border-l-0">
      <div className="flex items-center justify-between px-3 py-2.5 border-b qs-border-subtle">
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded border border-cyan-500/60 bg-cyan-500/10 text-cyan-400 font-mono text-[11px] font-bold">
              SS
            </span>
            <span className="font-semibold text-sm tracking-tight truncate">Sloth Specs</span>
          </div>
        )}
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1 qs-muted hover:text-cyan-400 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="hidden lg:inline-flex text-[10px] font-mono qs-muted hover:text-cyan-400 px-1.5 py-0.5 rounded border qs-border-subtle cursor-pointer"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? '»' : '«'}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = Boolean(activeProject) && activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!activeProject}
              onClick={() => handleSelect(item.id)}
              title={!activeProject ? 'Create or load a spec first' : collapsed ? item.label : undefined}
              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2.5 lg:py-2 rounded-lg text-xs font-medium transition-colors ${
                !activeProject
                  ? 'opacity-40 cursor-not-allowed border border-transparent qs-muted'
                  : active
                    ? 'cursor-pointer bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/35'
                    : 'cursor-pointer border border-transparent hover:bg-slate-500/10 qs-muted hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && activeProject && renderBadge(item.badge, item.badgeTone)}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="p-3 border-t qs-border-subtle text-[10px] font-mono qs-muted space-y-0.5">
          {activeProject ? (
            <>
              <div>v{project.schemaVersion} schema • offline-ready</div>
              <div>{traceIndex.totalEntities} entities • {traceIndex.totalLinks} links</div>
            </>
          ) : (
            <div>0 specs • offline-ready</div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className={`hidden lg:block shrink-0 transition-[width] duration-150 ${collapsed ? 'w-14' : 'w-56'}`}>
        {content}
      </aside>

      {/* Mobile/tablet slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-black/55" onClick={onCloseMobile} />
          <aside className="relative w-64 max-w-[82vw] h-full z-50">{content}</aside>
        </div>
      )}
    </>
  );
};
