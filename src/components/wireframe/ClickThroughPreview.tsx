import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, PanelRight, RotateCcw, X, Zap } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import type { ComponentDef, NavRule, WireframeBlock } from '../../model/types';
import { GRID_DIMS } from '../../model/grid';
import { formatFunctionSignature } from '../../model/ids';
import { BlockVisual } from './BlockVisual';
import { EntityBadge } from '../common/EntityBadge';
import { Select } from '../common/Select';

interface PreviewState {
  shellId: string;
  areaMounts: Record<string, string>;
}

function buildInitialMounts(shellId: string, project: ReturnType<typeof useProjectStore>['project']): Record<string, string> {
  const shell = project.shells.find((s) => s.id === shellId);
  const mounts: Record<string, string> = {};
  if (!shell) return mounts;
  for (const area of shell.areas) {
    if (area.defaultComponentId) {
      mounts[area.id] = area.defaultComponentId;
    }
  }
  return mounts;
}

export const ClickThroughPreview: React.FC = () => {
  const { project, jumpToEntity } = useProjectStore();
  const [startShellId, setStartShellId] = useState<string>(project.shells[0]?.id ?? '');
  const [simulatedRoleId, setSimulatedRoleId] = useState<string>('');
  const [showHotspots, setShowHotspots] = useState(true);
  const [showTrace, setShowTrace] = useState(true);
  const [history, setHistory] = useState<PreviewState[]>([]);
  const [current, setCurrent] = useState<PreviewState>(() => ({
    shellId: project.shells[0]?.id ?? '',
    areaMounts: buildInitialMounts(project.shells[0]?.id ?? '', project),
  }));
  const [modalCmpId, setModalCmpId] = useState<string | null>(null);
  const [resourceBanner, setResourceBanner] = useState<string | null>(null);
  const [activityLog, setActivityLog] = useState<string[]>([]);

  // Reset if project shell list changes drastically
  useEffect(() => {
    if (!project.shells.some((s) => s.id === current.shellId)) {
      const firstId = project.shells[0]?.id ?? '';
      setStartShellId(firstId);
      setCurrent({ shellId: firstId, areaMounts: buildInitialMounts(firstId, project) });
      setHistory([]);
    }
  }, [project, current.shellId]);

  // Dismiss modal with Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalCmpId) {
        setModalCmpId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalCmpId]);

  const activeShell = project.shells.find((s) => s.id === current.shellId) ?? null;
  const cmpMap = useMemo(
    () => new Map(project.components.map((c) => [c.id, c])),
    [project.components],
  );
  const modalCmp = modalCmpId ? cmpMap.get(modalCmpId) ?? null : null;

  const logEvent = (msg: string) => {
    setActivityLog((prev) => [`${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} — ${msg}`, ...prev.slice(0, 14)]);
  };

  const handleReset = (shellId = startShellId || project.shells[0]?.id || '') => {
    setStartShellId(shellId);
    setCurrent({ shellId, areaMounts: buildInitialMounts(shellId, project) });
    setHistory([]);
    setModalCmpId(null);
    setResourceBanner(null);
    logEvent(`Reset preview to ${shellId}`);
  };

  const handleBack = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setCurrent(prev);
    logEvent(`Back to ${prev.shellId}`);
  };

  const resolveResourceSignature = (resourceRef: string): string => {
    const [resId, fnName] = resourceRef.split('.');
    const res = project.resources.find((r) => r.id === resId);
    if (!res) return resourceRef;
    const fn = res.functions.find((f) => f.name === fnName);
    if (!fn) return `${res.id} (${res.title})`;
    return formatFunctionSignature(res, fn);
  };

  const executeBlockAction = (block: WireframeBlock) => {
    if (!block.action) return;
    const act = block.action;
    if (act.type === 'load_component') {
      const targetShellId = act.targetShellId || current.shellId;
      setHistory((h) => [...h, current]);
      setCurrent((prev) => {
        const baseMounts =
          targetShellId !== prev.shellId
            ? buildInitialMounts(targetShellId, project)
            : prev.areaMounts;
        return {
          shellId: targetShellId,
          areaMounts: { ...baseMounts, [act.targetAreaId]: act.componentId },
        };
      });
      setModalCmpId(null);
      logEvent(`Loaded ${act.componentId} into ${targetShellId}/${act.targetAreaId}`);
    } else if (act.type === 'switch_shell') {
      if (!project.shells.some((s) => s.id === act.targetShellId)) return;
      setHistory((h) => [...h, current]);
      setCurrent({
        shellId: act.targetShellId,
        areaMounts: buildInitialMounts(act.targetShellId, project),
      });
      setModalCmpId(null);
      logEvent(`Switched shell to ${act.targetShellId}`);
    } else if (act.type === 'open_modal') {
      if (!cmpMap.has(act.componentId)) return;
      setModalCmpId(act.componentId);
      logEvent(`Opened modal ${act.componentId}`);
    } else if (act.type === 'call_resource') {
      const sig = resolveResourceSignature(act.resourceRef);
      const banner = `Called ${sig}`;
      setResourceBanner(banner);
      logEvent(banner);
    }
  };

  const applyNavRule = (rule: NavRule) => {
    const targetShellId = rule.targetShellId || current.shellId;
    setHistory((h) => [...h, current]);
    setCurrent((prev) => {
      const baseMounts =
        targetShellId !== prev.shellId
          ? buildInitialMounts(targetShellId, project)
          : prev.areaMounts;
      const nextMounts = { ...baseMounts };
      if (rule.targetAreaId && rule.loadComponentId) {
        nextMounts[rule.targetAreaId] = rule.loadComponentId;
      }
      return { shellId: targetShellId, areaMounts: nextMounts };
    });
    logEvent(`Triggered rule "${rule.trigger}"`);
  };

  // Compute Active Trace from current shell + mounted components + modal
  const activeTrace = useMemo(() => {
    const featureSet = new Set<string>();
    const reqSet = new Set<string>();
    const schemaSet = new Set<string>();
    const resourceSet = new Set<string>();
    const mountedIds = new Set<string>();

    if (activeShell) {
      for (const f of activeShell.featureIds) featureSet.add(f);
      for (const area of activeShell.areas) {
        for (const f of area.featureIds) featureSet.add(f);
        for (const s of area.schemaIds) schemaSet.add(s);
        const cid = current.areaMounts[area.id];
        if (cid) mountedIds.add(cid);
      }
    }
    if (modalCmpId) mountedIds.add(modalCmpId);

    const collectComponentTrace = (cid: string, visited: Set<string>) => {
      if (visited.has(cid)) return;
      visited.add(cid);
      const cmp = cmpMap.get(cid);
      if (!cmp) return;
      mountedIds.add(cid);
      for (const f of cmp.featureIds) featureSet.add(f);
      for (const s of cmp.schemaIds) schemaSet.add(s);
      for (const b of cmp.blocks) {
        if (b.schemaId) schemaSet.add(b.schemaId);
        for (const f of b.featureIds) featureSet.add(f);
        for (const r of b.reqIds) reqSet.add(r);
        if (b.action?.type === 'call_resource') resourceSet.add(b.action.resourceRef);
        if (b.controlType === 'slot' && b.slotComponentId) {
          collectComponentTrace(b.slotComponentId, visited);
        }
      }
    };

    const visited = new Set<string>();
    for (const cid of Array.from(mountedIds)) {
      collectComponentTrace(cid, visited);
    }

    return {
      mounted: Array.from(mountedIds).sort(),
      features: Array.from(featureSet).sort(),
      reqs: Array.from(reqSet).sort(),
      schemas: Array.from(schemaSet).sort(),
      resources: Array.from(resourceSet).sort(),
    };
  }, [activeShell, current.areaMounts, modalCmpId, cmpMap]);

  const renderMountedComponent = (
    cmp: ComponentDef,
    inModal = false,
    visited: Set<string> = new Set(),
  ) => {
    const nextVisited = new Set(visited);
    nextVisited.add(cmp.id);
    const cDims = GRID_DIMS[cmp.density];
    return (
      <div className={`w-full h-full flex flex-col min-h-0 ${inModal ? 'p-2' : ''}`}>
        <div className="flex items-center justify-between gap-1 px-1.5 py-0.5 border-b qs-border-subtle bg-slate-500/10 text-[10px] font-mono shrink-0">
          <span className="truncate font-semibold">
            {cmp.id} — {cmp.title}
          </span>
          <span className="qs-muted uppercase shrink-0">{cmp.kind}</span>
        </div>
        <div
          className="relative flex-1 min-h-0"
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${cDims.cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${cDims.rows}, minmax(0, 1fr))`,
            gap: '2px',
            padding: '4px',
          }}
        >
          {cmp.blocks.map((blk) => {
            const slotChild =
              blk.controlType === 'slot' && blk.slotComponentId && !nextVisited.has(blk.slotComponentId)
                ? cmpMap.get(blk.slotComponentId)
                : undefined;
            if (slotChild) {
              return (
                <div
                  key={blk.id}
                  style={{
                    gridColumn: `${blk.x + 1} / span ${blk.w}`,
                    gridRow: `${blk.y + 1} / span ${blk.h}`,
                  }}
                  className="min-w-0 min-h-0 rounded border border-indigo-400/50 bg-indigo-500/5 overflow-hidden"
                >
                  {renderMountedComponent(slotChild, false, nextVisited)}
                </div>
              );
            }
            const interactive = Boolean(blk.action);
            return (
              <div
                key={blk.id}
                style={{
                  gridColumn: `${blk.x + 1} / span ${blk.w}`,
                  gridRow: `${blk.y + 1} / span ${blk.h}`,
                }}
                className="min-w-0 min-h-0"
              >
                {interactive ? (
                  <button
                    type="button"
                    data-preview-action={blk.action?.type}
                    onClick={() => executeBlockAction(blk)}
                    className="w-full h-full text-left cursor-pointer hover:brightness-110 transition-all active:scale-[0.98]"
                    title={`Click: ${blk.action!.type}`}
                  >
                    <BlockVisual block={blk} compact={!inModal} highlightHotspot={showHotspots} />
                  </button>
                ) : (
                  <BlockVisual block={blk} compact={!inModal} />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  if (project.shells.length === 0) {
    return (
      <div className="py-16 text-center text-sm qs-muted">
        Create at least one Shell and Component to run the interactive Click-Through Preview.
      </div>
    );
  }

  const sDims = activeShell ? GRID_DIMS[activeShell.density] : GRID_DIMS.md;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Controls bar */}
      <div className="px-4 py-2.5 border-b qs-border-subtle qs-panel flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs">
            <span className="qs-muted">Shell:</span>
            <Select
              ariaLabel="Preview starting shell"
              size="xs"
              value={current.shellId}
              onChange={(val) => handleReset(val)}
              options={project.shells.map((s) => ({
                value: s.id,
                label: `${s.title} (${s.id})`,
              }))}
              className="!w-auto min-w-[170px]"
            />
          </label>
          <label className="flex items-center gap-1.5 text-xs">
            <span className="qs-muted">Role:</span>
            <Select
              ariaLabel="Simulate role"
              size="xs"
              value={simulatedRoleId}
              placeholder="All Roles"
              onChange={(val) => setSimulatedRoleId(val)}
              options={[
                { value: '', label: 'All Roles' },
                ...project.roles.map((r) => ({
                  value: r.id,
                  label: `${r.title} (${r.id})`,
                })),
              ]}
              className="!w-auto min-w-[150px]"
            />
          </label>
          <button
            type="button"
            onClick={() => setShowHotspots((v) => !v)}
            className={`qs-btn !py-1 !text-xs ${showHotspots ? 'border-amber-500/60 text-amber-500' : ''}`}
          >
            {showHotspots ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            Hotspots
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={history.length === 0}
            onClick={handleBack}
            className="qs-btn !py-1 !text-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back ({history.length})
          </button>
          <button type="button" onClick={() => handleReset()} className="qs-btn !py-1 !text-xs">
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => setShowTrace((v) => !v)}
            className={`qs-btn !py-1 !text-xs ${showTrace ? 'border-cyan-500/60 text-cyan-400' : ''}`}
          >
            <PanelRight className="w-3.5 h-3.5" />
            Active Trace
          </button>
        </div>
      </div>

      {/* Resource call live banner */}
      {resourceBanner && (
        <div
          data-testid="resource-call-banner"
          className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/40 flex items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2 font-mono text-amber-700 dark:text-amber-300">
            <Zap className="w-4 h-4 shrink-0" />
            <span>{resourceBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setResourceBanner(null)}
            className="qs-muted hover:text-amber-400 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main preview area + Active Trace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <div className="flex-1 overflow-auto p-4 qs-blueprint-bg space-y-3">
          {activeShell && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 max-w-5xl mx-auto">
                <div className="flex items-center gap-2">
                  <EntityBadge id={activeShell.id} size="sm" />
                  <span className="text-sm font-semibold">{activeShell.title}</span>
                  <span className="text-xs font-mono qs-muted">
                    ({sDims.cols}×{sDims.rows})
                  </span>
                </div>
                {activeShell.navRules.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeShell.navRules.map((rule) => {
                      const matchesRole =
                        !simulatedRoleId ||
                        rule.roleIds.length === 0 ||
                        rule.roleIds.includes(simulatedRoleId);
                      return (
                        <button
                          key={rule.id}
                          type="button"
                          onClick={() => applyNavRule(rule)}
                          className={`px-2 py-1 rounded border text-[11px] cursor-pointer transition-opacity ${
                            matchesRole
                              ? 'qs-surface-2 border-sky-500/40 text-sky-700 dark:text-sky-300'
                              : 'opacity-40 qs-border qs-muted'
                          }`}
                        >
                          Rule: {rule.trigger}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div
                className="max-w-5xl mx-auto rounded-xl border-2 qs-border qs-panel shadow-xl overflow-hidden"
                style={{
                  aspectRatio: `${sDims.cols} / ${sDims.rows}`,
                  display: 'grid',
                  gridTemplateColumns: `repeat(${sDims.cols}, minmax(0, 1fr))`,
                  gridTemplateRows: `repeat(${sDims.rows}, minmax(0, 1fr))`,
                  gap: '6px',
                  padding: '6px',
                }}
              >
                {activeShell.areas.map((area) => {
                  const mountedCmpId = current.areaMounts[area.id];
                  const mountedCmp = mountedCmpId ? cmpMap.get(mountedCmpId) : undefined;
                  return (
                    <div
                      key={area.id}
                      data-preview-area={area.id}
                      style={{
                        gridColumn: `${area.x + 1} / span ${area.w}`,
                        gridRow: `${area.y + 1} / span ${area.h}`,
                      }}
                      className="rounded-lg border border-sky-500/50 bg-sky-500/5 overflow-hidden flex flex-col min-h-0"
                    >
                      <div className="px-1.5 py-0.5 text-[9px] font-mono bg-sky-500/15 text-sky-700 dark:text-sky-300 border-b border-sky-500/30 flex items-center justify-between shrink-0">
                        <span>
                          {area.id} • {area.name}
                        </span>
                        {mountedCmp && <span>{mountedCmp.id}</span>}
                      </div>
                      <div className="flex-1 min-h-0">
                        {mountedCmp ? (
                          renderMountedComponent(mountedCmp)
                        ) : (
                          <div className="h-full flex items-center justify-center text-[11px] qs-muted italic">
                            Empty area
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Collapsible Active Trace sidebar */}
        {showTrace && (
          <aside className="w-full lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l qs-border-subtle qs-panel p-4 overflow-y-auto space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">Active Trace</h3>
            <div className="space-y-3">
              <div>
                <div className="text-[11px] qs-muted mb-1">Mounted Components</div>
                <div className="flex flex-wrap gap-1">
                  {activeTrace.mounted.length === 0 ? (
                    <span className="text-xs qs-muted italic">None</span>
                  ) : (
                    activeTrace.mounted.map((id) => (
                      <EntityBadge key={id} id={id} onClick={() => jumpToEntity(id)} />
                    ))
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] qs-muted mb-1">Features ({activeTrace.features.length})</div>
                <div className="flex flex-wrap gap-1">
                  {activeTrace.features.length === 0 ? (
                    <span className="text-xs qs-muted italic">None</span>
                  ) : (
                    activeTrace.features.map((id) => (
                      <EntityBadge key={id} id={id} onClick={() => jumpToEntity(id)} />
                    ))
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] qs-muted mb-1">Requirements ({activeTrace.reqs.length})</div>
                <div className="flex flex-wrap gap-1">
                  {activeTrace.reqs.length === 0 ? (
                    <span className="text-xs qs-muted italic">None</span>
                  ) : (
                    activeTrace.reqs.map((id) => (
                      <EntityBadge key={id} id={id} onClick={() => jumpToEntity(id)} />
                    ))
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] qs-muted mb-1">Schemas ({activeTrace.schemas.length})</div>
                <div className="flex flex-wrap gap-1">
                  {activeTrace.schemas.length === 0 ? (
                    <span className="text-xs qs-muted italic">None</span>
                  ) : (
                    activeTrace.schemas.map((id) => (
                      <EntityBadge key={id} id={id} onClick={() => jumpToEntity(id)} />
                    ))
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] qs-muted mb-1">Resources ({activeTrace.resources.length})</div>
                <div className="flex flex-wrap gap-1">
                  {activeTrace.resources.length === 0 ? (
                    <span className="text-xs qs-muted italic">None</span>
                  ) : (
                    activeTrace.resources.map((id) => (
                      <EntityBadge key={id} id={id} onClick={() => jumpToEntity(id)} />
                    ))
                  )}
                </div>
              </div>
            </div>

            {activityLog.length > 0 && (
              <div className="pt-3 border-t qs-border-subtle space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                  Action Log
                </div>
                <div className="space-y-1 text-[10px] font-mono qs-muted max-h-40 overflow-y-auto">
                  {activityLog.map((line, i) => (
                    <div key={i} className="truncate" title={line}>
                      {line}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Modal Component overlay */}
      {modalCmp && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalCmpId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Modal ${modalCmp.id}`}
            className="w-full max-w-2xl rounded-xl border-2 border-indigo-400 qs-panel shadow-2xl overflow-hidden flex flex-col"
            style={{ aspectRatio: `${GRID_DIMS[modalCmp.density].cols} / ${GRID_DIMS[modalCmp.density].rows}` }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3 py-2 border-b qs-border-subtle flex items-center justify-between bg-indigo-500/15">
              <div className="flex items-center gap-2">
                <EntityBadge id={modalCmp.id} size="sm" />
                <span className="text-xs font-semibold">Modal Overlay — {modalCmp.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setModalCmpId(null)}
                className="qs-btn !p-1"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">{renderMountedComponent(modalCmp, true)}</div>
          </div>
        </div>
      )}
    </div>
  );
};
