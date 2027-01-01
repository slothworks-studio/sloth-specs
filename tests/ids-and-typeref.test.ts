import { describe, expect, it } from 'vitest';
import {
  createDefaultTypeRef,
  formatFunctionSignature,
  formatTypeRef,
  nextId,
  nextReqId,
  normalizeProject,
  sanitizeFnName,
  slugify,
  validateProjectJson,
} from '../src/model/ids';
import { buildTraceabilityIndex } from '../src/engine/traceability';
import { createBlankProject, createSampleProject } from '../src/model/sampleProject';
import { clampRect, GRID_DIMS } from '../src/model/grid';

describe('Stable ID generator & helpers', () => {
  it('generates monotonic IDs and never reuses deleted numbers', () => {
    let counters: Record<string, number> = {};
    const first = nextId(counters, 'SCH');
    counters = first.counters;
    const second = nextId(counters, 'SCH');
    counters = second.counters;
    const third = nextId(counters, 'SCH');
    expect(first.id).toBe('SCH-01');
    expect(second.id).toBe('SCH-02');
    expect(third.id).toBe('SCH-03');
  });

  it('scopes REQ-XX.Y monotonically to parent feature', () => {
    let counters: Record<string, number> = {};
    const r1 = nextReqId(counters, 'FEAT-02');
    counters = r1.counters;
    const r2 = nextReqId(counters, 'FEAT-02');
    counters = r2.counters;
    const rOther = nextReqId(counters, 'FEAT-03');
    expect(r1.id).toBe('REQ-02.1');
    expect(r2.id).toBe('REQ-02.2');
    expect(rOther.id).toBe('REQ-03.1');
  });

  it('slugifies titles and sanitizes function names safely', () => {
    expect(slugify('FieldNote Sensor Hub!')).toBe('fieldnote-sensor-hub');
    expect(sanitizeFnName('read sample (v2)')).toBe('read_sample_v2');
    expect(sanitizeFnName('123test')).toBe('fn_123test');
  });
});

describe('TypeRef formatting & serialization', () => {
  it('formats scalars, enums, refs, lists, and optionals', () => {
    expect(formatTypeRef(createDefaultTypeRef())).toBe('string');
    expect(
      formatTypeRef({
        kind: 'scalar',
        scalarType: 'enum',
        enumValues: ['low', 'high'],
        isList: false,
        optional: true,
      }),
    ).toBe('enum(low|high)?');
    expect(
      formatTypeRef({
        kind: 'ref',
        refSchemaId: 'SCH-03',
        isList: true,
        optional: true,
      }),
    ).toBe('ref(SCH-03)[]?');
  });

  it('formats resource function signatures including ref types', () => {
    const sample = createSampleProject();
    const res = sample.resources[0];
    const fn = res.functions[1];
    expect(formatFunctionSignature(res, fn)).toBe('RES-01.readSample(node: ref(SCH-02)) -> ref(SCH-03)');
  });

  it('validates schemaVersion and rejects malformed JSON', () => {
    const sample = createSampleProject();
    const ok = validateProjectJson(JSON.parse(JSON.stringify(sample)));
    expect(ok.ok).toBe(true);

    expect(validateProjectJson(null).ok).toBe(false);
    expect(validateProjectJson({ schemaVersion: 2, name: 'Bad' }).ok).toBe(false);
    expect(validateProjectJson({ ...createBlankProject('X'), schemas: 'nope' }).ok).toBe(false);
  });

  it('migrates legacy fixed-slot overview.stack into flexible overview.stackItems', () => {
    const blank = createBlankProject('Legacy');
    const legacyRaw = {
      ...blank,
      overview: {
        summary: 'Old project',
        stack: {
          frontend: 'Svelte',
          backend: 'Go',
          database: '',
          auth: 'OIDC',
          deployment: 'Fly.io',
        },
        nonNegotiables: [],
        crossCutting: { auth: '', errorHandling: '', testing: '', security: '' },
        decisions: [],
      },
    };
    const res = validateProjectJson(legacyRaw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.project.overview.stackItems).toHaveLength(4);
      expect(res.project.overview.stackItems[0]).toMatchObject({ category: 'Frontend', name: 'Svelte' });
      expect(res.project.overview.stackItems[1]).toMatchObject({ category: 'Backend', name: 'Go' });
      expect(res.project.overview.stackItems[2]).toMatchObject({ category: 'Auth / Identity', name: 'OIDC' });
      expect(res.project.overview.stackItems[3]).toMatchObject({ category: 'Infrastructure / Deploy', name: 'Fly.io' });
    }
  });

  it('round-trips cyclic schema refs cleanly via JSON', () => {
    const proj = createBlankProject('Cyclic');
    proj.schemas.push(
      {
        id: 'SCH-01',
        title: 'Node',
        description: '',
        props: [
          {
            id: 'PROP-01',
            name: 'parent',
            type: { kind: 'ref', refSchemaId: 'SCH-01', isList: false, optional: true },
          },
          {
            id: 'PROP-02',
            name: 'edge',
            type: { kind: 'ref', refSchemaId: 'SCH-02', isList: true, optional: false },
          },
        ],
      },
      {
        id: 'SCH-02',
        title: 'Edge',
        description: '',
        props: [
          {
            id: 'PROP-03',
            name: 'target',
            type: { kind: 'ref', refSchemaId: 'SCH-01', isList: false, optional: false },
          },
        ],
      },
    );
    const parsed = validateProjectJson(JSON.parse(JSON.stringify(proj)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.schemas[0].props[0].type.refSchemaId).toBe('SCH-01');
      expect(parsed.project.schemas[1].props[0].type.refSchemaId).toBe('SCH-01');
    }
  });

  it('normalizes optional terminology without breaking legacy imports or traceability', () => {
    const legacy = createBlankProject('No Terms');
    delete legacy.terminology;

    const validated = validateProjectJson(JSON.parse(JSON.stringify(legacy)));
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.project.terminology).toEqual([]);
    }

    const sample = createSampleProject();
    const baseIndex = buildTraceabilityIndex(sample);
    const withTerms = normalizeProject({
      ...sample,
      terminology: [
        { id: 'term-1', term: 'Dummy @SCH-99', meaning: 'Should not create broken ref @SCH-99' },
      ],
    });
    expect(withTerms.terminology).toEqual([
      { id: 'term-1', term: 'Dummy @SCH-99', meaning: 'Should not create broken ref @SCH-99' },
    ]);
    const termIndex = buildTraceabilityIndex(withTerms);
    expect(termIndex.totalEntities).toBe(baseIndex.totalEntities);
    expect(termIndex.totalLinks).toBe(baseIndex.totalLinks);
    expect(termIndex.audit).toEqual(baseIndex.audit);
  });
});

describe('Square grid bounds clamping', () => {
  it('clamps rects inside sm, md, lg dimensions', () => {
    expect(GRID_DIMS.sm.cols).toBe(12);
    expect(GRID_DIMS.md.cols).toBe(16);
    expect(GRID_DIMS.lg.cols).toBe(24);
    expect(clampRect({ x: 20, y: 12, w: 6, h: 4 }, 'sm')).toEqual({ x: 6, y: 4, w: 6, h: 4 });
  });
});
