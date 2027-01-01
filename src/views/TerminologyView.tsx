import React, { useEffect, useRef, useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { makeTermId } from '../model/ids';
import type { TerminologyEntry } from '../model/types';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { AutoGrowTextarea } from '../components/common/MentionInput';
import { MarkdownText } from '../components/common/MarkdownText';
import { arrayMove, DragHandle, usePointerReorder } from '../components/common/usePointerReorder';

export const TerminologyView: React.FC = () => {
  const { project, updateProject } = useProjectStore();
  const terms = project.terminology ?? [];
  const [editingId, setEditingId] = useState<string | null>(null);
  const termInputRef = useRef<HTMLInputElement | null>(null);
  const [focusNewId, setFocusNewId] = useState<string | null>(null);

  const editingTerm = terms.find((entry) => entry.id === editingId) ?? null;

  useEffect(() => {
    if (!focusNewId || editingId !== focusNewId) return;
    if (termInputRef.current) {
      termInputRef.current.focus();
      setFocusNewId(null);
    }
  }, [focusNewId, editingId]);

  const reorder = usePointerReorder(
    terms.map((t) => t.id),
    (from, to) =>
      updateProject((prev) => ({
        ...prev,
        terminology: arrayMove(prev.terminology ?? [], from, to),
      })),
  );

  const addTerm = () => {
    const newId = makeTermId();
    const newEntry: TerminologyEntry = { id: newId, term: '', meaning: '' };
    updateProject((prev) => ({
      ...prev,
      terminology: [...(prev.terminology ?? []), newEntry],
    }));
    setEditingId(newId);
    setFocusNewId(newId);
  };

  const updateTerm = (
    termId: string,
    patch: Partial<Pick<TerminologyEntry, 'term' | 'meaning'>>,
    coalesceKey?: string,
  ) => {
    updateProject(
      (prev) => ({
        ...prev,
        terminology: (prev.terminology ?? []).map((entry) =>
          entry.id === termId ? { ...entry, ...patch } : entry,
        ),
      }),
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const deleteTerm = (termId: string) => {
    updateProject((prev) => ({
      ...prev,
      terminology: (prev.terminology ?? []).filter((entry) => entry.id !== termId),
    }));
    if (editingId === termId) {
      setEditingId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 min-w-0">
      <div className="max-w-5xl space-y-5 min-w-0">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Terminology</h2>
          <p className="text-xs qs-muted mt-0.5">
            Standalone list of project terms and their meanings. Click any row to edit in the side drawer, or drag handles to reorder. Terms are not linked elsewhere and export to{' '}
            <code className="font-mono">docs/terminology.md</code>.
          </p>
        </div>

        <section className="qs-panel rounded-xl overflow-hidden min-w-0">
          <div className="px-4 py-2.5 border-b qs-border-subtle flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider qs-muted">
                Terms ({terms.length})
              </h3>
              <p className="text-[11px] qs-muted">
                Define domain vocabulary, acronyms, and plain-language meanings.
              </p>
            </div>
            <button type="button" onClick={addTerm} className="qs-btn qs-btn-primary !py-1 !text-xs">
              <Plus className="w-3.5 h-3.5" />
              Add Term
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs min-w-[520px]">
              <thead>
                <tr className="border-b qs-border-subtle qs-surface-2/60 text-[11px] uppercase tracking-wider qs-muted">
                  <th className="py-2 pl-3 pr-1 w-9" aria-label="Reorder" />
                  <th className="py-2 px-3 w-52 sm:w-64">Term</th>
                  <th className="py-2 px-3">Meaning</th>
                  <th className="py-2 pl-1 pr-3 w-10" aria-label="Edit" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-500/15">
                {terms.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center qs-muted italic">
                      No terms yet. Click Add Term below.
                    </td>
                  </tr>
                ) : (
                  terms.map((entry, idx) => {
                    const dragItem = reorder.getItemProps(entry.id, idx);
                    const isActive = editingId === entry.id;
                    return (
                      <tr
                        key={entry.id}
                        ref={dragItem.ref}
                        style={dragItem.style}
                        data-dragging={dragItem['data-dragging']}
                        data-terminology-row={entry.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setEditingId(entry.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setEditingId(entry.id);
                          }
                        }}
                        className={`group align-top cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-cyan-500/12'
                            : 'hover:bg-cyan-500/5'
                        } ${dragItem.className}`}
                      >
                        <td className="py-2.5 pl-3 pr-1 align-top">
                          <DragHandle {...reorder.getHandleProps(entry.id, idx)} />
                        </td>
                        <td className="py-3 px-3 font-semibold text-sm leading-snug break-words">
                          {entry.term.trim() ? (
                            entry.term
                          ) : (
                            <span className="italic font-normal qs-muted text-xs">Untitled term</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-sm leading-relaxed break-words">
                          {entry.meaning.trim() ? (
                            <MarkdownText text={entry.meaning} enableMentions={false} />
                          ) : (
                            <span className="italic qs-muted text-xs">No meaning yet — click to edit</span>
                          )}
                        </td>
                        <td className="py-3 pl-1 pr-3 text-right">
                          <Pencil
                            aria-hidden="true"
                            className={`w-3.5 h-3.5 inline-block qs-muted transition-opacity ${
                              isActive ? 'opacity-100 text-cyan-400' : 'opacity-35 group-hover:opacity-100 group-hover:text-cyan-400'
                            }`}
                          />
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
              onClick={addTerm}
              className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Term
            </button>
          </div>
        </section>
      </div>

      <EditorDrawer
        open={editingTerm !== null}
        onClose={() => setEditingId(null)}
        eyebrow="Terminology"
        title={editingTerm?.term.trim() || 'Edit Term'}
        onDelete={editingTerm ? () => deleteTerm(editingTerm.id) : undefined}
        deleteLabel="Delete term"
        onAddAnother={addTerm}
        addAnotherLabel="Add Term"
      >
        {editingTerm && (
          <>
            <div className="space-y-1.5">
              <label
                htmlFor="drawer-term-input"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Term
              </label>
              <input
                ref={termInputRef}
                id="drawer-term-input"
                type="text"
                aria-label="Term"
                value={editingTerm.term}
                onChange={(e) =>
                  updateTerm(editingTerm.id, { term: e.target.value }, `term-name:${editingTerm.id}`)
                }
                placeholder="Term or acronym"
                className="qs-input font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-term-meaning"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Meaning
              </label>
              <AutoGrowTextarea
                id="drawer-term-meaning"
                ariaLabel="Meaning"
                minRows={6}
                value={editingTerm.meaning}
                onChange={(val) =>
                  updateTerm(editingTerm.id, { meaning: val }, `term-meaning:${editingTerm.id}`)
                }
                placeholder="Plain-language meaning..."
              />
              <p className="text-[11px] qs-muted">
                Terms stay plain text and are not linked to other entities or checked by Health Audit.
              </p>
            </div>
          </>
        )}
      </EditorDrawer>
    </div>
  );
};
