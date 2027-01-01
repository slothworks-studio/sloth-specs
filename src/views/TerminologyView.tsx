import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { makeTermId } from '../model/ids';
import type { TerminologyEntry } from '../model/types';

export const TerminologyView: React.FC = () => {
  const { project, updateProject } = useProjectStore();
  const terms = project.terminology ?? [];
  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingFocusId) return;
    const input = inputRefs.current.get(pendingFocusId);
    if (input) {
      input.focus();
      setPendingFocusId(null);
    }
  }, [pendingFocusId, terms]);

  const addTerm = () => {
    const newId = makeTermId();
    const newEntry: TerminologyEntry = { id: newId, term: '', meaning: '' };
    updateProject((prev) => ({
      ...prev,
      terminology: [...(prev.terminology ?? []), newEntry],
    }));
    setPendingFocusId(newId);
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

  const moveTerm = (idx: number, dir: -1 | 1) => {
    updateProject((prev) => {
      const list = prev.terminology ?? [];
      const target = idx + dir;
      if (target < 0 || target >= list.length) return prev;
      const next = [...list];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...prev, terminology: next };
    });
  };

  const deleteTerm = (termId: string) => {
    updateProject((prev) => ({
      ...prev,
      terminology: (prev.terminology ?? []).filter((entry) => entry.id !== termId),
    }));
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 min-w-0">
      <div className="max-w-5xl space-y-5 min-w-0">
        <div>
          <h2 className="text-lg font-bold tracking-tight">Terminology</h2>
          <p className="text-xs qs-muted mt-0.5">
            Standalone list of project terms and their meanings. Terms are not linked or referenced elsewhere and export to{' '}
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
            <table className="w-full text-left border-collapse text-xs min-w-[560px]">
              <thead>
                <tr className="border-b qs-border-subtle qs-surface-2/60 text-[11px] uppercase tracking-wider qs-muted">
                  <th className="py-2 pl-4 pr-2 w-56 sm:w-64">Term</th>
                  <th className="py-2 px-2">Meaning</th>
                  <th className="py-2 pl-2 pr-3 w-28 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-500/15">
                {terms.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center qs-muted italic">
                      No terms yet. Click Add Term below.
                    </td>
                  </tr>
                ) : (
                  terms.map((entry, idx) => (
                    <tr
                      key={entry.id}
                      data-terminology-row={entry.id}
                      className="align-top hover:bg-slate-500/5"
                    >
                      <td className="py-2 pl-4 pr-2">
                        <input
                          ref={(el) => {
                            if (el) {
                              inputRefs.current.set(entry.id, el);
                            } else {
                              inputRefs.current.delete(entry.id);
                            }
                          }}
                          type="text"
                          aria-label="Term"
                          value={entry.term}
                          onChange={(e) =>
                            updateTerm(entry.id, { term: e.target.value }, `term-name:${entry.id}`)
                          }
                          placeholder="Term or acronym"
                          className="qs-input !py-1 !px-2 !text-xs font-medium"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <textarea
                          rows={2}
                          aria-label="Meaning"
                          value={entry.meaning}
                          onChange={(e) =>
                            updateTerm(entry.id, { meaning: e.target.value }, `term-meaning:${entry.id}`)
                          }
                          placeholder="Plain-language meaning..."
                          className="qs-input !py-1 !px-2 !text-xs resize-y min-h-[32px] leading-snug"
                        />
                      </td>
                      <td className="py-2 pl-2 pr-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveTerm(idx, -1)}
                            className="qs-btn !p-1"
                            aria-label="Move term up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === terms.length - 1}
                            onClick={() => moveTerm(idx, 1)}
                            className="qs-btn !p-1"
                            aria-label="Move term down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteTerm(entry.id)}
                            className="qs-btn qs-btn-danger !p-1"
                            aria-label="Delete term"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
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
    </div>
  );
};
