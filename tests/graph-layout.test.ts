import { describe, expect, it } from 'vitest';
import {
  ALL_GRAPH_KINDS,
  buildSystemGraph,
  computeGraphLayout,
  DEFAULT_SYSTEM_GRAPH_KINDS,
} from '../src/engine/graphLayout';
import { renderGraphToSvg } from '../src/engine/graphSvg';
import { createBlankProject, createSampleProject } from '../src/model/sampleProject';

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

describe('Interactive Graph builder & auto-layout engine', () => {
  it('builds a schema-only reference graph including cyclic self-loops', () => {
    const sample = createSampleProject();
    sample.schemas[0].props.push({
      id: 'PROP-SELF',
      name: 'manager',
      type: { kind: 'ref', refSchemaId: 'SCH-01', isList: false, optional: true },
    });

    const built = buildSystemGraph(sample, { visibleKinds: ['schema'] });
    expect(built.nodes.map((n) => n.id).sort()).toEqual(['SCH-01', 'SCH-02', 'SCH-03', 'SCH-04']);
    expect(built.edges.some((e) => e.fromId === 'SCH-03' && e.toId === 'SCH-02' && e.label?.includes('node'))).toBe(true);
    expect(built.edges.some((e) => e.fromId === 'SCH-04' && e.toId === 'SCH-03' && e.label?.includes('readings[]'))).toBe(true);
    expect(built.edges.some((e) => e.fromId === 'SCH-01' && e.toId === 'SCH-01' && e.isSelfLoop)).toBe(true);

    const layout = computeGraphLayout(built.nodes, built.edges, { mode: 'schema' });
    expect(layout.nodes).toHaveLength(4);
    for (let i = 0; i < layout.nodes.length; i += 1) {
      expect(Number.isFinite(layout.nodes[i].x)).toBe(true);
      expect(Number.isFinite(layout.nodes[i].y)).toBe(true);
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        expect(rectsOverlap(layout.nodes[i], layout.nodes[j])).toBe(false);
      }
    }
  });

  it('connects schemas to features, requirements, components, and resources with node filters', () => {
    const sample = createSampleProject();
    const built = buildSystemGraph(sample, {
      visibleKinds: ['schema', 'feature', 'requirement', 'component', 'resource'],
    });
    expect(built.nodes.some((n) => n.kind === 'role')).toBe(false);
    expect(built.nodes.some((n) => n.kind === 'module')).toBe(false);
    expect(built.edges.some((e) => e.fromId === 'FEAT-01' && e.toId === 'REQ-01.1')).toBe(true);
    expect(built.edges.some((e) => e.fromId === 'CMP-02' && e.toId === 'SCH-02')).toBe(true);
    expect(built.edges.some((e) => e.fromId === 'RES-01' && e.toId === 'SCH-02')).toBe(true);

    const layout = computeGraphLayout(built.nodes, built.edges, { mode: 'system' });
    for (let i = 0; i < layout.nodes.length; i += 1) {
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        expect(rectsOverlap(layout.nodes[i], layout.nodes[j])).toBe(false);
      }
    }
  });

  it('lays out full system graph cleanly with zero overlapping nodes', () => {
    const sample = createSampleProject();
    const built = buildSystemGraph(sample, { visibleKinds: ALL_GRAPH_KINDS });
    const layout = computeGraphLayout(built.nodes, built.edges, { mode: 'system' });
    expect(layout.nodes.length).toBeGreaterThan(15);
    for (let i = 0; i < layout.nodes.length; i += 1) {
      for (let j = i + 1; j < layout.nodes.length; j += 1) {
        expect(rectsOverlap(layout.nodes[i], layout.nodes[j])).toBe(false);
      }
    }
  });

  it('handles empty projects cleanly', () => {
    const empty = createBlankProject('Empty');
    const built = buildSystemGraph(empty, { visibleKinds: ALL_GRAPH_KINDS });
    const layout = computeGraphLayout(built.nodes, built.edges);
    expect(layout.nodes).toEqual([]);
    expect(layout.edges).toEqual([]);
  });

  it('keeps assets and design rules off in DEFAULT_SYSTEM_GRAPH_KINDS and supports module-only + slot + sub-feature edges + SVG export', () => {
    expect(DEFAULT_SYSTEM_GRAPH_KINDS).not.toContain('asset');
    expect(DEFAULT_SYSTEM_GRAPH_KINDS).not.toContain('design_rule');

    const sample = createSampleProject();
    // Add 1-level parent feature and slot component embedding
    sample.features[1].parentFeatureId = 'FEAT-01';
    sample.components[1].blocks.push({
      id: 'BLK-SLOT',
      controlType: 'slot',
      label: 'Embedded Detail',
      x: 0,
      y: 0,
      w: 4,
      h: 4,
      slotComponentId: 'CMP-04',
      featureIds: [],
      reqIds: [],
    });

    const defBuilt = buildSystemGraph(sample, { visibleKinds: DEFAULT_SYSTEM_GRAPH_KINDS });
    expect(defBuilt.nodes.some((n) => n.id === 'AST-01')).toBe(false);
    expect(defBuilt.nodes.some((n) => n.id === 'RULE-01')).toBe(false);
    expect(defBuilt.edges.some((e) => e.fromId === 'FEAT-01' && e.toId === 'FEAT-02' && e.label === 'sub-feature')).toBe(true);
    expect(defBuilt.edges.some((e) => e.fromId === 'CMP-02' && e.toId === 'CMP-04' && e.label === 'embeds')).toBe(true);

    const allBuilt = buildSystemGraph(sample, { visibleKinds: ALL_GRAPH_KINDS });
    expect(allBuilt.nodes.some((n) => n.id === 'AST-01')).toBe(true);
    expect(allBuilt.nodes.some((n) => n.id === 'RULE-01')).toBe(true);

    const modBuilt = buildSystemGraph(sample, { visibleKinds: ['module'] });
    expect(modBuilt.nodes.map((n) => n.id).sort()).toEqual(['MOD-01', 'MOD-02']);
    expect(modBuilt.edges.some((e) => e.fromId === 'MOD-01' && e.toId === 'MOD-02' && e.label === 'HTTPS / JSON')).toBe(true);
    const modLayout = computeGraphLayout(modBuilt.nodes, modBuilt.edges, { mode: 'module' });
    const svg = renderGraphToSvg(modLayout, { title: 'Modules' });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('Tablet PWA');
    expect(svg).toContain('HTTPS / JSON');
    expect(svg.endsWith('</svg>')).toBe(true);
  });
});
