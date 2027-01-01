import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { RESOURCE_KINDS, type ResourceKind } from '../model/types';
import { createDefaultTypeRef, formatFunctionSignature, nextId, sanitizeFnName } from '../model/ids';
import { EntityBadge } from '../components/common/EntityBadge';
import { TypeRefEditor } from '../components/common/TypeRefEditor';
import { MentionTextarea } from '../components/common/MentionInput';
import { BacklinksPanel } from '../components/common/BacklinksPanel';
import { SafeDeleteModal } from '../components/common/SafeDeleteModal';
import { Select } from '../components/common/Select';

export const ResourcesView: React.FC = () => {
  const { project, updateProject, selectedIds, setSelectedId } = useProjectStore();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const selected = useMemo(
    () => project.resources.find((r) => r.id === selectedIds.resourceId) ?? project.resources[0] ?? null,
    [project.resources, selectedIds.resourceId],
  );

  const addResource = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'RES');
      setSelectedId('resourceId', id);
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
    if (selected?.id === pendingDeleteId) setSelectedId('resourceId', null);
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
                  onClick={() => setSelectedId('resourceId', r.id)}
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

            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider qs-muted">Description</span>
              <MentionTextarea
                rows={2}
                value={selected.description}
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

            <section className="qs-panel rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
                  Functions ({selected.functions.length})
                </h3>
                <button type="button" onClick={addFunction} className="qs-btn qs-btn-primary !py-1 !text-xs">
                  <Plus className="w-3.5 h-3.5" />
                  Add Function
                </button>
              </div>

              {selected.functions.length === 0 ? (
                <p className="text-xs qs-muted italic">No functions defined yet.</p>
              ) : (
                <div className="space-y-4">
                  {selected.functions.map((fn) => (
                    <div
                      key={fn.id}
                      className="rounded-lg border qs-border-subtle qs-surface-2/40 p-3 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                          <input
                            type="text"
                            aria-label="Function name"
                            value={fn.name}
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
                                            f.id === fn.id ? { ...f, name: nextName } : f,
                                          ),
                                        }
                                      : r,
                                  ),
                                }),
                                { coalesceKey: `fn-name:${fn.id}` },
                              );
                            }}
                            className="qs-input !w-44 font-mono !py-1 !text-xs"
                          />
                          <EntityBadge id={`${selected.id}.${fn.name}`} idOnly />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateProject((prev) => ({
                              ...prev,
                              resources: prev.resources.map((r) =>
                                r.id === selected.id
                                  ? { ...r, functions: r.functions.filter((f) => f.id !== fn.id) }
                                  : r,
                              ),
                            }))
                          }
                          className="qs-btn qs-btn-danger !p-1.5"
                          aria-label={`Delete function ${fn.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="font-mono text-[11px] px-2 py-1 rounded qs-bg border qs-border-subtle text-amber-700 dark:text-amber-300 overflow-x-auto">
                        {formatFunctionSignature(selected, fn)}
                      </div>

                      <MentionTextarea
                        rows={2}
                        value={fn.description}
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
                                        f.id === fn.id ? { ...f, description: val } : f,
                                      ),
                                    }
                                  : r,
                              ),
                            }),
                            { coalesceKey: `fn-desc:${fn.id}` },
                          )
                        }
                      />

                      {/* Inputs */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted">
                            Inputs ({fn.inputs.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => addInput(fn.id)}
                            className="qs-btn !py-0.5 !px-2 !text-[11px]"
                          >
                            <Plus className="w-3 h-3" />
                            Param
                          </button>
                        </div>
                        {fn.inputs.map((inp) => (
                          <div key={inp.id} className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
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
                                              f.id === fn.id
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
                                            f.id === fn.id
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
                                            f.id === fn.id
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
                        ))}
                      </div>

                      {/* Returns */}
                      <div className="space-y-1.5 pt-2 border-t qs-border-subtle">
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider qs-muted cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(fn.returns)}
                              onChange={(e) =>
                                updateProject((prev) => ({
                                  ...prev,
                                  resources: prev.resources.map((r) =>
                                    r.id === selected.id
                                      ? {
                                          ...r,
                                          functions: r.functions.map((f) =>
                                            f.id === fn.id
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
                          {!fn.returns && <span className="text-[11px] font-mono qs-muted">void</span>}
                        </div>
                        {fn.returns && (
                          <TypeRefEditor
                            value={fn.returns}
                            schemas={project.schemas}
                            onChange={(nextType) =>
                              updateProject((prev) => ({
                                ...prev,
                                resources: prev.resources.map((r) =>
                                  r.id === selected.id
                                    ? {
                                        ...r,
                                        functions: r.functions.map((f) =>
                                          f.id === fn.id ? { ...f, returns: nextType } : f,
                                        ),
                                      }
                                    : r,
                                ),
                              }))
                            }
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <BacklinksPanel entityId={selected.id} />
          </div>
        )}
      </div>

      <SafeDeleteModal
        entityId={pendingDeleteId}
        entityTitle={project.resources.find((r) => r.id === pendingDeleteId)?.title}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
