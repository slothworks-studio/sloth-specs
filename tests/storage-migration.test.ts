import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlankProject } from '../src/model/sampleProject';
import { migrateProject } from '../src/model/migrations';
import { buildTraceabilityIndex } from '../src/engine/traceability';
import {
  __resetStorageForTesting,
  deleteProjectById,
  getMeta,
  getStorageBackendName,
  getStorageWarning,
  loadAllProjects,
  loadAllProjectsWithMigrationInfo,
  saveProject,
  setMeta,
} from '../src/store/storage';

function createMemoryLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('Storage backend & legacy quick-specs migration', () => {
  let fakeLs: Storage;

  beforeEach(() => {
    __resetStorageForTesting();
    fakeLs = createMemoryLocalStorage();
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('localStorage', fakeLs);
  });

  afterEach(() => {
    __resetStorageForTesting();
    vi.unstubAllGlobals();
  });

  it('migrates legacy quick-specs localStorage projects and metadata once without duplicating', async () => {
    const legacyProject = createBlankProject('Legacy Spec');
    legacyProject.id = 'legacy-1';
    legacyProject.updatedAt = '2026-01-01T00:00:00.000Z';

    fakeLs.setItem('quick-specs:projects:v1', JSON.stringify([legacyProject]));
    fakeLs.setItem('quick-specs:meta:v1', JSON.stringify({ theme: 'light', activeProjectId: 'legacy-1' }));

    expect(await getStorageBackendName()).toBe('localstorage');

    const loaded = await loadAllProjects();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe('legacy-1');
    expect(loaded[0].name).toBe('Legacy Spec');
    expect(await getMeta('theme')).toBe('light');
    expect(await getMeta('activeProjectId')).toBe('legacy-1');
    expect(await getMeta('migratedFromQuickSpecs')).toBe('1');

    // Confirm data lives under the new sloth-specs keys
    expect(fakeLs.getItem('sloth-specs:projects:v1')).toContain('legacy-1');
    expect(fakeLs.getItem('sloth-specs:meta:v1')).toContain('migratedFromQuickSpecs');

    // Re-running after deletion should NOT resurrect the legacy project
    await deleteProjectById('legacy-1');
    __resetStorageForTesting();
    const afterReload = await loadAllProjects();
    expect(afterReload).toHaveLength(0);
  });

  it('saves, updates, loads, and deletes projects under sloth-specs keys', async () => {
    const proj = createBlankProject('New Spec');
    proj.id = 'ss-1';
    proj.updatedAt = '2026-06-01T00:00:00.000Z';

    await saveProject(proj);
    await setMeta('theme', 'dark');

    const list = await loadAllProjects();
    expect(list.map((p) => p.id)).toEqual(['ss-1']);
    expect(await getMeta('theme')).toBe('dark');
    expect(fakeLs.getItem('sloth-specs:projects:v1')).toContain('New Spec');

    await deleteProjectById('ss-1');
    expect(await loadAllProjects()).toHaveLength(0);
  });

  it('does not overwrite existing sloth-specs projects with legacy data', async () => {
    const legacyProject = createBlankProject('Old Legacy');
    legacyProject.id = 'old-1';
    const currentProject = createBlankProject('Current Project');
    currentProject.id = 'cur-1';

    fakeLs.setItem('quick-specs:projects:v1', JSON.stringify([legacyProject]));
    fakeLs.setItem('sloth-specs:projects:v1', JSON.stringify([currentProject]));

    const loaded = await loadAllProjects();
    expect(loaded.map((p) => p.id)).toEqual(['cur-1']);
    expect(await getMeta('migratedFromQuickSpecs')).toBe('1');
  });

  it('auto-migrates stored v1 projects to v2 on open and persists upgraded records', async () => {
    const v1Base = createBlankProject('Legacy V1 Project');
    const v1Project = {
      ...v1Base,
      id: 'v1-proj',
      schemaVersion: 1,
      overview: {
        summary: 'Saved under schema v1',
        stackItems: [{ id: 'STK-01', category: 'Frontend', name: 'React' }],
        nonNegotiables: [],
        crossCutting: {
          auth: 'JWT auth',
          errorHandling: 'Retry 3x',
          testing: '',
          security: 'HTTPS only',
        },
        decisions: [],
      },
    };

    fakeLs.setItem('sloth-specs:projects:v1', JSON.stringify([v1Project]));

    const firstOpen = await loadAllProjectsWithMigrationInfo();
    expect(firstOpen.migratedCount).toBe(1);
    expect(firstOpen.projects).toHaveLength(1);
    expect(firstOpen.projects[0].schemaVersion).toBe(6);
    expect(firstOpen.projects[0].pages).toEqual([]);
    expect(firstOpen.projects[0].scripts).toEqual([]);
    expect(firstOpen.projects[0].overview.crossCuttingItems).toHaveLength(3);
    expect(firstOpen.projects[0].overview.crossCuttingItems[0]).toMatchObject({
      category: 'Authentication & Authorization',
      details: 'JWT auth',
    });

    // Confirm upgraded v6 project was persisted back to storage
    const storedRaw = JSON.parse(fakeLs.getItem('sloth-specs:projects:v1') ?? '[]') as Array<
      Record<string, unknown>
    >;
    expect(storedRaw[0].schemaVersion).toBe(6);
    expect((storedRaw[0].overview as Record<string, unknown>).crossCutting).toBeUndefined();

    // Subsequent open should require zero migrations
    const secondOpen = await loadAllProjectsWithMigrationInfo();
    expect(secondOpen.migratedCount).toBe(0);
    expect(secondOpen.projects[0].schemaVersion).toBe(6);
  });

  it('auto-migrates stored v3 projects to v6 preserving omitted requirement status and assetPath', () => {
    const v3Base = createBlankProject('V3 Project');
    const v3Project = {
      ...v3Base,
      schemaVersion: 3,
      features: [
        {
          id: 'FEAT-01',
          title: 'Calc',
          description: '',
          priority: 'must',
          roleIds: [],
          schemaIds: [],
          resourceRefs: [],
          requirements: [
            {
              id: 'REQ-01.1',
              text: 'Legacy req without status',
              tags: [],
              schemaIds: [],
              resourceRefs: [],
              roleIds: [],
              componentIds: [],
            },
          ],
        },
      ],
      designSystem: {
        colors: [],
        tokens: [],
        rules: [],
        assets: [
          {
            id: 'AST-01',
            title: 'Mockup',
            kind: 'Mockup',
            filename: 'mockup.png',
            mimeType: 'image/png',
            assetPath: 'docs/assets/AST-01-mockup.png',
            byteSize: 123,
          },
        ],
      },
    };
    const res = migrateProject(v3Project);
    expect(res.migrated).toBe(true);
    expect(res.fromVersion).toBe(3);
    expect(res.toVersion).toBe(6);
    expect(res.project.schemaVersion).toBe(6);
    expect(res.project.features[0].requirements[0].status).toBe('open');
    expect(res.project.features[0].kind).toBe('ui');
    expect(res.project.designSystem?.assets[0].assetPath).toBe('docs/assets/AST-01-mockup.png');
    expect(res.project.designSystem?.assets[0].dataUrl).toBe('');
    // Re-running on v6 is a clean no-op
    expect(migrateProject(res.project).migrated).toBe(false);
  });

  it('auto-migrates stored v4 projects to v6 and normalizes docsDir', () => {
    const v4Base = createBlankProject('V4 Project');
    const v4Project = {
      ...v4Base,
      schemaVersion: 4,
      docsDir: '/docs//sloth-specs/',
    };
    const res = migrateProject(v4Project);
    expect(res.migrated).toBe(true);
    expect(res.fromVersion).toBe(4);
    expect(res.toVersion).toBe(6);
    expect(res.project.docsDir).toBe('docs/sloth-specs');
    expect(migrateProject(res.project).migrated).toBe(false);
  });

  it('auto-migrates v5 projects to v6 (superseded tags, Replaced by IDs, feature kind, shell/component status, HTML prototype)', () => {
    const v5Base = createBlankProject('V5 Project');
    const v5Project = {
      ...v5Base,
      schemaVersion: 5,
      layout: 'split',
      features: [
        {
          id: 'FEAT-01',
          title: 'Old Feature',
          description: 'Old flow. Replaced by @FEAT-02, FEAT-03.',
          priority: 'must',
          roleIds: [],
          schemaIds: [],
          resourceRefs: [],
          requirements: [
            {
              id: 'REQ-01.1',
              text: 'Deprecated rule',
              status: 'open',
              tags: ['Legacy', 'Superseded'],
              schemaIds: [],
              resourceRefs: [],
              roleIds: [],
              componentIds: [],
            },
            {
              id: 'REQ-01.2',
              text: 'Old calc step. Replaced by REQ-02.1 and REQ-02.2.',
              tags: [],
              schemaIds: [],
              resourceRefs: [],
              roleIds: [],
              componentIds: [],
            },
            {
              id: 'REQ-01.3',
              text: '[Superseded by the wiring map, see @FEAT-02] Old wiring.',
              tags: [],
              schemaIds: [],
              resourceRefs: [],
              roleIds: [],
              componentIds: [],
            },
            {
              id: 'REQ-01.4',
              text: '[Superseded, see @REQ-02.1] Legacy publishing note.',
              tags: [],
              schemaIds: [],
              resourceRefs: [],
              roleIds: [],
              componentIds: [],
            },
          ],
        },
        {
          id: 'FEAT-02',
          title: 'Core Lib',
          description: 'Library module',
          priority: 'must',
          kind: 'library',
          roleIds: [],
          schemaIds: [],
          resourceRefs: [],
          requirements: [],
        },
      ],
      shells: [
        {
          id: 'SHL-01',
          title: 'Legacy Shell',
          description: 'Replaced by SHL-02.',
          density: 'md',
          areas: [],
          navRules: [],
          roleIds: [],
          featureIds: [],
        },
      ],
      components: [
        {
          id: 'CMP-01',
          title: 'Old Panel',
          kind: 'Widget/Panel',
          description: 'Superseded by CMP-02',
          density: 'md',
          blocks: [],
          featureIds: [],
          schemaIds: [],
        },
      ],
      designSystem: {
        colors: [],
        tokens: [],
        rules: [],
        assets: [
          {
            id: 'AST-01',
            title: 'Interactive Proto',
            filename: 'proto.html',
            mimeType: 'text/html',
            dataUrl: '',
            byteSize: 42,
          },
        ],
      },
    };
    const res = migrateProject(v5Project);
    expect(res.migrated).toBe(true);
    expect(res.fromVersion).toBe(5);
    expect(res.toVersion).toBe(6);
    expect((res.project as unknown as Record<string, unknown>).layout).toBeUndefined();
    expect(res.project.features[0].kind).toBe('ui');
    expect(res.project.features[0].status).toBe('superseded');
    expect(res.project.features[0].replacedBy).toEqual(['FEAT-02', 'FEAT-03']);
    expect(res.project.features[0].requirements[0].status).toBe('superseded');
    expect(res.project.features[0].requirements[0].tags).toEqual(['Legacy']);
    expect(res.project.features[0].requirements[1].status).toBe('superseded');
    expect(res.project.features[0].requirements[1].replacedBy).toEqual(['REQ-02.1', 'REQ-02.2']);
    expect(res.project.features[0].requirements[2].status).toBe('superseded');
    expect(res.project.features[0].requirements[2].replacedBy).toEqual(['FEAT-02']);
    expect(res.project.features[0].requirements[3].status).toBe('superseded');
    expect(res.project.features[0].requirements[3].replacedBy).toEqual(['REQ-02.1']);
    expect(res.project.features[1].kind).toBe('library');
    expect(res.project.features[1].status).toBe('open');
    expect(res.project.shells[0].status).toBe('superseded');
    expect(res.project.shells[0].replacedBy).toEqual(['SHL-02']);
    expect(res.project.components[0].status).toBe('superseded');
    expect(res.project.components[0].replacedBy).toEqual(['CMP-02']);
    expect(res.project.designSystem?.assets[0].kind).toBe('Prototype');
    // Re-running on clean v6 (even with transient layout annotation) is a clean no-op
    expect(migrateProject({ ...res.project, layout: 'split' }).migrated).toBe(false);
  });

  it('recovers cleanly when IndexedDB open is blocked and falls back to localStorage with a warning', async () => {
    __resetStorageForTesting();
    const blockedIdb = {
      open: () => {
        const req: {
          onupgradeneeded: (() => void) | null;
          onsuccess: (() => void) | null;
          onerror: (() => void) | null;
          onblocked: (() => void) | null;
        } = {
          onupgradeneeded: null,
          onsuccess: null,
          onerror: null,
          onblocked: null,
        };
        setTimeout(() => {
          req.onblocked?.();
        }, 10);
        return req;
      },
    };
    vi.stubGlobal('indexedDB', blockedIdb);
    fakeLs.setItem('sloth-specs:projects:v1', JSON.stringify([createBlankProject('Fallback Spec')]));

    const backend = await getStorageBackendName();
    expect(backend).toBe('localstorage');
    expect(getStorageWarning()).toContain('blocked');

    const loaded = await loadAllProjects();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe('Fallback Spec');
  });

  it('deeply normalizes agent-edited JSON missing nested arrays so traceability never crashes', () => {
    const partialAgentProject = {
      schemaVersion: 6,
      name: 'Agent Draft',
      counters: {},
      overview: {
        summary: 'Drafted by agent',
      },
      schemas: [{ id: 'SCH-01', title: 'Calc' }],
      resources: [{ id: 'RES-01', title: 'Engine', kind: 'Local Service', functions: [{ id: 'FN-01', name: 'run' }] }],
      roles: [{ id: 'ROLE-01', title: 'User' }],
      features: [{ id: 'FEAT-01', title: 'Add', priority: 'bogus', requirements: [{ id: 'REQ-01.1' }] }],
      shells: [{ id: 'SHL-01', title: 'Main', density: 'md', areas: [{ id: 'AREA-01', name: 'Body', x: 0, y: 0, w: 4, h: 4 }], navRules: [{ id: 'NAV-01', trigger: 'Launch' }] }],
      components: [{ id: 'CMP-01', title: 'Pad', kind: 'Widget/Panel', density: 'md', blocks: [{ id: 'BLK-01', controlType: 'button', label: '=', x: 0, y: 0, w: 2, h: 2 }] }],
      modules: [{ id: 'MOD-01', title: 'core' }],
    };

    const res = migrateProject(partialAgentProject);
    expect(res.migrated).toBe(true);
    expect(res.project.slug).toBe('agent-draft');
    expect(res.project.features[0].priority).toBe('must');
    expect(res.project.counters.REQ ?? 0).toBe(0);
    expect(res.project.counters['REQ:01']).toBe(1);

    // Must never throw inside traceability index builder
    const index = buildTraceabilityIndex(res.project);
    expect(index.entityMap.has('SCH-01')).toBe(true);
    expect(index.entityMap.has('REQ-01.1')).toBe(true);
    expect(index.entityMap.has('MOD-01')).toBe(true);
  });
});
