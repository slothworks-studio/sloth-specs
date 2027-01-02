import type { SlothSpecsProject } from '../model/types';

export type EntityKind =
  | 'schema'
  | 'resource'
  | 'resource_fn'
  | 'role'
  | 'feature'
  | 'requirement'
  | 'shell'
  | 'area'
  | 'component'
  | 'module'
  | 'adr'
  | 'color'
  | 'token'
  | 'design_rule'
  | 'asset'
  | 'page'
  | 'script'
  | 'unknown';

export interface EntityInfo {
  id: string;
  kind: EntityKind;
  title: string;
  parentId?: string;
}

export interface ReferenceEdge {
  fromId: string;
  fromKind: EntityKind;
  fromLabel: string;
  toId: string;
  toKind: EntityKind;
  field: string;
  viaMention: boolean;
  broken: boolean;
}

export type AuditRule =
  | 'broken_reference'
  | 'orphan_schema'
  | 'unbacked_feature_or_req'
  | 'unmounted_component'
  | 'unpackaged_entity'
  | 'unused_role'
  | 'empty_module'
  | 'missing_replacement';

export interface AuditIssue {
  id: string;
  rule: AuditRule;
  severity: 'error' | 'warning';
  entityId: string;
  targetId?: string;
  message: string;
}

export interface TraceabilityIndex {
  entityMap: Map<string, EntityInfo>;
  outgoing: Map<string, ReferenceEdge[]>;
  incoming: Map<string, ReferenceEdge[]>;
  audit: AuditIssue[];
  totalEntities: number;
  totalLinks: number;
  areaToShell: Map<string, string>;
}

export interface TraceabilityMatrixRow {
  featureId: string;
  featureTitle: string;
  priority: 'must' | 'should' | 'nice';
  reqCount: number;
  roleIds: string[];
  schemaIds: string[];
  resourceRefs: string[];
  componentIds: string[];
  shellIds: string[];
  moduleIds: string[];
}

export type { SlothSpecsProject };
