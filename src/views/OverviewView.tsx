import React, { useState } from 'react';
import { Network, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { nextId, slugify } from '../model/ids';
import {
  CROSS_CUTTING_CATEGORIES,
  STACK_CATEGORIES,
  type CrossCuttingCategory,
  type StackCategory,
} from '../model/types';
import { MentionTextarea } from '../components/common/MentionInput';
import { MarkdownText } from '../components/common/MarkdownText';
import { EntityBadge } from '../components/common/EntityBadge';
import { CopyLinkButton } from '../components/common/CopyLinkButton';
import { Select } from '../components/common/Select';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { ReadOnlyTextCard } from '../components/common/ReadOnlyTextCard';
import { arrayMove, DragHandle, usePointerReorder } from '../components/common/usePointerReorder';

type OverviewDrawerTarget =
  | { kind: 'summary' }
  | { kind: 'constraint'; index: number }
  | { kind: 'ccc'; id: string }
  | { kind: 'adr'; id: string }
  | null;

export const OverviewView: React.FC = () => {
  const { project, updateProject, traceIndex, loadSampleProject, setActiveNav } = useProjectStore();
  const [newConstraint, setNewConstraint] = useState('');
  const [newStackCategory, setNewStackCategory] = useState<StackCategory>('Frontend');
  const [newStackName, setNewStackName] = useState('');
  const [drawerTarget, setDrawerTarget] = useState<OverviewDrawerTarget>(null);

  const { overview } = project;
  const stackItems = overview.stackItems ?? [];
  const crossCuttingItems = overview.crossCuttingItems ?? [];
  const errorCount = traceIndex.audit.filter((a) => a.severity === 'error').length;
  const warningCount = traceIndex.audit.filter((a) => a.severity === 'warning').length;

  const isEmpty =
    project.schemas.length === 0 &&
    project.resources.length === 0 &&
    project.features.length === 0 &&
    !overview.summary.trim();

  const stackReorder = usePointerReorder(
    stackItems.map((i) => i.id),
    (from, to) =>
      updateProject((prev) => ({
        ...prev,
        overview: {
          ...prev.overview,
          stackItems: arrayMove(prev.overview.stackItems ?? [], from, to),
        },
      })),
  );

  const constraintIds = overview.nonNegotiables.map((_, i) => `nn-${i}`);
  const constraintReorder = usePointerReorder(constraintIds, (from, to) => {
    updateProject((prev) => ({
      ...prev,
      overview: {
        ...prev.overview,
        nonNegotiables: arrayMove(prev.overview.nonNegotiables, from, to),
      },
    }));
    if (drawerTarget?.kind === 'constraint') {
      setDrawerTarget(null);
    }
  });

  const cccReorder = usePointerReorder(
    crossCuttingItems.map((i) => i.id),
    (from, to) =>
      updateProject((prev) => ({
        ...prev,
        overview: {
          ...prev.overview,
          crossCuttingItems: arrayMove(prev.overview.crossCuttingItems ?? [], from, to),
        },
      })),
  );

  const adrReorder = usePointerReorder(
    overview.decisions.map((d) => d.id),
    (from, to) =>
      updateProject((prev) => ({
        ...prev,
        overview: {
          ...prev.overview,
          decisions: arrayMove(prev.overview.decisions, from, to),
        },
      })),
  );

  const addStackItem = () => {
    const clean = newStackName.trim();
    if (!clean) return;
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'STK');
      return {
        ...prev,
        counters,
        overview: {
          ...prev.overview,
          stackItems: [
            ...(prev.overview.stackItems ?? []),
            { id, category: newStackCategory, name: clean },
          ],
        },
      };
    });
    setNewStackName('');
  };

  const updateStackItem = (id: string, patch: { category?: StackCategory; name?: string }, coalesceKey?: string) => {
    updateProject(
      (prev) => ({
        ...prev,
        overview: {
          ...prev.overview,
          stackItems: (prev.overview.stackItems ?? []).map((item) =>
            item.id === id ? { ...item, ...patch } : item,
          ),
        },
      }),
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const removeStackItem = (id: string) => {
    updateProject((prev) => ({
      ...prev,
      overview: {
        ...prev.overview,
        stackItems: (prev.overview.stackItems ?? []).filter((item) => item.id !== id),
      },
    }));
  };

  const addCrossCuttingItem = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'CCC');
      setDrawerTarget({ kind: 'ccc', id });
      return {
        ...prev,
        counters,
        overview: {
          ...prev.overview,
          crossCuttingItems: [
            ...(prev.overview.crossCuttingItems ?? []),
            { id, category: 'Authentication & Authorization', details: '' },
          ],
        },
      };
    });
  };

  const updateCrossCuttingItem = (
    id: string,
    patch: { category?: CrossCuttingCategory; details?: string },
    coalesceKey?: string,
  ) => {
    updateProject(
      (prev) => ({
        ...prev,
        overview: {
          ...prev.overview,
          crossCuttingItems: (prev.overview.crossCuttingItems ?? []).map((item) =>
            item.id === id ? { ...item, ...patch } : item,
          ),
        },
      }),
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const removeCrossCuttingItem = (id: string) => {
    updateProject((prev) => ({
      ...prev,
      overview: {
        ...prev.overview,
        crossCuttingItems: (prev.overview.crossCuttingItems ?? []).filter((item) => item.id !== id),
      },
    }));
    if (drawerTarget?.kind === 'ccc' && drawerTarget.id === id) {
      setDrawerTarget(null);
    }
  };

  const addConstraint = () => {
    const clean = newConstraint.trim();
    if (!clean) return;
    updateProject((prev) => ({
      ...prev,
      overview: {
        ...prev.overview,
        nonNegotiables: [...prev.overview.nonNegotiables, clean],
      },
    }));
    setNewConstraint('');
  };

  const removeConstraint = (index: number) => {
    updateProject((prev) => ({
      ...prev,
      overview: {
        ...prev.overview,
        nonNegotiables: prev.overview.nonNegotiables.filter((_, i) => i !== index),
      },
    }));
    if (drawerTarget?.kind === 'constraint' && drawerTarget.index === index) {
      setDrawerTarget(null);
    }
  };

  const addDecision = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'ADR');
      setDrawerTarget({ kind: 'adr', id });
      return {
        ...prev,
        counters,
        overview: {
          ...prev.overview,
          decisions: [
            ...prev.overview.decisions,
            { id, title: 'New Decision', decision: '', rationale: '' },
          ],
        },
      };
    });
  };

  const removeDecision = (id: string) => {
    updateProject((prev) => ({
      ...prev,
      overview: {
        ...prev.overview,
        decisions: prev.overview.decisions.filter((d) => d.id !== id),
      },
    }));
    if (drawerTarget?.kind === 'adr' && drawerTarget.id === id) {
      setDrawerTarget(null);
    }
  };

  const activeCcc =
    drawerTarget?.kind === 'ccc'
      ? crossCuttingItems.find((item) => item.id === drawerTarget.id) ?? null
      : null;
  const activeAdr =
    drawerTarget?.kind === 'adr'
      ? overview.decisions.find((d) => d.id === drawerTarget.id) ?? null
      : null;
  const activeConstraintText =
    drawerTarget?.kind === 'constraint' && overview.nonNegotiables[drawerTarget.index] !== undefined
      ? overview.nonNegotiables[drawerTarget.index]
      : null;

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Header / Quick KPIs */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 flex-1 min-w-[260px]">
          <input
            type="text"
            aria-label="Project name"
            value={project.name}
            onChange={(e) =>
              updateProject(
                (prev) => ({ ...prev, name: e.target.value, slug: slugify(e.target.value) }),
                { coalesceKey: 'project:name' },
              )
            }
            className="text-2xl font-bold bg-transparent border-b border-transparent focus:border-cyan-500 outline-none w-full"
          />
          <div className="text-xs font-mono qs-muted">
            slug: {project.slug} • schemaVersion: {project.schemaVersion}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setActiveNav('graph')} className="qs-btn !py-1.5">
            <Network className="w-3.5 h-3.5 text-cyan-400" />
            <span>System Graph</span>
          </button>
          <button type="button" onClick={() => setActiveNav('health')} className="qs-btn !py-1.5">
            <span className="font-mono text-[11px]">
              {errorCount}E / {warningCount}W
            </span>
            <span className="qs-muted">Health</span>
          </button>
          <button type="button" onClick={() => setActiveNav('export')} className="qs-btn qs-btn-primary !py-1.5">
            Export Spec
          </button>
        </div>
      </div>

      {isEmpty && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Start fast with a realistic sample architecture</h2>
            <p className="text-xs qs-muted mt-0.5">
              Load <strong>RustCalc</strong> (3 schemas, 2 resources, 1 role, 4 features, 2 pages, 4 scripts, 2 shells, 4 components, 2 modules) to explore traceability, deep links, click-through wireframes, and exports immediately.
            </p>
          </div>
          <button type="button" onClick={loadSampleProject} className="qs-btn qs-btn-primary">
            <Sparkles className="w-4 h-4" />
            Load Sample Project
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {[
          { label: 'Schemas', count: project.schemas.length, nav: 'schemas' as const, color: 'text-cyan-400' },
          { label: 'Resources', count: project.resources.length, nav: 'resources' as const, color: 'text-amber-400' },
          { label: 'Roles', count: project.roles.length, nav: 'roles' as const, color: 'text-violet-400' },
          { label: 'Features', count: project.features.length, nav: 'features' as const, color: 'text-emerald-400' },
          { label: 'Shells', count: project.shells.length, nav: 'uiux' as const, color: 'text-sky-400' },
          { label: 'Components', count: project.components.length, nav: 'uiux' as const, color: 'text-indigo-400' },
          { label: 'Modules', count: project.modules.length, nav: 'modules' as const, color: 'text-rose-400' },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => setActiveNav(kpi.nav)}
            className="qs-panel rounded-lg p-3 text-left hover:border-cyan-500/50 transition-colors cursor-pointer"
          >
            <div className={`text-xl font-bold font-mono ${kpi.color}`}>{kpi.count}</div>
            <div className="text-[11px] qs-muted">{kpi.label}</div>
          </button>
        ))}
      </div>

      {/* Summary */}
      <section className="qs-panel rounded-xl p-4 space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider qs-muted">
          Project Summary
        </div>
        <ReadOnlyTextCard
          ariaLabel="Edit project summary"
          text={overview.summary}
          active={drawerTarget?.kind === 'summary'}
          placeholder="Click to add a summary of what this system does, who it is for, and what problem it solves..."
          onClick={() => setDrawerTarget({ kind: 'summary' })}
        />
      </section>

      {/* Tech Stack */}
      <section className="qs-panel rounded-xl p-4 space-y-3">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
            Tech Stack &amp; Supported Products ({stackItems.length})
          </h3>
          <p className="text-[11px] qs-muted mt-0.5">
            List the products, languages, runtimes, or hardware this solution supports — drag handles to reorder.
          </p>
        </div>

        {stackItems.length === 0 ? (
          <p className="text-xs qs-muted italic">No stack entries yet. Add products or technologies below.</p>
        ) : (
          <ul className="space-y-2">
            {stackItems.map((item, idx) => {
              const dragItem = stackReorder.getItemProps(item.id, idx);
              return (
                <li
                  key={item.id}
                  ref={dragItem.ref}
                  style={dragItem.style}
                  data-dragging={dragItem['data-dragging']}
                  className={`flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0 rounded-lg transition-opacity ${dragItem.className}`}
                >
                  <DragHandle {...stackReorder.getHandleProps(item.id, idx)} />
                  <Select
                    ariaLabel="Stack category"
                    size="xs"
                    value={item.category}
                    onChange={(val) => updateStackItem(item.id, { category: val as StackCategory })}
                    options={STACK_CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
                    className="!w-full sm:!w-52 shrink-0 min-h-[36px]"
                  />
                  <input
                    type="text"
                    aria-label="Product or technology name"
                    value={item.name}
                    onChange={(e) =>
                      updateStackItem(item.id, { name: e.target.value }, `stk:${item.id}`)
                    }
                    placeholder="Product, library, runtime, or device name..."
                    className="qs-input flex-1 min-w-0"
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${item.name || item.id}`}
                    onClick={() => removeStackItem(item.id)}
                    className="qs-btn qs-btn-danger !p-2 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-2 border-t qs-border-subtle">
          <Select
            ariaLabel="New stack category"
            size="xs"
            value={newStackCategory}
            onChange={(val) => setNewStackCategory(val as StackCategory)}
            options={STACK_CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
            className="!w-full sm:!w-52 shrink-0 min-h-[36px]"
          />
          <input
            type="text"
            aria-label="New product or technology name"
            value={newStackName}
            onChange={(e) => setNewStackName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addStackItem();
            }}
            placeholder="Add product or technology..."
            className="qs-input flex-1 min-w-0"
          />
          <button type="button" onClick={addStackItem} className="qs-btn qs-btn-primary shrink-0">
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </section>

      {/* Non-Negotiables */}
      <section className="qs-panel rounded-xl p-4 space-y-3">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
            Non-Negotiables &amp; Hard Constraints ({overview.nonNegotiables.length})
          </h3>
          <p className="text-[11px] qs-muted mt-0.5">
            Click any constraint to edit in the side drawer. Drag handles to reorder.
          </p>
        </div>
        {overview.nonNegotiables.length === 0 ? (
          <p className="text-xs qs-muted italic">No constraints added yet.</p>
        ) : (
          <ul className="space-y-2">
            {overview.nonNegotiables.map((item, idx) => {
              const id = `nn-${idx}`;
              const dragItem = constraintReorder.getItemProps(id, idx);
              const isActive = drawerTarget?.kind === 'constraint' && drawerTarget.index === idx;
              return (
                <li
                  key={id}
                  ref={dragItem.ref}
                  style={dragItem.style}
                  data-dragging={dragItem['data-dragging']}
                  role="button"
                  tabIndex={0}
                  onClick={() => setDrawerTarget({ kind: 'constraint', index: idx })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDrawerTarget({ kind: 'constraint', index: idx });
                    }
                  }}
                  className={`group flex items-start gap-2 rounded-lg border px-2.5 py-2.5 cursor-pointer transition-colors min-w-0 ${
                    isActive
                      ? 'border-cyan-400 bg-cyan-500/10 ring-1 ring-cyan-400/50'
                      : 'qs-border-subtle qs-surface-2/35 hover:border-cyan-500/50 hover:bg-cyan-500/5'
                  } ${dragItem.className}`}
                >
                  <DragHandle {...constraintReorder.getHandleProps(id, idx)} className="mt-0.5" />
                  <div className="flex-1 text-sm leading-relaxed min-w-0">
                    {item.trim() ? (
                      <MarkdownText text={item} />
                    ) : (
                      <span className="italic qs-muted text-xs">Empty constraint — click to edit</span>
                    )}
                  </div>
                  <Pencil
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 mt-1 shrink-0 qs-muted transition-opacity ${
                      isActive ? 'opacity-100 text-cyan-400' : 'opacity-40 group-hover:opacity-100 group-hover:text-cyan-400'
                    }`}
                  />
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex gap-2 pt-2 border-t qs-border-subtle">
          <input
            type="text"
            value={newConstraint}
            onChange={(e) => setNewConstraint(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addConstraint();
            }}
            placeholder="Add a non-negotiable constraint..."
            className="qs-input"
          />
          <button type="button" onClick={addConstraint} className="qs-btn">
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </section>

      {/* Cross-Cutting Concerns */}
      <section className="qs-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
              Cross-Cutting Concerns ({crossCuttingItems.length})
            </h3>
            <p className="text-[11px] qs-muted mt-0.5">
              Click any concern card to edit its category and details in the side drawer. Drag handles to reorder.
            </p>
          </div>
          <button
            type="button"
            onClick={addCrossCuttingItem}
            className="qs-btn qs-btn-primary !py-1 !text-xs shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Concern
          </button>
        </div>

        {crossCuttingItems.length === 0 ? (
          <p className="text-xs qs-muted italic">
            No cross-cutting concerns yet. Click <strong>Add Concern</strong> to record auth, retries, security, or observability policies.
          </p>
        ) : (
          <ul className="space-y-2">
            {crossCuttingItems.map((item, idx) => {
              const dragItem = cccReorder.getItemProps(item.id, idx);
              const isActive = drawerTarget?.kind === 'ccc' && drawerTarget.id === item.id;
              return (
                <li
                  key={item.id}
                  ref={dragItem.ref}
                  style={dragItem.style}
                  data-dragging={dragItem['data-dragging']}
                  data-ccc-card={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setDrawerTarget({ kind: 'ccc', id: item.id })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDrawerTarget({ kind: 'ccc', id: item.id });
                    }
                  }}
                  className={`group flex items-start gap-2 rounded-lg border px-2.5 py-2.5 cursor-pointer transition-colors min-w-0 ${
                    isActive
                      ? 'border-cyan-400 bg-cyan-500/10 ring-1 ring-cyan-400/50'
                      : 'qs-border-subtle qs-surface-2/35 hover:border-cyan-500/50 hover:bg-cyan-500/5'
                  } ${dragItem.className}`}
                >
                  <DragHandle {...cccReorder.getHandleProps(item.id, idx)} className="mt-0.5" />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                        {item.category}
                      </span>
                    </div>
                    <div className="text-sm leading-relaxed min-w-0">
                      {item.details.trim() ? (
                        <MarkdownText text={item.details} />
                      ) : (
                        <span className="italic qs-muted text-xs">No details yet — click to edit</span>
                      )}
                    </div>
                  </div>
                  <Pencil
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 mt-1 shrink-0 qs-muted transition-opacity ${
                      isActive ? 'opacity-100 text-cyan-400' : 'opacity-40 group-hover:opacity-100 group-hover:text-cyan-400'
                    }`}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Architecture Decision Records */}
      <section className="qs-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
              Architecture Decision Records ({overview.decisions.length})
            </h3>
            <p className="text-[11px] qs-muted mt-0.5">
              Click any ADR card to edit title, decision, and rationale in the side drawer. Drag handles to reorder.
            </p>
          </div>
          <button type="button" onClick={addDecision} className="qs-btn !py-1 !text-xs shrink-0">
            <Plus className="w-3.5 h-3.5" />
            Add ADR
          </button>
        </div>

        {overview.decisions.length === 0 ? (
          <p className="text-xs qs-muted italic">No ADRs recorded yet.</p>
        ) : (
          <div className="space-y-2.5">
            {overview.decisions.map((adr, idx) => {
              const dragItem = adrReorder.getItemProps(adr.id, idx);
              const isActive = drawerTarget?.kind === 'adr' && drawerTarget.id === adr.id;
              return (
                <article
                  key={adr.id}
                  ref={dragItem.ref}
                  style={dragItem.style}
                  data-dragging={dragItem['data-dragging']}
                  data-adr-card={adr.id}
                  data-entity-target={adr.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setDrawerTarget({ kind: 'adr', id: adr.id })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDrawerTarget({ kind: 'adr', id: adr.id });
                    }
                  }}
                  className={`group rounded-lg border px-3 py-3 cursor-pointer transition-colors min-w-0 ${
                    isActive
                      ? 'border-cyan-400 bg-cyan-500/10 ring-1 ring-cyan-400/50'
                      : 'qs-border-subtle qs-surface-2/40 hover:border-cyan-500/50 hover:bg-cyan-500/5'
                  } ${dragItem.className}`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <DragHandle {...adrReorder.getHandleProps(adr.id, idx)} className="mt-0.5" />
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-sm font-semibold truncate">{adr.title || 'Untitled Decision'}</span>
                        <EntityBadge id={adr.id} idOnly size="xs" />
                        <CopyLinkButton entityId={adr.id} />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed">
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wider qs-muted">Decision</div>
                          {adr.decision.trim() ? (
                            <MarkdownText text={adr.decision} />
                          ) : (
                            <span className="italic qs-muted">No decision text yet</span>
                          )}
                        </div>
                        <div className="space-y-0.5 min-w-0">
                          <div className="text-[10px] font-semibold uppercase tracking-wider qs-muted">Rationale</div>
                          {adr.rationale.trim() ? (
                            <MarkdownText text={adr.rationale} />
                          ) : (
                            <span className="italic qs-muted">No rationale yet</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <Pencil
                      aria-hidden="true"
                      className={`w-3.5 h-3.5 mt-1 shrink-0 qs-muted transition-opacity ${
                        isActive ? 'opacity-100 text-cyan-400' : 'opacity-40 group-hover:opacity-100 group-hover:text-cyan-400'
                      }`}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Slide-over Editor Drawer */}
      <EditorDrawer
        open={drawerTarget?.kind === 'summary'}
        onClose={() => setDrawerTarget(null)}
        eyebrow="Overview"
        title="Project Summary"
      >
        <div className="space-y-1.5">
          <label htmlFor="drawer-overview-summary" className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
            Summary
          </label>
          <MentionTextarea
            id="drawer-overview-summary"
            ariaLabel="Project summary"
            rows={7}
            autoFocus
            value={overview.summary}
            onChange={(val) =>
              updateProject(
                (prev) => ({ ...prev, overview: { ...prev.overview, summary: val } }),
                { coalesceKey: 'overview:summary' },
              )
            }
            placeholder="What is this system, who is it for, and what problem does it solve? Use @ID to link entities."
          />
        </div>
      </EditorDrawer>

      <EditorDrawer
        open={drawerTarget?.kind === 'constraint' && activeConstraintText !== null}
        onClose={() => setDrawerTarget(null)}
        eyebrow="Non-Negotiables"
        title={drawerTarget?.kind === 'constraint' ? `Constraint #${drawerTarget.index + 1}` : 'Constraint'}
        onDelete={
          drawerTarget?.kind === 'constraint'
            ? () => removeConstraint(drawerTarget.index)
            : undefined
        }
        deleteLabel="Remove constraint"
      >
        {drawerTarget?.kind === 'constraint' && activeConstraintText !== null && (
          <div className="space-y-1.5">
            <label htmlFor="drawer-constraint-text" className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
              Constraint Details
            </label>
            <MentionTextarea
              id="drawer-constraint-text"
              ariaLabel="Constraint details"
              rows={6}
              autoFocus
              value={activeConstraintText}
              onChange={(val) =>
                updateProject(
                  (prev) => ({
                    ...prev,
                    overview: {
                      ...prev.overview,
                      nonNegotiables: prev.overview.nonNegotiables.map((n, i) =>
                        i === drawerTarget.index ? val : n,
                      ),
                    },
                  }),
                  { coalesceKey: `nn:${drawerTarget.index}` },
                )
              }
              placeholder="Describe the hard constraint (supports @ID mentions)..."
            />
          </div>
        )}
      </EditorDrawer>

      <EditorDrawer
        open={activeCcc !== null}
        onClose={() => setDrawerTarget(null)}
        eyebrow="Cross-Cutting Concern"
        title={activeCcc?.category ?? 'Concern'}
        badgeId={activeCcc?.id}
        onDelete={activeCcc ? () => removeCrossCuttingItem(activeCcc.id) : undefined}
        deleteLabel={activeCcc ? `Remove ${activeCcc.category} (${activeCcc.id})` : 'Remove concern'}
        onAddAnother={addCrossCuttingItem}
        addAnotherLabel="Add Concern"
      >
        {activeCcc && (
          <>
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                Category
              </span>
              <Select
                ariaLabel="Cross-cutting concern category"
                value={activeCcc.category}
                onChange={(val) =>
                  updateCrossCuttingItem(activeCcc.id, { category: val as CrossCuttingCategory })
                }
                options={CROSS_CUTTING_CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="drawer-ccc-details" className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                Details
              </label>
              <MentionTextarea
                id="drawer-ccc-details"
                ariaLabel="Cross-cutting concern details"
                rows={7}
                autoFocus
                value={activeCcc.details}
                onChange={(val) =>
                  updateCrossCuttingItem(activeCcc.id, { details: val }, `ccc:${activeCcc.id}`)
                }
                placeholder="Describe policy, behavior, or constraints (supports @ID mentions)..."
              />
            </div>
          </>
        )}
      </EditorDrawer>

      <EditorDrawer
        open={activeAdr !== null}
        onClose={() => setDrawerTarget(null)}
        eyebrow="Architecture Decision Record"
        title={activeAdr?.title || 'Decision'}
        badgeId={activeAdr?.id}
        onDelete={activeAdr ? () => removeDecision(activeAdr.id) : undefined}
        deleteLabel={activeAdr ? `Delete ${activeAdr.id}` : 'Delete ADR'}
        onAddAnother={addDecision}
        addAnotherLabel="Add ADR"
      >
        {activeAdr && (
          <>
            <div className="space-y-1.5">
              <label htmlFor="drawer-adr-title" className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                Title
              </label>
              <input
                id="drawer-adr-title"
                type="text"
                autoFocus
                value={activeAdr.title}
                onChange={(e) =>
                  updateProject(
                    (prev) => ({
                      ...prev,
                      overview: {
                        ...prev.overview,
                        decisions: prev.overview.decisions.map((d) =>
                          d.id === activeAdr.id ? { ...d, title: e.target.value } : d,
                        ),
                      },
                    }),
                    { coalesceKey: `adr-title:${activeAdr.id}` },
                  )
                }
                className="qs-input font-semibold"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="drawer-adr-decision" className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                Decision
              </label>
              <MentionTextarea
                id="drawer-adr-decision"
                ariaLabel="ADR decision"
                rows={5}
                value={activeAdr.decision}
                onChange={(val) =>
                  updateProject(
                    (prev) => ({
                      ...prev,
                      overview: {
                        ...prev.overview,
                        decisions: prev.overview.decisions.map((d) =>
                          d.id === activeAdr.id ? { ...d, decision: val } : d,
                        ),
                      },
                    }),
                    { coalesceKey: `adr-dec:${activeAdr.id}` },
                  )
                }
                placeholder="What decision was made? (supports @ID mentions)"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="drawer-adr-rationale" className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                Rationale
              </label>
              <MentionTextarea
                id="drawer-adr-rationale"
                ariaLabel="ADR rationale"
                rows={5}
                value={activeAdr.rationale}
                onChange={(val) =>
                  updateProject(
                    (prev) => ({
                      ...prev,
                      overview: {
                        ...prev.overview,
                        decisions: prev.overview.decisions.map((d) =>
                          d.id === activeAdr.id ? { ...d, rationale: val } : d,
                        ),
                      },
                    }),
                    { coalesceKey: `adr-rat:${activeAdr.id}` },
                  )
                }
                placeholder="Why was this decision chosen over alternatives? (supports @ID mentions)"
              />
            </div>
          </>
        )}
      </EditorDrawer>
    </div>
  );
};
