import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBlankProject } from '../src/model/sampleProject';
import {
  __resetStorageForTesting,
  deleteProjectById,
  getMeta,
  getStorageBackendName,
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
    expect(firstOpen.projects[0].schemaVersion).toBe(3);
    expect(firstOpen.projects[0].pages).toEqual([]);
    expect(firstOpen.projects[0].scripts).toEqual([]);
    expect(firstOpen.projects[0].overview.crossCuttingItems).toHaveLength(3);
    expect(firstOpen.projects[0].overview.crossCuttingItems[0]).toMatchObject({
      category: 'Authentication & Authorization',
      details: 'JWT auth',
    });

    // Confirm upgraded v3 project was persisted back to storage
    const storedRaw = JSON.parse(fakeLs.getItem('sloth-specs:projects:v1') ?? '[]') as Array<
      Record<string, unknown>
    >;
    expect(storedRaw[0].schemaVersion).toBe(3);
    expect((storedRaw[0].overview as Record<string, unknown>).crossCutting).toBeUndefined();

    // Subsequent open should require zero migrations
    const secondOpen = await loadAllProjectsWithMigrationInfo();
    expect(secondOpen.migratedCount).toBe(0);
    expect(secondOpen.projects[0].schemaVersion).toBe(3);
  });
});
