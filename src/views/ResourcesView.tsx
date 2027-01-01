import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { RESOURCE_KINDS, type ResourceKind } from '../model/types';
import { createDefaultTypeRef, formatFunctionSignature, nextId, sanitizeFnName } from '../model/ids';
import { EntityBadge } from '../components/common/EntityBadge';
import { CopyLinkButton } from '../components/common/CopyLinkButton';
import { TypeRefEditor } from '../components/common/TypeRefEditor';
import { MentionTextarea } from '../components/common/MentionInput';
import { MarkdownText } from '../components/common/MarkdownText';
import { BacklinksPanel } from '../components/common/BacklinksPanel';
import { SafeDeleteModal } from '../components/common/SafeDeleteModal';
import { Select } from '../components/common/Select';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { ReadOnlyTextCard } from '../components/common/ReadOnlyTextCard';
import { arrayMove, DragHandle, usePointerReorder } from '../components/common/usePointerReorder';

type ResourceDrawerTarget =
  | { kind: 'desc' }
  | { kind: 'fn'; id: string }
  | null;

export const ResourcesView: React.FC = () => {
  const { project, updateProject, selectedIds, setSelectedId } = useProjectStore();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<ResourceDrawerTarget>(null);

  const selected = useMemo(
    () => project.resources.find((r) => r.id === selectedIds.resourceId) ?? project.resources[0] ?? null,
    [project.resources, selectedIds.resourceId],
  );

  const activeFn =
    selected && drawerTarget?.kind === 'fn'
      ? selected.functions.find((f) => f.id === drawerTarget.id) ?? null
      : null;

  const fnReorder = usePointerReorder(
    (selected?.functions ?? []).map((f) => f.id),
    (from, to) => {
      if (!selected) return;
      updateProject((prev) => ({
        ...prev,
        resources: prev.resources.map((r) =>
          r.id === selected.id ? { ...r, functions: arrayMove(r.functions, from, to) } : r,
        ),
      }));
    },
  );

  const addResource = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'RES');
      setSelectedId('resourceId', id);
      setDrawerTarget(null);
      return {
        ...prev,
        counters,
        resources: [
          ...prev.resources,
          { id, title: 'New Resource', kind: 'External API', description: '', functions: [] },
        ],
      };
    });
  };

  const addFunction = () => {
    if (!selected) return;
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'FN');
      const idx = selected.functions.length + 1;
      setDrawerTarget({ kind: 'fn', id });
      return {
        ...prev,
        counters,
        resources: prev.resources.map((r) =>
          r.id === selected.id
            ? {
                ...r,
                functions: [
                  ...r.functions,
                  {
                    id,
                    name: `operation${idx}`,
                    description: '',
                    inputs: [],
                    returns: createDefaultTypeRef({ scalarType: 'string' }),
                  },
                ],
              }
            : r,
        ),
      };
    });
  };

  const deleteFunction = (fnId: string) => {
    if (!selected) return;
    updateProject((prev) => ({
      ...prev,
      resources: prev.resources.map((r) =>
        r.id === selected.id
          ? { ...r, functions: r.functions.filter((f) => f.id !== fnId) }
          : r,
      ),
    }));
    if (drawerTarget?.kind === 'fn' && drawerTarget.id === fnId) {
      setDrawerTarget(null);
    }
  };

  const addInput = (fnId: string) => {
    if (!selected) return;
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'PARAM');
      return {
        ...prev,
        counters,
        resources: prev.resources.map((r) =>
          r.id === selected.id
            ? {
                ...r,
                functions: r.functions.map((fn) =>
                  fn.id === fnId
                    ? {
                        ...fn,
                        inputs: [
                          ...fn.inputs,
                          { id, name: `arg${fn.inputs.length + 1}`, type: createDefaultTypeRef() },
                        ],
                      }
                    : fn,
                ),
              }
            : r,
        ),
      };
    });
  };

  const confirmDelete = () => {
    if (!pendingDeleteId) return;
    updateProject((prev) => ({
      ...prev,
      resources: prev.resources.filter((r) => r.id !== pendingDeleteId),
    }));
    if (selected?.id === pendingDeleteId) {
      setSelectedId('resourceId', null);
      setDrawerTarget(null);
    }
    setPendingDeleteId(null);
  };

  return (
    <div className="h-full flex flex-col md:flex-row min-h-0">
      <div className="w-full md:w-72 shrink-0 border-b md:border-b-0 md:border-r qs-border-subtle qs-panel flex flex-col max-h-64 md:max-h-none">
        <div className="p-3 border-b qs-border-subtle flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Resources ({project.resources.length})</h2>
          <button type="button" onClick={addResource} className="qs-btn qs-btn-primary !py-1 !px-2 !text-xs">
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {project.resources.length === 0 ? (
            <div className="text-xs qs-muted p-3 text-center">No resources defined yet.</div>
          ) : (
            project.resources.map((r) => {
              const active = selected?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedId('resourceId', r.id);
                    setDrawerTarget(null);
                  }}
                  className={`w-full text-left rounded-lg px-2.5 py-2 border transition-colors cursor-pointer ${
                    active ? 'bg-amber-500/15 border-amber-500/40' : 'border-transparent hover:bg-slate-500/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-xs font-semibold truncate">{r.title}</span>
                    <span className="text-[10px] qs-muted shrink-0">
                      {r.functions.length} fn
                    </span>
                  </div>
                  <div className="text-[10px] qs-muted mt-0.5 truncate">
                    <span className="font-mono">{r.id}</span> · {r.kind}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 min-w-0">
        {!selected ? (
          <div className="py-16 text-center text-sm qs-muted">
            Select or create a Resource (API, sensor, local service, DB, or hardware interface).
          </div>
        ) : (
          <div className="max-w-4xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                <input
                  type="text"
                  aria-label="Resource title"
                  value={selected.title}
                  onChange={(e) =>
                    updateProject(
                      (prev) => ({
                        ...prev,
                        resources: prev.resources.map((r) =>
                          r.id === selected.id ? { ...r, title: e.target.value } : r,
                        ),
                      }),
                      { coalesceKey: `res-title:${selected.id}` },
                    )
                  }
                  className="qs-input text-base font-semibold max-w-xs"
                />
                <EntityBadge id={selected.id} idOnly size="sm" />
                <CopyLinkButton entityId={selected.id} />
                <Select
                  ariaLabel="Resource kind"
                  size="xs"
                  value={selected.kind}
                  onChange={(val) =>
                    updateProject((prev) => ({
                      ...prev,
                      resources: prev.resources.map((r) =>
                        r.id === selected.id ? { ...r, kind: val as ResourceKind } : r,
                      ),
                    }))
                  }
                  options={RESOURCE_KINDS.map((k) => ({ value: k, label: k }))}
                  className="!w-auto min-w-[155px] min-h-[36px]"
                />
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteId(selected.id)}
                className="qs-btn qs-btn-danger"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider qs-muted block">Description</span>
              <ReadOnlyTextCard
                ariaLabel="Edit resource description"
                text={selected.description}
                active={drawerTarget?.kind === 'desc'}
                placeholder="Click to describe this resource (supports @ID mentions)..."
                onClick={() => setDrawerTarget({ kind: 'desc' })}
              />
            </div>

            <section className="qs-panel rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
                    Functions ({selected.functions.length})
                  </h3>
                  <p className="text-[11px] qs-muted">
                    Click any function to edit its signature, description, inputs, and return type. Drag handles to reorder.
                  </p>
                </div>
                <button type="button" onClick={addFunction} className="qs-btn qs-btn-primary !py-1 !text-xs">
                  <Plus className="w-3.5 h-3.5" />
                  Add Function
                </button>
              </div>

              {selected.functions.length === 0 ? (
                <p className="text-xs qs-muted italic">No functions defined yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {selected.functions.map((fn, idx) => {
                    const dragItem = fnReorder.getItemProps(fn.id, idx);
                    const isActive = drawerTarget?.kind === 'fn' && drawerTarget.id === fn.id;
                    return (
                      <div
                        key={fn.id}
                        ref={dragItem.ref}
                        style={dragItem.style}
                        data-dragging={dragItem['data-dragging']}
                        data-fn-card={fn.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setDrawerTarget({ kind: 'fn', id: fn.id })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDrawerTarget({ kind: 'fn', id: fn.id });
                          }
                        }}
                        className={`group rounded-lg border p-3 transition-colors cursor-pointer min-w-0 ${
                          isActive
                            ? 'border-amber-400 bg-amber-500/10 ring-1 ring-amber-400/50'
                            : 'qs-border-subtle qs-surface-2/40 hover:border-amber-500/50 hover:bg-amber-500/5'
                        } ${dragItem.className}`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <DragHandle {...fnReorder.getHandleProps(fn.id, idx)} className="mt-0.5" />
                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="font-mono text-xs font-semibold truncate">{fn.name}</span>
                              <EntityBadge id={`${selected.id}.${fn.name}`} idOnly />
                              <span className="text-[10px] qs-muted ml-auto">
                                {fn.inputs.length} input{fn.inputs.length === 1 ? '' : 's'} · returns {fn.returns ? 'typed' : 'void'}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] px-2 py-1 rounded qs-bg border qs-border-subtle text-amber-700 dark:text-amber-300 overflow-x-auto">
                              {formatFunctionSignature(selected, fn)}
                            </div>
                            <div className="text-xs leading-relaxed min-w-0">
                              {fn.description.trim() ? (
                                <MarkdownText text={fn.description} />
                              ) : (
                                <span className="italic qs-muted">No description yet — click to edit</span>
                              )}
                            </div>
                          </div>
                          <Pencil
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 mt-1 shrink-0 qs-muted transition-opacity ${
                              isActive ? 'opacity-100 text-amber-400' : 'opacity-40 group-hover:opacity-100 group-hover:text-amber-400'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <BacklinksPanel entityId={selected.id} />
          </div>
        )}
      </div>

      {/* Resource Description Drawer */}
      <EditorDrawer
        open={Boolean(selected && drawerTarget?.kind === 'desc')}
        onClose={() => setDrawerTarget(null)}
        eyebrow={selected?.title ?? 'Resource'}
        title="Resource Description"
        badgeId={selected?.id}
      >
        {selected && (
          <div className="space-y-1.5">
            <label
              htmlFor="drawer-resource-desc"
              className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
            >
              Description
            </label>
            <MentionTextarea
              id="drawer-resource-desc"
              ariaLabel="Resource description"
              rows={7}
              autoFocus
              value={selected.description}
              placeholder="Describe what this resource provides (supports @ID mentions)..."
              onChange={(val) =>
                updateProject(
                  (prev) => ({
                    ...prev,
                    resources: prev.resources.map((r) =>
                      r.id === selected.id ? { ...r, description: val } : r,
                    ),
                  }),
                  { coalesceKey: `res-desc:${selected.id}` },
                )
              }
            />
          </div>
        )}
      </EditorDrawer>

      {/* Resource Function Drawer */}
      <EditorDrawer
        open={Boolean(selected && activeFn)}
        onClose={() => setDrawerTarget(null)}
        eyebrow={selected?.title ?? 'Resource'}
        title={activeFn ? `${activeFn.name}()` : 'Function'}
        badgeId={selected && activeFn ? `${selected.id}.${activeFn.name}` : undefined}
        onDelete={activeFn ? () => deleteFunction(activeFn.id) : undefined}
        deleteLabel={activeFn ? `Delete function ${activeFn.name}` : 'Delete function'}
        onAddAnother={addFunction}
        addAnotherLabel="Add Function"
      >
        {selected && activeFn && (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="drawer-fn-name"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Function Name
              </label>
              <input
                id="drawer-fn-name"
                type="text"
                aria-label="Function name"
                autoFocus
                value={activeFn.name}
                onChange={(e) => {
                  const nextName = sanitizeFnName(e.target.value);
                  updateProject(
                    (prev) => ({
                      ...prev,
                      resources: prev.resources.map((r) =>
                        r.id === selected.id
                          ? {
                              ...r,
                              functions: r.functions.map((f) =>
                                f.id === activeFn.id ? { ...f, name: nextName } : f,
                              ),
                            }
                          : r,
                      ),
                    }),
                    { coalesceKey: `fn-name:${activeFn.id}` },
                  );
                }}
                className="qs-input font-mono text-sm"
              />
            </div>

            <div className="font-mono text-[11px] px-2.5 py-1.5 rounded qs-bg border qs-border-subtle text-amber-700 dark:text-amber-300 overflow-x-auto">
              {formatFunctionSignature(selected, activeFn)}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-fn-desc"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Description
              </label>
              <MentionTextarea
                id="drawer-fn-desc"
                ariaLabel="Function description"
                rows={5}
                value={activeFn.description}
                placeholder="What does this function do?"
                onChange={(val) =>
                  updateProject(
                    (prev) => ({
                      ...prev,
                      resources: prev.resources.map((r) =>
                        r.id === selected.id
                          ? {
                              ...r,
                              functions: r.functions.map((f) =>
                                f.id === activeFn.id ? { ...f, description: val } : f,
                              ),
                            }
                          : r,
                      ),
                    }),
                    { coalesceKey: `fn-desc:${activeFn.id}` },
                  )
                }
              />
            </div>

            {/* Inputs */}
            <div className="space-y-2.5 pt-2 border-t qs-border-subtle">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                  Inputs ({activeFn.inputs.length})
                </span>
                <button
                  type="button"
                  onClick={() => addInput(activeFn.id)}
                  className="qs-btn !py-0.5 !px-2 !text-[11px]"
                >
                  <Plus className="w-3 h-3" />
                  Param
                </button>
              </div>
              {activeFn.inputs.length === 0 ? (
                <p className="text-xs qs-muted italic">No input parameters.</p>
              ) : (
                activeFn.inputs.map((inp) => (
                  <div key={inp.id} className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label="Parameter name"
                      value={inp.name}
                      onChange={(e) =>
                        updateProject(
                          (prev) => ({
                            ...prev,
                            resources: prev.resources.map((r) =>
                              r.id === selected.id
                                ? {
                                    ...r,
                                    functions: r.functions.map((f) =>
                                      f.id === activeFn.id
                                        ? {
                                            ...f,
                                            inputs: f.inputs.map((p) =>
                                              p.id === inp.id
                                                ? { ...p, name: e.target.value }
                                                : p,
                                            ),
                                          }
                                        : f,
                                    ),
                                  }
                                : r,
                            ),
                          }),
                          { coalesceKey: `param:${inp.id}` },
                        )
                      }
                      className="qs-input !w-36 !py-1 !text-xs font-mono"
                    />
                    <TypeRefEditor
                      compact
                      value={inp.type}
                      schemas={project.schemas}
                      onChange={(nextType) =>
                        updateProject((prev) => ({
                          ...prev,
                          resources: prev.resources.map((r) =>
                            r.id === selected.id
                              ? {
                                  ...r,
                                  functions: r.functions.map((f) =>
                                    f.id === activeFn.id
                                      ? {
                                          ...f,
                                          inputs: f.inputs.map((p) =>
                                            p.id === inp.id ? { ...p, type: nextType } : p,
                                          ),
                                        }
                                      : f,
                                  ),
                                }
                              : r,
                          ),
                        }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateProject((prev) => ({
                          ...prev,
                          resources: prev.resources.map((r) =>
                            r.id === selected.id
                              ? {
                                  ...r,
                                  functions: r.functions.map((f) =>
                                    f.id === activeFn.id
                                      ? { ...f, inputs: f.inputs.filter((p) => p.id !== inp.id) }
                                      : f,
                                  ),
                                }
                              : r,
                          ),
                        }))
                      }
                      className="qs-btn qs-btn-danger !p-1"
                      aria-label="Remove param"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Returns */}
            <div className="space-y-2 pt-2 border-t qs-border-subtle">
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider qs-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(activeFn.returns)}
                    onChange={(e) =>
                      updateProject((prev) => ({
                        ...prev,
                        resources: prev.resources.map((r) =>
                          r.id === selected.id
                            ? {
                                ...r,
                                functions: r.functions.map((f) =>
                                  f.id === activeFn.id
                                    ? {
                                        ...f,
                                        returns: e.target.checked
                                          ? createDefaultTypeRef()
                                          : undefined,
                                      }
                                    : f,
                                ),
                              }
                            : r,
                        ),
                      }))
                    }
                  />
                  Returns
                </label>
                {!activeFn.returns && <span className="text-[11px] font-mono qs-muted">void</span>}
              </div>
              {activeFn.returns && (
                <TypeRefEditor
                  value={activeFn.returns}
                  schemas={project.schemas}
                  onChange={(nextType) =>
                    updateProject((prev) => ({
                      ...prev,
                      resources: prev.resources.map((r) =>
                        r.id === selected.id
                          ? {
                              ...r,
                              functions: r.functions.map((f) =>
                                f.id === activeFn.id ? { ...f, returns: nextType } : f,
                              ),
                            }
                          : r,
                      ),
                    }))
                  }
                />
              )}
            </div>
          </>
        )}
      </EditorDrawer>

      <SafeDeleteModal
        entityId={pendingDeleteId}
        entityTitle={project.resources.find((r) => r.id === pendingDeleteId)?.title}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
