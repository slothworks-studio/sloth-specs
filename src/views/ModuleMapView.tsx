import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { PLATFORM_PRESETS, type ModuleDef } from '../model/types';
import { nextId } from '../model/ids';
import { InteractiveGraph } from '../components/common/InteractiveGraph';
import { EntityBadge } from '../components/common/EntityBadge';
import { MentionTextarea } from '../components/common/MentionInput';
import { MultiLinkPicker, type LinkOption } from '../components/common/MultiLinkPicker';
import { BacklinksPanel } from '../components/common/BacklinksPanel';
import { SafeDeleteModal } from '../components/common/SafeDeleteModal';
import { Select } from '../components/common/Select';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { ReadOnlyTextCard } from '../components/common/ReadOnlyTextCard';

export const ModuleMapView: React.FC = () => {
  const { project, updateProject } = useProjectStore();
  const [trayOpen, setTrayOpen] = useState(true);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);

  const editingModule = editingModuleId
    ? project.modules.find((m) => m.id === editingModuleId) ?? null
    : null;

  const featureOptions: LinkOption[] = useMemo(
    () => project.features.map((f) => ({ id: f.id, label: f.title })),
    [project.features],
  );
  const shellOptions: LinkOption[] = useMemo(
    () => project.shells.map((s) => ({ id: s.id, label: s.title })),
    [project.shells],
  );
  const cmpOptions: LinkOption[] = useMemo(
    () => project.components.map((c) => ({ id: c.id, label: c.title })),
    [project.components],
  );
  const resOptions: LinkOption[] = useMemo(
    () => project.resources.map((r) => ({ id: r.id, label: r.title })),
    [project.resources],
  );
  const schemaOptions: LinkOption[] = useMemo(
    () => project.schemas.map((s) => ({ id: s.id, label: s.title })),
    [project.schemas],
  );
  const roleOptions: LinkOption[] = useMemo(
    () => project.roles.map((r) => ({ id: r.id, label: r.title })),
    [project.roles],
  );

  // Unassigned tray: Features, Shells, Components, Resources not in any Module
  const unassigned = useMemo(() => {
    const fSet = new Set(project.modules.flatMap((m) => m.featureIds));
    const sSet = new Set(project.modules.flatMap((m) => m.shellIds));
    const cSet = new Set(project.modules.flatMap((m) => m.componentIds));
    const rSet = new Set(project.modules.flatMap((m) => m.resourceIds));
    return {
      features: project.features.filter((f) => !fSet.has(f.id)),
      shells: project.shells.filter((s) => !sSet.has(s.id)),
      components: project.components.filter((c) => !cSet.has(c.id)),
      resources: project.resources.filter((r) => !rSet.has(r.id)),
    };
  }, [project]);

  const unassignedCount =
    unassigned.features.length +
    unassigned.shells.length +
    unassigned.components.length +
    unassigned.resources.length;

  const addModule = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'MOD');
      const nextMod: ModuleDef = {
        id,
        title: 'New Module',
        platform: 'Web PWA',
        description: '',
        doesNotOwn: '',
        featureIds: [],
        shellIds: [],
        componentIds: [],
        resourceIds: [],
        schemaIds: [],
        roleIds: [],
        dependsOn: [],
      };
      return {
        ...prev,
        counters,
        modules: [...prev.modules, nextMod],
      };
    });
  };

  const updateModule = (modId: string, patch: Partial<ModuleDef>, coalesceKey?: string) => {
    updateProject(
      (prev) => ({
        ...prev,
        modules: prev.modules.map((m) => (m.id === modId ? { ...m, ...patch } : m)),
      }),
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const assignEntity = (
    modId: string,
    field: 'featureIds' | 'shellIds' | 'componentIds' | 'resourceIds',
    entityId: string,
  ) => {
    updateProject((prev) => ({
      ...prev,
      modules: prev.modules.map((m) =>
        m.id === modId && !m[field].includes(entityId)
          ? { ...m, [field]: [...m[field], entityId] }
          : m,
      ),
    }));
  };

  const confirmDelete = () => {
    if (!pendingDeleteId) return;
    updateProject((prev) => ({
      ...prev,
      modules: prev.modules.filter((m) => m.id !== pendingDeleteId),
    }));
    if (editingModuleId === pendingDeleteId) setEditingModuleId(null);
    setPendingDeleteId(null);
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Module Map</h2>
          <p className="text-xs qs-muted">
            Group features, shells, components, and resources into deployable units with explicit ownership boundaries and dependencies.
          </p>
        </div>
        <button type="button" onClick={addModule} className="qs-btn qs-btn-primary">
          <Plus className="w-4 h-4" />
          Add Module
        </button>
      </div>

      {/* Interactive Module Architecture Graph */}
      <div className="h-[440px] min-h-[380px]">
        <InteractiveGraph
          project={project}
          initialKinds={['module']}
          presetMode="module"
          title="Interactive Module Architecture Graph"
        />
      </div>

      {/* Collapsible Unassigned Tray */}
      <section className="qs-panel rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setTrayOpen((v) => !v)}
          className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold cursor-pointer hover:bg-slate-500/10"
        >
          <span className="flex items-center gap-2">
            {trayOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            Unassigned Tray ({unassignedCount})
          </span>
          <span className="qs-muted font-normal">
            {unassignedCount === 0
              ? 'All Features, Shells, Components, and Resources are packaged'
              : 'Click a target module to assign'}
          </span>
        </button>
        {trayOpen && unassignedCount > 0 && (
          <div className="p-4 border-t qs-border-subtle grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                ['featureIds', 'Features', unassigned.features],
                ['shellIds', 'Shells', unassigned.shells],
                ['componentIds', 'Components', unassigned.components],
                ['resourceIds', 'Resources', unassigned.resources],
              ] as const
            ).map(([field, label, list]) => (
              <div key={field} className="space-y-1.5 min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                  {label} ({list.length})
                </div>
                {list.length === 0 ? (
                  <div className="text-xs qs-muted italic">All assigned</div>
                ) : (
                  <div className="space-y-1.5">
                    {list.map((item) => (
                      <div
                        key={item.id}
                        className="rounded border qs-border-subtle qs-surface-2/50 p-2 space-y-1.5 min-w-0"
                      >
                        <div className="flex items-center justify-between gap-1.5 min-w-0">
                          <span className="text-xs font-medium truncate">{item.title}</span>
                          <EntityBadge id={item.id} idOnly className="shrink-0" />
                        </div>
                        {project.modules.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {project.modules.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                title={`Assign to ${m.title} (${m.id})`}
                                onClick={() => assignEntity(m.id, field, item.id)}
                                className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-[10px] text-rose-600 dark:text-rose-300 hover:bg-rose-500/25 cursor-pointer max-w-full truncate"
                              >
                                + {m.title}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Module Cards Board */}
      {project.modules.length === 0 ? (
        <div className="qs-panel rounded-xl p-10 text-center text-sm qs-muted">
          No deployable modules defined yet. Click <strong>Add Module</strong> to start mapping your architecture.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {project.modules.map((mod) => {
            const otherMods = project.modules.filter((m) => m.id !== mod.id);
            return (
              <article key={mod.id} className="qs-panel rounded-xl p-4 space-y-4 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <input
                      type="text"
                      aria-label="Module title"
                      value={mod.title}
                      onChange={(e) =>
                        updateModule(mod.id, { title: e.target.value }, `mod-title:${mod.id}`)
                      }
                      className="qs-input font-semibold flex-1 min-w-0"
                    />
                    <EntityBadge id={mod.id} idOnly size="sm" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteId(mod.id)}
                    className="qs-btn qs-btn-danger !p-1.5"
                    aria-label={`Delete ${mod.id}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Platform preset + custom */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                      Platform Preset
                    </span>
                    <Select
                      ariaLabel="Platform preset"
                      size="xs"
                      value={PLATFORM_PRESETS.includes(mod.platform) ? mod.platform : ''}
                      placeholder="Custom..."
                      onChange={(val) => {
                        if (val) updateModule(mod.id, { platform: val });
                      }}
                      options={[
                        { value: '', label: 'Custom...' },
                        ...PLATFORM_PRESETS.map((p) => ({ value: p, label: p })),
                      ]}
                      className="min-h-[34px]"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                      Platform Label
                    </span>
                    <input
                      type="text"
                      value={mod.platform}
                      onChange={(e) =>
                        updateModule(mod.id, { platform: e.target.value }, `mod-plat:${mod.id}`)
                      }
                      placeholder="e.g. Web PWA, Cloud API..."
                      className="qs-input !py-1.5 text-xs"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                      Description
                    </span>
                    <ReadOnlyTextCard
                      ariaLabel={`Edit ${mod.title} description`}
                      text={mod.description}
                      active={editingModuleId === mod.id}
                      placeholder="Click to describe this module..."
                      onClick={() => setEditingModuleId(mod.id)}
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                      Does NOT Own
                    </span>
                    <ReadOnlyTextCard
                      ariaLabel={`Edit ${mod.title} boundaries`}
                      text={mod.doesNotOwn ?? ''}
                      active={editingModuleId === mod.id}
                      placeholder="Click to define out-of-scope responsibilities..."
                      onClick={() => setEditingModuleId(mod.id)}
                    />
                  </div>
                </div>

                {/* Multi-entity assigners */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t qs-border-subtle">
                  <MultiLinkPicker
                    label="Features"
                    selectedIds={mod.featureIds}
                    options={featureOptions}
                    placeholder="Add feature"
                    onChange={(ids) => updateModule(mod.id, { featureIds: ids })}
                  />
                  <MultiLinkPicker
                    label="Shells"
                    selectedIds={mod.shellIds}
                    options={shellOptions}
                    placeholder="Add shell"
                    onChange={(ids) => updateModule(mod.id, { shellIds: ids })}
                  />
                  <MultiLinkPicker
                    label="Components"
                    selectedIds={mod.componentIds}
                    options={cmpOptions}
                    placeholder="Add component"
                    onChange={(ids) => updateModule(mod.id, { componentIds: ids })}
                  />
                  <MultiLinkPicker
                    label="Resources"
                    selectedIds={mod.resourceIds}
                    options={resOptions}
                    placeholder="Add resource"
                    onChange={(ids) => updateModule(mod.id, { resourceIds: ids })}
                  />
                  <MultiLinkPicker
                    label="Schemas"
                    selectedIds={mod.schemaIds}
                    options={schemaOptions}
                    placeholder="Add schema"
                    onChange={(ids) => updateModule(mod.id, { schemaIds: ids })}
                  />
                  <MultiLinkPicker
                    label="Roles"
                    selectedIds={mod.roleIds}
                    options={roleOptions}
                    placeholder="Add role"
                    onChange={(ids) => updateModule(mod.id, { roleIds: ids })}
                  />
                </div>

                {/* Dependencies */}
                <div className="pt-2 border-t qs-border-subtle space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                      Depends On ({mod.dependsOn.length})
                    </span>
                    <button
                      type="button"
                      disabled={otherMods.length === 0}
                      onClick={() =>
                        updateModule(mod.id, {
                          dependsOn: [
                            ...mod.dependsOn,
                            { moduleId: otherMods[0].id, via: 'HTTPS / JSON' },
                          ],
                        })
                      }
                      className="qs-btn !py-0.5 !px-2 !text-[11px]"
                    >
                      <Plus className="w-3 h-3" />
                      Dependency
                    </button>
                  </div>
                  {mod.dependsOn.map((dep, idx) => (
                    <div key={idx} className="flex flex-wrap items-center gap-2">
                      <Select
                        ariaLabel="Depends on module"
                        size="xs"
                        value={dep.moduleId}
                        onChange={(val) =>
                          updateModule(mod.id, {
                            dependsOn: mod.dependsOn.map((d, i) =>
                              i === idx ? { ...d, moduleId: val } : d,
                            ),
                          })
                        }
                        options={otherMods.map((m) => ({
                          value: m.id,
                          label: `${m.title} (${m.id})`,
                        }))}
                        className="!w-auto min-w-[160px]"
                      />
                      <input
                        type="text"
                        placeholder="via (e.g. HTTPS / JSON, BLE)"
                        value={dep.via ?? ''}
                        onChange={(e) =>
                          updateModule(
                            mod.id,
                            {
                              dependsOn: mod.dependsOn.map((d, i) =>
                                i === idx ? { ...d, via: e.target.value } : d,
                              ),
                            },
                            `mod-dep:${mod.id}:${idx}`,
                          )
                        }
                        className="qs-input !py-1 !text-xs flex-1 min-w-[140px]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateModule(mod.id, {
                            dependsOn: mod.dependsOn.filter((_, i) => i !== idx),
                          })
                        }
                        className="qs-btn qs-btn-danger !p-1"
                        aria-label="Remove dependency"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <BacklinksPanel entityId={mod.id} />
              </article>
            );
          })}
        </div>
      )}

      <EditorDrawer
        open={editingModule !== null}
        onClose={() => setEditingModuleId(null)}
        eyebrow="Module Boundaries"
        title={editingModule?.title || 'Module'}
        badgeId={editingModule?.id}
      >
        {editingModule && (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="drawer-mod-desc"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Description
              </label>
              <MentionTextarea
                id="drawer-mod-desc"
                ariaLabel="Module description"
                rows={6}
                autoFocus
                value={editingModule.description}
                placeholder="Describe what this module owns and runs (supports @ID mentions)..."
                onChange={(val) =>
                  updateModule(editingModule.id, { description: val }, `mod-desc:${editingModule.id}`)
                }
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="drawer-mod-not"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Does NOT Own
              </label>
              <MentionTextarea
                id="drawer-mod-not"
                ariaLabel="Module out-of-scope responsibilities"
                rows={6}
                value={editingModule.doesNotOwn ?? ''}
                placeholder="Explicit out-of-scope responsibilities (supports @ID mentions)..."
                onChange={(val) =>
                  updateModule(editingModule.id, { doesNotOwn: val }, `mod-not:${editingModule.id}`)
                }
              />
            </div>
          </>
        )}
      </EditorDrawer>

      <SafeDeleteModal
        entityId={pendingDeleteId}
        entityTitle={project.modules.find((m) => m.id === pendingDeleteId)?.title}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
