import type { SlothSpecsProject, WorkItem } from '../model/types';
import { validateProjectJson } from '../model/ids';
import { migrateProject } from '../model/migrations';

const DB_NAME = 'sloth-specs-db';
const DB_VERSION = 3;
const STORE_PROJECTS = 'projects';
const STORE_META = 'meta';
const STORE_FOLDER_HANDLES = 'folderHandles';
const STORE_WORK_ITEMS = 'workItems';
const LS_PROJECTS_KEY = 'sloth-specs:projects:v1';
const LS_META_KEY = 'sloth-specs:meta:v1';
const LS_WORK_ITEMS_KEY = 'sloth-specs:work-items:v1';
const LS_PROBE_KEY = '__sloth_specs_probe';

const LEGACY_DB_NAME = 'quick-specs-db';
const LEGACY_LS_PROJECTS_KEY = 'quick-specs:projects:v1';
const LEGACY_LS_META_KEY = 'quick-specs:meta:v1';
const META_MIGRATED_KEY = 'migratedFromQuickSpecs';

type BackendKind = 'indexeddb' | 'localstorage' | 'memory';

const IDB_TIMEOUT_MS = 4000;
const IDB_BLOCKED_GRACE_MS = 1500;

const memoryProjects = new Map<string, SlothSpecsProject>();
const memoryMeta = new Map<string, string>();
const memoryFolderHandles = new Map<string, StoredFolderRecord>();
const memoryWorkItems = new Map<string, WorkItemQueueRecord>();
let resolvedBackend: BackendKind | null = null;
let dbPromise: Promise<IDBDatabase> | null = null;
let detectPromise: Promise<BackendKind> | null = null;
let migrationPromise: Promise<void> | null = null;
let persistRequested = false;
let storageWarning: string | null = null;

export interface StoredFolderRecord {
  projectId: string;
  folderName: string;
  handle: unknown;
  updatedAt: string;
}

export interface WorkItemQueueRecord {
  projectId: string;
  counter: number;
  items: WorkItem[];
}

export function getStorageWarning(): string | null {
  return storageWarning;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function __resetStorageForTesting(): void {
  resolvedBackend = null;
  dbPromise = null;
  detectPromise = null;
  migrationPromise = null;
  persistRequested = false;
  storageWarning = null;
  memoryProjects.clear();
  memoryMeta.clear();
  memoryFolderHandles.clear();
  memoryWorkItems.clear();
}

function requestStoragePersistenceOnce(): void {
  if (persistRequested) return;
  if (typeof window === 'undefined' || !window.isSecureContext) return;
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return;
  persistRequested = true;
  void navigator.storage.persist().catch(() => {});
}

function openIdb(name = DB_NAME, version = DB_VERSION): Promise<IDBDatabase> {
  if (name === DB_NAME && dbPromise) return dbPromise;
  const rawPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    let blockedTimer: ReturnType<typeof setTimeout> | null = null;

    const finishResolve = (db: IDBDatabase) => {
      if (settled) {
        try {
          db.close();
        } catch {
          // Ignore close error on late open
        }
        return;
      }
      settled = true;
      if (blockedTimer !== null) clearTimeout(blockedTimer);
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // Ignore close error
        }
        if (name === DB_NAME) dbPromise = null;
      };
      db.onclose = () => {
        if (name === DB_NAME) dbPromise = null;
      };
      resolve(db);
    };

    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      if (blockedTimer !== null) clearTimeout(blockedTimer);
      if (name === DB_NAME) dbPromise = null;
      reject(err);
    };

    try {
      if (typeof indexedDB === 'undefined') {
        finishReject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(name, version);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_FOLDER_HANDLES)) {
          db.createObjectStore(STORE_FOLDER_HANDLES, { keyPath: 'projectId' });
        }
        if (!db.objectStoreNames.contains(STORE_WORK_ITEMS)) {
          db.createObjectStore(STORE_WORK_ITEMS, { keyPath: 'projectId' });
        }
      };
      req.onsuccess = () => finishResolve(req.result);
      req.onerror = () => finishReject(req.error ?? new Error('IndexedDB open failed'));
      req.onblocked = () => {
        if (name === DB_NAME) {
          storageWarning =
            'IndexedDB upgrade is blocked by another open Sloth Specs tab/window. Close other tabs and reload to access saved specs.';
        }
        if (blockedTimer === null) {
          blockedTimer = setTimeout(() => {
            finishReject(new Error('IndexedDB open blocked'));
          }, IDB_BLOCKED_GRACE_MS);
        }
      };
    } catch (err) {
      finishReject(err instanceof Error ? err : new Error('IndexedDB open failed'));
    }
  });

  const timedPromise = withTimeout(rawPromise, IDB_TIMEOUT_MS, 'IndexedDB open').catch((err) => {
    if (name === DB_NAME) {
      dbPromise = null;
      if (!storageWarning) {
        storageWarning =
          'IndexedDB timed out while opening — close other Sloth Specs tabs and reload, or continue in fallback storage.';
      }
    }
    throw err;
  });

  if (name === DB_NAME) dbPromise = timedPromise;
  return timedPromise;
}

async function idbGetMeta(db: IDBDatabase, key: string): Promise<string | undefined> {
  return withTimeout(
    new Promise<string | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => resolve(req.result?.value as string | undefined);
      req.onerror = () => reject(req.error);
    }),
    IDB_TIMEOUT_MS,
    'IndexedDB getMeta',
  );
}

async function idbSetMeta(db: IDBDatabase, key: string, value: string): Promise<void> {
  return withTimeout(
    new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    }),
    IDB_TIMEOUT_MS,
    'IndexedDB setMeta',
  );
}

async function idbGetAllProjects(db: IDBDatabase): Promise<SlothSpecsProject[]> {
  return withTimeout(
    new Promise<SlothSpecsProject[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve((req.result as SlothSpecsProject[]) ?? []);
      req.onerror = () => reject(req.error);
    }),
    IDB_TIMEOUT_MS,
    'IndexedDB getAllProjects',
  );
}

async function idbGetAllMeta(db: IDBDatabase): Promise<Array<{ key: string; value: string }>> {
  if (!db.objectStoreNames.contains(STORE_META)) return [];
  return new Promise<Array<{ key: string; value: string }>>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).getAll();
    req.onsuccess = () => resolve((req.result as Array<{ key: string; value: string }>) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function legacyIdbExists(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  const idbWithList = indexedDB as IDBFactory & {
    databases?: () => Promise<Array<{ name?: string }>>;
  };
  if (typeof idbWithList.databases !== 'function') return false;
  try {
    const dbs = await idbWithList.databases();
    return dbs.some((info) => info.name === LEGACY_DB_NAME);
  } catch {
    return false;
  }
}

async function migrateLegacyStorage(backend: BackendKind): Promise<void> {
  if (backend === 'indexeddb') {
    const db = await openIdb();
    const migrated = await idbGetMeta(db, META_MIGRATED_KEY);
    if (migrated === '1') return;

    const currentProjects = await idbGetAllProjects(db);
    if (currentProjects.length === 0 && (await legacyIdbExists())) {
      try {
        const legacyDb = await withTimeout(
          new Promise<IDBDatabase>((resolve, reject) => {
            const req = indexedDB.open(LEGACY_DB_NAME);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error ?? new Error('Legacy DB open failed'));
            req.onblocked = () => reject(new Error('Legacy DB open blocked'));
          }),
          IDB_TIMEOUT_MS,
          'Legacy IndexedDB open',
        );
        try {
          const legacyProjects = legacyDb.objectStoreNames.contains(STORE_PROJECTS)
            ? await idbGetAllProjects(legacyDb)
            : [];
          const legacyMeta = await idbGetAllMeta(legacyDb);

          if (legacyProjects.length > 0 || legacyMeta.length > 0) {
            await new Promise<void>((resolve, reject) => {
              const tx = db.transaction([STORE_PROJECTS, STORE_META], 'readwrite');
              const projStore = tx.objectStore(STORE_PROJECTS);
              for (const proj of legacyProjects) {
                projStore.put(proj);
              }
              const metaStore = tx.objectStore(STORE_META);
              for (const entry of legacyMeta) {
                if (entry?.key && typeof entry.value === 'string') {
                  metaStore.put(entry);
                }
              }
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error);
            });
          }
        } finally {
          legacyDb.close();
        }
      } catch {
        // Best-effort migration only; never block app startup
      }
    }
    await idbSetMeta(db, META_MIGRATED_KEY, '1');
    return;
  }

  if (backend === 'localstorage') {
    try {
      const metaRaw = localStorage.getItem(LS_META_KEY);
      const metaObj = metaRaw ? (JSON.parse(metaRaw) as Record<string, string>) : {};
      if (metaObj[META_MIGRATED_KEY] === '1') return;

      const currentProjRaw = localStorage.getItem(LS_PROJECTS_KEY);
      if (!currentProjRaw) {
        const legacyProjRaw = localStorage.getItem(LEGACY_LS_PROJECTS_KEY);
        if (legacyProjRaw) {
          localStorage.setItem(LS_PROJECTS_KEY, legacyProjRaw);
        }
      }

      const legacyMetaRaw = localStorage.getItem(LEGACY_LS_META_KEY);
      if (legacyMetaRaw) {
        const legacyMeta = JSON.parse(legacyMetaRaw) as Record<string, string>;
        for (const [k, v] of Object.entries(legacyMeta)) {
          if (metaObj[k] === undefined && typeof v === 'string') {
            metaObj[k] = v;
          }
        }
      }
      metaObj[META_MIGRATED_KEY] = '1';
      localStorage.setItem(LS_META_KEY, JSON.stringify(metaObj));
    } catch {
      // Best-effort migration only
    }
  }
}

async function detectBackend(): Promise<BackendKind> {
  if (resolvedBackend) {
    if (migrationPromise) await migrationPromise;
    return resolvedBackend;
  }
  if (detectPromise) return detectPromise;

  detectPromise = (async () => {
    try {
      const db = await openIdb();
      // Smoke-test read transaction
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_META, 'readonly');
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.objectStore(STORE_META).get('__probe');
        }),
        IDB_TIMEOUT_MS,
        'IndexedDB probe',
      );
      resolvedBackend = 'indexeddb';
      migrationPromise = migrateLegacyStorage('indexeddb').catch(() => {});
      await migrationPromise;
      return resolvedBackend;
    } catch {
      // Fallback to localStorage (useful under restrictive file:// policies or blocked IDB upgrades)
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LS_PROBE_KEY, '1');
        localStorage.removeItem(LS_PROBE_KEY);
        resolvedBackend = 'localstorage';
        migrationPromise = migrateLegacyStorage('localstorage').catch(() => {});
        await migrationPromise;
        return resolvedBackend;
      }
    } catch {
      // Fallback to in-memory
    }
    resolvedBackend = 'memory';
    return resolvedBackend;
  })().finally(() => {
    detectPromise = null;
  });

  return detectPromise;
}

export async function getStorageBackendName(): Promise<BackendKind> {
  return detectBackend();
}

export interface LoadedProjectsResult {
  projects: SlothSpecsProject[];
  migratedCount: number;
}

async function loadRawProjects(backend: BackendKind): Promise<unknown[]> {
  if (backend === 'indexeddb') {
    const db = await openIdb();
    return idbGetAllProjects(db);
  }
  if (backend === 'localstorage') {
    try {
      const raw = localStorage.getItem(LS_PROJECTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return Array.from(memoryProjects.values());
}

/**
 * Loads all stored projects, automatically upgrading any legacy schema versions
 * to CURRENT_SCHEMA_VERSION and persisting upgraded records back to storage.
 */
export async function loadAllProjectsWithMigrationInfo(): Promise<LoadedProjectsResult> {
  const backend = await detectBackend();
  let rawList: unknown[] = [];
  try {
    rawList = await loadRawProjects(backend);
  } catch (err) {
    storageWarning =
      err instanceof Error
        ? `Failed to read saved projects (${err.message}).`
        : 'Failed to read saved projects from browser storage.';
    return { projects: [], migratedCount: 0 };
  }
  const migratedProjects: SlothSpecsProject[] = [];
  const toPersist: SlothSpecsProject[] = [];

  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    try {
      const res = migrateProject(raw);
      migratedProjects.push(res.project);
      if (res.migrated) {
        toPersist.push(res.project);
      }
    } catch {
      // Skip corrupted/unsupported future entries without blocking remaining projects
    }
  }

  for (const upgraded of toPersist) {
    try {
      await saveProject(upgraded);
    } catch {
      // Non-fatal; in-memory migrated copy is still returned
    }
  }

  migratedProjects.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
  return {
    projects: migratedProjects,
    migratedCount: toPersist.length,
  };
}

export async function loadAllProjects(): Promise<SlothSpecsProject[]> {
  const { projects } = await loadAllProjectsWithMigrationInfo();
  return projects;
}

export async function saveProject(project: SlothSpecsProject): Promise<void> {
  requestStoragePersistenceOnce();
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    const db = await openIdb();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(project);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  if (backend === 'localstorage') {
    const existing = (await loadRawProjects('localstorage')).filter(
      (p): p is SlothSpecsProject => Boolean(p && typeof p === 'object' && 'id' in p),
    );
    const filtered = existing.filter((p) => p.id !== project.id);
    filtered.push(project);
    try {
      localStorage.setItem(LS_PROJECTS_KEY, JSON.stringify(filtered));
    } catch {
      memoryProjects.set(project.id, project);
    }
    return;
  }
  memoryProjects.set(project.id, project);
}

export async function deleteProjectById(projectId: string): Promise<void> {
  await deleteFolderHandle(projectId).catch(() => {});
  await deleteWorkItems(projectId).catch(() => {});
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    const db = await openIdb();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  if (backend === 'localstorage') {
    const existing = await loadAllProjects();
    const filtered = existing.filter((p) => p.id !== projectId);
    try {
      localStorage.setItem(LS_PROJECTS_KEY, JSON.stringify(filtered));
    } catch {
      memoryProjects.delete(projectId);
    }
    return;
  }
  memoryProjects.delete(projectId);
}

export async function getMeta(key: string): Promise<string | undefined> {
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    const db = await openIdb();
    return idbGetMeta(db, key);
  }
  if (backend === 'localstorage') {
    try {
      const raw = localStorage.getItem(LS_META_KEY);
      if (!raw) return undefined;
      const obj = JSON.parse(raw) as Record<string, string>;
      return obj[key];
    } catch {
      return undefined;
    }
  }
  return memoryMeta.get(key);
}

export async function setMeta(key: string, value: string): Promise<void> {
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    const db = await openIdb();
    return idbSetMeta(db, key, value);
  }
  if (backend === 'localstorage') {
    try {
      const raw = localStorage.getItem(LS_META_KEY);
      const obj = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      obj[key] = value;
      localStorage.setItem(LS_META_KEY, JSON.stringify(obj));
    } catch {
      memoryMeta.set(key, value);
    }
    return;
  }
  memoryMeta.set(key, value);
}

export async function saveFolderHandle(
  projectId: string,
  folderName: string,
  handle: unknown,
): Promise<void> {
  const record: StoredFolderRecord = {
    projectId,
    folderName,
    handle,
    updatedAt: new Date().toISOString(),
  };
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    try {
      const db = await openIdb();
      if (db.objectStoreNames.contains(STORE_FOLDER_HANDLES)) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_FOLDER_HANDLES, 'readwrite');
          tx.objectStore(STORE_FOLDER_HANDLES).put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
        return;
      }
    } catch {
      // Fall back to memory map if browser cannot clone handle
    }
  }
  memoryFolderHandles.set(projectId, record);
}

export async function getFolderHandle(projectId: string): Promise<StoredFolderRecord | null> {
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    try {
      const db = await openIdb();
      if (db.objectStoreNames.contains(STORE_FOLDER_HANDLES)) {
        return await withTimeout(
          new Promise<StoredFolderRecord | null>((resolve, reject) => {
            const tx = db.transaction(STORE_FOLDER_HANDLES, 'readonly');
            const req = tx.objectStore(STORE_FOLDER_HANDLES).get(projectId);
            req.onsuccess = () => resolve((req.result as StoredFolderRecord | undefined) ?? null);
            req.onerror = () => reject(req.error);
          }),
          IDB_TIMEOUT_MS,
          'IndexedDB getFolderHandle',
        );
      }
    } catch {
      // Fall back to memory map
    }
  }
  return memoryFolderHandles.get(projectId) ?? null;
}

export async function deleteFolderHandle(projectId: string): Promise<void> {
  memoryFolderHandles.delete(projectId);
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    try {
      const db = await openIdb();
      if (db.objectStoreNames.contains(STORE_FOLDER_HANDLES)) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_FOLDER_HANDLES, 'readwrite');
          tx.objectStore(STORE_FOLDER_HANDLES).delete(projectId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      }
    } catch {
      // Non-fatal
    }
  }
}

export interface FilePickerHandle {
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
  name?: string;
}

interface FsWindow {
  showOpenFilePicker?: (opts: unknown) => Promise<FilePickerHandle[]>;
  showSaveFilePicker?: (opts: unknown) => Promise<FilePickerHandle>;
}

export function supportsFileSystemAccess(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as FsWindow;
  return typeof w.showOpenFilePicker === 'function' && typeof w.showSaveFilePicker === 'function';
}

export async function openProjectFromFile(): Promise<
  { ok: true; project: SlothSpecsProject; handle: FilePickerHandle } | { ok: false; error: string; cancelled?: boolean }
> {
  const w = window as unknown as FsWindow;
  if (typeof w.showOpenFilePicker !== 'function') {
    return { ok: false, error: 'File System Access API is not available in this browser.' };
  }
  try {
    const [handle] = await w.showOpenFilePicker({
      multiple: false,
      types: [
        {
          description: 'Sloth Specs Project',
          accept: { 'application/json': ['.json', '.slothspecs.json', '.quickspecs.json'] },
        },
      ],
    });
    const file = await handle.getFile();
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    const validated = validateProjectJson(parsed);
    if (!validated.ok) return validated;
    return { ok: true, project: validated.project, handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Cancelled', cancelled: true };
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to open file.' };
  }
}

export async function saveProjectToFile(
  project: SlothSpecsProject,
  existingHandle?: FilePickerHandle | null,
): Promise<{ ok: true; handle: FilePickerHandle } | { ok: false; error: string; cancelled?: boolean }> {
  const w = window as unknown as FsWindow;
  try {
    let handle = existingHandle ?? null;
    if (!handle) {
      if (typeof w.showSaveFilePicker !== 'function') {
        return { ok: false, error: 'File System Access API is not available in this browser.' };
      }
      handle = await w.showSaveFilePicker({
        suggestedName: `${project.slug || 'project'}.slothspecs.json`,
        types: [
          {
            description: 'Sloth Specs Project',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
    }
    const writable = await handle.createWritable();
    await writable.write(JSON.stringify(project, null, 2));
    await writable.close();
    return { ok: true, handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Cancelled', cancelled: true };
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to save file.' };
  }
}

export function triggerDownload(content: string | Blob, filename: string, mimeType: string): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportProjectJsonFile(project: SlothSpecsProject): void {
  triggerDownload(
    JSON.stringify(project, null, 2),
    `${project.slug || 'project'}.slothspecs.json`,
    'application/json',
  );
}

export async function importProjectJsonFile(
  file: File,
): Promise<{ ok: true; project: SlothSpecsProject } | { ok: false; error: string }> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    return validateProjectJson(parsed);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Failed to parse JSON file.',
    };
  }
}

function normalizeWorkQueueRecord(projectId: string, raw: unknown): WorkItemQueueRecord {
  if (!raw || typeof raw !== 'object') {
    return { projectId, counter: 0, items: [] };
  }
  const obj = raw as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: WorkItem[] = rawItems
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : 'WI-01',
      kind:
        item.kind === 'bug' || item.kind === 'change' || item.kind === 'draft'
          ? item.kind
          : 'change',
      status:
        item.status === 'open' ||
        item.status === 'queued' ||
        item.status === 'in_progress' ||
        item.status === 'done'
          ? item.status
          : 'open',
      title: typeof item.title === 'string' ? item.title : '',
      description: typeof item.description === 'string' ? item.description : '',
      linkedIds: Array.isArray(item.linkedIds)
        ? item.linkedIds.filter((v): v is string => typeof v === 'string')
        : [],
      expectedBehavior:
        typeof item.expectedBehavior === 'string' ? item.expectedBehavior : undefined,
      resolutionNote:
        typeof item.resolutionNote === 'string' ? item.resolutionNote : undefined,
      createdAt:
        typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      updatedAt:
        typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
    }));

  let maxCounter =
    typeof obj.counter === 'number' && Number.isFinite(obj.counter) && obj.counter >= 0
      ? Math.floor(obj.counter)
      : 0;
  for (const item of items) {
    const m = /^WI-(\d+)$/.exec(item.id);
    if (m) {
      const num = Number.parseInt(m[1], 10);
      if (Number.isFinite(num) && num > maxCounter) maxCounter = num;
    }
  }
  return { projectId, counter: maxCounter, items };
}

function readLsWorkItemsMap(): Record<string, WorkItemQueueRecord> {
  try {
    const raw = localStorage.getItem(LS_WORK_ITEMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, WorkItemQueueRecord>)
      : {};
  } catch {
    return {};
  }
}

export async function loadWorkItems(projectId: string): Promise<WorkItemQueueRecord> {
  if (!projectId) return { projectId: '', counter: 0, items: [] };
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    try {
      const db = await openIdb();
      if (db.objectStoreNames.contains(STORE_WORK_ITEMS)) {
        const raw = await withTimeout(
          new Promise<unknown>((resolve, reject) => {
            const tx = db.transaction(STORE_WORK_ITEMS, 'readonly');
            const req = tx.objectStore(STORE_WORK_ITEMS).get(projectId);
            req.onsuccess = () => resolve(req.result ?? null);
            req.onerror = () => reject(req.error);
          }),
          IDB_TIMEOUT_MS,
          'IndexedDB loadWorkItems',
        );
        return normalizeWorkQueueRecord(projectId, raw);
      }
    } catch {
      // Fall back to memory map
    }
  }
  if (backend === 'localstorage') {
    const map = readLsWorkItemsMap();
    return normalizeWorkQueueRecord(projectId, map[projectId]);
  }
  return normalizeWorkQueueRecord(projectId, memoryWorkItems.get(projectId));
}

export async function saveWorkItems(record: WorkItemQueueRecord): Promise<void> {
  if (!record.projectId) return;
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    try {
      const db = await openIdb();
      if (db.objectStoreNames.contains(STORE_WORK_ITEMS)) {
        await withTimeout(
          new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_WORK_ITEMS, 'readwrite');
            tx.objectStore(STORE_WORK_ITEMS).put(record);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          }),
          IDB_TIMEOUT_MS,
          'IndexedDB saveWorkItems',
        );
        return;
      }
    } catch {
      memoryWorkItems.set(record.projectId, record);
      return;
    }
  }
  if (backend === 'localstorage') {
    try {
      const map = readLsWorkItemsMap();
      map[record.projectId] = record;
      localStorage.setItem(LS_WORK_ITEMS_KEY, JSON.stringify(map));
    } catch {
      memoryWorkItems.set(record.projectId, record);
    }
    return;
  }
  memoryWorkItems.set(record.projectId, record);
}

export async function deleteWorkItems(projectId: string): Promise<void> {
  memoryWorkItems.delete(projectId);
  const backend = await detectBackend();
  if (backend === 'indexeddb') {
    try {
      const db = await openIdb();
      if (db.objectStoreNames.contains(STORE_WORK_ITEMS)) {
        await withTimeout(
          new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE_WORK_ITEMS, 'readwrite');
            tx.objectStore(STORE_WORK_ITEMS).delete(projectId);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          }),
          IDB_TIMEOUT_MS,
          'IndexedDB deleteWorkItems',
        );
      }
    } catch {
      // Non-fatal
    }
    return;
  }
  if (backend === 'localstorage') {
    try {
      const map = readLsWorkItemsMap();
      delete map[projectId];
      localStorage.setItem(LS_WORK_ITEMS_KEY, JSON.stringify(map));
    } catch {
      // Non-fatal
    }
  }
}

export function exportWorkQueueJsonFile(projectSlug: string, record: WorkItemQueueRecord): void {
  triggerDownload(
    JSON.stringify({ counter: record.counter, items: record.items }, null, 2),
    `${projectSlug || 'project'}-work-queue.json`,
    'application/json',
  );
}

export async function importWorkQueueJsonFile(
  file: File,
  projectId: string,
): Promise<{ ok: true; record: WorkItemQueueRecord } | { ok: false; error: string }> {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Queue JSON must be an object with an "items" array.' };
    }
    if (!Array.isArray((parsed as Record<string, unknown>).items)) {
      return { ok: false, error: 'Queue JSON is missing required "items" array.' };
    }
    return { ok: true, record: normalizeWorkQueueRecord(projectId, parsed) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : 'Failed to parse JSON file.',
    };
  }
}
