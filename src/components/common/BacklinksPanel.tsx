import React from 'react';
import { Link2 } from 'lucide-react';
import { useProjectStore } from '../../store/ProjectStoreContext';
import type { EntityKind, ReferenceEdge } from '../../engine/traceabilityTypes';
import { EntityBadge } from './EntityBadge';

const GROUP_LABELS: Record<EntityKind, string> = {
  schema: 'Schemas',
  resource: 'Resources',
  resource_fn: 'Resource Functions',
  role: 'Roles',
  feature: 'Features',
  requirement: 'Requirements',
  shell: 'Shells',
  area: 'Shell Areas',
  component: 'Components',
  module: 'Modules',
  adr: 'Decisions (ADR)',
  color: 'Colors',
  token: 'Design Tokens',
  design_rule: 'Design Rules',
  asset: 'Reference Assets',
  page: 'Additional Pages',
  script: 'Scripts',
  unknown: 'Overview / Other',
};

const GROUP_ORDER: EntityKind[] = [
  'schema',
  'resource',
  'resource_fn',
  'role',
  'feature',
  'requirement',
  'shell',
  'area',
  'component',
  'module',
  'design_rule',
  'asset',
  'color',
  'token',
  'adr',
  'page',
  'script',
  'unknown',
];

export const BacklinksPanel: React.FC<{ entityId: string; title?: string }> = ({
  entityId,
  title = 'Used by',
}) => {
  const { traceIndex, jumpToEntity } = useProjectStore();
  const edges = traceIndex.incoming.get(entityId) ?? [];

  const grouped = new Map<EntityKind, ReferenceEdge[]>();
  for (const edge of edges) {
    const list = grouped.get(edge.fromKind) ?? [];
    list.push(edge);
    grouped.set(edge.fromKind, list);
  }

  return (
    <div className="rounded-lg border qs-border-subtle qs-surface-2/60 p-3 min-w-0 overflow-hidden">
      <div className="flex items-center gap-2 mb-2">
        <Link2 className="w-3.5 h-3.5 qs-muted shrink-0" />
        <h4 className="text-xs font-semibold uppercase tracking-wider qs-muted">
          {title} ({edges.length})
        </h4>
      </div>
      {edges.length === 0 ? (
        <p className="text-xs qs-muted italic">No incoming references yet.</p>
      ) : (
        <div className="space-y-2.5 min-w-0">
          {GROUP_ORDER.filter((k) => grouped.has(k)).map((kind) => {
            const list = grouped.get(kind)!;
            return (
              <div key={kind} className="min-w-0">
                <div className="text-[11px] font-medium qs-muted mb-1">{GROUP_LABELS[kind]}</div>
                <div className="flex flex-wrap gap-1.5 min-w-0">
                  {list.map((edge, idx) => (
                    <EntityBadge
                      key={`${edge.fromId}-${edge.field}-${idx}`}
                      id={edge.fromId}
                      title={`${edge.fromId} (${edge.fromLabel}) → ${edge.toId} via ${edge.viaMention ? '@' : ''}${edge.field}`}
                      onClick={() => jumpToEntity(edge.fromId)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
