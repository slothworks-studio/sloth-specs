import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, ArrowUpRight, CheckCircle2, Search } from 'lucide-react';
import { useProjectStore } from '../store/ProjectStoreContext';
import { AUDIT_RULE_LABELS, buildTraceabilityMatrix } from '../engine/traceability';
import type { AuditRule } from '../engine/traceabilityTypes';
import { EntityBadge } from '../components/common/EntityBadge';
import { Select } from '../components/common/Select';

export const HealthView: React.FC = () => {
  const { project, traceIndex, jumpToEntity } = useProjectStore();
  const [severityFilter, setSeverityFilter] = useState<'all' | 'error' | 'warning'>('all');
  const [ruleFilter, setRuleFilter] = useState<'all' | AuditRule>('all');
  const [matrixQuery, setMatrixQuery] = useState('');

  const errors = traceIndex.audit.filter((a) => a.severity === 'error');
  const warnings = traceIndex.audit.filter((a) => a.severity === 'warning');

  const filteredIssues = useMemo(() => {
    return traceIndex.audit.filter((a) => {
      if (severityFilter !== 'all' && a.severity !== severityFilter) return false;
      if (ruleFilter !== 'all' && a.rule !== ruleFilter) return false;
      return true;
    });
  }, [traceIndex.audit, severityFilter, ruleFilter]);

  const matrix = useMemo(
    () => buildTraceabilityMatrix(project, traceIndex),
    [project, traceIndex],
  );

  const filteredMatrix = useMemo(() => {
    const q = matrixQuery.trim().toLowerCase();
    if (!q) return matrix;
    return matrix.filter(
      (row) =>
        row.featureId.toLowerCase().includes(q) ||
        row.featureTitle.toLowerCase().includes(q) ||
        row.roleIds.some((id) => id.toLowerCase().includes(q)) ||
        row.schemaIds.some((id) => id.toLowerCase().includes(q)) ||
        row.resourceRefs.some((id) => id.toLowerCase().includes(q)) ||
        row.componentIds.some((id) => id.toLowerCase().includes(q)) ||
        row.shellIds.some((id) => id.toLowerCase().includes(q)) ||
        row.moduleIds.some((id) => id.toLowerCase().includes(q)),
    );
  }, [matrix, matrixQuery]);

  const renderBadgeList = (ids: string[]) => {
    if (ids.length === 0) return <span className="qs-muted text-xs">—</span>;
    return (
      <div className="flex flex-wrap gap-1">
        {ids.map((id) => (
          <EntityBadge key={id} id={id} onClick={() => jumpToEntity(id)} />
        ))}
      </div>
    );
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
      <div>
        <h2 className="text-lg font-bold">Traceability Health</h2>
        <p className="text-xs qs-muted">
          Automated 8-rule audit catching broken refs, orphans, unbacked UI features/requirements, unmounted components, unpackaged entities, unused roles, empty modules, and superseded items missing replacedBy.
        </p>
      </div>

      {/* KPI bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="qs-panel rounded-xl p-4">
          <div className="text-2xl font-bold font-mono">{traceIndex.totalEntities}</div>
          <div className="text-xs qs-muted">Total Entities</div>
        </div>
        <div className="qs-panel rounded-xl p-4">
          <div className="text-2xl font-bold font-mono text-cyan-400">{traceIndex.totalLinks}</div>
          <div className="text-xs qs-muted">Total Trace Links</div>
        </div>
        <div className="qs-panel rounded-xl p-4 border-rose-500/30">
          <div className="text-2xl font-bold font-mono text-rose-400">{errors.length}</div>
          <div className="text-xs qs-muted">Errors</div>
        </div>
        <div className="qs-panel rounded-xl p-4 border-amber-500/30">
          <div className="text-2xl font-bold font-mono text-amber-400">{warnings.length}</div>
          <div className="text-xs qs-muted">Warnings</div>
        </div>
      </div>

      {/* Audit findings */}
      <section className="qs-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Audit Findings ({filteredIssues.length})</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              ariaLabel="Filter by severity"
              size="xs"
              value={severityFilter}
              onChange={(val) => setSeverityFilter(val as 'all' | 'error' | 'warning')}
              options={[
                { value: 'all', label: 'All Severities' },
                { value: 'error', label: `Errors (${errors.length})` },
                { value: 'warning', label: `Warnings (${warnings.length})` },
              ]}
              className="!w-auto min-w-[140px]"
            />
            <Select
              ariaLabel="Filter by rule"
              size="xs"
              value={ruleFilter}
              onChange={(val) => setRuleFilter(val as 'all' | AuditRule)}
              options={[
                { value: 'all', label: 'All 8 Rules' },
                ...(Object.keys(AUDIT_RULE_LABELS) as AuditRule[]).map((rule) => ({
                  value: rule,
                  label: AUDIT_RULE_LABELS[rule],
                })),
              ]}
              className="!w-auto min-w-[180px]"
            />
          </div>
        </div>

        {filteredIssues.length === 0 ? (
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-4 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Zero findings match the current filters.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {filteredIssues.map((issue) => (
              <div
                key={issue.id}
                data-audit-rule={issue.rule}
                data-audit-entity={issue.entityId}
                className={`rounded-lg border p-3 flex flex-wrap items-center justify-between gap-3 ${
                  issue.severity === 'error'
                    ? 'border-rose-500/40 bg-rose-500/10'
                    : 'border-amber-500/40 bg-amber-500/10'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {issue.severity === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-mono uppercase font-semibold px-1.5 py-0.5 rounded bg-black/20">
                        {AUDIT_RULE_LABELS[issue.rule]}
                      </span>
                      <EntityBadge id={issue.entityId} onClick={() => jumpToEntity(issue.entityId)} />
                    </div>
                    <p className="text-xs">{issue.message}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => jumpToEntity(issue.entityId)}
                  className="qs-btn !py-1 !px-2.5 !text-xs shrink-0"
                >
                  Jump to fix
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Traceability Matrix */}
      <section className="qs-panel rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Traceability Matrix ({filteredMatrix.length})</h3>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 qs-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter matrix by ID or title..."
              value={matrixQuery}
              onChange={(e) => setMatrixQuery(e.target.value)}
              className="qs-input !pl-8 !py-1.5 !text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[820px]">
            <thead>
              <tr className="border-b qs-border text-[11px] uppercase tracking-wider qs-muted">
                <th className="py-2 pr-3">Feature</th>
                <th className="py-2 pr-3">Priority</th>
                <th className="py-2 pr-3">Roles</th>
                <th className="py-2 pr-3">Schemas</th>
                <th className="py-2 pr-3">Resources</th>
                <th className="py-2 pr-3">UI (Components / Shells)</th>
                <th className="py-2">Modules</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-500/15">
              {filteredMatrix.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center qs-muted italic">
                    No features match the current filter.
                  </td>
                </tr>
              ) : (
                filteredMatrix.map((row) => (
                  <tr key={row.featureId} className="align-top hover:bg-slate-500/5">
                    <td className="py-2.5 pr-3">
                      <EntityBadge
                        id={row.featureId}
                        onClick={() => jumpToEntity(row.featureId)}
                      />
                      <div className="text-[10px] qs-muted mt-1">{row.reqCount} reqs</div>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">{row.priority}</td>
                    <td className="py-2.5 pr-3">{renderBadgeList(row.roleIds)}</td>
                    <td className="py-2.5 pr-3">{renderBadgeList(row.schemaIds)}</td>
                    <td className="py-2.5 pr-3">{renderBadgeList(row.resourceRefs)}</td>
                    <td className="py-2.5 pr-3">
                      {renderBadgeList([...row.componentIds, ...row.shellIds])}
                    </td>
                    <td className="py-2.5">{renderBadgeList(row.moduleIds)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
