import React, { useState } from 'react';
import { Network, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { nextId, slugify } from '../model/ids';
import {
  CROSS_CUTTING_CATEGORIES,
  STACK_CATEGORIES,
  type CrossCuttingCategory,
  type StackCategory,
} from '../model/types';
import { MentionTextarea } from '../components/common/MentionInput';
import { EntityBadge } from '../components/common/EntityBadge';
import { Select } from '../components/common/Select';

export const OverviewView: React.FC = () => {
  const { project, updateProject, traceIndex, loadSampleProject, setActiveNav } = useProjectStore();
  const [newConstraint, setNewConstraint] = useState('');
  const [newStackCategory, setNewStackCategory] = useState<StackCategory>('Frontend');
  const [newStackName, setNewStackName] = useState('');
  const [newCrossCategory, setNewCrossCategory] = useState<CrossCuttingCategory>('Authentication & Authorization');
  const [newCrossDetails, setNewCrossDetails] = useState('');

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
    const clean = newCrossDetails.trim();
    if (!clean) return;
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'CCC');
      return {
        ...prev,
        counters,
        overview: {
          ...prev.overview,
          crossCuttingItems: [
            ...(prev.overview.crossCuttingItems ?? []),
            { id, category: newCrossCategory, details: clean },
          ],
        },
      };
    });
    setNewCrossDetails('');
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

  const addDecision = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'ADR');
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
              Load <strong>FieldNote Sensor Hub</strong> (4 schemas, 2 resources, 2 roles, 3 features, 2 shells, 5 components, 2 modules) to explore traceability, click-through wireframes, and exports immediately.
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
        <label htmlFor="overview-summary" className="text-xs font-semibold uppercase tracking-wider qs-muted">
          Project Summary
        </label>
        <MentionTextarea
          id="overview-summary"
          rows={3}
          value={overview.summary}
          onChange={(val) =>
            updateProject(
              (prev) => ({ ...prev, overview: { ...prev.overview, summary: val } }),
              { coalesceKey: 'overview:summary' },
            )
          }
          placeholder="What is this system, who is it for, and what problem does it solve? Use @ID to link entities."
        />
      </section>

      {/* Tech Stack */}
      <section className="qs-panel rounded-xl p-4 space-y-3">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
            Tech Stack &amp; Supported Products ({stackItems.length})
          </h3>
          <p className="text-[11px] qs-muted mt-0.5">
            List the products, languages, runtimes, or hardware this solution supports — choose any category and enter a free-form name.
          </p>
        </div>

        {stackItems.length === 0 ? (
          <p className="text-xs qs-muted italic">No stack entries yet. Add products or technologies below.</p>
        ) : (
          <ul className="space-y-2">
            {stackItems.map((item) => (
              <li key={item.id} className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0">
                <span className="text-cyan-400 font-bold text-base leading-none shrink-0" aria-hidden="true">
                  •
                </span>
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
            ))}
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
        <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
          Non-Negotiables &amp; Hard Constraints
        </h3>
        <div className="space-y-2">
          {overview.nonNegotiables.map((item, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <div className="flex-1">
                <MentionTextarea
                  rows={2}
                  value={item}
                  onChange={(val) =>
                    updateProject(
                      (prev) => ({
                        ...prev,
                        overview: {
                          ...prev.overview,
                          nonNegotiables: prev.overview.nonNegotiables.map((n, i) =>
                            i === idx ? val : n,
                          ),
                        },
                      }),
                      { coalesceKey: `nn:${idx}` },
                    )
                  }
                />
              </div>
              <button
                type="button"
                aria-label="Remove constraint"
                onClick={() =>
                  updateProject((prev) => ({
                    ...prev,
                    overview: {
                      ...prev.overview,
                      nonNegotiables: prev.overview.nonNegotiables.filter((_, i) => i !== idx),
                    },
                  }))
                }
                className="qs-btn qs-btn-danger !p-2 mt-0.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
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
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
            Cross-Cutting Concerns ({crossCuttingItems.length})
          </h3>
          <p className="text-[11px] qs-muted mt-0.5">
            Track system-wide concerns like auth, retries, observability, security, or offline sync — choose a category and reference entities with @ID.
          </p>
        </div>

        {crossCuttingItems.length === 0 ? (
          <p className="text-xs qs-muted italic">No cross-cutting concerns yet. Add one below.</p>
        ) : (
          <ul className="space-y-2.5">
            {crossCuttingItems.map((item) => (
              <li key={item.id} className="flex flex-wrap sm:flex-nowrap items-start gap-2 min-w-0">
                <span className="text-cyan-400 font-bold text-base leading-none shrink-0 mt-2.5" aria-hidden="true">
                  •
                </span>
                <Select
                  ariaLabel="Cross-cutting concern category"
                  size="xs"
                  value={item.category}
                  onChange={(val) =>
                    updateCrossCuttingItem(item.id, { category: val as CrossCuttingCategory })
                  }
                  options={CROSS_CUTTING_CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
                  className="!w-full sm:!w-60 shrink-0 min-h-[36px]"
                />
                <div className="flex-1 min-w-0">
                  <MentionTextarea
                    rows={2}
                    ariaLabel={`${item.category} details`}
                    value={item.details}
                    onChange={(val) =>
                      updateCrossCuttingItem(item.id, { details: val }, `ccc:${item.id}`)
                    }
                    placeholder="Describe policy, behavior, or constraints (supports @ID mentions)..."
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${item.category} (${item.id})`}
                  onClick={() => removeCrossCuttingItem(item.id)}
                  className="qs-btn qs-btn-danger !p-2 shrink-0 mt-0.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap sm:flex-nowrap items-start gap-2 pt-2 border-t qs-border-subtle">
          <Select
            ariaLabel="New cross-cutting concern category"
            size="xs"
            value={newCrossCategory}
            onChange={(val) => setNewCrossCategory(val as CrossCuttingCategory)}
            options={CROSS_CUTTING_CATEGORIES.map((cat) => ({ value: cat, label: cat }))}
            className="!w-full sm:!w-60 shrink-0 min-h-[36px]"
          />
          <div className="flex-1 min-w-0">
            <MentionTextarea
              rows={2}
              ariaLabel="New cross-cutting concern details"
              value={newCrossDetails}
              onChange={setNewCrossDetails}
              placeholder="Add cross-cutting concern details (supports @ID mentions)..."
            />
          </div>
          <button
            type="button"
            onClick={addCrossCuttingItem}
            className="qs-btn qs-btn-primary shrink-0 mt-0.5"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </div>
      </section>

      {/* Architecture Decision Records */}
      <section className="qs-panel rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
            Architecture Decision Records ({overview.decisions.length})
          </h3>
          <button type="button" onClick={addDecision} className="qs-btn !py-1 !text-xs">
            <Plus className="w-3.5 h-3.5" />
            Add ADR
          </button>
        </div>

        {overview.decisions.length === 0 ? (
          <p className="text-xs qs-muted italic">No ADRs recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {overview.decisions.map((adr) => (
              <div key={adr.id} className="rounded-lg border qs-border-subtle qs-surface-2/40 p-3 space-y-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="text"
                    value={adr.title}
                    onChange={(e) =>
                      updateProject(
                        (prev) => ({
                          ...prev,
                          overview: {
                            ...prev.overview,
                            decisions: prev.overview.decisions.map((d) =>
                              d.id === adr.id ? { ...d, title: e.target.value } : d,
                            ),
                          },
                        }),
                        { coalesceKey: `adr-title:${adr.id}` },
                      )
                    }
                    className="qs-input !py-1 font-semibold flex-1 min-w-0"
                  />
                  <EntityBadge id={adr.id} idOnly size="sm" />
                  <button
                    type="button"
                    aria-label={`Delete ${adr.id}`}
                    onClick={() =>
                      updateProject((prev) => ({
                        ...prev,
                        overview: {
                          ...prev.overview,
                          decisions: prev.overview.decisions.filter((d) => d.id !== adr.id),
                        },
                      }))
                    }
                    className="qs-btn qs-btn-danger !p-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div className="space-y-1 min-w-0">
                    <span className="text-[11px] qs-muted">Decision</span>
                    <MentionTextarea
                      rows={2}
                      value={adr.decision}
                      onChange={(val) =>
                        updateProject(
                          (prev) => ({
                            ...prev,
                            overview: {
                              ...prev.overview,
                              decisions: prev.overview.decisions.map((d) =>
                                d.id === adr.id ? { ...d, decision: val } : d,
                              ),
                            },
                          }),
                          { coalesceKey: `adr-dec:${adr.id}` },
                        )
                      }
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <span className="text-[11px] qs-muted">Rationale</span>
                    <MentionTextarea
                      rows={2}
                      value={adr.rationale}
                      onChange={(val) =>
                        updateProject(
                          (prev) => ({
                            ...prev,
                            overview: {
                              ...prev.overview,
                              decisions: prev.overview.decisions.map((d) =>
                                d.id === adr.id ? { ...d, rationale: val } : d,
                              ),
                            },
                          }),
                          { coalesceKey: `adr-rat:${adr.id}` },
                        )
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
