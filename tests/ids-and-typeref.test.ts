import { describe, expect, it } from 'vitest';
import {
  assetPathForDocsDir,
  createDefaultTypeRef,
  formatFunctionSignature,
  formatTypeRef,
  nextId,
  nextReqId,
  normalizeDocsDir,
  normalizeProject,
  sanitizeFnName,
  slugify,
  specPathForDocsDir,
  validateProjectJson,
} from '../src/model/ids';
import { buildTraceabilityIndex } from '../src/engine/traceability';
import { createBlankProject, createSampleProject } from '../src/model/sampleProject';
import { CURRENT_SCHEMA_VERSION } from '../src/model/types';
import { migrateProject } from '../src/model/migrations';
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

  it('normalizes repo-relative docsDir paths safely against traversal', () => {
    expect(normalizeDocsDir()).toBe('docs');
    expect(normalizeDocsDir('  /docs//sloth-specs/  ')).toBe('docs/sloth-specs');
    expect(normalizeDocsDir('docs\\..\\sloth-specs/.')).toBe('docs/sloth-specs');
    expect(specPathForDocsDir('docs/sloth-specs')).toBe('docs/sloth-specs/sloth-specs.json');
    expect(assetPathForDocsDir('AST-01-a.svg', 'docs/sloth-specs')).toBe('docs/sloth-specs/assets/AST-01-a.svg');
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
    const fn = res.functions[0];
    expect(formatFunctionSignature(res, fn)).toBe('RES-01.applyInput(state: ref(SCH-01), input: ref(SCH-03)) -> ref(SCH-01)');
  });

  it('validates schemaVersion and rejects malformed or unsupported future JSON', () => {
    const sample = createSampleProject();
    const ok = validateProjectJson(JSON.parse(JSON.stringify(sample)));
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(ok.migrated).toBe(false);
    }

    // $schema annotation is stripped cleanly without flagging a migration
    const withSchemaKey = validateProjectJson({
      $schema: 'https://specs.slothworks.studio/schema/v5.json',
      ...JSON.parse(JSON.stringify(sample)),
    });
    expect(withSchemaKey.ok).toBe(true);
    if (withSchemaKey.ok) {
      expect(withSchemaKey.migrated).toBe(false);
      expect('$schema' in withSchemaKey.project).toBe(false);
    }

    expect(validateProjectJson(null).ok).toBe(false);
    expect(validateProjectJson({ schemaVersion: 0, name: 'Bad' }).ok).toBe(false);
    expect(validateProjectJson({ schemaVersion: 99, name: 'Future' }).ok).toBe(false);
    expect(validateProjectJson({ ...createBlankProject('X'), schemas: 'nope' }).ok).toBe(false);
  });

  it('migrates v1 fixed-slot overview.stack and overview.crossCutting into v2 flexible lists', () => {
    const blank = createBlankProject('Legacy');
    const legacyRaw = {
      ...blank,
      schemaVersion: 1,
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
        crossCutting: {
          auth: 'Use OIDC with @ROLE-01',
          errorHandling: '',
          testing: 'Vitest + Playwright',
          security: 'TLS 1.3 everywhere',
        },
        decisions: [],
      },
    };
    const res = validateProjectJson(legacyRaw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.migrated).toBe(true);
      expect(res.fromVersion).toBe(1);
      expect(res.project.schemaVersion).toBe(5);
      expect(res.project.pages).toEqual([]);
      expect(res.project.scripts).toEqual([]);
      expect(res.project.overview.stack).toBeUndefined();
      expect(res.project.overview.crossCutting).toBeUndefined();
      expect(res.project.overview.stackItems).toHaveLength(4);
      expect(res.project.overview.stackItems[0]).toMatchObject({ category: 'Frontend', name: 'Svelte' });
      expect(res.project.overview.stackItems[1]).toMatchObject({ category: 'Backend', name: 'Go' });
      expect(res.project.overview.stackItems[2]).toMatchObject({ category: 'Auth / Identity', name: 'OIDC' });
      expect(res.project.overview.stackItems[3]).toMatchObject({ category: 'Infrastructure / Deploy', name: 'Fly.io' });

      expect(res.project.overview.crossCuttingItems).toHaveLength(3);
      expect(res.project.overview.crossCuttingItems[0]).toMatchObject({
        id: 'CCC-01',
        category: 'Authentication & Authorization',
        details: 'Use OIDC with @ROLE-01',
      });
      expect(res.project.overview.crossCuttingItems[1]).toMatchObject({
        id: 'CCC-02',
        category: 'Testing Strategy',
        details: 'Vitest + Playwright',
      });
      expect(res.project.overview.crossCuttingItems[2]).toMatchObject({
        id: 'CCC-03',
        category: 'Security & Privacy',
        details: 'TLS 1.3 everywhere',
      });
      expect(res.project.counters.STK).toBe(4);
      expect(res.project.counters.CCC).toBe(3);

      // Re-running migration on already-v5 project is a clean no-op
      const secondPass = migrateProject(res.project);
      expect(secondPass.migrated).toBe(false);
      expect(secondPass.fromVersion).toBe(5);
      expect(secondPass.toVersion).toBe(5);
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
