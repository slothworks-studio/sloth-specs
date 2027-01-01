import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Network, Plus, Table2, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { SCALAR_TYPES, type ScalarType, type TypeRef } from '../model/types';
import { createDefaultTypeRef, nextId } from '../model/ids';
import { EntityBadge } from '../components/common/EntityBadge';
import { CopyLinkButton } from '../components/common/CopyLinkButton';
import { MentionTextarea } from '../components/common/MentionInput';
import { BacklinksPanel } from '../components/common/BacklinksPanel';
import { SafeDeleteModal } from '../components/common/SafeDeleteModal';
import { InteractiveGraph } from '../components/common/InteractiveGraph';
import { Select } from '../components/common/Select';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { ReadOnlyTextCard } from '../components/common/ReadOnlyTextCard';
import { arrayMove, DragHandle, usePointerReorder } from '../components/common/usePointerReorder';

export const SchemasView: React.FC = () => {
  const { project, updateProject, selectedIds, setSelectedId, setActiveNav, jumpToEntity } =
    useProjectStore();
  const [viewMode, setViewMode] = useState<'table' | 'graph'>('table');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [descDrawerOpen, setDescDrawerOpen] = useState(false);
  const prevSchemaIdRef = React.useRef<string | null>(selectedIds.schemaId);

  React.useEffect(() => {
    if (selectedIds.schemaId && selectedIds.schemaId !== prevSchemaIdRef.current) {
      setViewMode('table');
    }
    prevSchemaIdRef.current = selectedIds.schemaId;
  }, [selectedIds.schemaId]);

  const selected = useMemo(
    () => project.schemas.find((s) => s.id === selectedIds.schemaId) ?? project.schemas[0] ?? null,
    [project.schemas, selectedIds.schemaId],
  );

  const addSchema = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'SCH');
      setSelectedId('schemaId', id);
      setViewMode('table');
      return {
        ...prev,
        counters,
        schemas: [
          ...prev.schemas,
          { id, title: 'NewSchema', description: '', props: [] },
        ],
      };
    });
  };

  const addProp = () => {
    if (!selected) return;
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'PROP');
      return {
        ...prev,
        counters,
        schemas: prev.schemas.map((s) =>
          s.id === selected.id
            ? {
                ...s,
                props: [
                  ...s.props,
                  { id, name: 'field', type: createDefaultTypeRef() },
                ],
              }
            : s,
        ),
      };
    });
  };

  const updateProp = (
    propId: string,
    patch: { name?: string; type?: TypeRef; notes?: string },
    coalesceKey?: string,
  ) => {
    if (!selected) return;
    updateProject(
      (prev) => ({
        ...prev,
        schemas: prev.schemas.map((s) =>
          s.id === selected.id
            ? {
                ...s,
                props: s.props.map((p) => (p.id === propId ? { ...p, ...patch } : p)),
              }
            : s,
        ),
      }),
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const propReorder = usePointerReorder(
    (selected?.props ?? []).map((p) => p.id),
    (from, to) => {
      if (!selected) return;
      updateProject((prev) => ({
        ...prev,
        schemas: prev.schemas.map((s) =>
          s.id === selected.id ? { ...s, props: arrayMove(s.props, from, to) } : s,
        ),
      }));
    },
  );

  const confirmDelete = () => {
    if (!pendingDeleteId) return;
    updateProject((prev) => ({
      ...prev,
      schemas: prev.schemas.filter((s) => s.id !== pendingDeleteId),
    }));
    if (selected?.id === pendingDeleteId) {
      setSelectedId('schemaId', null);
      setDescDrawerOpen(false);
    }
    setPendingDeleteId(null);
  };

  const encodeTypeValue = (t: TypeRef): string => {
    if (t.kind === 'ref') return `ref:${t.refSchemaId ?? ''}`;
    return `scalar:${t.scalarType ?? 'string'}`;
  };

  const decodeTypeValue = (encoded: string, current: TypeRef): TypeRef => {
    if (encoded.startsWith('ref:')) {
      return {
        kind: 'ref',
        refSchemaId: encoded.slice(4),
        isList: current.isList,
        optional: current.optional,
      };
    }
    const scalar = encoded.slice(7) as ScalarType;
    return {
      kind: 'scalar',
      scalarType: scalar,
      enumValues: scalar === 'enum' ? current.enumValues ?? [] : undefined,
      isList: current.isList,
      optional: current.optional,
    };
  };

  return (
    <div className="h-full flex flex-col md:flex-row min-h-0">
      {/* Master list */}
      <div className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r qs-border-subtle qs-panel flex flex-col max-h-56 md:max-h-none">
        <div className="p-3 border-b qs-border-subtle flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Schemas ({project.schemas.length})</h2>
          <button type="button" onClick={addSchema} className="qs-btn qs-btn-primary !py-1 !px-2 !text-xs">
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {project.schemas.length === 0 ? (
            <div className="text-xs qs-muted p-3 text-center">No schemas yet. Click Add to define one.</div>
          ) : (
            project.schemas.map((s) => {
              const active = selected?.id === s.id && viewMode === 'table';
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedId('schemaId', s.id);
                    setViewMode('table');
                  }}
                  className={`w-full text-left rounded-lg px-2.5 py-2 border transition-colors cursor-pointer min-w-0 ${
                    active
                      ? 'bg-cyan-500/15 border-cyan-500/40'
                      : 'border-transparent hover:bg-slate-500/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-xs font-semibold truncate">{s.title}</span>
                    <span className="text-[10px] qs-muted shrink-0">
                      {s.props.length} field{s.props.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="text-[10px] font-mono qs-muted mt-0.5">{s.id}</div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right workspace: Table / Schema Graph switcher */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="shrink-0 px-4 py-2 border-b qs-border-subtle qs-panel flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border qs-border overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-cyan-600 text-white font-semibold'
                  : 'qs-surface-2 qs-muted hover:opacity-90'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('graph')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 cursor-pointer ${
                viewMode === 'graph'
                  ? 'bg-cyan-600 text-white font-semibold'
                  : 'qs-surface-2 qs-muted hover:opacity-90'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              Schema Graph
            </button>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('graph')}
            className="qs-btn !py-1 !px-2.5 !text-xs"
          >
            Full System Graph
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {viewMode === 'graph' ? (
          <div className="flex-1 min-h-0 p-3 sm:p-4">
            <InteractiveGraph
              project={project}
              initialKinds={['schema']}
              title="Schema Reference Graph"
              onEditNode={(nodeId) => {
                if (nodeId.startsWith('SCH-')) {
                  setSelectedId('schemaId', nodeId);
                  setViewMode('table');
                } else {
                  jumpToEntity(nodeId);
                }
              }}
              onOpenFullGraph={() => setActiveNav('graph')}
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 min-w-0">
            {!selected ? (
              <div className="py-16 text-center text-sm qs-muted">
                Select or create a Schema to edit its fields.
              </div>
            ) : (
              <div className="max-w-5xl space-y-5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                    <input
                      type="text"
                      aria-label="Schema title"
                      value={selected.title}
                      onChange={(e) =>
                        updateProject(
                          (prev) => ({
                            ...prev,
                            schemas: prev.schemas.map((s) =>
                              s.id === selected.id ? { ...s, title: e.target.value } : s,
                            ),
                          }),
                          { coalesceKey: `sch-title:${selected.id}` },
                        )
                      }
                      className="qs-input text-base font-semibold max-w-sm"
                    />
                    <EntityBadge id={selected.id} idOnly size="sm" />
                    <CopyLinkButton entityId={selected.id} />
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

                <div className="space-y-1.5 min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                    Description
                  </span>
                  <ReadOnlyTextCard
                    ariaLabel="Edit schema description"
                    text={selected.description}
                    active={descDrawerOpen}
                    placeholder="Click to add a short description (supports @ID mentions)..."
                    onClick={() => setDescDrawerOpen(true)}
                  />
                </div>

                {/* Compact editable fields table */}
                <section className="qs-panel rounded-xl overflow-hidden min-w-0">
                  <div className="px-4 py-2.5 border-b qs-border-subtle flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
                        Fields ({selected.props.length})
                      </h3>
                      <p className="text-[11px] qs-muted">
                        Type-only fields. Select another schema in Type to link via ref(SCH-XX).
                      </p>
                    </div>
                    <button type="button" onClick={addProp} className="qs-btn qs-btn-primary !py-1 !text-xs">
                      <Plus className="w-3.5 h-3.5" />
                      Add Field
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs min-w-[680px]">
                      <thead>
                        <tr className="border-b qs-border-subtle qs-surface-2/60 text-[11px] uppercase tracking-wider qs-muted">
                          <th className="py-2 pl-3 pr-1 w-9" aria-label="Reorder" />
                          <th className="py-2 px-2 w-44">Field</th>
                          <th className="py-2 px-2 w-64">Type</th>
                          <th className="py-2 px-2 w-14 text-center">List</th>
                          <th className="py-2 px-2 w-14 text-center">Opt</th>
                          <th className="py-2 px-2">Notes</th>
                          <th className="py-2 pl-2 pr-3 w-12 text-right">Del</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-500/15">
                        {selected.props.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-6 text-center qs-muted italic">
                              No fields yet. Click Add Field below.
                            </td>
                          </tr>
                        ) : (
                          selected.props.map((prop, idx) => {
                            const dragItem = propReorder.getItemProps(prop.id, idx);
                            return (
                            <tr
                              key={prop.id}
                              ref={dragItem.ref}
                              style={dragItem.style}
                              data-dragging={dragItem['data-dragging']}
                              data-schema-prop-row={prop.id}
                              className={`align-middle hover:bg-slate-500/5 ${dragItem.className}`}
                            >
                              <td className="py-2 pl-3 pr-1">
                                <DragHandle {...propReorder.getHandleProps(prop.id, idx)} />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="text"
                                  aria-label="Field name"
                                  value={prop.name}
                                  onChange={(e) =>
                                    updateProp(prop.id, { name: e.target.value }, `prop-name:${prop.id}`)
                                  }
                                  placeholder="fieldName"
                                  className="qs-input !py-1 !px-2 !text-xs font-mono"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <Select
                                    ariaLabel="Field type"
                                    size="xs"
                                    value={encodeTypeValue(prop.type)}
                                    onChange={(val) =>
                                      updateProp(prop.id, {
                                        type: decodeTypeValue(val, prop.type),
                                      })
                                    }
                                    groups={[
                                      {
                                        label: 'Scalar Types',
                                        options: SCALAR_TYPES.map((t) => ({
                                          value: `scalar:${t}`,
                                          label: t,
                                        })),
                                      },
                                      ...(project.schemas.length > 0
                                        ? [
                                            {
                                              label: 'Schema References',
                                              options: project.schemas.map((s) => ({
                                                value: `ref:${s.id}`,
                                                label: `${s.title} (${s.id})`,
                                              })),
                                            },
                                          ]
                                        : []),
                                    ]}
                                    className="flex-1 min-w-[120px]"
                                  />
                                  {prop.type.kind === 'scalar' && prop.type.scalarType === 'enum' && (
                                    <input
                                      type="text"
                                      aria-label="Enum values"
                                      placeholder="a, b, c"
                                      value={(prop.type.enumValues ?? []).join(', ')}
                                      onChange={(e) =>
                                        updateProp(
                                          prop.id,
                                          {
                                            type: {
                                              ...prop.type,
                                              enumValues: e.target.value
                                                .split(',')
                                                .map((v) => v.trim())
                                                .filter(Boolean),
                                            },
                                          },
                                          `prop-enum:${prop.id}`,
                                        )
                                      }
                                      className="qs-input !py-1 !px-2 !text-xs font-mono !w-28 shrink-0"
                                    />
                                  )}
                                  {prop.type.kind === 'ref' && prop.type.refSchemaId && (
                                    <button
                                      type="button"
                                      title={`Jump to ${prop.type.refSchemaId}`}
                                      aria-label={`Jump to ${prop.type.refSchemaId}`}
                                      onClick={() => jumpToEntity(prop.type.refSchemaId!)}
                                      className="qs-btn !p-1 shrink-0 text-cyan-500"
                                    >
                                      <ArrowUpRight className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  aria-label="Toggle list"
                                  title="List / array ([])"
                                  onClick={() =>
                                    updateProp(prop.id, {
                                      type: { ...prop.type, isList: !prop.type.isList },
                                    })
                                  }
                                  className={`px-2 py-1 rounded border text-[11px] font-mono font-semibold cursor-pointer min-h-[30px] ${
                                    prop.type.isList
                                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                                      : 'qs-border qs-muted hover:opacity-90'
                                  }`}
                                >
                                  []
                                </button>
                              </td>
                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  aria-label="Toggle optional"
                                  title="Optional (?)"
                                  onClick={() =>
                                    updateProp(prop.id, {
                                      type: { ...prop.type, optional: !prop.type.optional },
                                    })
                                  }
                                  className={`px-2 py-1 rounded border text-[11px] font-mono font-semibold cursor-pointer min-h-[30px] ${
                                    prop.type.optional
                                      ? 'bg-amber-600/20 border-amber-500 text-amber-700 dark:text-amber-300'
                                      : 'qs-border qs-muted hover:opacity-90'
                                  }`}
                                >
                                  ?
                                </button>
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="text"
                                  aria-label="Field notes"
                                  placeholder="Optional note..."
                                  value={prop.notes ?? ''}
                                  onChange={(e) =>
                                    updateProp(prop.id, { notes: e.target.value }, `prop-notes:${prop.id}`)
                                  }
                                  className="qs-input !py-1 !px-2 !text-xs"
                                />
                              </td>
                              <td className="py-2 pl-2 pr-3">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateProject((prev) => ({
                                        ...prev,
                                        schemas: prev.schemas.map((s) =>
                                          s.id === selected.id
                                            ? { ...s, props: s.props.filter((p) => p.id !== prop.id) }
                                            : s,
                                        ),
                                      }))
                                    }
                                    className="qs-btn qs-btn-danger !p-1"
                                    aria-label="Delete field"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="px-4 py-2 border-t qs-border-subtle qs-surface-2/30">
                    <button
                      type="button"
                      onClick={addProp}
                      className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Field
                    </button>
                  </div>
                </section>

                <BacklinksPanel entityId={selected.id} />
              </div>
            )}
          </div>
        )}
      </div>

      <EditorDrawer
        open={Boolean(selected && descDrawerOpen)}
        onClose={() => setDescDrawerOpen(false)}
        eyebrow={selected?.title ?? 'Schema'}
        title="Schema Description"
        badgeId={selected?.id}
      >
        {selected && (
          <div className="space-y-1.5">
            <label
              htmlFor="drawer-schema-desc"
              className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
            >
              Description
            </label>
            <MentionTextarea
              id="drawer-schema-desc"
              ariaLabel="Schema description"
              rows={6}
              autoFocus
              value={selected.description}
              placeholder="Short description (supports @ID mentions)..."
              onChange={(val) =>
                updateProject(
                  (prev) => ({
                    ...prev,
                    schemas: prev.schemas.map((s) =>
                      s.id === selected.id ? { ...s, description: val } : s,
                    ),
                  }),
                  { coalesceKey: `sch-desc:${selected.id}` },
                )
              }
            />
          </div>
        )}
      </EditorDrawer>

      <SafeDeleteModal
        entityId={pendingDeleteId}
        entityTitle={project.schemas.find((s) => s.id === pendingDeleteId)?.title}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
