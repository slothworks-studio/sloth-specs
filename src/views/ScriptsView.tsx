import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Pencil, Plus, Search } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { nextId } from '../model/ids';
import type { ScriptDef } from '../model/types';
import { EntityBadge } from '../components/common/EntityBadge';
import { CopyLinkButton } from '../components/common/CopyLinkButton';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { AutoGrowTextarea, MentionTextarea } from '../components/common/MentionInput';
import { MarkdownText } from '../components/common/MarkdownText';
import { BacklinksPanel } from '../components/common/BacklinksPanel';
import { arrayMove, DragHandle, usePointerReorder } from '../components/common/usePointerReorder';

async function copyCommandText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

export const ScriptsView: React.FC = () => {
  const { project, updateProject, selectedIds, pushToast } = useProjectStore();
  const scripts = project.scripts ?? [];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [focusNewId, setFocusNewId] = useState<string | null>(null);

  const editingScript = scripts.find((s) => s.id === editingId) ?? null;

  useEffect(() => {
    if (!focusNewId || editingId !== focusNewId) return;
    if (nameInputRef.current) {
      nameInputRef.current.focus();
      setFocusNewId(null);
    }
  }, [focusNewId, editingId]);

  const filteredScripts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return scripts;
    return scripts.filter(
      (s) =>
        s.id.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.usage.toLowerCase().includes(q) ||
        s.command.toLowerCase().includes(q) ||
        s.notes.toLowerCase().includes(q),
    );
  }, [scripts, query]);

  const reorderDisabled = query.trim().length > 0;
  const reorder = usePointerReorder(
    scripts.map((s) => s.id),
    (from, to) =>
      updateProject((prev) => ({
        ...prev,
        scripts: arrayMove(prev.scripts ?? [], from, to),
      })),
    reorderDisabled,
  );

  const addScript = () => {
    const { id: createdId, counters: nextCounters } = nextId(project.counters, 'SCR');
    const entry: ScriptDef = {
      id: createdId,
      name: '',
      usage: '',
      command: '',
      parameters: '',
      notes: '',
    };
    updateProject((prev) => ({
      ...prev,
      counters: {
        ...prev.counters,
        SCR: Math.max(prev.counters.SCR ?? 0, nextCounters.SCR),
      },
      scripts: [...(prev.scripts ?? []), entry],
    }));
    setQuery('');
    setEditingId(createdId);
    setFocusNewId(createdId);
  };

  const updateScript = (
    scriptId: string,
    patch: Partial<Pick<ScriptDef, 'name' | 'usage' | 'command' | 'parameters' | 'notes'>>,
    coalesceKey?: string,
  ) => {
    updateProject(
      (prev) => ({
        ...prev,
        scripts: (prev.scripts ?? []).map((s) =>
          s.id === scriptId ? { ...s, ...patch } : s,
        ),
      }),
      coalesceKey ? { coalesceKey } : undefined,
    );
  };

  const deleteScript = (scriptId: string) => {
    updateProject((prev) => ({
      ...prev,
      scripts: (prev.scripts ?? []).filter((s) => s.id !== scriptId),
    }));
    if (editingId === scriptId) {
      setEditingId(null);
    }
  };

  const handleCopyScript = async (script: ScriptDef, e: React.MouseEvent) => {
    e.stopPropagation();
    const cmd = script.command.trim();
    if (!cmd) return;
    await copyCommandText(cmd);
    setCopiedId(script.id);
    pushToast(`Copied command for ${script.name || script.id}`, 'success');
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === script.id ? null : curr));
    }, 1800);
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6 min-w-0">
      <div className="max-w-5xl space-y-5 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Scripts &amp; Utilities</h2>
            <p className="text-xs qs-muted mt-0.5">
              Document dev servers, test commands, deployments, and helper scripts (free-form usage —
              no rigid categories). Exports to <code className="font-mono">docs/scripts.md</code> and
              summarizes inside <code className="font-mono">AGENTS.md</code>.
            </p>
          </div>
          <button type="button" onClick={addScript} className="qs-btn qs-btn-primary !py-1.5 !text-xs shrink-0">
            <Plus className="w-3.5 h-3.5" />
            Add Script
          </button>
        </div>

        {scripts.length > 0 && (
          <div className="relative max-w-sm">
            <Search className="w-3.5 h-3.5 qs-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Filter scripts"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by name, usage, or command..."
              className="qs-input !pl-8 !py-1.5 !text-xs"
            />
          </div>
        )}

        {scripts.length === 0 ? (
          <div className="qs-panel rounded-xl p-8 text-center space-y-3">
            <p className="text-xs qs-muted italic">
              No scripts documented yet. Add common commands so you and your agents share one
              up-to-date cheat sheet.
            </p>
            <button type="button" onClick={addScript} className="qs-btn qs-btn-primary !py-1.5 !text-xs">
              <Plus className="w-3.5 h-3.5" />
              Add Script
            </button>
          </div>
        ) : filteredScripts.length === 0 ? (
          <div className="qs-panel rounded-xl p-6 text-center text-xs qs-muted italic">
            No scripts match &ldquo;{query}&rdquo;.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredScripts.map((script) => {
              const fullIdx = scripts.findIndex((s) => s.id === script.id);
              const dragItem = reorder.getItemProps(script.id, fullIdx);
              const isHighlighted = selectedIds.highlightEntityId === script.id;
              const isActive = editingId === script.id;
              const isCopied = copiedId === script.id;

              return (
                <div
                  key={script.id}
                  ref={dragItem.ref}
                  style={dragItem.style}
                  data-dragging={dragItem['data-dragging']}
                  data-script-card={script.id}
                  data-entity-target={script.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setEditingId(script.id)}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                      e.preventDefault();
                      setEditingId(script.id);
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
                  <DragHandle
                    {...reorder.getHandleProps(script.id, fullIdx)}
                    className="mt-0.5"
                  />
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <EntityBadge id={script.id} idOnly />
                        <h3 className="text-sm font-semibold truncate">
                          {script.name.trim() || 'Untitled script'}
                        </h3>
                        {script.usage.trim() ? (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-cyan-500/12 border border-cyan-500/35 text-cyan-700 dark:text-cyan-300">
                            {script.usage.trim()}
                          </span>
                        ) : null}
                      </div>
                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <CopyLinkButton entityId={script.id} />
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

                    {/* Prominent command bar with 1-click Copy */}
                    <div
                      className="flex items-center justify-between gap-2 rounded-lg border qs-border-subtle bg-slate-950/90 text-slate-100 px-3 py-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <code className="font-mono text-xs overflow-x-auto whitespace-nowrap min-w-0 flex-1">
                        {script.command.trim() || '# Command not set yet'}
                      </code>
                      <button
                        type="button"
                        disabled={!script.command.trim()}
                        data-copy-script={script.id}
                        aria-label={`Copy command for ${script.name || script.id}`}
                        onClick={(e) => void handleCopyScript(script, e)}
                        className="qs-btn !py-1 !px-2 !text-[11px] bg-slate-800 border-slate-700 text-slate-100 hover:border-cyan-400 shrink-0"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{isCopied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    {script.parameters && script.parameters.trim() ? (
                      <div className="rounded-lg border qs-border-subtle qs-surface-2/40 px-3 py-1.5 text-[11px]">
                        <span className="font-semibold uppercase tracking-wider qs-muted mr-2 text-[10px]">
                          Params:
                        </span>
                        <pre className="inline font-mono whitespace-pre-wrap break-words">
                          {script.parameters.trim()}
                        </pre>
                      </div>
                    ) : null}

                    {script.notes.trim() ? (
                      <div className="text-xs leading-relaxed">
                        <MarkdownText text={script.notes} />
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <EditorDrawer
        open={editingScript !== null}
        onClose={() => setEditingId(null)}
        eyebrow="Script / Utility"
        title={editingScript?.name.trim() || 'Edit Script'}
        badgeId={editingScript?.id}
        onDelete={editingScript ? () => deleteScript(editingScript.id) : undefined}
        deleteLabel="Delete script"
        onAddAnother={addScript}
        addAnotherLabel="Add Script"
      >
        {editingScript && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="drawer-script-name"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Name
              </label>
              <input
                ref={nameInputRef}
                id="drawer-script-name"
                type="text"
                aria-label="Script name"
                value={editingScript.name}
                onChange={(e) =>
                  updateScript(
                    editingScript.id,
                    { name: e.target.value },
                    `script-name:${editingScript.id}`,
                  )
                }
                placeholder="e.g. Deploy Production, Run Dev Server..."
                className="qs-input font-semibold"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-script-usage"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Usage / Purpose (free-form)
              </label>
              <input
                id="drawer-script-usage"
                type="text"
                aria-label="Script usage"
                value={editingScript.usage}
                onChange={(e) =>
                  updateScript(
                    editingScript.id,
                    { usage: e.target.value },
                    `script-usage:${editingScript.id}`,
                  )
                }
                placeholder="e.g. Start server, Deploy, Release, Database reset..."
                className="qs-input text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-script-command"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Command
              </label>
              <input
                id="drawer-script-command"
                type="text"
                aria-label="Script command"
                value={editingScript.command}
                onChange={(e) =>
                  updateScript(
                    editingScript.id,
                    { command: e.target.value },
                    `script-cmd:${editingScript.id}`,
                  )
                }
                placeholder="e.g. ./scripts/ship.mjs -m &quot;release&quot;"
                className="qs-input font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-script-params"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Parameters / Flags (optional)
              </label>
              <AutoGrowTextarea
                id="drawer-script-params"
                ariaLabel="Script parameters"
                minRows={2}
                value={editingScript.parameters ?? ''}
                onChange={(val) =>
                  updateScript(
                    editingScript.id,
                    { parameters: val },
                    `script-params:${editingScript.id}`,
                  )
                }
                placeholder="e.g. --dry-run  Preview without committing"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="drawer-script-notes"
                className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
              >
                Notes (Markdown + @ID mentions)
              </label>
              <MentionTextarea
                id="drawer-script-notes"
                ariaLabel="Script notes"
                rows={4}
                value={editingScript.notes}
                onChange={(val) =>
                  updateScript(
                    editingScript.id,
                    { notes: val },
                    `script-notes:${editingScript.id}`,
                  )
                }
                placeholder="Prerequisites, expected output, or linked @FEAT-XX..."
              />
            </div>

            <BacklinksPanel entityId={editingScript.id} />
          </div>
        )}
      </EditorDrawer>
    </div>
  );
};
