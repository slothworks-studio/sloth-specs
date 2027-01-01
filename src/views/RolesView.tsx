import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { nextId } from '../model/ids';
import { EntityBadge } from '../components/common/EntityBadge';
import { CopyLinkButton } from '../components/common/CopyLinkButton';
import { MentionTextarea } from '../components/common/MentionInput';
import { BacklinksPanel } from '../components/common/BacklinksPanel';
import { SafeDeleteModal } from '../components/common/SafeDeleteModal';
import { EditorDrawer } from '../components/common/EditorDrawer';
import { ReadOnlyTextCard } from '../components/common/ReadOnlyTextCard';

type RoleFieldKey = 'relationship' | 'goals' | 'permissions' | 'outOfScope';

const ROLE_FIELDS: ReadonlyArray<readonly [RoleFieldKey, string, string]> = [
  ['relationship', 'Relationship to System', 'How does this role interact with the product?'],
  ['goals', 'Goals', 'What outcomes is this role trying to achieve?'],
  ['permissions', 'Permissions (Can Do)', 'Actions, screens, and data this role may access.'],
  ['outOfScope', 'Out of Scope (Cannot Do)', 'Explicit boundaries and restrictions.'],
];

export const RolesView: React.FC = () => {
  const { project, updateProject, selectedIds, setSelectedId } = useProjectStore();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [editingField, setEditingField] = useState<RoleFieldKey | null>(null);

  const selected = useMemo(
    () => project.roles.find((r) => r.id === selectedIds.roleId) ?? project.roles[0] ?? null,
    [project.roles, selectedIds.roleId],
  );

  const activeFieldMeta = editingField
    ? ROLE_FIELDS.find(([key]) => key === editingField) ?? null
    : null;

  const addRole = () => {
    updateProject((prev) => {
      const { id, counters } = nextId(prev.counters, 'ROLE');
      setSelectedId('roleId', id);
      return {
        ...prev,
        counters,
        roles: [
          ...prev.roles,
          { id, title: 'New Role', relationship: '', goals: '', permissions: '', outOfScope: '' },
        ],
      };
    });
  };

  const confirmDelete = () => {
    if (!pendingDeleteId) return;
    updateProject((prev) => ({
      ...prev,
      roles: prev.roles.filter((r) => r.id !== pendingDeleteId),
    }));
    if (selected?.id === pendingDeleteId) {
      setSelectedId('roleId', null);
      setEditingField(null);
    }
    setPendingDeleteId(null);
  };

  return (
    <div className="h-full flex flex-col md:flex-row min-h-0">
      <div className="w-full md:w-72 shrink-0 border-b md:border-b-0 md:border-r qs-border-subtle qs-panel flex flex-col max-h-64 md:max-h-none">
        <div className="p-3 border-b qs-border-subtle flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Roles ({project.roles.length})</h2>
          <button type="button" onClick={addRole} className="qs-btn qs-btn-primary !py-1 !px-2 !text-xs">
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {project.roles.length === 0 ? (
            <div className="text-xs qs-muted p-3 text-center">No roles yet.</div>
          ) : (
            project.roles.map((role) => {
              const active = selected?.id === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => setSelectedId('roleId', role.id)}
                  className={`w-full text-left rounded-lg px-2.5 py-2 border transition-colors cursor-pointer ${
                    active ? 'bg-violet-500/15 border-violet-500/40' : 'border-transparent hover:bg-slate-500/10'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{role.title}</div>
                  <div className="text-[10px] font-mono qs-muted mt-0.5">{role.id}</div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 min-w-0">
        {!selected ? (
          <div className="py-16 text-center text-sm qs-muted">Select or create a Role / Persona.</div>
        ) : (
          <div className="max-w-3xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                <input
                  type="text"
                  aria-label="Role title"
                  value={selected.title}
                  onChange={(e) =>
                    updateProject(
                      (prev) => ({
                        ...prev,
                        roles: prev.roles.map((r) =>
                          r.id === selected.id ? { ...r, title: e.target.value } : r,
                        ),
                      }),
                      { coalesceKey: `role-title:${selected.id}` },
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

            <div className="space-y-4">
              {ROLE_FIELDS.map(([field, label, placeholder]) => (
                <div key={field} className="space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider qs-muted block">
                    {label}
                  </span>
                  <ReadOnlyTextCard
                    ariaLabel={`Edit ${label}`}
                    text={selected[field] ?? ''}
                    placeholder={placeholder}
                    active={editingField === field}
                    onClick={() => setEditingField(field)}
                  />
                </div>
              ))}
            </div>

            <BacklinksPanel entityId={selected.id} />
          </div>
        )}
      </div>

      <EditorDrawer
        open={Boolean(selected && activeFieldMeta)}
        onClose={() => setEditingField(null)}
        eyebrow={selected?.title ?? 'Role'}
        title={activeFieldMeta?.[1] ?? 'Edit Role Field'}
        badgeId={selected?.id}
      >
        {selected && activeFieldMeta && (
          <div className="space-y-1.5">
            <label
              htmlFor="drawer-role-field"
              className="text-[11px] font-semibold uppercase tracking-wider qs-muted block"
            >
              {activeFieldMeta[1]}
            </label>
            <MentionTextarea
              id="drawer-role-field"
              ariaLabel={activeFieldMeta[1]}
              rows={8}
              autoFocus
              placeholder={activeFieldMeta[2]}
              value={selected[activeFieldMeta[0]] ?? ''}
              onChange={(val) =>
                updateProject(
                  (prev) => ({
                    ...prev,
                    roles: prev.roles.map((r) =>
                      r.id === selected.id ? { ...r, [activeFieldMeta[0]]: val } : r,
                    ),
                  }),
                  { coalesceKey: `role-${activeFieldMeta[0]}:${selected.id}` },
                )
              }
            />
          </div>
        )}
      </EditorDrawer>

      <SafeDeleteModal
        entityId={pendingDeleteId}
        entityTitle={project.roles.find((r) => r.id === pendingDeleteId)?.title}
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
};
