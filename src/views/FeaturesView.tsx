import React, { useMemo, useState } from 'react';
import { Check, Plus, Tag, Trash2, X } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import {
  FEATURE_KINDS,
  SPEC_STATUSES,
  type FeatureDef,
  type FeatureKind,
  type SpecStatus,
} from '../model/types';
import {
  FEATURE_KIND_META,
  nextCycleStatus,
  SPEC_STATUS_META,
} from '../model/statusMeta';
import { nextId, nextReqId } from '../model/ids';
import { EntityBadge } from '../components/common/EntityBadge';
import { CopyLinkButton } from '../components/common/CopyLinkButton';
import { MentionTextarea } from '../components/common/MentionInput';
import { MarkdownText } from '../components/common/MarkdownText';
import { MultiLinkPicker, type LinkOption } from '../components/common/MultiLinkPicker';
import { BacklinksPanel } from '../components/common/BacklinksPanel';
import { SafeDeleteModal } from '../components/common/SafeDeleteModal';
import { Select } from '../components/common/Select';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { ReadOnlyTextCard } from '../components/common/ReadOnlyTextCard';
import { arrayMove, DragHandle, usePointerReorder } from '../components/common/usePointerReorder';

const PRIORITY_ORDER: ReadonlyArray<FeatureDef['priority']> = ['must', 'should', 'nice'];

function nextFeaturePriority(current: FeatureDef['priority']): FeatureDef['priority'] {
  const idx = PRIORITY_ORDER.indexOf(current);
  return PRIORITY_ORDER[(idx + 1) % PRIORITY_ORDER.length];
}

const PRIORITY_META: Record<FeatureDef['priority'], { label: string; style: string }> = {
  must: {
    label: 'Must',
    style: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/40',
  },
  should: {
    label: 'Should',
    style: 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/40',
  },
  nice: {
    label: 'Nice',
    style: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/40',
  },
};

const STATUS_STYLE: Record<SpecStatus, string> = {
  proposed: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40',
  open: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/40',
  done: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
  deferred: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40',
  superseded: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/40',
};

const KIND_STYLE: Record<FeatureKind, string> = {
  ui: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/30',
  library: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/40',
  concept: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/40',
};

export const FeaturesView: React.FC = () => {
  const { project, updateProject, selectedIds, setSelectedId, jumpToEntity } = useProjectStore();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [globalTagFilter, setGlobalTagFilter] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState<string>('__ALL__');
  const [groupByTag, setGroupByTag] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const [descDrawerOpen, setDescDrawerOpen] = useState(false);

  const allGlobalTags = useMemo(() => {
    const set = new Set<string>();
    for (const f of project.features) {
      for (const r of f.requirements) {
        for (const t of r.tags ?? []) {
          if (t.trim()) set.add(t.trim());
        }
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [project.features]);

  const featureHasGlobalTag = (feat: FeatureDef, tag: string | null) =>
    !tag || feat.requirements.some((r) => (r.tags ?? []).includes(tag));

  const filteredFeatures = useMemo(
    () =>
      globalTagFilter
        ? project.features.filter((f) => featureHasGlobalTag(f, globalTagFilter))
        : project.features,
    [project.features, globalTagFilter],
  );

  const selected = useMemo(
    () =>
      filteredFeatures.find((f) => f.id === selectedIds.featureId) ??
      project.features.find((f) => f.id === selectedIds.featureId) ??
      filteredFeatures[0] ??
      project.features[0] ??
      null,
    [filteredFeatures, project.features, selectedIds.featureId],
  );

  const isSelectedFeaturePackaged = useMemo(
    () => (selected ? project.modules.some((m) => m.featureIds.includes(selected.id)) : false),
    [project.modules, selected],
  );

  const replacementOptions: LinkOption[] = useMemo(() => {
    const out: LinkOption[] = [];
    for (const f of project.features) {
      out.push({ id: f.id, label: f.title });
      for (const r of f.requirements) {
        out.push({ id: r.id, label: r.text.slice(0, 48) || f.title });
      }
    }
    for (const s of project.shells) out.push({ id: s.id, label: s.title });
    for (const c of project.components) out.push({ id: c.id, label: c.title });
    for (const m of project.modules) out.push({ id: m.id, label: m.title });
    for (const d of project.pages ?? []) out.push({ id: d.id, label: d.title || d.id });
    return out;
  }, [project.features, project.shells, project.components, project.modules, project.pages]);

  const selectedReq = useMemo(() => {
    if (!selected || !selectedIds.highlightReqId) return null;
    return selected.requirements.find((r) => r.id === selectedIds.highlightReqId) ?? null;
  }, [selected, selectedIds.highlightReqId]);

  const childFeatures = useMemo(
    () => (selected ? project.features.filter((f) => f.parentFeatureId === selected.id) : []),
    [project.features, selected],
  );

  // Organize left-rail feature list: top-level roots with optional 1-level nested children
  const orderedFeatureTree = useMemo(() => {
    const visibleIds = new Set(filteredFeatures.map((f) => f.id));
    const roots = filteredFeatures.filter((f) => !f.parentFeatureId || !visibleIds.has(f.parentFeatureId));
    const entries: Array<{ feat: FeatureDef; isChild: boolean }> = [];
    for (const root of roots) {
      entries.push({ feat: root, isChild: false });
      for (const child of filteredFeatures.filter((f) => f.parentFeatureId === root.id)) {
        entries.push({ feat: child, isChild: true });
      }
    }
    return entries;
  }, [filteredFeatures]);

  const availableParents = useMemo(() => {
    if (!selected) return [];
    // Strictly 1-level max: only top-level features (no parent) excluding self
    return project.features.filter((f) => f.id !== selected.id && !f.parentFeatureId);
  }, [project.features, selected]);

  const roleOptions: LinkOption[] = useMemo(
    () => project.roles.map((r) => ({ id: r.id, label: r.title })),
    [project.roles],
  );
  const schemaOptions: LinkOption[] = useMemo(
    () => project.schemas.map((s) => ({ id: s.id, label: s.title })),
    [project.schemas],
  );
  const componentOptions: LinkOption[] = useMemo(
    () => project.components.map((c) => ({ id: c.id, label: c.title })),
    [project.components],
  );
  const resourceRefOptions: LinkOption[] = useMemo(() => {
    const out: LinkOption[] = [];
    for (const r of project.resources) {
      out.push({ id: r.id, label: r.title });
      for (const fn of r.functions) {
        out.push({ id: `${r.id}.${fn.name}`, label: `${r.title} · ${fn.name}()` });
      }
    }
    return out;
  }, [project.resources]);

  const allTagsInFeature = useMemo(() => {
    if (!selected) return [];
    const set = new Set<string>();
    for (const r of selected.requirements) {
      for (const t of r.tags ?? []) {
        if (t.trim()) set.add(t.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [selected]);

  const hasUntagged = useMemo(
    () => Boolean(selected?.requirements.some((r) => (r.tags ?? []).length === 0)),
    [selected],
  );

  const visibleRequirements = useMemo(() => {
    if (!selected) return [];
    let list = selected.requirements;
    if (globalTagFilter) {
      list = list.filter((r) => (r.tags ?? []).includes(globalTagFilter));
    }
    if (tagFilter === '__ALL__') return list;
    if (tagFilter === '__UNTAGGED__') {
      return list.filter((r) => (r.tags ?? []).length === 0);
    }
    return list.filter((r) => (r.tags ?? []).includes(tagFilter));
  }, [selected, tagFilter, globalTagFilter]);

  const groupedRequirements = useMemo(() => {
    if (!groupByTag) return null;
    const map = new Map<string, FeatureDef['requirements']>();
    for (const req of visibleRequirements) {
      const tags = req.tags ?? [];
      if (tags.length === 0) {
        const list = map.get('Untagged') ?? [];
        list.push(req);
        map.set('Untagged', list);
      } else {
        const key = tags[0];
        const list = map.get(key) ?? [];
        list.push(req);
        map.set(key, list);
      }
    }
    return Array.from(map.entries()).sort(([a], [b]) => {
      if (a === 'Untagged') return 1;
      if (b === 'Untagged') return -1;
      return a.localeCompare(b);
    });
  }, [groupByTag, visibleRequirements]);

  const addFeature = (parentFeatureId?: string) => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'FEAT');
      setSelectedId('featureId', id);
      setSelectedId('highlightReqId', null);
      setTagFilter('__ALL__');
      return {
        ...prev,
        counters,
        features: [
          ...prev.features,
          {
            id,
            title: parentFeatureId ? 'New Sub-Feature' : 'New Feature',
            description: '',
            priority: 'must',
            kind: 'ui',
            status: 'open',
            parentFeatureId,
            roleIds: [],
            schemaIds: [],
            resourceRefs: [],
            requirements: [],
          },
        ],
      };
    });
  };

  const cycleFeaturePriority = (featId: string) => {
    updateProject((prev) => ({
      ...prev,
      features: prev.features.map((f) =>
        f.id === featId ? { ...f, priority: nextFeaturePriority(f.priority) } : f,
      ),
    }));
  };

  const addRequirement = () => {
    if (!selected) return;
    updateProject((prev) => {
      const { id, counters } = nextReqId(prev.counters, selected.id);
      setSelectedId('highlightReqId', id);
      const initialTags =
        tagFilter !== '__ALL__' && tagFilter !== '__UNTAGGED__' ? [tagFilter] : [];
      return {
        ...prev,
        counters,
        features: prev.features.map((f) =>
          f.id === selected.id
            ? {
                ...f,
                requirements: [
                  ...f.requirements,
                  {
                    id,
                    text: '',
                    status: 'open',
                    tags: initialTags,
                    schemaIds: [],
                    resourceRefs: [],
                    roleIds: [],
                    componentIds: [],
                  },
                ],
              }
            : f,
        ),
      };
    });
  };

  const deleteRequirement = (reqId: string) => {
    if (!selected) return;
    updateProject((prev) => ({
      ...prev,
      features: prev.features.map((f) =>
        f.id === selected.id
          ? { ...f, requirements: f.requirements.filter((r) => r.id !== reqId) }
          : f,
      ),
    }));
    if (selectedIds.highlightReqId === reqId) {
      setSelectedId('highlightReqId', null);
    }
  };

  const reorderDisabled = groupByTag || tagFilter !== '__ALL__' || Boolean(globalTagFilter);
  const reqReorder = usePointerReorder(
    (selected?.requirements ?? []).map((r) => r.id),
    (from, to) => {
      if (!selected) return;
      updateProject((prev) => ({
        ...prev,
        features: prev.features.map((f) =>
          f.id === selected.id
            ? { ...f, requirements: arrayMove(f.requirements, from, to) }
            : f,
        ),
      }));
    },
    reorderDisabled,
  );

  const updateReqTags = (reqId: string, nextTags: string[]) => {
    if (!selected) return;
    const dedup = Array.from(new Set(nextTags.map((t) => t.trim()).filter(Boolean)));
    updateProject((prev) => ({
      ...prev,
      features: prev.features.map((f) =>
        f.id === selected.id
          ? {
              ...f,
              requirements: f.requirements.map((r) =>
                r.id === reqId ? { ...r, tags: dedup } : r,
              ),
            }
          : f,
      ),
    }));
  };

  const handleAddTag = () => {
    if (!selectedReq) return;
    const clean = newTagInput.trim();
    if (!clean) return;
    updateReqTags(selectedReq.id, [...(selectedReq.tags ?? []), clean]);
    setNewTagInput('');
  };

  const confirmDelete = () => {
    if (!pendingDeleteId) return;
    updateProject((prev) => ({
      ...prev,
      features: prev.features
        .filter((f) => f.id !== pendingDeleteId)
        .map((f) =>
          f.parentFeatureId === pendingDeleteId ? { ...f, parentFeatureId: undefined } : f,
        ),
    }));
    if (selected?.id === pendingDeleteId) {
      setSelectedId('featureId', null);
      setSelectedId('highlightReqId', null);
    }
    setPendingDeleteId(null);
  };

  const formatReqSummary = (req: FeatureDef['requirements'][number]) => {
    const parts: string[] = [];
    if (req.schemaIds.length) parts.push(`${req.schemaIds.length} schema${req.schemaIds.length === 1 ? '' : 's'}`);
    if (req.resourceRefs.length) parts.push(`${req.resourceRefs.length} resource${req.resourceRefs.length === 1 ? '' : 's'}`);
    if (req.roleIds.length) parts.push(`${req.roleIds.length} role${req.roleIds.length === 1 ? '' : 's'}`);
    if (req.componentIds.length) parts.push(`${req.componentIds.length} UI`);
    return parts;
  };

  const setRequirementStatus = (reqId: string, status: SpecStatus) => {
    if (!selected) return;
    updateProject((prev) => ({
      ...prev,
      features: prev.features.map((f) =>
        f.id === selected.id
          ? {
              ...f,
              requirements: f.requirements.map((r) =>
                r.id === reqId ? { ...r, status } : r,
              ),
            }
          : f,
      ),
    }));
  };

  const approveAndClearReviewTag = (reqId: string) => {
    if (!selected) return;
    updateProject((prev) => ({
      ...prev,
      features: prev.features.map((f) =>
        f.id === selected.id
          ? {
              ...f,
              requirements: f.requirements.map((r) =>
                r.id === reqId
                  ? {
                      ...r,
                      status: 'open',
                      tags: (r.tags ?? []).filter((t) => t !== 'needs-review'),
                    }
                  : r,
              ),
            }
          : f,
      ),
    }));
  };

  const verifyAndClearReviewTag = (reqId: string) => {
    if (!selected) return;
    updateProject((prev) => ({
      ...prev,
      features: prev.features.map((f) =>
        f.id === selected.id
          ? {
              ...f,
              requirements: f.requirements.map((r) =>
                r.id === reqId
                  ? {
                      ...r,
                      status: 'done',
                      tags: (r.tags ?? []).filter((t) => t !== 'needs-review'),
                    }
                  : r,
              ),
            }
          : f,
      ),
    }));
  };

  const renderRequirementRow = (req: FeatureDef['requirements'][number]) => {
    if (!selected) return null;
    const fullIdx = selected.requirements.findIndex((r) => r.id === req.id);
    const dragItem = reqReorder.getItemProps(req.id, fullIdx);
    const isSelected = selectedReq?.id === req.id;
    const summaryParts = formatReqSummary(req);
    const status: SpecStatus = req.status ?? 'open';
    const sMeta = SPEC_STATUS_META[status];
    const isSuperseded = status === 'superseded';
    const isInactive = status === 'deferred' || isSuperseded;
    const featInactive = selected.status === 'deferred' || selected.status === 'superseded';
    const featKind: FeatureKind = selected.kind ?? 'ui';
    const nonUiPackaged = (featKind === 'library' || featKind === 'concept') && isSelectedFeaturePackaged;
    const unlinked =
      !isInactive && !featInactive && !nonUiPackaged && req.componentIds.length === 0 && req.resourceRefs.length === 0;
    const tags = req.tags ?? [];
    const needsReview = status === 'proposed' || tags.includes('needs-review');

    return (
      <div
        key={req.id}
        ref={dragItem.ref}
        style={dragItem.style}
        data-dragging={dragItem['data-dragging']}
        role="button"
        tabIndex={0}
        data-req-row={req.id}
        data-entity-target={req.id}
        onClick={() => {
          setDescDrawerOpen(false);
          setSelectedId('highlightReqId', req.id);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setDescDrawerOpen(false);
            setSelectedId('highlightReqId', req.id);
          }
        }}
        className={`rounded-lg border p-3 text-left transition-colors cursor-pointer min-w-0 flex items-start gap-2 ${
          isSelected
            ? 'border-emerald-400 bg-emerald-500/10 ring-1 ring-emerald-400/50'
            : 'qs-border-subtle qs-surface-2/40 hover:border-cyan-500/40'
        } ${isInactive ? 'opacity-75' : ''} ${dragItem.className}`}
      >
        <DragHandle {...reqReorder.getHandleProps(req.id, fullIdx)} className="mt-0.5" />
        <div className="flex-1 min-w-0 space-y-2">
          <div className={`text-sm leading-snug min-w-0 ${isSuperseded ? 'line-through opacity-75' : ''}`}>
            {req.text.trim() ? (
              <MarkdownText text={req.text} />
            ) : (
              <span className="italic qs-muted">Untitled requirement — click to edit</span>
            )}
          </div>

          {isSuperseded && (req.replacedBy ?? []).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-300" onClick={(e) => e.stopPropagation()}>
              <span className="font-medium">Replaced by:</span>
              {(req.replacedBy ?? []).map((repId) => (
                <EntityBadge key={repId} id={repId} onClick={() => jumpToEntity(repId)} />
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className={isSuperseded ? 'line-through opacity-75' : ''}>
                <EntityBadge id={req.id} idOnly />
              </span>
              <button
                type="button"
                data-req-status-toggle={req.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setRequirementStatus(req.id, nextCycleStatus(status));
                }}
                aria-label={`Cycle status for ${req.id} (currently ${sMeta.label})`}
                title={
                  isSuperseded
                    ? 'Superseded — click to reopen'
                    : 'Click to cycle status (Proposed → Open → Done → Deferred)'
                }
                className={`text-[10px] font-medium px-2 py-0.5 rounded-full border shrink-0 cursor-pointer transition hover:brightness-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${STATUS_STYLE[status]}`}
              >
                {sMeta.label}
              </button>
              {tags.map((tag) => {
                const tagActive = globalTagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    data-req-tag-chip={tag}
                    onClick={(e) => {
                      e.stopPropagation();
                      setGlobalTagFilter((prev) => (prev === tag ? null : tag));
                    }}
                    title={tagActive ? `Clear filter "${tag}"` : `Filter all features by tag "${tag}"`}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-medium cursor-pointer transition ${
                      tagActive
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-700 dark:text-cyan-200'
                        : 'bg-slate-500/15 qs-border-subtle hover:border-cyan-400/60'
                    }`}
                  >
                    <Tag className="w-2.5 h-2.5 opacity-60" />
                    {tag}
                  </button>
                );
              })}
              {summaryParts.length > 0 ? (
                <span className="text-[11px] qs-muted">{summaryParts.join(' · ')}</span>
              ) : null}
              {unlinked && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300">
                  Needs UI or Resource
                </span>
              )}
              {needsReview && (
                <>
                  <button
                    type="button"
                    data-req-approve={req.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      approveAndClearReviewTag(req.id);
                    }}
                    title="Approve requirement (mark Open and clear needs-review)"
                    className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-sky-500/50 bg-sky-500/20 text-sky-700 dark:text-sky-200 hover:brightness-110 cursor-pointer shrink-0"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    data-req-verify={req.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      verifyAndClearReviewTag(req.id);
                    }}
                    title="Mark requirement Done and remove needs-review tag"
                    className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-emerald-500/50 bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 hover:brightness-110 cursor-pointer shrink-0"
                  >
                    <Check className="w-2.5 h-2.5" />
                    Verify
                  </button>
                </>
              )}
            </div>

            <div
              className="flex items-center gap-1 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => deleteRequirement(req.id)}
                className="qs-btn qs-btn-danger !p-1"
                aria-label={`Delete ${req.id}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col md:flex-row min-h-0">
      {/* Left pane: Feature list with optional 1-level nesting */}
      <div className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r qs-border-subtle qs-panel flex flex-col max-h-56 md:max-h-none">
        <div className="p-3 border-b qs-border-subtle flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            Features ({filteredFeatures.length}
            {globalTagFilter ? `/${project.features.length}` : ''})
          </h2>
          <button type="button" onClick={() => addFeature()} className="qs-btn qs-btn-primary !py-1 !px-2 !text-xs">
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
        {allGlobalTags.length > 0 && (
          <div className="px-2.5 py-2 border-b qs-border-subtle flex flex-wrap items-center gap-1">
            {globalTagFilter && (
              <button
                type="button"
                data-global-tag-clear="true"
                onClick={() => setGlobalTagFilter(null)}
                className="px-1.5 py-0.5 rounded text-[10px] border border-cyan-500/40 bg-cyan-500/15 text-cyan-700 dark:text-cyan-200 font-medium cursor-pointer"
              >
                All
              </button>
            )}
            {allGlobalTags.map((tag) => {
              const active = globalTagFilter === tag;
              return (
                <button
                  key={tag}
                  type="button"
                  data-global-tag-filter={tag}
                  onClick={() => setGlobalTagFilter((prev) => (prev === tag ? null : tag))}
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] border cursor-pointer ${
                    active
                      ? 'bg-cyan-500/25 border-cyan-400 font-semibold text-cyan-700 dark:text-cyan-200'
                      : 'qs-border-subtle qs-muted hover:border-cyan-400/50'
                  }`}
                >
                  <Tag className="w-2.5 h-2.5 opacity-60" />
                  {tag}
                </button>
              );
            })}
          </div>
        )}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {orderedFeatureTree.length === 0 ? (
            <div className="text-xs qs-muted p-3 text-center">
              {globalTagFilter ? `No features match tag "${globalTagFilter}".` : 'No features defined yet.'}
            </div>
          ) : (
            orderedFeatureTree.map(({ feat, isChild }) => {
              const active = selected?.id === feat.id;
              const pMeta = PRIORITY_META[feat.priority];
              const fStatus: SpecStatus = feat.status ?? 'open';
              const fKind: FeatureKind = feat.kind ?? 'ui';
              const isSup = fStatus === 'superseded';
              return (
                <div
                  key={feat.id}
                  role="button"
                  tabIndex={0}
                  data-feature-row={feat.id}
                  onClick={() => {
                    setSelectedId('featureId', feat.id);
                    setSelectedId('highlightReqId', null);
                    setTagFilter('__ALL__');
                  }}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                      e.preventDefault();
                      setSelectedId('featureId', feat.id);
                      setSelectedId('highlightReqId', null);
                      setTagFilter('__ALL__');
                    }
                  }}
                  className={`w-full text-left rounded-lg px-2.5 py-2 border transition-colors cursor-pointer min-w-0 ${
                    isChild ? 'pl-5' : ''
                  } ${
                    active ? 'bg-emerald-500/15 border-emerald-500/40' : 'border-transparent hover:bg-slate-500/10'
                  } ${fStatus === 'deferred' || isSup ? 'opacity-75' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className={`text-xs font-semibold truncate flex items-center gap-1 min-w-0 ${isSup ? 'line-through opacity-75' : ''}`}>
                      {isChild && <span className="qs-muted font-mono shrink-0">↳</span>}
                      <span className="truncate">{feat.title}</span>
                    </span>
                    <button
                      type="button"
                      data-priority-toggle={feat.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        cycleFeaturePriority(feat.id);
                      }}
                      aria-label={`Cycle priority for ${feat.title} (currently ${pMeta.label})`}
                      title="Click to cycle priority (Must → Should → Nice)"
                      className={`text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0 cursor-pointer transition hover:brightness-110 hover:ring-1 hover:ring-current/30 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${pMeta.style}`}
                    >
                      {pMeta.label}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 mt-1 text-[10px] qs-muted">
                    <span className={`font-mono ${isSup ? 'line-through' : ''}`}>{feat.id}</span>
                    <span className="flex flex-wrap items-center gap-1">
                      {fKind !== 'ui' && (
                        <span className={`px-1 py-0 rounded border text-[9px] font-medium ${KIND_STYLE[fKind]}`}>
                          {FEATURE_KIND_META[fKind].shortLabel}
                        </span>
                      )}
                      {fStatus !== 'open' && (
                        <span className={`px-1 py-0 rounded border text-[9px] font-medium ${STATUS_STYLE[fStatus]}`}>
                          {SPEC_STATUS_META[fStatus].shortLabel}
                        </span>
                      )}
                      {(() => {
                        const reviewCount = feat.requirements.filter(
                          (r) => r.status === 'proposed' || (r.tags ?? []).includes('needs-review'),
                        ).length;
                        return reviewCount > 0 ? (
                          <span className="px-1.5 py-0 rounded bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 font-medium">
                            {reviewCount} to review
                          </span>
                        ) : null;
                      })()}
                      <span>
                        {feat.requirements.length} req{feat.requirements.length === 1 ? '' : 's'}
                      </span>
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Center pane: Feature details + clean selectable Requirements list */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 min-w-0">
        {!selected ? (
          <div className="py-16 text-center text-sm qs-muted">
            Select or create a Feature to author bulleted traceable requirements.
          </div>
        ) : (
          <div className="max-w-3xl space-y-5 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                <input
                  type="text"
                  aria-label="Feature title"
                  value={selected.title}
                  onChange={(e) =>
                    updateProject(
                      (prev) => ({
                        ...prev,
                        features: prev.features.map((f) =>
                          f.id === selected.id ? { ...f, title: e.target.value } : f,
                        ),
                      }),
                      { coalesceKey: `feat-title:${selected.id}` },
                    )
                  }
                  className="qs-input text-base font-semibold flex-1 min-w-[180px] max-w-md"
                />
                <EntityBadge id={selected.id} idOnly size="sm" />
                <CopyLinkButton entityId={selected.id} />
                <Select
                  ariaLabel="Feature priority"
                  size="xs"
                  value={selected.priority}
                  onChange={(val) =>
                    updateProject((prev) => ({
                      ...prev,
                      features: prev.features.map((f) =>
                        f.id === selected.id
                          ? { ...f, priority: val as FeatureDef['priority'] }
                          : f,
                      ),
                    }))
                  }
                  options={[
                    { value: 'must', label: 'Must have' },
                    { value: 'should', label: 'Should have' },
                    { value: 'nice', label: 'Nice to have' },
                  ]}
                  className="!w-auto min-w-[126px] min-h-[36px]"
                />
                <Select
                  ariaLabel="Feature kind"
                  size="xs"
                  value={selected.kind ?? 'ui'}
                  onChange={(val) =>
                    updateProject((prev) => ({
                      ...prev,
                      features: prev.features.map((f) =>
                        f.id === selected.id ? { ...f, kind: val as FeatureKind } : f,
                      ),
                    }))
                  }
                  options={FEATURE_KINDS.map((k) => ({
                    value: k,
                    label: FEATURE_KIND_META[k].label,
                  }))}
                  className="!w-auto min-w-[100px] min-h-[36px]"
                />
                <Select
                  ariaLabel="Feature status"
                  size="xs"
                  value={selected.status ?? 'open'}
                  onChange={(val) =>
                    updateProject((prev) => ({
                      ...prev,
                      features: prev.features.map((f) =>
                        f.id === selected.id ? { ...f, status: val as SpecStatus } : f,
                      ),
                    }))
                  }
                  options={SPEC_STATUSES.map((s) => ({
                    value: s,
                    label: SPEC_STATUS_META[s].label,
                  }))}
                  className="!w-auto min-w-[120px] min-h-[36px]"
                />
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteId(selected.id)}
                className="qs-btn qs-btn-danger shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>

            {selected.status === 'superseded' && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-2">
                <MultiLinkPicker
                  label="Replaced by (required for superseded)"
                  selectedIds={selected.replacedBy ?? []}
                  options={replacementOptions.filter((o) => o.id !== selected.id)}
                  placeholder="Pick replacement ID"
                  onChange={(ids) =>
                    updateProject((prev) => ({
                      ...prev,
                      features: prev.features.map((f) =>
                        f.id === selected.id
                          ? { ...f, replacedBy: ids.length > 0 ? ids : undefined }
                          : f,
                      ),
                    }))
                  }
                />
                {(selected.replacedBy ?? []).length === 0 && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-300 font-medium">
                    Audit error: pick at least one replacement entity ID.
                  </p>
                )}
              </div>
            )}

            {/* Optional 1-level Parent Feature picker */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="qs-muted font-medium">Parent Feature:</span>
              <Select
                ariaLabel="Parent feature"
                size="xs"
                disabled={childFeatures.length > 0}
                value={selected.parentFeatureId ?? ''}
                placeholder="Top-level feature"
                onChange={(val) =>
                  updateProject((prev) => ({
                    ...prev,
                    features: prev.features.map((f) =>
                      f.id === selected.id
                        ? { ...f, parentFeatureId: val || undefined }
                        : f,
                    ),
                  }))
                }
                options={[
                  { value: '', label: 'Top-level feature (none)' },
                  ...availableParents.map((p) => ({
                    value: p.id,
                    label: `${p.title} (${p.id})`,
                  })),
                ]}
                className="!w-auto min-w-[210px]"
              />
              {childFeatures.length > 0 && (
                <span className="text-[11px] qs-muted italic">
                  Has {childFeatures.length} sub-feature{childFeatures.length === 1 ? '' : 's'} (max 1 nesting level)
                </span>
              )}
              {!selected.parentFeatureId && (
                <button
                  type="button"
                  onClick={() => addFeature(selected.id)}
                  className="qs-btn !py-1 !px-2 !text-[11px]"
                >
                  <Plus className="w-3 h-3" />
                  Add Sub-Feature
                </button>
              )}
            </div>

            {childFeatures.length > 0 && (
              <div className="rounded-lg border qs-border-subtle qs-surface-2/40 p-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted mr-1">
                  Sub-Features:
                </span>
                {childFeatures.map((child) => (
                  <EntityBadge
                    key={child.id}
                    id={child.id}
                    onClick={() => {
                      setSelectedId('featureId', child.id);
                      setSelectedId('highlightReqId', null);
                      setTagFilter('__ALL__');
                    }}
                  />
                ))}
              </div>
            )}

            <div className="space-y-1.5 min-w-0">
              <span className="text-xs font-semibold uppercase tracking-wider qs-muted block">
                Description
              </span>
              <ReadOnlyTextCard
                ariaLabel="Edit feature description"
                text={selected.description}
                active={descDrawerOpen}
                placeholder="Click to summarize what this feature does (supports @ID mentions)..."
                onClick={() => {
                  setSelectedId('highlightReqId', null);
                  setDescDrawerOpen(true);
                }}
              />
            </div>

            <section className="qs-panel rounded-xl p-4 grid grid-cols-1 lg:grid-cols-3 gap-4">
              <MultiLinkPicker
                label="Roles"
                selectedIds={selected.roleIds}
                options={roleOptions}
                onChange={(ids) =>
                  updateProject((prev) => ({
                    ...prev,
                    features: prev.features.map((f) =>
                      f.id === selected.id ? { ...f, roleIds: ids } : f,
                    ),
                  }))
                }
                placeholder="Add role"
              />
              <MultiLinkPicker
                label="Schemas"
                selectedIds={selected.schemaIds}
                options={schemaOptions}
                onChange={(ids) =>
                  updateProject((prev) => ({
                    ...prev,
                    features: prev.features.map((f) =>
                      f.id === selected.id ? { ...f, schemaIds: ids } : f,
                    ),
                  }))
                }
                placeholder="Add schema"
              />
              <MultiLinkPicker
                label="Resources"
                selectedIds={selected.resourceRefs}
                options={resourceRefOptions}
                onChange={(ids) =>
                  updateProject((prev) => ({
                    ...prev,
                    features: prev.features.map((f) =>
                      f.id === selected.id ? { ...f, resourceRefs: ids } : f,
                    ),
                  }))
                }
                placeholder="Add resource"
              />
            </section>

            {/* Clean selectable Requirements list with tag filtering & grouping */}
            <section className="qs-panel rounded-xl p-4 space-y-3 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
                    Requirements ({selected.requirements.length}
                    {(() => {
                      const doneCount = selected.requirements.filter((r) => r.status === 'done').length;
                      return doneCount > 0 ? ` · ${doneCount} done` : '';
                    })()}
                    )
                  </h3>
                  <p className="text-[11px] qs-muted">
                    Select a requirement to edit details, tags &amp; links in the side panel.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {allTagsInFeature.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setGroupByTag((v) => !v)}
                      className={`qs-btn !py-1 !px-2 !text-xs ${
                        groupByTag ? 'border-cyan-500 text-cyan-600 dark:text-cyan-300' : ''
                      }`}
                    >
                      <Tag className="w-3.5 h-3.5" />
                      Group by Tag
                    </button>
                  )}
                  <button type="button" onClick={addRequirement} className="qs-btn qs-btn-primary !py-1 !text-xs">
                    <Plus className="w-3.5 h-3.5" />
                    Add Requirement
                  </button>
                </div>
              </div>

              {allTagsInFeature.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTagFilter('__ALL__')}
                    className={`px-2 py-0.5 rounded-full text-[11px] border cursor-pointer ${
                      tagFilter === '__ALL__'
                        ? 'bg-cyan-500/20 border-cyan-400 font-semibold'
                        : 'qs-border qs-muted hover:opacity-90'
                    }`}
                  >
                    All ({selected.requirements.length})
                  </button>
                  {allTagsInFeature.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setTagFilter(tag)}
                      className={`px-2 py-0.5 rounded-full text-[11px] border cursor-pointer ${
                        tagFilter === tag
                          ? 'bg-cyan-500/20 border-cyan-400 font-semibold'
                          : 'qs-border qs-muted hover:opacity-90'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                  {hasUntagged && (
                    <button
                      type="button"
                      onClick={() => setTagFilter('__UNTAGGED__')}
                      className={`px-2 py-0.5 rounded-full text-[11px] border cursor-pointer ${
                        tagFilter === '__UNTAGGED__'
                          ? 'bg-cyan-500/20 border-cyan-400 font-semibold'
                          : 'qs-border qs-muted hover:opacity-90'
                      }`}
                    >
                      Untagged
                    </button>
                  )}
                </div>
              )}

              {visibleRequirements.length === 0 ? (
                <p className="text-xs qs-muted italic">
                  {selected.requirements.length === 0
                    ? 'No requirements yet. Add a requirement to begin.'
                    : 'No requirements match the selected tag filter.'}
                </p>
              ) : groupedRequirements ? (
                <div className="space-y-4">
                  {groupedRequirements.map(([groupName, list]) => (
                    <div key={groupName} className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider qs-muted flex items-center gap-1.5">
                        <Tag className="w-3 h-3" />
                        <span>{groupName}</span>
                        <span className="font-mono opacity-75">({list.length})</span>
                      </div>
                      <div className="space-y-2">{list.map(renderRequirementRow)}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-2">{visibleRequirements.map(renderRequirementRow)}</div>
              )}
            </section>

            <BacklinksPanel entityId={selected.id} />
          </div>
        )}
      </div>

      {/* Right pane: Requirement Details inspector (shown only when a requirement is selected) */}
      {selected && selectedReq && (
        <aside
          data-testid="requirement-inspector"
          aria-label="Requirement Details"
          className="w-full xl:w-96 shrink-0 border-t xl:border-t-0 xl:border-l qs-border-subtle qs-panel p-4 sm:p-5 overflow-y-auto space-y-5 min-w-0"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b qs-border-subtle">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-sm font-semibold truncate">Requirement Details</h3>
              <EntityBadge id={selectedReq.id} idOnly />
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <CopyLinkButton entityId={selectedReq.id} />
              <button
                type="button"
                onClick={() => deleteRequirement(selectedReq.id)}
                className="qs-btn qs-btn-danger !p-1.5"
                aria-label={`Delete ${selectedReq.id}`}
                title={`Delete ${selectedReq.id}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedId('highlightReqId', null)}
                className="qs-btn !p-1.5"
                aria-label="Close requirement details"
                title="Close requirement details"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                Status
              </span>
              {(selectedReq.status === 'proposed' || (selectedReq.tags ?? []).includes('needs-review')) && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => approveAndClearReviewTag(selectedReq.id)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-sky-500/50 bg-sky-500/20 text-sky-700 dark:text-sky-200 hover:brightness-110 cursor-pointer"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => verifyAndClearReviewTag(selectedReq.id)}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-emerald-500/50 bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 hover:brightness-110 cursor-pointer"
                  >
                    <Check className="w-2.5 h-2.5" />
                    Verify
                  </button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Requirement status">
              {SPEC_STATUSES.map((s) => {
                const active = (selectedReq.status ?? 'open') === s;
                return (
                  <button
                    key={s}
                    type="button"
                    data-req-inspector-status={s}
                    onClick={() => setRequirementStatus(selectedReq.id, s)}
                    className={`px-2.5 py-1 rounded border text-xs font-medium cursor-pointer transition-colors ${
                      active
                        ? STATUS_STYLE[s]
                        : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
                    }`}
                  >
                    {SPEC_STATUS_META[s].label}
                  </button>
                );
              })}
            </div>
            {selectedReq.status === 'superseded' && (
              <div className="pt-2 space-y-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5">
                <MultiLinkPicker
                  label="Replaced by (required)"
                  popoverAlign="right"
                  selectedIds={selectedReq.replacedBy ?? []}
                  options={replacementOptions.filter((o) => o.id !== selectedReq.id)}
                  placeholder="Pick replacement ID"
                  onChange={(ids) =>
                    updateProject((prev) => ({
                      ...prev,
                      features: prev.features.map((f) =>
                        f.id === selected.id
                          ? {
                              ...f,
                              requirements: f.requirements.map((r) =>
                                r.id === selectedReq.id
                                  ? { ...r, replacedBy: ids.length > 0 ? ids : undefined }
                                  : r,
                              ),
                            }
                          : f,
                      ),
                    }))
                  }
                />
                {(selectedReq.replacedBy ?? []).length === 0 && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-300 font-medium">
                    Pick at least one replacement ID to clear audit error.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5 min-w-0">
            <label
              htmlFor="req-detail-text"
              className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
            >
              Requirement Text
            </label>
            <MentionTextarea
              id="req-detail-text"
              ariaLabel="Requirement text"
              rows={4}
              value={selectedReq.text}
              placeholder="Describe what must happen. Type @ to mention items..."
              onChange={(val) =>
                updateProject(
                  (prev) => ({
                    ...prev,
                    features: prev.features.map((f) =>
                      f.id === selected.id
                        ? {
                            ...f,
                            requirements: f.requirements.map((r) =>
                              r.id === selectedReq.id ? { ...r, text: val } : r,
                            ),
                          }
                        : f,
                    ),
                  }),
                  { coalesceKey: `req-text:${selectedReq.id}` },
                )
              }
            />
          </div>

          {/* Requirement tags / virtual groups */}
          <div className="space-y-2 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
              Tags / Virtual Groups
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(selectedReq.tags ?? []).map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-xs"
                >
                  <Tag className="w-3 h-3 text-cyan-400" />
                  <span>{tag}</span>
                  <button
                    type="button"
                    aria-label={`Remove tag ${tag}`}
                    onClick={() =>
                      updateReqTags(
                        selectedReq.id,
                        (selectedReq.tags ?? []).filter((t) => t !== tag),
                      )
                    }
                    className="hover:text-rose-400 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                aria-label="Add requirement tag"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddTag();
                }}
                placeholder="e.g. Offline, Toolbar..."
                className="qs-input !py-1 !text-xs flex-1 min-w-0"
              />
              <button type="button" onClick={handleAddTag} className="qs-btn !py-1 !px-2 !text-xs shrink-0">
                Add
              </button>
            </div>
            {allTagsInFeature.some((t) => !(selectedReq.tags ?? []).includes(t)) && (
              <div className="flex flex-wrap gap-1">
                {allTagsInFeature
                  .filter((t) => !(selectedReq.tags ?? []).includes(t))
                  .map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => updateReqTags(selectedReq.id, [...(selectedReq.tags ?? []), tag])}
                      className="px-1.5 py-0.5 rounded border border-dashed qs-border text-[10px] qs-muted hover:border-cyan-400 hover:text-cyan-400 cursor-pointer"
                    >
                      + {tag}
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="space-y-4 min-w-0">
            <MultiLinkPicker
              label="Schemas"
              selectedIds={selectedReq.schemaIds}
              options={schemaOptions}
              popoverAlign="right"
              placeholder="Add schema"
              onChange={(ids) =>
                updateProject((prev) => ({
                  ...prev,
                  features: prev.features.map((f) =>
                    f.id === selected.id
                      ? {
                          ...f,
                          requirements: f.requirements.map((r) =>
                            r.id === selectedReq.id ? { ...r, schemaIds: ids } : r,
                          ),
                        }
                      : f,
                  ),
                }))
              }
            />
            <MultiLinkPicker
              label="Resources & Actions"
              selectedIds={selectedReq.resourceRefs}
              options={resourceRefOptions}
              popoverAlign="right"
              placeholder="Add resource"
              onChange={(ids) =>
                updateProject((prev) => ({
                  ...prev,
                  features: prev.features.map((f) =>
                    f.id === selected.id
                      ? {
                          ...f,
                          requirements: f.requirements.map((r) =>
                            r.id === selectedReq.id ? { ...r, resourceRefs: ids } : r,
                          ),
                        }
                      : f,
                  ),
                }))
              }
            />
            <MultiLinkPicker
              label="Roles"
              selectedIds={selectedReq.roleIds}
              options={roleOptions}
              popoverAlign="right"
              placeholder="Add role"
              onChange={(ids) =>
                updateProject((prev) => ({
                  ...prev,
                  features: prev.features.map((f) =>
                    f.id === selected.id
                      ? {
                          ...f,
                          requirements: f.requirements.map((r) =>
                            r.id === selectedReq.id ? { ...r, roleIds: ids } : r,
                          ),
                        }
                      : f,
                  ),
                }))
              }
            />
            <MultiLinkPicker
              label="UI Components"
              selectedIds={selectedReq.componentIds}
              options={componentOptions}
              popoverAlign="right"
              placeholder="Add component"
              onChange={(ids) =>
                updateProject((prev) => ({
                  ...prev,
                  features: prev.features.map((f) =>
                    f.id === selected.id
                      ? {
                          ...f,
                          requirements: f.requirements.map((r) =>
                            r.id === selectedReq.id ? { ...r, componentIds: ids } : r,
                          ),
                        }
                      : f,
                  ),
                }))
              }
            />
          </div>

          <BacklinksPanel entityId={selectedReq.id} />
        </aside>
      )}

      <EditorDrawer
        open={Boolean(selected && descDrawerOpen)}
        onClose={() => setDescDrawerOpen(false)}
        eyebrow={selected?.title ?? 'Feature'}
        title="Feature Description"
        badgeId={selected?.id}
      >
        {selected && (
          <div className="space-y-1.5">
            <label
              htmlFor="drawer-feature-desc"
              className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
            >
              Description
            </label>
            <MentionTextarea
              id="drawer-feature-desc"
              ariaLabel="Feature description"
              rows={7}
              autoFocus
              placeholder="Summarize what this feature does. Type @ to mention schemas, roles, or resources..."
              value={selected.description}
              onChange={(val) =>
                updateProject(
                  (prev) => ({
                    ...prev,
                    features: prev.features.map((f) =>
                      f.id === selected.id ? { ...f, description: val } : f,
                    ),
                  }),
                  { coalesceKey: `feat-desc:${selected.id}` },
                )
              }
            />
          </div>
        )}
      </EditorDrawer>

      <SafeDeleteModal
        entityId={pendingDeleteId}
        entityTitle={project.features.find((f) => f.id === pendingDeleteId)?.title}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
