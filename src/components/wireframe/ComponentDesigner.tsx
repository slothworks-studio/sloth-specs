import React, { useMemo, useState } from 'react';
import { Code2, Plus, Trash2 } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import {
  COMPONENT_KINDS,
  CONTROL_TYPES,
  SPEC_STATUSES,
  type BlockAction,
  type ComponentKind,
  type ControlType,
  type GridDensity,
  type GridRect,
  type SpecStatus,
  type WireframeBlock,
} from '../../model/types';
import { SPEC_STATUS_META } from '../../model/statusMeta';
import { isHtmlAsset } from '../../engine/designSystem';
import { clampItemsToDensity, DENSITY_ORDER, findOpenSlot, GRID_DIMS } from '../../model/grid';
import { nextId } from '../../model/ids';
import { SquareGridCanvas } from './SquareGridCanvas';
import { GridSteppers } from './GridSteppers';
import { BlockVisual, CONTROL_ICONS } from './BlockVisual';
import { EntityBadge } from '../common/EntityBadge';
import { MentionTextarea } from '../common/MentionInput';
import { MultiLinkPicker, type LinkOption } from '../common/MultiLinkPicker';
import { BacklinksPanel } from '../common/BacklinksPanel';
import { SafeDeleteModal } from '../common/SafeDeleteModal';
import { Select } from '../common/Select';
import { AssetLightbox } from '../common/AssetLightbox';
import { EditorDrawer } from '../common/EditorDrawer';
import { ReadOnlyTextCard } from '../common/ReadOnlyTextCard';
import type { DesignAsset } from '../../model/types';

export const ComponentDesigner: React.FC = () => {
  const { project, updateProject, selectedIds, setSelectedId, jumpToEntity } = useProjectStore();
  const [activeTool, setActiveTool] = useState<ControlType>('button');
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [lightboxAsset, setLightboxAsset] = useState<DesignAsset | null>(null);
  const [descDrawerOpen, setDescDrawerOpen] = useState(false);

  const selectedCmp = useMemo(
    () => project.components.find((c) => c.id === selectedIds.componentId) ?? project.components[0] ?? null,
    [project.components, selectedIds.componentId],
  );

  const activeBlockId =
    selectedBlockId && selectedCmp?.blocks.some((b) => b.id === selectedBlockId)
      ? selectedBlockId
      : null;

  const selectedBlock = useMemo(
    () => selectedCmp?.blocks.find((b) => b.id === activeBlockId) ?? null,
    [selectedCmp, activeBlockId],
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
      ...project.components.map((c) => ({ id: c.id, label: c.title })),
      ...project.shells.map((s) => ({ id: s.id, label: s.title })),
      ...project.features.map((f) => ({ id: f.id, label: f.title })),
    ],
    [project.components, project.shells, project.features],
  );
  const linkedAssets = useMemo(() => {
    const map = new Map((project.designSystem?.assets ?? []).map((a) => [a.id, a]));
    return (selectedCmp?.assetIds ?? [])
      .map((id) => map.get(id))
      .filter((a): a is DesignAsset => Boolean(a));
  }, [project.designSystem?.assets, selectedCmp?.assetIds]);
  const reqOptions: LinkOption[] = useMemo(() => {
    const out: LinkOption[] = [];
    for (const f of project.features) {
      for (const r of f.requirements) {
        out.push({ id: r.id, label: r.text.slice(0, 48) });
      }
    }
    return out;
  }, [project.features]);
  const resourceFnOptions: LinkOption[] = useMemo(() => {
    const out: LinkOption[] = [];
    for (const r of project.resources) {
      for (const fn of r.functions) {
        out.push({ id: `${r.id}.${fn.name}`, label: `${r.title} → ${fn.name}()` });
      }
    }
    return out;
  }, [project.resources]);
  const allAreas = useMemo(
    () =>
      project.shells.flatMap((s) =>
        s.areas.map((a) => ({ id: a.id, label: `${s.id} / ${a.name}`, shellId: s.id })),
      ),
    [project.shells],
  );

  const addComponent = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'CMP');
      setSelectedId('componentId', id);
      setSelectedBlockId(null);
      return {
        ...prev,
        counters,
        components: [
          ...prev.components,
          {
            id,
            title: 'New Component',
            kind: 'Page',
            description: '',
            status: 'open',
            density: 'md',
            blocks: [],
            featureIds: [],
            schemaIds: [],
          },
        ],
      };
    });
  };

  const changeDensity = (density: GridDensity) => {
    if (!selectedCmp) return;
    updateProject((prev) => ({
      ...prev,
      components: prev.components.map((c) =>
        c.id === selectedCmp.id
          ? { ...c, density, blocks: clampItemsToDensity(c.blocks, density) }
          : c,
      ),
    }));
  };

  const createBlock = (rect: GridRect) => {
    if (!selectedCmp) return;
    const meta = CONTROL_TYPES.find((t) => t.type === activeTool);
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'BLK');
      const block: WireframeBlock = {
        id,
        controlType: activeTool,
        label: meta?.shortLabel ?? activeTool,
        ...rect,
        featureIds: [],
        reqIds: [],
      };
      setSelectedBlockId(id);
      return {
        ...prev,
        counters,
        components: prev.components.map((c) =>
          c.id === selectedCmp.id ? { ...c, blocks: [...c.blocks, block] } : c,
        ),
      };
    });
  };

  const updateBlock = (blockId: string, patch: Partial<WireframeBlock>, coalesceKey?: string) => {
    if (!selectedCmp) return;
    updateProject(
      (prev) => ({
        ...prev,
        components: prev.components.map((c) =>
          c.id === selectedCmp.id
            ? {
                ...c,
                blocks: c.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
              }
            : c,
        ),
      }),
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const deleteBlock = (blockId: string) => {
    if (!selectedCmp) return;
    updateProject((prev) => ({
      ...prev,
      components: prev.components.map((c) =>
        c.id === selectedCmp.id
          ? { ...c, blocks: c.blocks.filter((b) => b.id !== blockId) }
          : c,
      ),
    }));
    setSelectedBlockId(null);
  };

  const confirmDeleteCmp = () => {
    if (!pendingDeleteId) return;
    updateProject((prev) => ({
      ...prev,
      components: prev.components.filter((c) => c.id !== pendingDeleteId),
    }));
    if (selectedCmp?.id === pendingDeleteId) setSelectedId('componentId', null);
    setPendingDeleteId(null);
  };

  const setActionType = (type: '' | BlockAction['type']) => {
    if (!selectedBlock) return;
    if (!type) {
      updateBlock(selectedBlock.id, { action: undefined });
      return;
    }
    if (type === 'load_component') {
      updateBlock(selectedBlock.id, {
        action: {
          type: 'load_component',
          targetAreaId: allAreas[0]?.id ?? '',
          componentId: project.components[0]?.id ?? '',
        },
      });
    } else if (type === 'switch_shell') {
      updateBlock(selectedBlock.id, {
        action: { type: 'switch_shell', targetShellId: project.shells[0]?.id ?? '' },
      });
    } else if (type === 'open_modal') {
      updateBlock(selectedBlock.id, {
        action: { type: 'open_modal', componentId: project.components[0]?.id ?? '' },
      });
    } else if (type === 'call_resource') {
      updateBlock(selectedBlock.id, {
        action: { type: 'call_resource', resourceRef: resourceFnOptions[0]?.id ?? '' },
      });
    }
  };

  const boundSchema = selectedBlock?.schemaId
    ? project.schemas.find((s) => s.id === selectedBlock.schemaId)
    : undefined;

  return (
    <div className="flex flex-col xl:flex-row min-h-full">
      {/* Component list */}
      <div className="w-full xl:w-64 shrink-0 border-b xl:border-b-0 xl:border-r qs-border-subtle qs-panel flex flex-col">
        <div className="p-3 border-b qs-border-subtle flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
            Components ({project.components.length})
          </h3>
          <button type="button" onClick={addComponent} className="qs-btn qs-btn-primary !py-1 !px-2 !text-xs">
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
        <div className="p-2 flex xl:flex-col gap-1.5 overflow-x-auto xl:overflow-y-auto">
          {project.components.length === 0 ? (
            <div className="text-xs qs-muted p-2">No components yet.</div>
          ) : (
            project.components.map((cmp) => {
              const active = selectedCmp?.id === cmp.id;
              const cStatus: SpecStatus = cmp.status ?? 'open';
              const isSup = cStatus === 'superseded';
              return (
                <button
                  key={cmp.id}
                  type="button"
                  onClick={() => {
                    setSelectedId('componentId', cmp.id);
                    setSelectedBlockId(null);
                  }}
                  className={`text-left rounded-lg px-2.5 py-2 border shrink-0 xl:shrink xl:w-full transition-colors cursor-pointer ${
                    active
                      ? 'bg-indigo-500/15 border-indigo-500/40'
                      : 'border-transparent hover:bg-slate-500/10'
                  } ${cStatus === 'deferred' || isSup ? 'opacity-75' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className={`text-xs font-semibold truncate ${isSup ? 'line-through' : ''}`}>{cmp.title}</span>
                    <span className="text-[10px] font-mono qs-muted uppercase shrink-0">{cmp.density}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px] qs-muted mt-0.5 truncate">
                    <span className="truncate">
                      <span className={`font-mono ${isSup ? 'line-through' : ''}`}>{cmp.id}</span> · {cmp.kind}
                    </span>
                    {cStatus !== 'open' && (
                      <span className="px-1 rounded border qs-border-subtle text-[9px] shrink-0">
                        {SPEC_STATUS_META[cStatus].shortLabel}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {!selectedCmp ? (
        <div className="flex-1 py-16 text-center text-sm qs-muted">
          Create or select a Component to design its blueprint wireframe blocks.
        </div>
      ) : (
        <>
          <div className="flex-1 p-4 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                <input
                  type="text"
                  aria-label="Component title"
                  value={selectedCmp.title}
                  onChange={(e) =>
                    updateProject(
                      (prev) => ({
                        ...prev,
                        components: prev.components.map((c) =>
                          c.id === selectedCmp.id ? { ...c, title: e.target.value } : c,
                        ),
                      }),
                      { coalesceKey: `cmp-title:${selectedCmp.id}` },
                    )
                  }
                  className="qs-input !w-auto min-w-[170px] font-semibold"
                />
                <EntityBadge id={selectedCmp.id} idOnly size="sm" />
                <Select
                  ariaLabel="Component kind"
                  size="xs"
                  value={selectedCmp.kind}
                  onChange={(val) =>
                    updateProject((prev) => ({
                      ...prev,
                      components: prev.components.map((c) =>
                        c.id === selectedCmp.id
                          ? { ...c, kind: val as ComponentKind }
                          : c,
                      ),
                    }))
                  }
                  options={COMPONENT_KINDS.map((k) => ({ value: k, label: k }))}
                  className="!w-auto min-w-[140px] min-h-[36px]"
                />
                <Select
                  ariaLabel="Component status"
                  size="xs"
                  value={selectedCmp.status ?? 'open'}
                  onChange={(val) =>
                    updateProject((prev) => ({
                      ...prev,
                      components: prev.components.map((c) =>
                        c.id === selectedCmp.id ? { ...c, status: val as SpecStatus } : c,
                      ),
                    }))
                  }
                  options={SPEC_STATUSES.map((s) => ({
                    value: s,
                    label: SPEC_STATUS_META[s].label,
                  }))}
                  className="!w-auto min-w-[118px] min-h-[36px]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-lg border qs-border overflow-hidden">
                  {DENSITY_ORDER.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => changeDensity(d)}
                      className={`px-2 py-1.5 text-[11px] font-mono cursor-pointer transition-colors ${
                        selectedCmp.density === d
                          ? 'bg-indigo-600 text-white font-semibold'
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
                    createBlock(findOpenSlot(selectedCmp.blocks, selectedCmp.density, 4, 2))
                  }
                  className="qs-btn !py-1.5 !text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Block
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDeleteId(selectedCmp.id)}
                  className="qs-btn qs-btn-danger !p-1.5"
                  aria-label={`Delete ${selectedCmp.id}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {selectedCmp.status === 'superseded' && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-2">
                <MultiLinkPicker
                  label="Replaced by (required for superseded)"
                  selectedIds={selectedCmp.replacedBy ?? []}
                  options={replacementOptions.filter((o) => o.id !== selectedCmp.id)}
                  placeholder="Pick replacement ID"
                  onChange={(ids) =>
                    updateProject((prev) => ({
                      ...prev,
                      components: prev.components.map((c) =>
                        c.id === selectedCmp.id
                          ? { ...c, replacedBy: ids.length > 0 ? ids : undefined }
                          : c,
                      ),
                    }))
                  }
                />
                {(selectedCmp.replacedBy ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(selectedCmp.replacedBy ?? []).map((id) => (
                      <EntityBadge key={id} id={id} onClick={() => jumpToEntity(id)} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Coarse blueprint control palette */}
            <div className="flex flex-wrap gap-1.5 p-2 rounded-lg border qs-border-subtle qs-panel">
              {CONTROL_TYPES.map((ct) => {
                const Icon = CONTROL_ICONS[ct.type];
                const active = activeTool === ct.type;
                return (
                  <button
                    key={ct.type}
                    type="button"
                    onClick={() => setActiveTool(ct.type)}
                    title={`Draw tool: ${ct.label}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs cursor-pointer border transition-colors min-h-[34px] ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-700 dark:text-cyan-200 font-semibold'
                        : 'border-transparent qs-surface-2/60 qs-muted hover:border-slate-500/40'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{ct.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <SquareGridCanvas
              density={selectedCmp.density}
              items={selectedCmp.blocks}
              selectedId={activeBlockId}
              onSelect={setSelectedBlockId}
              onUpdateRect={(id, rect) => updateBlock(id, rect)}
              onCreateRect={createBlock}
              onDeleteSelected={activeBlockId ? () => deleteBlock(activeBlockId) : undefined}
              ariaLabel={`${selectedCmp.title} component grid`}
              renderItem={(block) => <BlockVisual block={block} />}
            />

            {/* Component-level metadata */}
            <section className="qs-panel rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider qs-muted">Component Details</h4>
              <ReadOnlyTextCard
                ariaLabel="Edit component description"
                text={selectedCmp.description}
                active={descDrawerOpen}
                placeholder="Click to describe this component (supports @ID mentions)..."
                onClick={() => setDescDrawerOpen(true)}
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <MultiLinkPicker
                  label="Linked Features"
                  selectedIds={selectedCmp.featureIds}
                  options={featureOptions}
                  onChange={(ids) =>
                    updateProject((prev) => ({
                      ...prev,
                      components: prev.components.map((c) =>
                        c.id === selectedCmp.id ? { ...c, featureIds: ids } : c,
                      ),
                    }))
                  }
                />
                <MultiLinkPicker
                  label="Linked Schemas"
                  selectedIds={selectedCmp.schemaIds}
                  options={schemaOptions}
                  placeholder="Add schema"
                  onChange={(ids) =>
                    updateProject((prev) => ({
                      ...prev,
                      components: prev.components.map((c) =>
                        c.id === selectedCmp.id ? { ...c, schemaIds: ids } : c,
                      ),
                    }))
                  }
                />
              </div>
              <MultiLinkPicker
                label="Reference Mockups / Assets"
                selectedIds={selectedCmp.assetIds ?? []}
                options={assetOptions}
                placeholder="Link asset"
                onChange={(ids) =>
                  updateProject((prev) => ({
                    ...prev,
                    components: prev.components.map((c) =>
                      c.id === selectedCmp.id ? { ...c, assetIds: ids } : c,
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
                      className="rounded-lg border qs-border overflow-hidden bg-slate-900/20 hover:border-fuchsia-400 transition-colors cursor-pointer text-left w-28"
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
          </div>

          {/* Right Inspector */}
          <aside className="w-full xl:w-80 shrink-0 border-t xl:border-t-0 xl:border-l qs-border-subtle qs-panel p-4 space-y-4 overflow-y-auto">
            {selectedBlock ? (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold font-mono text-indigo-400">
                    {selectedBlock.id} Block
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteBlock(selectedBlock.id)}
                    className="qs-btn qs-btn-danger !p-1"
                    aria-label="Delete block"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <label className="space-y-1 block">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">Control Type</span>
                  <Select
                    ariaLabel="Control type"
                    size="xs"
                    value={selectedBlock.controlType}
                    onChange={(val) =>
                      updateBlock(selectedBlock.id, {
                        controlType: val as ControlType,
                        slotComponentId: val === 'slot' ? selectedBlock.slotComponentId : undefined,
                      })
                    }
                    options={CONTROL_TYPES.map((t) => ({ value: t.type, label: t.label }))}
                    className="min-h-[34px]"
                  />
                </label>

                {selectedBlock.controlType === 'slot' && (
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                      Mounted Child Component
                    </span>
                    <Select
                      ariaLabel="Mounted child component"
                      size="xs"
                      value={selectedBlock.slotComponentId ?? ''}
                      placeholder="(Empty slot)"
                      onChange={(val) =>
                        updateBlock(selectedBlock.id, {
                          slotComponentId: val || undefined,
                        })
                      }
                      options={[
                        { value: '', label: '(Empty slot)' },
                        ...project.components
                          .filter((c) => c.id !== selectedCmp.id)
                          .map((c) => ({ value: c.id, label: `${c.title} (${c.id})` })),
                      ]}
                      className="min-h-[34px]"
                    />
                  </label>
                )}

                <label className="space-y-1 block">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">Label</span>
                  <input
                    type="text"
                    value={selectedBlock.label}
                    onChange={(e) =>
                      updateBlock(selectedBlock.id, { label: e.target.value }, `blk-lbl:${selectedBlock.id}`)
                    }
                    className="qs-input"
                  />
                </label>

                <div className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                    Grid Position &amp; Size
                  </span>
                  <GridSteppers
                    rect={selectedBlock}
                    density={selectedCmp.density}
                    onChange={(rect) => updateBlock(selectedBlock.id, rect)}
                  />
                </div>

                {/* Schema / property binding */}
                <div className="space-y-2 pt-2 border-t qs-border-subtle">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                    Schema Binding
                  </span>
                  <Select
                    ariaLabel="Bound schema"
                    size="xs"
                    value={selectedBlock.schemaId ?? ''}
                    placeholder="None"
                    onChange={(val) =>
                      updateBlock(selectedBlock.id, {
                        schemaId: val || undefined,
                        schemaProp: undefined,
                      })
                    }
                    options={[
                      { value: '', label: 'None' },
                      ...project.schemas.map((s) => ({
                        value: s.id,
                        label: `${s.title} (${s.id})`,
                      })),
                    ]}
                    className="min-h-[34px]"
                  />
                  {boundSchema && (
                    <Select
                      ariaLabel="Bound schema property"
                      size="xs"
                      mono
                      value={selectedBlock.schemaProp ?? ''}
                      placeholder="(whole schema)"
                      onChange={(val) =>
                        updateBlock(selectedBlock.id, {
                          schemaProp: val || undefined,
                        })
                      }
                      options={[
                        { value: '', label: '(whole schema)' },
                        ...boundSchema.props.map((p) => ({
                          value: p.name,
                          label: `.${p.name}`,
                        })),
                      ]}
                      className="min-h-[34px]"
                    />
                  )}
                </div>

                {/* Click-through action */}
                <div className="space-y-2 pt-2 border-t qs-border-subtle">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                    Click-Through Action
                  </span>
                  <Select
                    ariaLabel="Action type"
                    size="xs"
                    value={selectedBlock.action?.type ?? ''}
                    placeholder="None (static block)"
                    onChange={(val) => setActionType(val as '' | BlockAction['type'])}
                    options={[
                      { value: '', label: 'None (static block)' },
                      { value: 'load_component', label: 'Load Component into Shell Area' },
                      { value: 'switch_shell', label: 'Switch to Shell' },
                      { value: 'open_modal', label: 'Open Modal Component' },
                      { value: 'call_resource', label: 'Call Resource Function' },
                    ]}
                    className="min-h-[34px]"
                  />

                  {selectedBlock.action?.type === 'load_component' && (
                    <div className="space-y-1.5">
                      <Select
                        ariaLabel="Action target shell"
                        size="xs"
                        value={selectedBlock.action.targetShellId ?? ''}
                        placeholder="(Current shell)"
                        onChange={(val) =>
                          updateBlock(selectedBlock.id, {
                            action: {
                              ...selectedBlock.action!,
                              type: 'load_component',
                              targetAreaId:
                                selectedBlock.action!.type === 'load_component'
                                  ? selectedBlock.action!.targetAreaId
                                  : '',
                              componentId:
                                selectedBlock.action!.type === 'load_component'
                                  ? selectedBlock.action!.componentId
                                  : '',
                              targetShellId: val || undefined,
                            },
                          })
                        }
                        options={[
                          { value: '', label: '(Current shell)' },
                          ...project.shells.map((s) => ({
                            value: s.id,
                            label: `${s.title} (${s.id})`,
                          })),
                        ]}
                      />
                      <Select
                        ariaLabel="Action target area"
                        size="xs"
                        value={selectedBlock.action.targetAreaId}
                        placeholder="Select target Area..."
                        onChange={(val) =>
                          updateBlock(selectedBlock.id, {
                            action: {
                              ...selectedBlock.action!,
                              type: 'load_component',
                              targetAreaId: val,
                              componentId:
                                selectedBlock.action!.type === 'load_component'
                                  ? selectedBlock.action!.componentId
                                  : '',
                            },
                          })
                        }
                        options={[
                          { value: '', label: 'Select target Area...' },
                          ...allAreas.map((a) => ({
                            value: a.id,
                            label: `${a.label} (${a.id})`,
                          })),
                        ]}
                      />
                      <Select
                        ariaLabel="Action target component"
                        size="xs"
                        value={selectedBlock.action.componentId}
                        placeholder="Select Component..."
                        onChange={(val) =>
                          updateBlock(selectedBlock.id, {
                            action: {
                              ...selectedBlock.action!,
                              type: 'load_component',
                              targetAreaId:
                                selectedBlock.action!.type === 'load_component'
                                  ? selectedBlock.action!.targetAreaId
                                  : '',
                              componentId: val,
                            },
                          })
                        }
                        options={[
                          { value: '', label: 'Select Component...' },
                          ...project.components.map((c) => ({
                            value: c.id,
                            label: `${c.title} (${c.id})`,
                          })),
                        ]}
                      />
                    </div>
                  )}

                  {selectedBlock.action?.type === 'switch_shell' && (
                    <Select
                      ariaLabel="Switch target shell"
                      size="xs"
                      value={selectedBlock.action.targetShellId}
                      onChange={(val) =>
                        updateBlock(selectedBlock.id, {
                          action: { type: 'switch_shell', targetShellId: val },
                        })
                      }
                      options={project.shells.map((s) => ({
                        value: s.id,
                        label: `${s.title} (${s.id})`,
                      }))}
                    />
                  )}

                  {selectedBlock.action?.type === 'open_modal' && (
                    <Select
                      ariaLabel="Modal target component"
                      size="xs"
                      value={selectedBlock.action.componentId}
                      onChange={(val) =>
                        updateBlock(selectedBlock.id, {
                          action: { type: 'open_modal', componentId: val },
                        })
                      }
                      options={project.components.map((c) => ({
                        value: c.id,
                        label: `${c.title} (${c.id})`,
                      }))}
                    />
                  )}

                  {selectedBlock.action?.type === 'call_resource' && (
                    <Select
                      ariaLabel="Resource function to call"
                      size="xs"
                      mono
                      value={selectedBlock.action.resourceRef}
                      onChange={(val) =>
                        updateBlock(selectedBlock.id, {
                          action: { type: 'call_resource', resourceRef: val },
                        })
                      }
                      options={resourceFnOptions.map((opt) => ({
                        value: opt.id,
                        label: opt.id,
                      }))}
                    />
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t qs-border-subtle">
                  <MultiLinkPicker
                    label="Features"
                    popoverAlign="right"
                    placeholder="Add feature"
                    selectedIds={selectedBlock.featureIds}
                    options={featureOptions}
                    onChange={(ids) => updateBlock(selectedBlock.id, { featureIds: ids })}
                  />
                  <MultiLinkPicker
                    label="Requirements"
                    popoverAlign="right"
                    placeholder="Add requirement"
                    selectedIds={selectedBlock.reqIds}
                    options={reqOptions}
                    onChange={(ids) => updateBlock(selectedBlock.id, { reqIds: ids })}
                  />
                </div>

                <div className="space-y-1 pt-2 border-t qs-border-subtle">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">Notes</span>
                  <MentionTextarea
                    rows={2}
                    value={selectedBlock.notes ?? ''}
                    onChange={(val) =>
                      updateBlock(selectedBlock.id, { notes: val }, `blk-note:${selectedBlock.id}`)
                    }
                  />
                </div>
              </div>
            ) : (
              <div className="text-xs qs-muted rounded-lg border qs-border-subtle p-3">
                Select a block on the canvas (or choose a control tool and drag on the grid) to edit schema bindings, Feature links, and click-through actions.
              </div>
            )}

            <BacklinksPanel entityId={selectedCmp.id} />
          </aside>
        </>
      )}

      <EditorDrawer
        open={Boolean(selectedCmp && descDrawerOpen)}
        onClose={() => setDescDrawerOpen(false)}
        eyebrow={selectedCmp?.title ?? 'Component'}
        title="Component Description"
        badgeId={selectedCmp?.id}
      >
        {selectedCmp && (
          <div className="space-y-1.5">
            <label
              htmlFor="drawer-cmp-desc"
              className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
            >
              Description
            </label>
            <MentionTextarea
              id="drawer-cmp-desc"
              ariaLabel="Component description"
              rows={6}
              autoFocus
              value={selectedCmp.description}
              placeholder="Describe this component (supports @ID mentions)..."
              onChange={(val) =>
                updateProject(
                  (prev) => ({
                    ...prev,
                    components: prev.components.map((c) =>
                      c.id === selectedCmp.id ? { ...c, description: val } : c,
                    ),
                  }),
                  { coalesceKey: `cmp-desc:${selectedCmp.id}` },
                )
              }
            />
          </div>
        )}
      </EditorDrawer>

      <SafeDeleteModal
        entityId={pendingDeleteId}
        entityTitle={project.components.find((c) => c.id === pendingDeleteId)?.title}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={confirmDeleteCmp}
      />
      <AssetLightbox asset={lightboxAsset} onClose={() => setLightboxAsset(null)} />
    </div>
  );
};
