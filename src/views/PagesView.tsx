import React, { useEffect, useRef, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { nextId } from '../model/ids';
import type { DocPageDef } from '../model/types';
import { EntityBadge } from '../components/common/EntityBadge';
import { CopyLinkButton } from '../components/common/CopyLinkButton';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { MentionTextarea } from '../components/common/MentionInput';
import { MarkdownText } from '../components/common/MarkdownText';
import { BacklinksPanel } from '../components/common/BacklinksPanel';
import { arrayMove, DragHandle, usePointerReorder } from '../components/common/usePointerReorder';

export const PagesView: React.FC = () => {
  const { project, updateProject, selectedIds } = useProjectStore();
  const pages = project.pages ?? [];
  const [editingId, setEditingId] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [focusNewId, setFocusNewId] = useState<string | null>(null);

  const editingPage = pages.find((p) => p.id === editingId) ?? null;

  useEffect(() => {
    if (!focusNewId || editingId !== focusNewId) return;
    if (titleInputRef.current) {
      titleInputRef.current.focus();
      setFocusNewId(null);
    }
  }, [focusNewId, editingId]);

  const reorder = usePointerReorder(
    pages.map((p) => p.id),
    (from, to) =>
      updateProject((prev) => ({
        ...prev,
        pages: arrayMove(prev.pages ?? [], from, to),
      })),
  );

  const addPage = () => {
    const { id: createdId, counters: nextCounters } = nextId(project.counters, 'DOC');
    const newPage: DocPageDef = {
      id: createdId,
      title: '',
      summary: '',
      content: '',
    };
    updateProject((prev) => ({
      ...prev,
      counters: {
        ...prev.counters,
        DOC: Math.max(prev.counters.DOC ?? 0, nextCounters.DOC),
      },
      pages: [...(prev.pages ?? []), newPage],
    }));
    setEditingId(createdId);
    setFocusNewId(createdId);
  };

  const updatePage = (
    pageId: string,
    patch: Partial<Pick<DocPageDef, 'title' | 'summary' | 'content'>>,
    coalesceKey?: string,
  ) => {
    updateProject(
      (prev) => ({
        ...prev,
        pages: (prev.pages ?? []).map((p) =>
          p.id === pageId ? { ...p, ...patch } : p,
        ),
      }),
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const deletePage = (pageId: string) => {
    updateProject((prev) => ({
      ...prev,
      pages: (prev.pages ?? []).filter((p) => p.id !== pageId),
    }));
    if (editingId === pageId) {
      setEditingId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 min-w-0">
      <div className="max-w-5xl space-y-5 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Additional Pages</h2>
            <p className="text-xs qs-muted mt-0.5">
              Catch-all Markdown docs exported under <code className="font-mono">docs/pages/</code> and
              linked automatically from <code className="font-mono">AGENTS.md</code> under Additional Details.
              Click any card to edit in the side drawer, or drag handles to reorder.
            </p>
          </div>
          <button type="button" onClick={addPage} className="qs-btn qs-btn-primary !py-1.5 !text-xs shrink-0">
            <Plus className="w-3.5 h-3.5" />
            Add Page
          </button>
        </div>

        {pages.length === 0 ? (
          <div className="qs-panel rounded-xl p-8 text-center space-y-3">
            <p className="text-xs qs-muted italic">
              No additional pages yet. Use Pages for keyboard guides, runbooks, edge-case notes, or
              extra context agents should read.
            </p>
            <button type="button" onClick={addPage} className="qs-btn qs-btn-primary !py-1.5 !text-xs">
              <Plus className="w-3.5 h-3.5" />
              Add Page
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {pages.map((page, idx) => {
              const dragItem = reorder.getItemProps(page.id, idx);
              const isHighlighted = selectedIds.highlightEntityId === page.id;
              const isActive = editingId === page.id;
              return (
                <div
                  key={page.id}
                  ref={dragItem.ref}
                  style={dragItem.style}
                  data-dragging={dragItem['data-dragging']}
                  data-page-card={page.id}
                  data-entity-target={page.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setEditingId(page.id)}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                      e.preventDefault();
                      setEditingId(page.id);
                    }
                  }}
                  className={`group qs-panel rounded-xl border p-4 cursor-pointer transition-colors flex items-start gap-2.5 min-w-0 ${
                    isHighlighted
                      ? 'border-cyan-400 ring-1 ring-cyan-400/50 bg-cyan-500/8'
                      : isActive
                        ? 'border-cyan-500/60 bg-cyan-500/10'
                        : 'qs-border-subtle hover:border-cyan-500/40'
                  } ${dragItem.className}`}
                >
                  <DragHandle {...reorder.getHandleProps(page.id, idx)} className="mt-0.5" />
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <EntityBadge id={page.id} idOnly />
                        <h3 className="text-sm font-semibold truncate">
                          {page.title.trim() || 'Untitled page'}
                        </h3>
                      </div>
                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <CopyLinkButton entityId={page.id} />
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

                    {page.summary.trim() ? (
                      <div className="text-xs qs-muted leading-relaxed">
                        <MarkdownText text={page.summary} />
                      </div>
                    ) : null}

                    {page.content.trim() ? (
                      <div className="text-xs leading-relaxed pt-1 border-t qs-border-subtle line-clamp-6">
                        <MarkdownText text={page.content} />
                      </div>
                    ) : (
                      <p className="text-xs qs-muted italic pt-1 border-t qs-border-subtle">
                        No content yet — click to write Markdown.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <EditorDrawer
        open={editingPage !== null}
        onClose={() => setEditingId(null)}
        eyebrow="Additional Page"
        title={editingPage?.title.trim() || 'Edit Page'}
        badgeId={editingPage?.id}
        onDelete={editingPage ? () => deletePage(editingPage.id) : undefined}
        deleteLabel="Delete page"
        onAddAnother={addPage}
        addAnotherLabel="Add Page"
      >
        {editingPage && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="drawer-page-title"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Page Title
              </label>
              <input
                ref={titleInputRef}
                id="drawer-page-title"
                type="text"
                aria-label="Page title"
                value={editingPage.title}
                onChange={(e) =>
                  updatePage(editingPage.id, { title: e.target.value }, `page-title:${editingPage.id}`)
                }
                placeholder="e.g. Keyboard Shortcuts, Deployment Runbook..."
                className="qs-input font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-page-summary"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Summary
              </label>
              <input
                id="drawer-page-summary"
                type="text"
                aria-label="Page summary"
                value={editingPage.summary}
                onChange={(e) =>
                  updatePage(
                    editingPage.id,
                    { summary: e.target.value },
                    `page-summary:${editingPage.id}`,
                  )
                }
                placeholder="Short one-line description shown in AGENTS.md..."
                className="qs-input text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-page-content"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Content (Markdown + @ID mentions)
              </label>
              <MentionTextarea
                id="drawer-page-content"
                ariaLabel="Page content"
                rows={10}
                value={editingPage.content}
                onChange={(val) =>
                  updatePage(editingPage.id, { content: val }, `page-content:${editingPage.id}`)
                }
                placeholder="Write Markdown notes, tables, checklists, or runbook steps. Type @ to mention entities..."
              />
            </div>

            <BacklinksPanel entityId={editingPage.id} />
          </div>
        )}
      </EditorDrawer>
    </div>
  );
};
