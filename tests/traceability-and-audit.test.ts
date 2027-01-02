import { describe, expect, it } from 'vitest';
import {
  buildTraceabilityIndex,
  buildTraceabilityMatrix,
  extractMentionIds,
  splitTextWithMentions,
} from '../src/engine/traceability';
import { createBlankProject, createSampleProject } from '../src/model/sampleProject';

describe('Inline @ID mention parser', () => {
  it('extracts entity, resource function, and requirement IDs', () => {
    const text = 'Use @RES-01.readSample for @SCH-02 inside @CMP-03 to satisfy @REQ-02.1 and @ROLE-01.';
    expect(extractMentionIds(text)).toEqual([
      'RES-01.readSample',
      'SCH-02',
      'CMP-03',
      'REQ-02.1',
      'ROLE-01',
    ]);
    const parts = splitTextWithMentions('See @SCH-01.');
    expect(parts).toEqual([
      { type: 'text', value: 'See ' },
      { type: 'mention', value: '@SCH-01', id: 'SCH-01' },
      { type: 'text', value: '.' },
    ]);
  });
});

describe('Unified traceability index & sample project health', () => {
  it('aggregates both structured links and inline @ID mentions into backlinks', () => {
    const sample = createSampleProject();
    const index = buildTraceabilityIndex(sample);
    const sch01Backlinks = index.incoming.get('SCH-01') ?? [];
    expect(sch01Backlinks.some((e) => e.fromId === 'FEAT-01' && e.viaMention)).toBe(true);
    expect(sch01Backlinks.some((e) => e.fromId === 'RES-01.applyInput')).toBe(true);

    // Function callers propagate to parent RES-01 backlinks too
    const res01Backlinks = index.incoming.get('RES-01') ?? [];
    expect(res01Backlinks.some((e) => e.toId === 'RES-01.applyInput')).toBe(true);

    // Matrix contains all 4 features
    const matrix = buildTraceabilityMatrix(sample, index);
    expect(matrix).toHaveLength(4);
    expect(matrix[0].moduleIds).toContain('MOD-02');
  });

  it('sample project has zero errors and flags intentional REQ-03.3 warning', () => {
    const sample = createSampleProject();
    const index = buildTraceabilityIndex(sample);
    const errors = index.audit.filter((a) => a.severity === 'error');
    const warnings = index.audit.filter((a) => a.severity === 'warning');
    expect(errors).toHaveLength(0);
    expect(warnings.some((w) => w.rule === 'unbacked_feature_or_req' && w.entityId === 'REQ-03.3')).toBe(true);
    expect(warnings).toHaveLength(1);
  });
});

describe('All 8 automated Health Audit rules', () => {
  it('1. detects broken_reference (error) for both structured and @ID mentions', () => {
    const p = createBlankProject('Broken');
    p.features.push({
      id: 'FEAT-01',
      title: 'F',
      description: 'Refs missing @SCH-99',
      priority: 'must',
      roleIds: ['ROLE-99'],
      schemaIds: [],
      resourceRefs: [],
      requirements: [],
    });
    const audit = buildTraceabilityIndex(p).audit;
    expect(audit.some((a) => a.rule === 'broken_reference' && a.severity === 'error' && a.targetId === 'SCH-99')).toBe(true);
    expect(audit.some((a) => a.rule === 'broken_reference' && a.severity === 'error' && a.targetId === 'ROLE-99')).toBe(true);
  });

  it('2. detects orphan_schema even with self-reference, clears when referenced elsewhere', () => {
    const p = createBlankProject('Orphan');
    p.schemas.push({
      id: 'SCH-01',
      title: 'SelfOnly',
      description: '',
      props: [
        {
          id: 'PROP-01',
          name: 'next',
          type: { kind: 'ref', refSchemaId: 'SCH-01', isList: false, optional: true },
        },
      ],
    });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'orphan_schema' && a.entityId === 'SCH-01')).toBe(true);

    p.features.push({
      id: 'FEAT-01',
      title: 'Uses SCH-01',
      description: '',
      priority: 'must',
      roleIds: [],
      schemaIds: ['SCH-01'],
      resourceRefs: [],
      requirements: [],
    });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'orphan_schema' && a.entityId === 'SCH-01')).toBe(false);
  });

  it('3. detects unbacked_feature_or_req and clears when backed by Component or Resource', () => {
    const p = createBlankProject('Unbacked');
    p.components.push({
      id: 'CMP-01',
      title: 'Screen',
      kind: 'Page',
      description: '',
      density: 'sm',
      blocks: [],
      featureIds: [],
      schemaIds: [],
    });
    p.features.push({
      id: 'FEAT-01',
      title: 'Unbacked Feature',
      description: '',
      priority: 'should',
      roleIds: [],
      schemaIds: [],
      resourceRefs: [],
      requirements: [
        {
          id: 'REQ-01.1',
          text: 'Needs UI or Resource',
          schemaIds: [],
          resourceRefs: [],
          roleIds: [],
          componentIds: [],
        },
      ],
    });
    let audit = buildTraceabilityIndex(p).audit;
    expect(audit.some((a) => a.rule === 'unbacked_feature_or_req' && a.entityId === 'FEAT-01')).toBe(true);
    expect(audit.some((a) => a.rule === 'unbacked_feature_or_req' && a.entityId === 'REQ-01.1')).toBe(true);

    p.features[0].requirements[0].componentIds.push('CMP-01');
    audit = buildTraceabilityIndex(p).audit;
    expect(audit.some((a) => a.rule === 'unbacked_feature_or_req')).toBe(false);
  });

  it('4. detects unmounted_component and clears when mounted in Shell Area', () => {
    const p = createBlankProject('Unmounted');
    p.components.push({
      id: 'CMP-01',
      title: 'Orphan Widget',
      kind: 'Widget/Panel',
      description: '',
      density: 'sm',
      blocks: [],
      featureIds: [],
      schemaIds: [],
    });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'unmounted_component' && a.entityId === 'CMP-01')).toBe(true);

    p.shells.push({
      id: 'SHL-01',
      title: 'Main',
      description: '',
      density: 'sm',
      areas: [{ id: 'AREA-01', name: 'Main', x: 0, y: 0, w: 6, h: 6, defaultComponentId: 'CMP-01', featureIds: [], schemaIds: [] }],
      navRules: [],
      roleIds: [],
      featureIds: [],
    });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'unmounted_component' && a.entityId === 'CMP-01')).toBe(false);
  });

  it('5. detects unpackaged_entity and clears when assigned to a Module', () => {
    const p = createBlankProject('Unpackaged');
    p.resources.push({ id: 'RES-01', title: 'API', kind: 'External API', description: '', functions: [] });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'unpackaged_entity' && a.entityId === 'RES-01')).toBe(true);

    p.modules.push({
      id: 'MOD-01',
      title: 'Backend',
      platform: 'Cloud API',
      description: '',
      featureIds: [],
      shellIds: [],
      componentIds: [],
      resourceIds: ['RES-01'],
      schemaIds: [],
      roleIds: [],
      dependsOn: [],
    });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'unpackaged_entity' && a.entityId === 'RES-01')).toBe(false);
  });

  it('6. detects unused_role and clears when linked to a Feature', () => {
    const p = createBlankProject('UnusedRole');
    p.roles.push({ id: 'ROLE-01', title: 'Guest', relationship: '', goals: '', permissions: '' });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'unused_role' && a.entityId === 'ROLE-01')).toBe(true);

    p.features.push({
      id: 'FEAT-01',
      title: 'Browse',
      description: '',
      priority: 'nice',
      roleIds: ['ROLE-01'],
      schemaIds: [],
      resourceRefs: [],
      requirements: [],
    });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'unused_role' && a.entityId === 'ROLE-01')).toBe(false);
  });

  it('7. detects empty_module and clears when any entity is assigned', () => {
    const p = createBlankProject('EmptyMod');
    p.modules.push({
      id: 'MOD-01',
      title: 'Empty',
      platform: 'CLI',
      description: '',
      featureIds: [],
      shellIds: [],
      componentIds: [],
      resourceIds: [],
      schemaIds: [],
      roleIds: [],
      dependsOn: [],
    });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'empty_module' && a.entityId === 'MOD-01')).toBe(true);

    p.roles.push({ id: 'ROLE-01', title: 'Op', relationship: '', goals: '', permissions: '' });
    p.modules[0].roleIds.push('ROLE-01');
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'empty_module' && a.entityId === 'MOD-01')).toBe(false);
  });

  it('supports 1-level parentFeatureId backing, slotComponentId mounting, and design system mentions', () => {
    const p = createBlankProject('Extended');
    p.components.push(
      {
        id: 'CMP-01',
        title: 'Host',
        kind: 'Page',
        description: '',
        density: 'sm',
        blocks: [
          {
            id: 'BLK-01',
            controlType: 'slot',
            label: 'Plugged Widget',
            x: 0,
            y: 0,
            w: 4,
            h: 4,
            slotComponentId: 'CMP-02',
            featureIds: [],
            reqIds: [],
          },
        ],
        featureIds: [],
        schemaIds: [],
      },
      {
        id: 'CMP-02',
        title: 'Child Widget',
        kind: 'Widget/Panel',
        description: '',
        density: 'sm',
        blocks: [],
        featureIds: [],
        schemaIds: [],
      },
    );
    p.shells.push({
      id: 'SHL-01',
      title: 'Main',
      description: '',
      density: 'sm',
      areas: [{ id: 'AREA-01', name: 'Main', x: 0, y: 0, w: 6, h: 6, defaultComponentId: 'CMP-01', featureIds: [], schemaIds: [] }],
      navRules: [],
      roleIds: [],
      featureIds: [],
      assetIds: ['AST-01'],
    });
    p.features.push(
      {
        id: 'FEAT-01',
        title: 'Umbrella',
        description: '',
        priority: 'must',
        roleIds: [],
        schemaIds: [],
        resourceRefs: [],
        requirements: [],
      },
      {
        id: 'FEAT-02',
        title: 'Sub',
        description: '',
        priority: 'should',
        parentFeatureId: 'FEAT-01',
        roleIds: [],
        schemaIds: [],
        resourceRefs: [],
        requirements: [
          {
            id: 'REQ-02.1',
            text: 'Uses @CMP-02',
            tags: ['UI'],
            schemaIds: [],
            resourceRefs: [],
            roleIds: [],
            componentIds: ['CMP-02'],
          },
        ],
      },
    );
    p.designSystem = {
      colors: [],
      tokens: [],
      rules: [{ id: 'RULE-01', title: 'Spacing', text: 'Applies to @CMP-01' }],
      assets: [
        {
          id: 'AST-01',
          title: 'Ref Mockup',
          kind: 'Mockup',
          filename: 'AST-01-ref.svg',
          mimeType: 'image/svg+xml',
          dataUrl: 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E',
          byteSize: 6,
        },
      ],
    };

    const index = buildTraceabilityIndex(p);
    // CMP-02 is considered mounted because BLK-01 slot embeds it
    expect(index.audit.some((a) => a.rule === 'unmounted_component' && a.entityId === 'CMP-02')).toBe(false);
    // FEAT-01 is considered backed because child FEAT-02 is backed
    expect(index.audit.some((a) => a.rule === 'unbacked_feature_or_req' && a.entityId === 'FEAT-01')).toBe(false);
    // AST-01 and RULE-01 populate backlinks cleanly
    expect((index.incoming.get('AST-01') ?? []).some((e) => e.fromId === 'SHL-01')).toBe(true);
    expect((index.incoming.get('CMP-01') ?? []).some((e) => e.fromId === 'RULE-01')).toBe(true);
  });

  it('suppresses unbacked_feature_or_req warnings for deferred requirements and all-deferred features', () => {
    const sample = createSampleProject();
    const feat3 = sample.features.find((f) => f.id === 'FEAT-03')!;
    const req33 = feat3.requirements.find((r) => r.id === 'REQ-03.3')!;
    req33.status = 'deferred';
    const afterDefer = buildTraceabilityIndex(sample);
    expect(afterDefer.audit.some((a) => a.entityId === 'REQ-03.3')).toBe(false);

    // Status 'done' still participates in unbacked warning checks
    req33.status = 'done';
    const afterDone = buildTraceabilityIndex(sample);
    expect(afterDone.audit.some((a) => a.rule === 'unbacked_feature_or_req' && a.entityId === 'REQ-03.3')).toBe(true);

    // All-deferred feature suppresses the feature-level unbacked warning too
    const p = createBlankProject('DeferredFeature');
    p.features.push({
      id: 'FEAT-01',
      title: 'Later',
      description: '',
      priority: 'nice',
      roleIds: [],
      schemaIds: [],
      resourceRefs: [],
      requirements: [
        {
          id: 'REQ-01.1',
          text: 'Future item',
          status: 'deferred',
          schemaIds: [],
          resourceRefs: [],
          roleIds: [],
          componentIds: [],
        },
      ],
    });
    expect(buildTraceabilityIndex(p).audit.some((a) => a.rule === 'unbacked_feature_or_req')).toBe(false);
  });

  it('8. detects missing_replacement (error), records replacedBy edges, skips library/concept packaged in module, and skips inactive shells/components', () => {
    const p = createBlankProject('V6Audit');
    p.modules.push({
      id: 'MOD-01',
      title: 'Core Lib',
      platform: 'Shared Lib',
      description: '',
      featureIds: ['FEAT-01'],
      shellIds: [],
      componentIds: [],
      resourceIds: [],
      schemaIds: [],
      roleIds: [],
      dependsOn: [],
    });
    p.features.push(
      {
        id: 'FEAT-01',
        title: 'Parser Engine',
        description: '',
        priority: 'must',
        kind: 'library',
        roleIds: [],
        schemaIds: [],
        resourceRefs: [],
        requirements: [
          {
            id: 'REQ-01.1',
            text: 'Pure parser requirement with no UI',
            schemaIds: [],
            resourceRefs: [],
            roleIds: [],
            componentIds: [],
          },
        ],
      },
      {
        id: 'FEAT-02',
        title: 'Unpackaged Concept',
        description: '',
        priority: 'nice',
        kind: 'concept',
        roleIds: [],
        schemaIds: [],
        resourceRefs: [],
        requirements: [],
      },
      {
        id: 'FEAT-03',
        title: 'Superseded Feature',
        description: '',
        priority: 'nice',
        status: 'superseded',
        roleIds: [],
        schemaIds: [],
        resourceRefs: [],
        requirements: [
          {
            id: 'REQ-03.1',
            text: 'Superseded req without replacement',
            status: 'superseded',
            schemaIds: [],
            resourceRefs: [],
            roleIds: [],
            componentIds: [],
          },
        ],
      },
    );
    p.shells.push({
      id: 'SHL-01',
      title: 'Deferred Shell',
      description: '',
      status: 'deferred',
      density: 'sm',
      areas: [],
      navRules: [],
      roleIds: [],
      featureIds: [],
    });
    p.components.push({
      id: 'CMP-01',
      title: 'Superseded Panel',
      kind: 'Widget/Panel',
      description: '',
      status: 'superseded',
      replacedBy: ['FEAT-01'],
      density: 'sm',
      blocks: [],
      featureIds: [],
      schemaIds: [],
    });

    const idx = buildTraceabilityIndex(p);
    // Packaged library feature + its req skip unbacked_feature_or_req
    expect(idx.audit.some((a) => a.rule === 'unbacked_feature_or_req' && (a.entityId === 'FEAT-01' || a.entityId === 'REQ-01.1'))).toBe(false);
    // Unpackaged concept feature still warns
    expect(idx.audit.some((a) => a.rule === 'unbacked_feature_or_req' && a.entityId === 'FEAT-02')).toBe(true);
    // Missing replacement is an error on FEAT-03 & REQ-03.1, NOT on CMP-01
    expect(idx.audit.some((a) => a.rule === 'missing_replacement' && a.severity === 'error' && a.entityId === 'FEAT-03')).toBe(true);
    expect(idx.audit.some((a) => a.rule === 'missing_replacement' && a.severity === 'error' && a.entityId === 'REQ-03.1')).toBe(true);
    expect(idx.audit.some((a) => a.rule === 'missing_replacement' && a.entityId === 'CMP-01')).toBe(false);
    // Deferred/superseded shells & components skip unmounted & unpackaged warnings
    expect(idx.audit.some((a) => a.rule === 'unpackaged_entity' && a.entityId === 'SHL-01')).toBe(false);
    expect(idx.audit.some((a) => a.rule === 'unmounted_component' && a.entityId === 'CMP-01')).toBe(false);
    expect(idx.audit.some((a) => a.rule === 'unpackaged_entity' && a.entityId === 'CMP-01')).toBe(false);
    // replacedBy populates backlinks
    expect((idx.incoming.get('FEAT-01') ?? []).some((e) => e.fromId === 'CMP-01' && e.field === 'replacedBy')).toBe(true);
  });
});
