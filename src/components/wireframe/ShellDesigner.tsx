import React, { useMemo, useState } from 'react';
import { Code2, Plus, Pencil, Trash2 } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import {
  SPEC_STATUSES,
  type GridDensity,
  type GridRect,
  type NavRule,
  type ShellArea,
  type SpecStatus,
} from '../../model/types';
import { SPEC_STATUS_META } from '../../model/statusMeta';
import { isHtmlAsset } from '../../engine/designSystem';
import { clampItemsToDensity, DENSITY_ORDER, findOpenSlot, GRID_DIMS } from '../../model/grid';
import { nextId } from '../../model/ids';
import { SquareGridCanvas } from './SquareGridCanvas';
import { GridSteppers } from './GridSteppers';
import { EntityBadge } from '../common/EntityBadge';
import { MentionTextarea } from '../common/MentionInput';
import { MarkdownText } from '../common/MarkdownText';
import { MultiLinkPicker, type LinkOption } from '../common/MultiLinkPicker';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { SafeDeleteModal } from '../common/SafeDeleteModal';
import { Select } from '../common/Select';
import { AssetLightbox } from '../common/AssetLightbox';
import { EditorDrawer } from '../common/EditorDrawer';
import { ReadOnlyTextCard } from '../common/ReadOnlyTextCard';
import { arrayMove, DragHandle, usePointerReorder } from '../common/usePointerReorder';
import type { DesignAsset } from '../../model/types';

export const ShellDesigner: React.FC = () => {
  const { project, updateProject, selectedIds, setSelectedId, jumpToEntity } = useProjectStore();
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(selectedIds.highlightAreaId);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [lightboxAsset, setLightboxAsset] = useState<DesignAsset | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<{ kind: 'desc' } | { kind: 'nav'; id: string } | null>(null);

  const selectedShell = useMemo(
    () => project.shells.find((s) => s.id === selectedIds.shellId) ?? project.shells[0] ?? null,
    [project.shells, selectedIds.shellId],
  );

  const activeAreaId =
    selectedAreaId && selectedShell?.areas.some((a) => a.id === selectedAreaId)
      ? selectedAreaId
      : selectedIds.highlightAreaId && selectedShell?.areas.some((a) => a.id === selectedIds.highlightAreaId)
        ? selectedIds.highlightAreaId
        : null;

  const selectedArea = useMemo(
    () => selectedShell?.areas.find((a) => a.id === activeAreaId) ?? null,
    [selectedShell, activeAreaId],
  );

  const roleOptions: LinkOption[] = useMemo(
    () => project.roles.map((r) => ({ id: r.id, label: r.title })),
    [project.roles],
  );
  const featureOptions: LinkOption[] = useMemo(
    () => project.features.map((f) => ({ id: f.id, label: f.title })),
    [project.features],
  );
  const schemaOptions: LinkOption[] = useMemo(
    () => project.schemas.map((s) => ({ id: s.id, label: s.title })),
    [project.schemas],
  );
  const assetOptions: LinkOption[] = useMemo(
    () => (project.designSystem?.assets ?? []).map((a) => ({ id: a.id, label: a.title })),
    [project.designSystem?.assets],
  );
  const replacementOptions: LinkOption[] = useMemo(
    () => [
      ...project.shells.map((s) => ({ id: s.id, label: s.title })),
      ...project.components.map((c) => ({ id: c.id, label: c.title })),
      ...project.features.map((f) => ({ id: f.id, label: f.title })),
    ],
    [project.shells, project.components, project.features],
  );
  const linkedAssets = useMemo(() => {
    const map = new Map((project.designSystem?.assets ?? []).map((a) => [a.id, a]));
    return (selectedShell?.assetIds ?? [])
      .map((id) => map.get(id))
      .filter((a): a is DesignAsset => Boolean(a));
  }, [project.designSystem?.assets, selectedShell?.assetIds]);

  const addShell = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'SHL');
      setSelectedId('shellId', id);
      setSelectedAreaId(null);
      return {
        ...prev,
        counters,
        shells: [
          ...prev.shells,
          {
            id,
            title: 'New Shell',
            description: '',
            status: 'open',
            density: 'md',
            areas: [],
            navRules: [],
            roleIds: [],
            featureIds: [],
          },
        ],
      };
    });
  };

  const changeDensity = (density: GridDensity) => {
    if (!selectedShell) return;
    updateProject((prev) => ({
      ...prev,
      shells: prev.shells.map((s) =>
        s.id === selectedShell.id
          ? { ...s, density, areas: clampItemsToDensity(s.areas, density) }
          : s,
      ),
    }));
  };

  const createArea = (rect: GridRect) => {
    if (!selectedShell) return;
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'AREA');
      const newArea: ShellArea = {
        id,
        name: `Area ${selectedShell.areas.length + 1}`,
        ...rect,
        featureIds: [],
        schemaIds: [],
      };
      setSelectedAreaId(id);
      return {
        ...prev,
        counters,
        shells: prev.shells.map((s) =>
          s.id === selectedShell.id ? { ...s, areas: [...s.areas, newArea] } : s,
        ),
      };
    });
  };

  const updateAreaRect = (areaId: string, rect: GridRect) => {
    if (!selectedShell) return;
    updateProject((prev) => ({
      ...prev,
      shells: prev.shells.map((s) =>
        s.id === selectedShell.id
          ? {
              ...s,
              areas: s.areas.map((a) => (a.id === areaId ? { ...a, ...rect } : a)),
            }
          : s,
      ),
    }));
  };

  const updateArea = (areaId: string, patch: Partial<ShellArea>, coalesceKey?: string) => {
    if (!selectedShell) return;
    updateProject(
      (prev) => ({
        ...prev,
        shells: prev.shells.map((s) =>
          s.id === selectedShell.id
            ? { ...s, areas: s.areas.map((a) => (a.id === areaId ? { ...a, ...patch } : a)) }
            : s,
        ),
      }),
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const deleteArea = (areaId: string) => {
    if (!selectedShell) return;
    updateProject((prev) => ({
      ...prev,
      shells: prev.shells.map((s) =>
        s.id === selectedShell.id
          ? { ...s, areas: s.areas.filter((a) => a.id !== areaId) }
          : s,
      ),
    }));
    setSelectedAreaId(null);
  };

  const addNavRule = () => {
    if (!selectedShell) return;
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'NAV');
      const rule: NavRule = {
        id,
        trigger: 'When...',
        roleIds: [],
        notes: '',
      };
      setDrawerTarget({ kind: 'nav', id });
      return {
        ...prev,
        counters,
        shells: prev.shells.map((s) =>
          s.id === selectedShell.id ? { ...s, navRules: [...s.navRules, rule] } : s,
        ),
      };
    });
  };

  const deleteNavRule = (ruleId: string) => {
    if (!selectedShell) return;
    updateProject((prev) => ({
      ...prev,
      shells: prev.shells.map((s) =>
        s.id === selectedShell.id
          ? { ...s, navRules: s.navRules.filter((r) => r.id !== ruleId) }
          : s,
      ),
    }));
    if (drawerTarget?.kind === 'nav' && drawerTarget.id === ruleId) {
      setDrawerTarget(null);
    }
  };

  const navReorder = usePointerReorder(
    (selectedShell?.navRules ?? []).map((r) => r.id),
    (from, to) => {
      if (!selectedShell) return;
      updateProject((prev) => ({
        ...prev,
        shells: prev.shells.map((s) =>
          s.id === selectedShell.id
            ? { ...s, navRules: arrayMove(s.navRules, from, to) }
            : s,
        ),
      }));
    },
  );

  const activeNavRule =
    selectedShell && drawerTarget?.kind === 'nav'
      ? selectedShell.navRules.find((r) => r.id === drawerTarget.id) ?? null
      : null;

  const confirmDeleteShell = () => {
    if (!pendingDeleteId) return;
    updateProject((prev) => ({
      ...prev,
      shells: prev.shells.filter((s) => s.id !== pendingDeleteId),
    }));
    if (selectedShell?.id === pendingDeleteId) {
      setSelectedId('shellId', null);
      setDrawerTarget(null);
    }
    setPendingDeleteId(null);
  };

  const allAreas = project.shells.flatMap((s) =>
    s.areas.map((a) => ({ id: a.id, label: `${s.id} / ${a.name}`, shellId: s.id })),
  );

  return (
    <div className="flex flex-col xl:flex-row min-h-full">
      {/* Shell list */}
      <div className="w-full xl:w-64 shrink-0 border-b xl:border-b-0 xl:border-r qs-border-subtle qs-panel flex flex-col">
        <div className="p-3 border-b qs-border-subtle flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
            Shells ({project.shells.length})
          </h3>
          <button type="button" onClick={addShell} className="qs-btn qs-btn-primary !py-1 !px-2 !text-xs">
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
        <div className="p-2 flex xl:flex-col gap-1.5 overflow-x-auto xl:overflow-y-auto">
          {project.shells.length === 0 ? (
            <div className="text-xs qs-muted p-2">No shells yet.</div>
          ) : (
            project.shells.map((shl) => {
              const active = selectedShell?.id === shl.id;
              const sStatus: SpecStatus = shl.status ?? 'open';
              const isSup = sStatus === 'superseded';
              return (
                <button
                  key={shl.id}
                  type="button"
                  onClick={() => {
                    setSelectedId('shellId', shl.id);
                    setSelectedAreaId(null);
                  }}
                  className={`text-left rounded-lg px-2.5 py-2 border shrink-0 xl:shrink xl:w-full transition-colors cursor-pointer ${
                    active ? 'bg-sky-500/15 border-sky-500/40' : 'border-transparent hover:bg-slate-500/10'
                  } ${sStatus === 'deferred' || isSup ? 'opacity-75' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className={`text-xs font-semibold truncate ${isSup ? 'line-through' : ''}`}>{shl.title}</span>
                    <span className="text-[10px] font-mono qs-muted uppercase shrink-0">{shl.density}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono qs-muted mt-0.5">
                    <span className={isSup ? 'line-through' : ''}>{shl.id}</span>
                    {sStatus !== 'open' && (
                      <span className="px-1 rounded border qs-border-subtle font-sans text-[9px]">
                        {SPEC_STATUS_META[sStatus].shortLabel}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Main canvas + Nav Rules */}
      {!selectedShell ? (
        <div className="flex-1 py-16 text-center text-sm qs-muted">
          Create or select a Shell to design its equal-square layout areas.
        </div>
      ) : (
        <>
          <div className="flex-1 p-4 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                <input
                  type="text"
                  aria-label="Shell title"
                  value={selectedShell.title}
                  onChange={(e) =>
                    updateProject(
                      (prev) => ({
                        ...prev,
                        shells: prev.shells.map((s) =>
                          s.id === selectedShell.id ? { ...s, title: e.target.value } : s,
                        ),
                      }),
                      { coalesceKey: `shl-title:${selectedShell.id}` },
                    )
                  }
                  className="qs-input !w-auto min-w-[180px] font-semibold"
                />
                <EntityBadge id={selectedShell.id} idOnly size="sm" />
                <Select
                  ariaLabel="Shell status"
                  size="xs"
                  value={selectedShell.status ?? 'open'}
                  onChange={(val) =>
                    updateProject((prev) => ({
                      ...prev,
                      shells: prev.shells.map((s) =>
                        s.id === selectedShell.id ? { ...s, status: val as SpecStatus } : s,
                      ),
                    }))
                  }
                  options={SPEC_STATUSES.map((s) => ({
                    value: s,
                    label: SPEC_STATUS_META[s].label,
                  }))}
                  className="!w-auto min-w-[118px] min-h-[34px]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-lg border qs-border overflow-hidden">
                  {DENSITY_ORDER.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => changeDensity(d)}
                      className={`px-2.5 py-1.5 text-[11px] font-mono cursor-pointer transition-colors ${
                        selectedShell.density === d
                          ? 'bg-sky-600 text-white font-semibold'
                          : 'qs-surface-2 qs-muted hover:opacity-90'
                      }`}
                    >
                      {GRID_DIMS[d].label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    createArea(findOpenSlot(selectedShell.areas, selectedShell.density, 4, 4))
                  }
                  className="qs-btn !py-1.5 !text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Area
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeleteId(selectedShell.id)}
                  className="qs-btn qs-btn-danger !p-1.5"
                  aria-label={`Delete ${selectedShell.id}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {selectedShell.status === 'superseded' && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-2">
                <MultiLinkPicker
                  label="Replaced by (required for superseded)"
                  selectedIds={selectedShell.replacedBy ?? []}
                  options={replacementOptions.filter((o) => o.id !== selectedShell.id)}
                  placeholder="Pick replacement ID"
                  onChange={(ids) =>
                    updateProject((prev) => ({
                      ...prev,
                      shells: prev.shells.map((s) =>
                        s.id === selectedShell.id
                          ? { ...s, replacedBy: ids.length > 0 ? ids : undefined }
                          : s,
                      ),
                    }))
                  }
                />
                {(selectedShell.replacedBy ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(selectedShell.replacedBy ?? []).map((id) => (
                      <EntityBadge key={id} id={id} onClick={() => jumpToEntity(id)} />
                    ))}
                  </div>
                )}
              </div>
            )}

            <SquareGridCanvas
              density={selectedShell.density}
              items={selectedShell.areas}
              selectedId={activeAreaId}
              onSelect={setSelectedAreaId}
              onUpdateRect={updateAreaRect}
              onCreateRect={createArea}
              onDeleteSelected={activeAreaId ? () => deleteArea(activeAreaId) : undefined}
              ariaLabel={`${selectedShell.title} layout grid`}
              renderItem={(area, isSelected) => {
                const defaultCmp = project.components.find((c) => c.id === area.defaultComponentId);
                return (
                  <div
                    className={`w-full h-full border rounded p-2 flex flex-col justify-between overflow-hidden ${
                      isSelected
                        ? 'bg-sky-500/20 border-sky-400'
                        : 'bg-sky-500/10 border-sky-500/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{area.name}</div>
                      <div className="text-[10px] font-mono text-sky-600 dark:text-sky-300 opacity-80">
                        {area.id}
                      </div>
                      {defaultCmp && (
                        <div className="mt-1 max-w-full">
                          <EntityBadge id={defaultCmp.id} />
                        </div>
                      )}
                    </div>
                    <div className="text-[10px] font-mono qs-muted">
                      ({area.x},{area.y}) {area.w}×{area.h}
                    </div>
                  </div>
                );
              }}
            />

            {/* Shell metadata & Nav Rules */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
              <section className="qs-panel rounded-xl p-4 space-y-3 min-w-0">
                <h4 className="text-xs font-semibold uppercase tracking-wider qs-muted">Shell Metadata</h4>
                <ReadOnlyTextCard
                  ariaLabel="Edit shell description"
                  text={selectedShell.description}
                  active={drawerTarget?.kind === 'desc'}
                  placeholder="Click to describe this shell (supports @ID mentions)..."
                  onClick={() => setDrawerTarget({ kind: 'desc' })}
                />
                <MultiLinkPicker
                  label="Roles"
                  selectedIds={selectedShell.roleIds}
                  options={roleOptions}
                  onChange={(ids) =>
                    updateProject((prev) => ({
                      ...prev,
                      shells: prev.shells.map((s) =>
                        s.id === selectedShell.id ? { ...s, roleIds: ids } : s,
                      ),
                    }))
                  }
                />
                <MultiLinkPicker
                  label="Features"
                  selectedIds={selectedShell.featureIds}
                  options={featureOptions}
                  placeholder="Add feature"
                  onChange={(ids) =>
                    updateProject((prev) => ({
                      ...prev,
                      shells: prev.shells.map((s) =>
                        s.id === selectedShell.id ? { ...s, featureIds: ids } : s,
                      ),
                    }))
                  }
                />
                <MultiLinkPicker
                  label="Reference Mockups / Assets"
                  selectedIds={selectedShell.assetIds ?? []}
                  options={assetOptions}
                  placeholder="Link asset"
                  onChange={(ids) =>
                    updateProject((prev) => ({
                      ...prev,
                      shells: prev.shells.map((s) =>
                        s.id === selectedShell.id ? { ...s, assetIds: ids } : s,
                      ),
                    }))
                  }
                />
                {linkedAssets.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {linkedAssets.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        data-asset-thumb={asset.id}
                        onClick={() => setLightboxAsset(asset)}
                        className="group rounded-lg border qs-border overflow-hidden bg-slate-900/20 hover:border-fuchsia-400 transition-colors cursor-pointer text-left w-28"
                      >
                        {isHtmlAsset(asset) ? (
                          <div className="w-full h-16 bg-cyan-950/60 flex flex-col items-center justify-center gap-1 text-cyan-300">
                            <Code2 className="w-4 h-4" />
                            <span className="text-[9px] font-semibold uppercase tracking-wide">HTML Proto</span>
                          </div>
                        ) : (
                          <img
                            src={asset.dataUrl}
                            alt={asset.title}
                            className="w-full h-16 object-cover bg-slate-950/40"
                          />
                        )}
                        <div className="px-1.5 py-1 text-[10px] truncate font-medium">
                          {asset.title}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="qs-panel rounded-xl p-4 space-y-3 min-w-0">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider qs-muted">
                    Navigation Rules ({selectedShell.navRules.length})
                  </h4>
                  <button type="button" onClick={addNavRule} className="qs-btn !py-1 !px-2 !text-xs">
                    <Plus className="w-3.5 h-3.5" />
                    Rule
                  </button>
                </div>
                {selectedShell.navRules.length === 0 ? (
                  <p className="text-xs qs-muted italic">No navigation rules yet.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedShell.navRules.map((rule, idx) => {
                      const dragItem = navReorder.getItemProps(rule.id, idx);
                      const isActive = drawerTarget?.kind === 'nav' && drawerTarget.id === rule.id;
                      const routeParts = [
                        rule.targetShellId,
                        rule.targetAreaId,
                        rule.loadComponentId,
                      ].filter(Boolean);
                      return (
                        <div
                          key={rule.id}
                          ref={dragItem.ref}
                          style={dragItem.style}
                          data-dragging={dragItem['data-dragging']}
                          data-nav-rule-card={rule.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => setDrawerTarget({ kind: 'nav', id: rule.id })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setDrawerTarget({ kind: 'nav', id: rule.id });
                            }
                          }}
                          className={`group flex items-start gap-2 rounded-lg border p-2.5 cursor-pointer transition-colors min-w-0 ${
                            isActive
                              ? 'border-sky-400 bg-sky-500/10 ring-1 ring-sky-400/50'
                              : 'qs-border-subtle qs-surface-2/40 hover:border-sky-500/50 hover:bg-sky-500/5'
                          } ${dragItem.className}`}
                        >
                          <DragHandle {...navReorder.getHandleProps(rule.id, idx)} className="mt-0.5" />
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="text-xs font-semibold truncate">{rule.trigger || 'Untitled Rule'}</span>
                              {routeParts.length > 0 && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded qs-bg border qs-border-subtle text-sky-600 dark:text-sky-300">
                                  → {routeParts.join(' / ')}
                                </span>
                              )}
                            </div>
                            {rule.roleIds.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {rule.roleIds.map((rid) => (
                                  <EntityBadge key={rid} id={rid} />
                                ))}
                              </div>
                            )}
                            {rule.notes?.trim() ? (
                              <div className="text-xs leading-relaxed min-w-0">
                                <MarkdownText text={rule.notes} />
                              </div>
                            ) : (
                              <div className="text-[11px] italic qs-muted">Click to edit target route &amp; notes</div>
                            )}
                          </div>
                          <Pencil
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 mt-0.5 shrink-0 qs-muted transition-opacity ${
                              isActive ? 'opacity-100 text-sky-400' : 'opacity-40 group-hover:opacity-100 group-hover:text-sky-400'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Right inspector */}
          <aside className="w-full xl:w-80 shrink-0 border-t xl:border-t-0 xl:border-l qs-border-subtle qs-panel p-4 space-y-4 overflow-y-auto">
            {selectedArea ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <EntityBadge id={`${selectedShell.id}/${selectedArea.id}`} />
                    <span className="text-xs font-semibold">Area Inspector</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteArea(selectedArea.id)}
                    className="qs-btn qs-btn-danger !p-1"
                    aria-label="Delete area"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">Name</span>
                  <input
                    type="text"
                    value={selectedArea.name}
                    onChange={(e) =>
                      updateArea(selectedArea.id, { name: e.target.value }, `area-name:${selectedArea.id}`)
                    }
                    className="qs-input"
                  />
                </label>

                <div className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                    Grid Position &amp; Size
                  </span>
                  <GridSteppers
                    rect={selectedArea}
                    density={selectedShell.density}
                    onChange={(rect) => updateAreaRect(selectedArea.id, rect)}
                  />
                </div>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                    Default Component
                  </span>
                  <Select
                    ariaLabel="Default component"
                    size="xs"
                    value={selectedArea.defaultComponentId ?? ''}
                    placeholder="(Empty area)"
                    onChange={(val) =>
                      updateArea(selectedArea.id, {
                        defaultComponentId: val || undefined,
                      })
                    }
                    options={[
                      { value: '', label: '(Empty area)' },
                      ...project.components.map((c) => ({
                        value: c.id,
                        label: `${c.title} (${c.id})`,
                      })),
                    ]}
                    className="min-h-[36px]"
                  />
                </label>

                <MultiLinkPicker
                  label="Linked Features"
                  popoverAlign="right"
                  placeholder="Add feature"
                  selectedIds={selectedArea.featureIds}
                  options={featureOptions}
                  onChange={(ids) => updateArea(selectedArea.id, { featureIds: ids })}
                />

                <MultiLinkPicker
                  label="Linked Schemas"
                  popoverAlign="right"
                  placeholder="Add schema"
                  selectedIds={selectedArea.schemaIds}
                  options={schemaOptions}
                  onChange={(ids) => updateArea(selectedArea.id, { schemaIds: ids })}
                />
              </div>
            ) : (
              <div className="text-xs qs-muted rounded-lg border qs-border-subtle p-3">
                Select an Area on the grid (or drag empty cells to draw one) to inspect its bounds, default Component, and links.
              </div>
            )}

            <BacklinksPanel entityId={selectedShell.id} />
          </aside>
        </>
      )}

      <EditorDrawer
        open={Boolean(selectedShell && drawerTarget?.kind === 'desc')}
        onClose={() => setDrawerTarget(null)}
        eyebrow={selectedShell?.title ?? 'Shell'}
        title="Shell Description"
        badgeId={selectedShell?.id}
      >
        {selectedShell && (
          <div className="space-y-1.5">
            <label
              htmlFor="drawer-shell-desc"
              className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
            >
              Description
            </label>
            <MentionTextarea
              id="drawer-shell-desc"
              ariaLabel="Shell description"
              rows={6}
              autoFocus
              value={selectedShell.description}
              placeholder="Describe this layout shell (supports @ID mentions)..."
              onChange={(val) =>
                updateProject(
                  (prev) => ({
                    ...prev,
                    shells: prev.shells.map((s) =>
                      s.id === selectedShell.id ? { ...s, description: val } : s,
                    ),
                  }),
                  { coalesceKey: `shl-desc:${selectedShell.id}` },
                )
              }
            />
          </div>
        )}
      </EditorDrawer>

      <EditorDrawer
        open={Boolean(selectedShell && activeNavRule)}
        onClose={() => setDrawerTarget(null)}
        eyebrow={selectedShell ? `${selectedShell.id} · Navigation Rule` : 'Navigation Rule'}
        title={activeNavRule?.trigger || 'Edit Rule'}
        onDelete={activeNavRule ? () => deleteNavRule(activeNavRule.id) : undefined}
        deleteLabel="Delete rule"
        onAddAnother={addNavRule}
        addAnotherLabel="Add Rule"
      >
        {selectedShell && activeNavRule && (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="drawer-nav-trigger"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Trigger
              </label>
              <input
                id="drawer-nav-trigger"
                type="text"
                autoFocus
                placeholder="Trigger (e.g. On app launch)"
                value={activeNavRule.trigger}
                onChange={(e) =>
                  updateProject(
                    (prev) => ({
                      ...prev,
                      shells: prev.shells.map((s) =>
                        s.id === selectedShell.id
                          ? {
                              ...s,
                              navRules: s.navRules.map((r) =>
                                r.id === activeNavRule.id ? { ...r, trigger: e.target.value } : r,
                              ),
                            }
                          : s,
                      ),
                    }),
                    { coalesceKey: `nav-trig:${activeNavRule.id}` },
                  )
                }
                className="qs-input font-medium"
              />
            </div>

            <div className="space-y-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                Target Route
              </span>
              <Select
                ariaLabel="Target shell"
                value={activeNavRule.targetShellId ?? ''}
                placeholder="Target Shell..."
                onChange={(val) =>
                  updateProject((prev) => ({
                    ...prev,
                    shells: prev.shells.map((s) =>
                      s.id === selectedShell.id
                        ? {
                            ...s,
                            navRules: s.navRules.map((r) =>
                              r.id === activeNavRule.id
                                ? { ...r, targetShellId: val || undefined }
                                : r,
                            ),
                          }
                        : s,
                    ),
                  }))
                }
                options={[
                  { value: '', label: 'Target Shell...' },
                  ...project.shells.map((sh) => ({
                    value: sh.id,
                    label: `${sh.title} (${sh.id})`,
                  })),
                ]}
              />
              <Select
                ariaLabel="Target area"
                value={activeNavRule.targetAreaId ?? ''}
                placeholder="Target Area..."
                onChange={(val) =>
                  updateProject((prev) => ({
                    ...prev,
                    shells: prev.shells.map((s) =>
                      s.id === selectedShell.id
                        ? {
                            ...s,
                            navRules: s.navRules.map((r) =>
                              r.id === activeNavRule.id
                                ? { ...r, targetAreaId: val || undefined }
                                : r,
                            ),
                          }
                        : s,
                    ),
                  }))
                }
                options={[
                  { value: '', label: 'Target Area...' },
                  ...allAreas.map((a) => ({
                    value: a.id,
                    label: `${a.label} (${a.id})`,
                  })),
                ]}
              />
              <Select
                ariaLabel="Load component"
                value={activeNavRule.loadComponentId ?? ''}
                placeholder="Load Component..."
                onChange={(val) =>
                  updateProject((prev) => ({
                    ...prev,
                    shells: prev.shells.map((s) =>
                      s.id === selectedShell.id
                        ? {
                            ...s,
                            navRules: s.navRules.map((r) =>
                              r.id === activeNavRule.id
                                ? { ...r, loadComponentId: val || undefined }
                                : r,
                            ),
                          }
                        : s,
                    ),
                  }))
                }
                options={[
                  { value: '', label: 'Load Component...' },
                  ...project.components.map((c) => ({
                    value: c.id,
                    label: `${c.title} (${c.id})`,
                  })),
                ]}
              />
            </div>

            <MultiLinkPicker
              label="Restrict Role"
              selectedIds={activeNavRule.roleIds}
              options={roleOptions}
              placeholder="Restrict role"
              onChange={(ids) =>
                updateProject((prev) => ({
                  ...prev,
                  shells: prev.shells.map((s) =>
                    s.id === selectedShell.id
                      ? {
                          ...s,
                          navRules: s.navRules.map((r) =>
                            r.id === activeNavRule.id ? { ...r, roleIds: ids } : r,
                          ),
                        }
                      : s,
                  ),
                }))
              }
            />

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-nav-notes"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Notes
              </label>
              <MentionTextarea
                id="drawer-nav-notes"
                ariaLabel="Navigation rule notes"
                rows={5}
                placeholder="Notes (supports @ID mentions)..."
                value={activeNavRule.notes ?? ''}
                onChange={(val) =>
                  updateProject(
                    (prev) => ({
                      ...prev,
                      shells: prev.shells.map((s) =>
                        s.id === selectedShell.id
                          ? {
                              ...s,
                              navRules: s.navRules.map((r) =>
                                r.id === activeNavRule.id ? { ...r, notes: val } : r,
                              ),
                            }
                          : s,
                      ),
                    }),
                    { coalesceKey: `nav-note:${activeNavRule.id}` },
                  )
                }
              />
            </div>
          </>
        )}
      </EditorDrawer>

      <SafeDeleteModal
        entityId={pendingDeleteId}
        entityTitle={project.shells.find((s) => s.id === pendingDeleteId)?.title}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={confirmDeleteShell}
      />
      <AssetLightbox asset={lightboxAsset} onClose={() => setLightboxAsset(null)} />
    </div>
  );
};
