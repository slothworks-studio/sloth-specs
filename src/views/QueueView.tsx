import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  Download,
  FilePlus2,
  GitPullRequestDraft,
  Pencil,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import type { WorkItem, WorkItemKind, WorkItemStatus } from '../model/types';
import {
  exportWorkQueueJsonFile,
  importWorkQueueJsonFile,
} from '../store/storage';
import { EntityBadge } from '../components/common/EntityBadge';
import { CopyLinkButton } from '../components/common/CopyLinkButton';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { AutoGrowTextarea, MentionTextarea } from '../components/common/MentionInput';
import { MarkdownText } from '../components/common/MarkdownText';
import { MultiLinkPicker, type LinkOption } from '../components/common/MultiLinkPicker';
import { PromptPreviewModal } from '../components/common/PromptPreviewModal';
import { DragHandle, usePointerReorder } from '../components/common/usePointerReorder';

const KIND_META: Record<
  WorkItemKind,
  { label: string; style: string; icon: React.FC<{ className?: string }> }
> = {
  bug: {
    label: 'Bug',
    style: 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/40',
    icon: Bug,
  },
  change: {
    label: 'Change',
    style: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/40',
    icon: GitPullRequestDraft,
  },
  draft: {
    label: 'Draft',
    style: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/40',
    icon: FilePlus2,
  },
};

const STATUS_META: Record<WorkItemStatus, { label: string; style: string }> = {
  open: {
    label: 'Open',
    style: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/40',
  },
  queued: {
    label: 'Queued',
    style: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40',
  },
  in_progress: {
    label: 'In Progress',
    style: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/40',
  },
  done: {
    label: 'Done',
    style: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40',
  },
};

const STATUS_LIST: WorkItemStatus[] = ['open', 'queued', 'in_progress', 'done'];
const KIND_LIST: WorkItemKind[] = ['bug', 'change', 'draft'];

export const QueueView: React.FC = () => {
  const {
    project,
    traceIndex,
    selectedIds: globalSelectedIds,
    jumpToEntity,
    folderStatus,
    folderName,
    workItems,
    workItemCounter,
    addWorkItem,
    updateWorkItem,
    cycleWorkItemStatus,
    setWorkItemsStatus,
    reorderWorkItems,
    deleteWorkItem,
    clearDoneWorkItems,
    replaceWorkQueue,
    pushToast,
  } = useProjectStore();

  const [kindFilter, setKindFilter] = useState<'all' | WorkItemKind>('all');
  const [hideDone, setHideDone] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [promptItems, setPromptItems] = useState<WorkItem[] | null>(null);
  const [focusNewId, setFocusNewId] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const lastHandledDeepLinkRef = useRef<string | null>(null);

  const editingItem = workItems.find((w) => w.id === editingId) ?? null;

  useEffect(() => {
    if (!focusNewId || editingId !== focusNewId) return;
    if (titleInputRef.current) {
      titleInputRef.current.focus();
      setFocusNewId(null);
    }
  }, [focusNewId, editingId]);

  // Open the work item referenced by a WI-XX deep link (once per navigation, never re-opening on edits)
  useEffect(() => {
    const targetId = globalSelectedIds.highlightEntityId;
    if (!targetId || !targetId.startsWith('WI-')) {
      lastHandledDeepLinkRef.current = null;
      return;
    }
    if (lastHandledDeepLinkRef.current === targetId) return;
    if (workItems.some((w) => w.id === targetId)) {
      lastHandledDeepLinkRef.current = targetId;
      setEditingId(targetId);
    }
  }, [globalSelectedIds.highlightEntityId, workItems]);

  // Drop stale checked IDs after deletion or project switch
  useEffect(() => {
    const valid = new Set(workItems.map((i) => i.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => valid.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [workItems]);

  const linkOptions: LinkOption[] = useMemo(() => {
    const opts: LinkOption[] = [];
    for (const feat of project.features) {
      opts.push({ id: feat.id, label: feat.title });
      for (const req of feat.requirements) {
        const snippet = req.text.replace(/\s+/g, ' ').trim().slice(0, 48);
        opts.push({ id: req.id, label: snippet || feat.title });
      }
    }
    for (const sch of project.schemas) {
      opts.push({ id: sch.id, label: sch.title });
    }
    for (const res of project.resources) {
      opts.push({ id: res.id, label: res.title });
      for (const fn of res.functions) {
        opts.push({ id: `${res.id}.${fn.name}`, label: `${res.title} · ${fn.name}()` });
      }
    }
    for (const shl of project.shells) {
      opts.push({ id: shl.id, label: shl.title });
    }
    for (const cmp of project.components) {
      opts.push({ id: cmp.id, label: cmp.title });
    }
    for (const rule of project.designSystem?.rules ?? []) {
      opts.push({ id: rule.id, label: rule.title });
    }
    for (const adr of project.overview.decisions) {
      opts.push({ id: adr.id, label: adr.title });
    }
    for (const mod of project.modules) {
      opts.push({ id: mod.id, label: mod.title });
    }
    for (const page of project.pages ?? []) {
      opts.push({ id: page.id, label: page.title || page.id });
    }
    for (const scr of project.scripts ?? []) {
      opts.push({ id: scr.id, label: scr.name || scr.id });
    }
    return opts;
  }, [project]);

  const visibleItems = useMemo(() => {
    return workItems.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (hideDone && item.status === 'done') return false;
      return true;
    });
  }, [workItems, kindFilter, hideDone]);

  const doneCount = useMemo(
    () => workItems.filter((i) => i.status === 'done').length,
    [workItems],
  );

  const reorderDisabled = kindFilter !== 'all' || hideDone;
  const reorder = usePointerReorder(
    workItems.map((i) => i.id),
    (from, to) => reorderWorkItems(from, to),
    reorderDisabled,
  );

  const handleAdd = (kind: WorkItemKind) => {
    const id = addWorkItem(kind);
    if (kindFilter !== 'all' && kindFilter !== kind) {
      setKindFilter('all');
    }
    setEditingId(id);
    setFocusNewId(id);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const selectAllOpen = () => {
    setSelectedIds(
      visibleItems.filter((i) => i.status !== 'done').map((i) => i.id),
    );
  };

  const handleGenerateBatchPrompt = () => {
    const targets =
      selectedIds.length > 0
        ? workItems.filter((i) => selectedIds.includes(i.id))
        : visibleItems.filter((i) => i.status !== 'done');
    if (targets.length === 0) {
      pushToast('Add or select at least one work item first.', 'info');
      return;
    }
    setPromptItems(targets);
  };

  const handleImportQueue = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await importWorkQueueJsonFile(file, project.id);
    if (!res.ok) {
      pushToast(`Queue import failed: ${res.error}`, 'error');
      return;
    }
    replaceWorkQueue({ counter: res.record.counter, items: res.record.items });
    pushToast(`Imported ${res.record.items.length} work item${res.record.items.length === 1 ? '' : 's'}`, 'success');
  };

  const promptTargetCount =
    selectedIds.length > 0
      ? selectedIds.length
      : visibleItems.filter((i) => i.status !== 'done').length;

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 min-w-0">
      <div className="max-w-5xl space-y-5 min-w-0">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Work Queue</h2>
            <p className="text-xs qs-muted mt-0.5">
              {folderStatus === 'linked' && folderName ? (
                <>
                  Synced locally to{' '}
                  <code className="font-mono">{folderName}/.sloth-specs/work-queue.json</code>{' '}
                  (gitignored) + <code className="font-mono">IndexedDB</code> — never touches{' '}
                  <code className="font-mono">docs/sloth-specs.json</code> or Git.
                </>
              ) : (
                <>
                  Browser-local scratchpad for bugs, proposed changes, and requirement drafts — stored in{' '}
                  <code className="font-mono">IndexedDB</code> only (links to gitignored{' '}
                  <code className="font-mono">.sloth-specs/work-queue.json</code> when a folder is connected).
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleAdd('bug')}
              className="qs-btn !py-1.5 !px-2.5 !text-xs border-rose-500/45 text-rose-700 dark:text-rose-300"
            >
              <Bug className="w-3.5 h-3.5" />
              Bug
            </button>
            <button
              type="button"
              onClick={() => handleAdd('change')}
              className="qs-btn !py-1.5 !px-2.5 !text-xs border-cyan-500/45 text-cyan-700 dark:text-cyan-300"
            >
              <GitPullRequestDraft className="w-3.5 h-3.5" />
              Change
            </button>
            <button
              type="button"
              onClick={() => handleAdd('draft')}
              className="qs-btn !py-1.5 !px-2.5 !text-xs border-violet-500/45 text-violet-700 dark:text-violet-300"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Draft
            </button>
          </div>
        </div>

        {/* Filter & Batch Prompt toolbar */}
        <div className="qs-panel rounded-xl border qs-border-subtle p-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', ...KIND_LIST] as const).map((k) => {
              const active = kindFilter === k;
              const label =
                k === 'all'
                  ? `All (${workItems.length})`
                  : `${KIND_META[k].label}s (${workItems.filter((i) => i.kind === k).length})`;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-700 dark:text-cyan-200'
                      : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
                  }`}
                >
                  {label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setHideDone((v) => !v)}
              className={`px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer transition-colors ${
                hideDone
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-700 dark:text-emerald-300'
                  : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
              }`}
            >
              Hide Done{doneCount > 0 ? ` (${doneCount})` : ''}
            </button>

            {doneCount > 0 && (
              <button
                type="button"
                onClick={clearDoneWorkItems}
                className="qs-btn qs-btn-danger !py-1 !px-2 !text-[11px]"
              >
                <Trash2 className="w-3 h-3" />
                Clear Done
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {visibleItems.length > 0 && (
              <button
                type="button"
                onClick={selectedIds.length > 0 ? () => setSelectedIds([]) : selectAllOpen}
                className="qs-btn !py-1 !px-2 !text-[11px]"
              >
                {selectedIds.length > 0 ? `Clear (${selectedIds.length})` : 'Select Open'}
              </button>
            )}

            <button
              type="button"
              data-testid="generate-prompt-btn"
              disabled={promptTargetCount === 0}
              onClick={handleGenerateBatchPrompt}
              className="qs-btn qs-btn-primary !py-1 !px-2.5 !text-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Generate Prompt{promptTargetCount > 0 ? ` (${promptTargetCount})` : ''}
            </button>

            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleImportQueue(e)}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="qs-btn !p-1.5"
              title="Import local Queue JSON backup"
              aria-label="Import queue JSON"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={workItems.length === 0}
              onClick={() => {
                exportWorkQueueJsonFile(project.slug, {
                  projectId: project.id,
                  counter: workItemCounter,
                  items: workItems,
                });
                pushToast(`Exported ${project.slug}-work-queue.json`, 'success');
              }}
              className="qs-btn !p-1.5"
              title="Export local Queue JSON backup"
              aria-label="Export queue JSON"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Work item cards */}
        {visibleItems.length === 0 ? (
          <div className="qs-panel rounded-xl p-8 text-center space-y-3">
            <p className="text-xs qs-muted italic">
              {workItems.length === 0
                ? 'Queue is empty. Log a Bug against existing @REQ IDs, describe a Change to audit before building, or drop a rough Draft for an agent to formalize.'
                : 'No items match the current filter.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleItems.map((item) => {
              const fullIdx = workItems.findIndex((i) => i.id === item.id);
              const dragItem = reorder.getItemProps(item.id, fullIdx);
              const kMeta = KIND_META[item.kind];
              const sMeta = STATUS_META[item.status];
              const KindIcon = kMeta.icon;
              const isChecked = selectedIds.includes(item.id);
              const isActive = editingId === item.id;

              return (
                <div
                  key={item.id}
                  ref={dragItem.ref}
                  style={dragItem.style}
                  data-dragging={dragItem['data-dragging']}
                  data-work-item={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setEditingId(item.id)}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                      e.preventDefault();
                      setEditingId(item.id);
                    }
                  }}
                  className={`group qs-panel rounded-xl border p-4 cursor-pointer transition-colors flex items-start gap-2.5 min-w-0 ${
                    isActive
                      ? 'border-cyan-500/60 bg-cyan-500/10'
                      : isChecked
                        ? 'border-cyan-400/70 bg-cyan-500/5'
                        : 'qs-border-subtle hover:border-cyan-500/40'
                  } ${item.status === 'done' ? 'opacity-70' : ''} ${dragItem.className}`}
                >
                  <DragHandle
                    {...reorder.getHandleProps(item.id, fullIdx)}
                    className="mt-0.5"
                  />

                  <input
                    type="checkbox"
                    aria-label={`Select ${item.id}`}
                    checked={isChecked}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleSelect(item.id)}
                    className="mt-1 accent-cyan-500 cursor-pointer shrink-0"
                  />

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${kMeta.style}`}
                        >
                          <KindIcon className="w-3 h-3" />
                          {kMeta.label}
                        </span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded qs-surface-2 border qs-border-subtle qs-muted shrink-0">
                          {item.id}
                        </span>
                        <h3 className="text-sm font-semibold truncate">
                          {item.title.trim() || `Untitled ${kMeta.label.toLowerCase()}`}
                        </h3>
                      </div>

                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          data-status-toggle={item.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            cycleWorkItemStatus(item.id);
                          }}
                          aria-label={`Cycle status for ${item.title || item.id} (currently ${sMeta.label})`}
                          title="Click to cycle status (Open → Queued → In Progress → Done)"
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-full border shrink-0 cursor-pointer transition hover:brightness-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 ${sMeta.style}`}
                        >
                          {sMeta.label}
                        </button>
                        <button
                          type="button"
                          data-item-prompt={item.id}
                          onClick={() => setPromptItems([item])}
                          aria-label={`Generate prompt for ${item.id}`}
                          title="Generate agent prompt for this item"
                          className="qs-btn !p-1"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                        </button>
                        <CopyLinkButton entityId={item.id} />
                        <Pencil
                          aria-hidden="true"
                          className={`w-3.5 h-3.5 qs-muted transition-opacity ${
                            isActive
                              ? 'opacity-100 text-cyan-400'
                              : 'opacity-40 group-hover:opacity-100 group-hover:text-cyan-400'
                          }`}
                        />
                      </div>
                    </div>

                    {item.description.trim() ? (
                      <div className="text-xs leading-relaxed">
                        <MarkdownText text={item.description} />
                      </div>
                    ) : (
                      <p className="text-xs qs-muted italic">No description yet — click to edit.</p>
                    )}

                    {item.expectedBehavior?.trim() ? (
                      <div className="text-[11px] rounded-lg border qs-border-subtle qs-surface-2/40 px-2.5 py-1.5">
                        <span className="font-semibold uppercase tracking-wider qs-muted mr-1.5 text-[10px]">
                          Expected:
                        </span>
                        <span>{item.expectedBehavior.trim()}</span>
                      </div>
                    ) : null}

                    {item.resolutionNote?.trim() ? (
                      <div className="text-[11px] rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5">
                        <span className="font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 mr-1.5 text-[10px]">
                          Resolution:
                        </span>
                        <span>{item.resolutionNote.trim()}</span>
                      </div>
                    ) : null}

                    {item.linkedIds.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {item.linkedIds.map((id) => {
                          const broken = !traceIndex.entityMap.has(id);
                          return (
                            <EntityBadge
                              key={id}
                              id={id}
                              broken={broken}
                              onClick={!broken ? () => jumpToEntity(id) : undefined}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Editor Drawer */}
      <EditorDrawer
        open={editingItem !== null}
        onClose={() => setEditingId(null)}
        eyebrow={editingItem ? `${KIND_META[editingItem.kind].label} · ${editingItem.id}` : 'Work Item'}
        title={editingItem?.title.trim() || 'Edit Work Item'}
        onDelete={editingItem ? () => { deleteWorkItem(editingItem.id); setEditingId(null); } : undefined}
        deleteLabel="Delete item"
        onAddAnother={editingItem ? () => handleAdd(editingItem.kind) : undefined}
        addAnotherLabel={editingItem ? `Add ${KIND_META[editingItem.kind].label}` : undefined}
      >
        {editingItem && (
          <div className="space-y-4">
            {/* Kind & Status segmented selectors (no unstyled <select>) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                  Kind
                </span>
                <div className="flex flex-wrap gap-1">
                  {KIND_LIST.map((k) => {
                    const active = editingItem.kind === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => updateWorkItem(editingItem.id, { kind: k })}
                        className={`px-2 py-1 rounded border text-xs font-medium cursor-pointer ${
                          active
                            ? KIND_META[k].style
                            : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
                        }`}
                      >
                        {KIND_META[k].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider qs-muted block">
                  Status
                </span>
                <div className="flex flex-wrap gap-1">
                  {STATUS_LIST.map((s) => {
                    const active = editingItem.status === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => updateWorkItem(editingItem.id, { status: s })}
                        className={`px-2 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                          active
                            ? STATUS_META[s].style
                            : 'qs-border-subtle qs-muted hover:bg-slate-500/10'
                        }`}
                      >
                        {STATUS_META[s].label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="drawer-wi-title"
                  className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
                >
                  Title
                </label>
                <CopyLinkButton entityId={editingItem.id} />
              </div>
              <input
                ref={titleInputRef}
                id="drawer-wi-title"
                type="text"
                aria-label="Work item title"
                value={editingItem.title}
                onChange={(e) => updateWorkItem(editingItem.id, { title: e.target.value })}
                placeholder={
                  editingItem.kind === 'bug'
                    ? 'e.g. Divide by zero leaves stale operator indicator'
                    : editingItem.kind === 'change'
                      ? 'e.g. Add length & weight unit converter panel'
                      : 'e.g. Rough notes for keyboard history search'
                }
                className="qs-input font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-wi-desc"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Description (Markdown + @ID mentions)
              </label>
              <MentionTextarea
                id="drawer-wi-desc"
                ariaLabel="Work item description"
                rows={5}
                value={editingItem.description}
                onChange={(val) => updateWorkItem(editingItem.id, { description: val })}
                placeholder="Describe the bug, proposed change, or rough requirement notes. Type @ to link specs..."
              />
            </div>

            {editingItem.kind === 'bug' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="drawer-wi-expected"
                  className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
                >
                  Expected Behavior / Repro Steps
                </label>
                <AutoGrowTextarea
                  id="drawer-wi-expected"
                  ariaLabel="Expected behavior"
                  minRows={3}
                  value={editingItem.expectedBehavior ?? ''}
                  onChange={(val) =>
                    updateWorkItem(editingItem.id, { expectedBehavior: val })
                  }
                  placeholder="Steps to reproduce and what should happen instead..."
                />
              </div>
            )}

            <MultiLinkPicker
              label="Tagged Requirements & Spec Items"
              selectedIds={editingItem.linkedIds}
              options={linkOptions}
              placeholder="Tag @REQ, @FEAT, @SCH..."
              onChange={(ids) => updateWorkItem(editingItem.id, { linkedIds: ids })}
            />

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-wi-resolution"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Resolution / Spec Notes (optional)
              </label>
              <MentionTextarea
                id="drawer-wi-resolution"
                ariaLabel="Resolution notes"
                rows={3}
                value={editingItem.resolutionNote ?? ''}
                onChange={(val) => updateWorkItem(editingItem.id, { resolutionNote: val })}
                placeholder="Optional note on how it was fixed or which IDs were updated..."
              />
            </div>
          </div>
        )}
      </EditorDrawer>

      <PromptPreviewModal
        open={promptItems !== null}
        project={project}
        items={promptItems ?? []}
        onClose={() => setPromptItems(null)}
        onCopySuccess={(ids, mark) => {
          if (mark && ids.length > 0) {
            setWorkItemsStatus(ids, 'in_progress');
            pushToast(`Copied prompt & marked ${ids.length} item${ids.length === 1 ? '' : 's'} In Progress`, 'success');
          } else {
            pushToast(`Copied agent prompt (${ids.length} item${ids.length === 1 ? '' : 's'})`, 'success');
          }
        }}
      />
    </div>
  );
};
