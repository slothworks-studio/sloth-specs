import type { SlothSpecsProject } from '../model/types';
import { formatTypeRef } from '../model/ids';
import { buildTraceabilityIndex } from './traceability';

export type GraphNodeKind =
  | 'schema'
  | 'resource'
  | 'role'
  | 'feature'
  | 'requirement'
  | 'shell'
  | 'component'
  | 'module'
  | 'asset'
  | 'design_rule';

export const DEFAULT_SYSTEM_GRAPH_KINDS: GraphNodeKind[] = [
  'schema',
  'resource',
  'role',
  'feature',
  'requirement',
  'shell',
  'component',
  'module',
];

export const ALL_GRAPH_KINDS: GraphNodeKind[] = [
  ...DEFAULT_SYSTEM_GRAPH_KINDS,
  'asset',
  'design_rule',
];

export interface GraphKindMeta {
  label: string;
  plural: string;
  stroke: string;
  fill: string;
  text: string;
  badgeBg: string;
}

export const GRAPH_KIND_META: Record<GraphNodeKind, GraphKindMeta> = {
  schema: {
    label: 'Schema',
    plural: 'Schemas',
    stroke: '#06b6d4',
    fill: 'rgba(6, 182, 212, 0.12)',
    text: '#22d3ee',
    badgeBg: 'rgba(6, 182, 212, 0.22)',
  },
  resource: {
    label: 'Resource',
    plural: 'Resources',
    stroke: '#f59e0b',
    fill: 'rgba(245, 158, 11, 0.12)',
    text: '#fbbf24',
    badgeBg: 'rgba(245, 158, 11, 0.22)',
  },
  role: {
    label: 'Role',
    plural: 'Roles',
    stroke: '#8b5cf6',
    fill: 'rgba(139, 92, 246, 0.12)',
    text: '#a78bfa',
    badgeBg: 'rgba(139, 92, 246, 0.22)',
  },
  feature: {
    label: 'Feature',
    plural: 'Features',
    stroke: '#10b981',
    fill: 'rgba(16, 185, 129, 0.12)',
    text: '#34d399',
    badgeBg: 'rgba(16, 185, 129, 0.22)',
  },
  requirement: {
    label: 'Requirement',
    plural: 'Requirements',
    stroke: '#14b8a6',
    fill: 'rgba(20, 184, 166, 0.10)',
    text: '#2dd4bf',
    badgeBg: 'rgba(20, 184, 166, 0.20)',
  },
  shell: {
    label: 'Shell',
    plural: 'Shells',
    stroke: '#0ea5e9',
    fill: 'rgba(14, 165, 233, 0.12)',
    text: '#38bdf8',
    badgeBg: 'rgba(14, 165, 233, 0.22)',
  },
  component: {
    label: 'Component',
    plural: 'Components',
    stroke: '#6366f1',
    fill: 'rgba(99, 102, 241, 0.12)',
    text: '#818cf8',
    badgeBg: 'rgba(99, 102, 241, 0.22)',
  },
  module: {
    label: 'Module',
    plural: 'Modules',
    stroke: '#f43f5e',
    fill: 'rgba(244, 63, 94, 0.12)',
    text: '#fb7185',
    badgeBg: 'rgba(244, 63, 94, 0.22)',
  },
  asset: {
    label: 'Asset',
    plural: 'Assets',
    stroke: '#d946ef',
    fill: 'rgba(217, 70, 239, 0.12)',
    text: '#e879f9',
    badgeBg: 'rgba(217, 70, 239, 0.22)',
  },
  design_rule: {
    label: 'Design Rule',
    plural: 'Design Rules',
    stroke: '#f97316',
    fill: 'rgba(249, 115, 22, 0.12)',
    text: '#fb923c',
    badgeBg: 'rgba(249, 115, 22, 0.22)',
  },
};

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  title: string;
  subtitle?: string;
  detailLines?: string[];
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GraphEdge {
  id: string;
  fromId: string;
  toId: string;
  label?: string;
  isSelfLoop?: boolean;
}

export interface GraphLayoutResult {
  nodes: GraphNode[];
  edges: GraphEdge[];
  countsByKind: Record<GraphNodeKind, number>;
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}

export interface BuildGraphOptions {
  visibleKinds: GraphNodeKind[];
  query?: string;
  onlyConnected?: boolean;
}

const NODE_WIDTH = 232;
const SYSTEM_COLUMNS: GraphNodeKind[][] = [
  ['module', 'role'],
  ['feature'],
  ['requirement'],
  ['shell', 'component'],
  ['resource'],
  ['schema'],
  ['asset', 'design_rule'],
];

function estimateNodeHeight(node: Pick<GraphNode, 'kind' | 'detailLines'>): number {
  const base = node.kind === 'schema' || node.kind === 'module' ? 58 : 54;
  const lineCount = node.detailLines?.length ?? 0;
  return base + (lineCount > 0 ? 8 + lineCount * 15 : 0);
}

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(1, max - 1))}…`;
}

export function buildSystemGraph(
  project: SlothSpecsProject,
  options: BuildGraphOptions,
): { nodes: GraphNode[]; edges: GraphEdge[]; countsByKind: Record<GraphNodeKind, number> } {
  const visibleSet = new Set<GraphNodeKind>(options.visibleKinds);
  const moduleOnlyMode = visibleSet.size === 1 && visibleSet.has('module');
  const schemaOnlyMode = visibleSet.size === 1 && visibleSet.has('schema');
  const index = buildTraceabilityIndex(project);
  const schemaTitles: Record<string, string> = {};
  for (const s of project.schemas) schemaTitles[s.id] = s.title;

  const ds = project.designSystem;
  const countsByKind: Record<GraphNodeKind, number> = {
    schema: project.schemas.length,
    resource: project.resources.length,
    role: project.roles.length,
    feature: project.features.length,
    requirement: project.features.reduce((sum, f) => sum + f.requirements.length, 0),
    shell: project.shells.length,
    component: project.components.length,
    module: project.modules.length,
    asset: ds?.assets.length ?? 0,
    design_rule: ds?.rules.length ?? 0,
  };

  const allNodes = new Map<string, GraphNode>();
  const addNode = (node: Omit<GraphNode, 'x' | 'y' | 'w' | 'h'>) => {
    const full: GraphNode = {
      ...node,
      x: 0,
      y: 0,
      w: NODE_WIDTH,
      h: estimateNodeHeight(node),
    };
    allNodes.set(node.id, full);
  };

  for (const s of project.schemas) {
    const maxLines = 4;
    const lines = s.props.slice(0, maxLines).map((p) => {
      const t = formatTypeRef(p.type, { schemaTitles });
      return `${p.name}: ${truncate(t, 20)}`;
    });
    if (s.props.length > maxLines) {
      lines.push(`+${s.props.length - maxLines} more`);
    }
    addNode({
      id: s.id,
      kind: 'schema',
      title: s.title,
      subtitle: `${s.props.length} field${s.props.length === 1 ? '' : 's'}`,
      detailLines: lines,
    });
  }

  for (const r of project.resources) {
    addNode({
      id: r.id,
      kind: 'resource',
      title: r.title,
      subtitle: `${r.kind} · ${r.functions.length} fn`,
    });
  }

  for (const role of project.roles) {
    addNode({
      id: role.id,
      kind: 'role',
      title: role.title,
      subtitle: 'Role / Persona',
    });
  }

  for (const feat of project.features) {
    const parentNote = feat.parentFeatureId ? `sub of ${feat.parentFeatureId} · ` : '';
    addNode({
      id: feat.id,
      kind: 'feature',
      title: feat.title,
      subtitle: `${parentNote}${feat.priority} · ${feat.requirements.length} req${feat.requirements.length === 1 ? '' : 's'}`,
    });
    for (const req of feat.requirements) {
      const tagSuffix = req.tags?.length ? ` · ${req.tags.slice(0, 2).join(', ')}` : '';
      addNode({
        id: req.id,
        kind: 'requirement',
        title: truncate(req.text || 'Untitled requirement', 40),
        subtitle: `${feat.id}${tagSuffix}`,
      });
    }
  }

  for (const shl of project.shells) {
    addNode({
      id: shl.id,
      kind: 'shell',
      title: shl.title,
      subtitle: `${shl.areas.length} area${shl.areas.length === 1 ? '' : 's'}`,
    });
  }

  for (const cmp of project.components) {
    addNode({
      id: cmp.id,
      kind: 'component',
      title: cmp.title,
      subtitle: cmp.kind,
    });
  }

  for (const mod of project.modules) {
    const detailLines = moduleOnlyMode
      ? [
          `Features: ${mod.featureIds.length} · Roles: ${mod.roleIds.length}`,
          `Shells: ${mod.shellIds.length} · Components: ${mod.componentIds.length}`,
          `Resources: ${mod.resourceIds.length} · Schemas: ${mod.schemaIds.length}`,
          ...(mod.doesNotOwn ? [`Excl: ${truncate(mod.doesNotOwn, 26)}`] : []),
        ]
      : undefined;
    addNode({
      id: mod.id,
      kind: 'module',
      title: mod.title,
      subtitle: mod.platform || 'Module',
      detailLines,
    });
  }

  if (ds) {
    for (const asset of ds.assets) {
      addNode({
        id: asset.id,
        kind: 'asset',
        title: asset.title,
        subtitle: `${asset.kind}${asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}`,
      });
    }
    for (const rule of ds.rules) {
      addNode({
        id: rule.id,
        kind: 'design_rule',
        title: rule.title,
        subtitle: rule.category || 'Design Rule',
      });
    }
  }

  // Filter nodes by visible kinds and optional search query
  const q = (options.query ?? '').trim().toLowerCase();
  const keptNodes = new Map<string, GraphNode>();
  for (const node of allNodes.values()) {
    if (!visibleSet.has(node.kind)) continue;
    if (q && !node.id.toLowerCase().includes(q) && !node.title.toLowerCase().includes(q)) continue;
    keptNodes.set(node.id, node);
  }

  // Resolve entity references to visible graph node IDs
  const resolveNodeId = (rawId: string): { nodeId: string; fnLabel?: string } | null => {
    const info = index.entityMap.get(rawId);
    if (!info) return null;
    if (info.kind === 'resource_fn' && info.parentId) {
      const fnName = rawId.includes('.') ? rawId.split('.').slice(1).join('.') : '';
      return { nodeId: info.parentId, fnLabel: fnName ? `${fnName}()` : undefined };
    }
    if (info.kind === 'area' && info.parentId) {
      return { nodeId: info.parentId };
    }
    if (allNodes.has(rawId)) return { nodeId: rawId };
    return null;
  };

  // Deduplicate parallel edges by joining distinct labels
  const edgeBucket = new Map<string, { fromId: string; toId: string; labels: Set<string> }>();
  const addEdge = (fromId: string, toId: string, label?: string) => {
    if (!keptNodes.has(fromId) || !keptNodes.has(toId)) return;
    const key = `${fromId}->${toId}`;
    let entry = edgeBucket.get(key);
    if (!entry) {
      entry = { fromId, toId, labels: new Set<string>() };
      edgeBucket.set(key, entry);
    }
    const clean = label?.trim();
    if (clean) entry.labels.add(clean);
  };

  // Direct schema-to-schema field edges with clean property labels (including self-loops)
  for (const s of project.schemas) {
    for (const prop of s.props) {
      if (prop.type.kind === 'ref' && prop.type.refSchemaId) {
        addEdge(s.id, prop.type.refSchemaId, `${prop.name}${prop.type.isList ? '[]' : ''}`);
      }
    }
  }

  // Direct module dependencies (also used in module-only mode)
  for (const mod of project.modules) {
    for (const dep of mod.dependsOn) {
      addEdge(mod.id, dep.moduleId, dep.via || 'depends on');
    }
  }

  // Full traceability edges when multi-kind graph is shown
  if (!schemaOnlyMode && !moduleOnlyMode) {
    // 1-level parent -> sub-feature edges
    for (const feat of project.features) {
      if (feat.parentFeatureId) {
        addEdge(feat.parentFeatureId, feat.id, 'sub-feature');
      }
      for (const req of feat.requirements) {
        addEdge(feat.id, req.id, 'has req');
      }
    }

    // Component slot composition edges
    for (const cmp of project.components) {
      for (const blk of cmp.blocks) {
        if (blk.slotComponentId) {
          addEdge(cmp.id, blk.slotComponentId, 'embeds');
        }
      }
    }

    for (const [rawFrom, list] of index.outgoing.entries()) {
      const resolvedFrom = resolveNodeId(rawFrom);
      if (!resolvedFrom) continue;
      for (const edge of list) {
        if (edge.broken) continue;
        const resolvedTo = resolveNodeId(edge.toId);
        if (!resolvedTo) continue;
        if (resolvedFrom.nodeId === resolvedTo.nodeId) continue;
        const fromKind = allNodes.get(resolvedFrom.nodeId)?.kind;
        const toKind = allNodes.get(resolvedTo.nodeId)?.kind;
        if (fromKind === 'schema' && toKind === 'schema' && !edge.viaMention) continue;
        if (fromKind === 'module' && toKind === 'module' && !edge.viaMention) continue;
        if (edge.field === 'parentFeature') continue; // drawn as parent -> sub-feature
        if (edge.field.startsWith('slot:')) continue; // drawn as 'embeds'

        let lbl: string | undefined;
        if (resolvedTo.fnLabel) lbl = resolvedTo.fnLabel;
        else if (edge.field === 'assets') lbl = 'mockup';
        else if (edge.field.startsWith('prop:')) lbl = edge.field.slice(5).replace(/\.notes$/, '');
        addEdge(resolvedFrom.nodeId, resolvedTo.nodeId, lbl);
      }
    }
  }

  const edges: GraphEdge[] = Array.from(edgeBucket.entries()).map(([key, item]) => {
    const labelList = Array.from(item.labels);
    const label =
      labelList.length === 0
        ? undefined
        : labelList.length <= 2
          ? labelList.join(', ')
          : `${labelList.slice(0, 2).join(', ')} +${labelList.length - 2}`;
    return {
      id: key,
      fromId: item.fromId,
      toId: item.toId,
      label,
      isSelfLoop: item.fromId === item.toId,
    };
  });

  let finalNodes = Array.from(keptNodes.values());
  if (options.onlyConnected) {
    const connected = new Set<string>();
    for (const e of edges) {
      connected.add(e.fromId);
      connected.add(e.toId);
    }
    finalNodes = finalNodes.filter((n) => connected.has(n.id));
  }

  return { nodes: finalNodes, edges, countsByKind };
}

function computeBounds(nodes: GraphNode[]) {
  if (nodes.length === 0) {
    return { minX: 0, minY: 0, maxX: 600, maxY: 360, width: 600, height: 360 };
  }
  const pad = 48;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + n.h);
  }
  return {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
    width: maxX - minX + pad * 2,
    height: maxY - minY + pad * 2,
  };
}

export function computeGraphLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  options?: { mode?: 'schema' | 'module' | 'system' },
): Omit<GraphLayoutResult, 'countsByKind'> {
  if (nodes.length === 0) {
    return { nodes: [], edges: [], bounds: computeBounds([]) };
  }

  const allSchema = nodes.every((n) => n.kind === 'schema');
  const allModule = nodes.every((n) => n.kind === 'module');
  const mode = options?.mode ?? (allSchema ? 'schema' : allModule ? 'module' : 'system');
  const colGap = mode === 'module' ? 130 : 110;
  const rowGap = 30;
  const placed = nodes.map((n) => ({ ...n }));
  const byId = new Map(placed.map((n) => [n.id, n]));

  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  for (const n of placed) {
    outgoing.set(n.id, []);
    incoming.set(n.id, []);
  }
  for (const e of edges) {
    if (e.fromId === e.toId) continue;
    if (!byId.has(e.fromId) || !byId.has(e.toId)) continue;
    outgoing.get(e.fromId)!.push(e.toId);
    incoming.get(e.toId)!.push(e.fromId);
  }

  let columns: GraphNode[][] = [];

  if (mode === 'schema' || mode === 'module') {
    const depth = new Map<string, number>();
    const visiting = new Set<string>();
    const getDepth = (id: string): number => {
      if (depth.has(id)) return depth.get(id)!;
      if (visiting.has(id)) return 0;
      visiting.add(id);
      const targets = outgoing.get(id) ?? [];
      let maxTarget = -1;
      for (const t of targets) {
        if (visiting.has(t)) continue;
        maxTarget = Math.max(maxTarget, getDepth(t));
      }
      visiting.delete(id);
      const d = maxTarget + 1;
      depth.set(id, d);
      return d;
    };
    for (const n of placed) getDepth(n.id);
    const maxDepth = Math.max(0, ...Array.from(depth.values()));
    columns = Array.from({ length: maxDepth + 1 }, () => []);
    for (const n of placed) {
      const colIdx = maxDepth - (depth.get(n.id) ?? 0);
      columns[colIdx].push(n);
    }
    columns = columns.filter((col) => col.length > 0);
    if (columns.length === 1 && columns[0].length >= 4) {
      const half = Math.ceil(columns[0].length / 2);
      columns = [columns[0].slice(0, half), columns[0].slice(half)];
    }
  } else {
    for (const kinds of SYSTEM_COLUMNS) {
      const colNodes = placed.filter((n) => kinds.includes(n.kind));
      if (colNodes.length > 0) {
        colNodes.sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
        columns.push(colNodes);
      }
    }
  }

  for (const col of columns) {
    col.sort((a, b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
  }

  const posIndex = new Map<string, number>();
  const syncPos = () => {
    for (const col of columns) {
      col.forEach((n, idx) => posIndex.set(n.id, idx));
    }
  };
  syncPos();
  for (let pass = 0; pass < 3; pass += 1) {
    for (let c = 1; c < columns.length; c += 1) {
      columns[c].sort((a, b) => {
        const score = (id: string) => {
          const preds = incoming.get(id) ?? [];
          const valid = preds.map((p) => posIndex.get(p)).filter((v): v is number => v !== undefined);
          return valid.length ? valid.reduce((s, v) => s + v, 0) / valid.length : posIndex.get(id) ?? 0;
        };
        return score(a.id) - score(b.id);
      });
      syncPos();
    }
    for (let c = columns.length - 2; c >= 0; c -= 1) {
      columns[c].sort((a, b) => {
        const score = (id: string) => {
          const succs = outgoing.get(id) ?? [];
          const valid = succs.map((s) => posIndex.get(s)).filter((v): v is number => v !== undefined);
          return valid.length ? valid.reduce((s, v) => s + v, 0) / valid.length : posIndex.get(id) ?? 0;
        };
        return score(a.id) - score(b.id);
      });
      syncPos();
    }
  }

  const colHeights = columns.map(
    (col) => col.reduce((sum, n) => sum + n.h, 0) + Math.max(0, col.length - 1) * rowGap,
  );
  const maxColH = Math.max(...colHeights, 0);

  let curX = 0;
  columns.forEach((col, cIdx) => {
    let curY = (maxColH - colHeights[cIdx]) / 2;
    for (const n of col) {
      n.x = Math.round(curX);
      n.y = Math.round(curY);
      curY += n.h + rowGap;
    }
    curX += NODE_WIDTH + colGap;
  });

  return { nodes: placed, edges, bounds: computeBounds(placed) };
}
