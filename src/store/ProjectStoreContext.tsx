import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  CURRENT_SCHEMA_VERSION,
  type DesignTab,
  type NavSection,
  type SlothSpecsProject,
  type UiUxTab,
  type WorkItem,
  type WorkItemKind,
  type WorkItemStatus,
} from '../model/types';
import { createBlankProject, createSampleProject } from '../model/sampleProject';
import { makeProjectId, normalizeProject, pad2, slugify } from '../model/ids';
import {
  buildEntityDeepLink,
  buildEntityHash,
  parseDeepLinkHash,
} from '../model/deepLinks';
import {
  deleteFolderHandle,
  deleteProjectById,
  getFolderHandle,
  getMeta,
  getStorageBackendName,
  getStorageWarning,
  loadAllProjectsWithMigrationInfo,
  loadWorkItems,
  saveFolderHandle,
  saveProject,
  saveWorkItems,
  setMeta,
  type FilePickerHandle,
} from './storage';
import {
  ejectSlothSpecsFromFolder,
  LOCAL_WORK_QUEUE_PATH,
  pickProjectFolder,
  queryFolderPermission,
  readProjectFromFolder,
  readWorkQueueFromFolder,
  requestFolderPermission,
  syncProjectToFolder,
  syncWorkQueueToFolder,
  type DirHandleLike,
  type EjectStrategy,
} from './folderSync';
import { serializeCanonicalProjectJson } from '../engine/exporters';
import { buildTraceabilityIndex } from '../engine/traceability';
import type { TraceabilityIndex } from '../engine/traceabilityTypes';

const MAX_HISTORY = 50;
const AUTOSAVE_MS = 300;
const FOLDER_AUTOSYNC_MS = 450;
const FOLDER_POLL_MS = 3000;
const META_ACTIVE_PROJECT = 'activeProjectId';
const META_THEME = 'theme';
const DEEP_LINK_CHANNEL = 'sloth-specs:deep-link';

export type ThemeMode = 'dark' | 'light';
export type FolderSyncStatus = 'unlinked' | 'needs-permission' | 'linked' | 'syncing' | 'error';

export interface SelectedEntityIds {
  schemaId: string | null;
  resourceId: string | null;
  roleId: string | null;
  featureId: string | null;
  shellId: string | null;
  componentId: string | null;
  moduleId: string | null;
  highlightReqId: string | null;
  highlightAreaId: string | null;
  highlightEntityId: string | null;
}

export interface FolderConflictState {
  project: SlothSpecsProject;
  rawText: string;
  lastModified: number;
  path: string;
}

export interface PendingFolderLinkState {
  handle: DirHandleLike;
  folderName: string;
  existingProject: SlothSpecsProject;
  rawText: string;
  lastModified: number;
  path: string;
}

interface UpdateOptions {
  coalesceKey?: string;
}

export interface ToastMessage {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

interface ProjectStoreValue {
  ready: boolean;
  storageBackend: string;
  projects: SlothSpecsProject[];
  activeProject: SlothSpecsProject | null;
  project: SlothSpecsProject;
  traceIndex: TraceabilityIndex;
  theme: ThemeMode;
  toggleTheme: () => void;
  activeNav: NavSection;
  setActiveNav: (nav: NavSection) => void;
  uiuxTab: UiUxTab;
  setUiuxTab: (tab: UiUxTab) => void;
  designTab: DesignTab;
  setDesignTab: (tab: DesignTab) => void;
  selectedIds: SelectedEntityIds;
  setSelectedId: <K extends keyof SelectedEntityIds>(key: K, value: SelectedEntityIds[K]) => void;
  updateProject: (updater: (prev: SlothSpecsProject) => SlothSpecsProject, opts?: UpdateOptions) => void;
  replaceActiveProject: (next: SlothSpecsProject) => void;
  createProject: (name: string) => void;
  duplicateActiveProject: () => void;
  renameActiveProject: (name: string) => void;
  deleteProject: (id: string) => void;
  switchProject: (id: string) => void;
  loadSampleProject: () => void;
  importProject: (imported: SlothSpecsProject) => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  jumpToEntity: (id: string) => void;
  getDeepLinkUrl: (entityId?: string) => string;
  fileHandle: FilePickerHandle | null;
  setFileHandle: (h: FilePickerHandle | null) => void;
  folderStatus: FolderSyncStatus;
  folderName: string | null;
  lastFolderSyncAt: string | null;
  folderError: string | null;
  folderConflict: FolderConflictState | null;
  pendingFolderLink: PendingFolderLinkState | null;
  linkProjectFolder: () => Promise<void>;
  openProjectFromFolder: () => Promise<void>;
  confirmPendingFolderLink: (choice: 'load' | 'overwrite' | 'cancel') => Promise<void>;
  reconnectProjectFolder: () => Promise<void>;
  syncFolderNow: () => Promise<void>;
  reloadFolderNow: () => Promise<void>;
  resolveFolderConflict: (choice: 'disk' | 'local') => Promise<void>;
  unlinkProjectFolder: () => Promise<void>;
  ejectProjectFolder: (strategy?: EjectStrategy) => Promise<boolean>;
  workItems: WorkItem[];
  workItemCounter: number;
  addWorkItem: (kind: WorkItemKind) => string;
  updateWorkItem: (id: string, patch: Partial<Omit<WorkItem, 'id' | 'createdAt'>>) => void;
  cycleWorkItemStatus: (id: string) => void;
  setWorkItemsStatus: (ids: string[], status: WorkItemStatus) => void;
  reorderWorkItems: (from: number, to: number) => void;
  deleteWorkItem: (id: string) => void;
  clearDoneWorkItems: () => void;
  replaceWorkQueue: (record: { counter: number; items: WorkItem[] }) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  lastSavedAt: string | null;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const ProjectStoreContext = createContext<ProjectStoreValue | null>(null);

const EMPTY_SELECTION: SelectedEntityIds = {
  schemaId: null,
  resourceId: null,
  roleId: null,
  featureId: null,
  shellId: null,
  componentId: null,
  moduleId: null,
  highlightReqId: null,
  highlightAreaId: null,
  highlightEntityId: null,
};

function pickInitialSelection(project: SlothSpecsProject): SelectedEntityIds {
  return {
    schemaId: project.schemas[0]?.id ?? null,
    resourceId: project.resources[0]?.id ?? null,
    roleId: project.roles[0]?.id ?? null,
    featureId: project.features[0]?.id ?? null,
    shellId: project.shells[0]?.id ?? null,
    componentId: project.components[0]?.id ?? null,
    moduleId: project.modules[0]?.id ?? null,
    highlightReqId: null,
    highlightAreaId: null,
    highlightEntityId: null,
  };
}

function applyThemeClass(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

function nowTimeString(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export const ProjectStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const emptySentinel = useMemo(() => createBlankProject('No specs'), []);
  const [ready, setReady] = useState(false);
  const [storageBackend, setStorageBackend] = useState('indexeddb');
  const [projects, setProjects] = useState<SlothSpecsProject[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [uiuxTab, setUiuxTab] = useState<UiUxTab>('shells');
  const [designTab, setDesignTab] = useState<DesignTab>('palette');
  const [selectedIds, setSelectedIds] = useState<SelectedEntityIds>(EMPTY_SELECTION);
  const [fileHandle, setFileHandle] = useState<FilePickerHandle | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Work Queue state (IndexedDB + optional local gitignored .sloth-specs/work-queue.json)
  const [workItems, setWorkItems] = useState<WorkItem[]>([]);
  const [workItemCounter, setWorkItemCounter] = useState(0);
  const workItemCounterRef = useRef(0);
  const workItemsRef = useRef<WorkItem[]>([]);
  const workSaveTimerRef = useRef<number | null>(null);
  const workFolderSyncTimerRef = useRef<number | null>(null);
  const workQueueMetaRef = useRef<{ lastWrittenJson: string; lastModified: number }>({
    lastWrittenJson: '',
    lastModified: 0,
  });
  workItemsRef.current = workItems;

  // Folder sync state
  const [folderStatus, setFolderStatus] = useState<FolderSyncStatus>('unlinked');
  const [folderName, setFolderName] = useState<string | null>(null);
  const [lastFolderSyncAt, setLastFolderSyncAt] = useState<string | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [folderConflict, setFolderConflict] = useState<FolderConflictState | null>(null);
  const [pendingFolderLink, setPendingFolderLink] = useState<PendingFolderLinkState | null>(null);

  // Undo/redo stacks
  const [past, setPast] = useState<SlothSpecsProject[]>([]);
  const [future, setFuture] = useState<SlothSpecsProject[]>([]);
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const folderSyncTimerRef = useRef<number | null>(null);
  const initialDeepLinkDoneRef = useRef(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Live refs for async folder callbacks
  const projectsRef = useRef<SlothSpecsProject[]>([]);
  const activeIdRef = useRef<string | null>(null);
  const folderHandleRef = useRef<DirHandleLike | null>(null);
  const folderStatusRef = useRef<FolderSyncStatus>('unlinked');
  const folderMetaRef = useRef<{ lastWrittenJson: string; lastModified: number }>({
    lastWrittenJson: '',
    lastModified: 0,
  });
  const pendingLocalSyncRef = useRef(false);
  const isCheckingFolderRef = useRef(false);

  projectsRef.current = projects;
  activeIdRef.current = activeId;
  folderStatusRef.current = folderStatus;

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const activeProject = useMemo(() => {
    if (!activeId) return null;
    return projects.find((p) => p.id === activeId) ?? null;
  }, [projects, activeId]);

  const project = activeProject ?? emptySentinel;
  const traceIndex = useMemo(() => buildTraceabilityIndex(project), [project]);
  const traceIndexRef = useRef<TraceabilityIndex>(traceIndex);
  traceIndexRef.current = traceIndex;

  const jumpToEntity = useCallback((rawId: string, indexOverride?: TraceabilityIndex) => {
    const id = rawId.trim();
    if (!id) return;
    const idx = indexOverride ?? traceIndexRef.current;
    if (id === 'OVERVIEW') {
      setSelectedIds((prev) => ({ ...prev, highlightEntityId: null }));
      setActiveNav('overview');
      return;
    }
    if (id.startsWith('ADR-')) {
      setSelectedIds((prev) => ({ ...prev, highlightEntityId: id }));
      setActiveNav('overview');
      return;
    }
    if (id.startsWith('DOC-')) {
      setSelectedIds((prev) => ({ ...prev, highlightEntityId: id }));
      setActiveNav('pages');
      return;
    }
    if (id.startsWith('SCR-')) {
      setSelectedIds((prev) => ({ ...prev, highlightEntityId: id }));
      setActiveNav('scripts');
      return;
    }
    if (id.startsWith('WI-')) {
      setSelectedIds((prev) => ({ ...prev, highlightEntityId: id }));
      setActiveNav('queue');
      return;
    }
    if (id.startsWith('SCH-')) {
      setSelectedIds((prev) => ({ ...prev, schemaId: id, highlightEntityId: id }));
      setActiveNav('schemas');
      return;
    }
    if (id.startsWith('RES-')) {
      const resId = id.split('.')[0];
      setSelectedIds((prev) => ({ ...prev, resourceId: resId, highlightEntityId: id }));
      setActiveNav('resources');
      return;
    }
    if (id.startsWith('ROLE-')) {
      setSelectedIds((prev) => ({ ...prev, roleId: id, highlightEntityId: id }));
      setActiveNav('roles');
      return;
    }
    if (id.startsWith('FEAT-')) {
      setSelectedIds((prev) => ({
        ...prev,
        featureId: id,
        highlightReqId: null,
        highlightEntityId: id,
      }));
      setActiveNav('features');
      return;
    }
    if (id.startsWith('REQ-')) {
      const match = /^REQ-(\d+)\./.exec(id);
      const featId = match ? `FEAT-${match[1]}` : null;
      setSelectedIds((prev) => ({
        ...prev,
        featureId: featId ?? prev.featureId,
        highlightReqId: id,
        highlightEntityId: id,
      }));
      setActiveNav('features');
      return;
    }
    if (id.includes('/AREA-')) {
      const [shlId, areaId] = id.split('/');
      setSelectedIds((prev) => ({
        ...prev,
        shellId: shlId,
        highlightAreaId: areaId,
        highlightEntityId: id,
      }));
      setUiuxTab('shells');
      setActiveNav('uiux');
      return;
    }
    if (id.startsWith('AREA-')) {
      const shlId = idx.areaToShell.get(id);
      setSelectedIds((prev) => ({
        ...prev,
        shellId: shlId ?? prev.shellId,
        highlightAreaId: id,
        highlightEntityId: id,
      }));
      setUiuxTab('shells');
      setActiveNav('uiux');
      return;
    }
    if (id.startsWith('SHL-')) {
      setSelectedIds((prev) => ({
        ...prev,
        shellId: id,
        highlightAreaId: null,
        highlightEntityId: id,
      }));
      setUiuxTab('shells');
      setActiveNav('uiux');
      return;
    }
    if (id.startsWith('CMP-')) {
      setSelectedIds((prev) => ({ ...prev, componentId: id, highlightEntityId: id }));
      setUiuxTab('components');
      setActiveNav('uiux');
      return;
    }
    if (id.startsWith('MOD-')) {
      setSelectedIds((prev) => ({ ...prev, moduleId: id, highlightEntityId: id }));
      setActiveNav('modules');
      return;
    }
    if (id.startsWith('CLR-')) {
      setSelectedIds((prev) => ({ ...prev, highlightEntityId: id }));
      setDesignTab('palette');
      setActiveNav('design');
      return;
    }
    if (id.startsWith('TOK-')) {
      setSelectedIds((prev) => ({ ...prev, highlightEntityId: id }));
      setDesignTab('tokens');
      setActiveNav('design');
      return;
    }
    if (id.startsWith('RULE-')) {
      setSelectedIds((prev) => ({ ...prev, highlightEntityId: id }));
      setDesignTab('rules');
      setActiveNav('design');
      return;
    }
    if (id.startsWith('AST-')) {
      setSelectedIds((prev) => ({ ...prev, highlightEntityId: id }));
      setDesignTab('assets');
      setActiveNav('design');
    }
  }, []);

  const applyDeepLink = useCallback(
    (projectRef: string | null, entityId: string | null, listOverride?: SlothSpecsProject[]) => {
      const list = listOverride ?? projectsRef.current;
      let targetProject: SlothSpecsProject | undefined;

      if (projectRef) {
        const refLower = projectRef.toLowerCase();
        targetProject = list.find(
          (p) => (p.slug ?? '').toLowerCase() === refLower || (p.id ?? '').toLowerCase() === refLower,
        );
        if (!targetProject) {
          pushToast(`Deep link project "${projectRef}" was not found locally.`, 'warning');
          return false;
        }
        if (targetProject.id !== activeIdRef.current) {
          setActiveId(targetProject.id);
          setPast([]);
          setFuture([]);
          setFileHandle(null);
          setSelectedIds(pickInitialSelection(targetProject));
          setMeta(META_ACTIVE_PROJECT, targetProject.id).catch(() => {});
        }
      } else {
        targetProject = list.find((p) => p.id === activeIdRef.current) ?? list[0];
      }

      if (targetProject && entityId) {
        if (entityId.startsWith('WI-')) {
          jumpToEntity(entityId);
          return true;
        }
        const idx = buildTraceabilityIndex(targetProject);
        if (!idx.entityMap.has(entityId) && entityId !== 'OVERVIEW') {
          pushToast(`Deep link entity "${entityId}" not found in "${targetProject.name}".`, 'warning');
          return false;
        }
        jumpToEntity(entityId, idx);
      }
      return Boolean(targetProject);
    },
    [jumpToEntity, pushToast],
  );

  // Sync folder handle when switching projects
  const writeProjectToLinkedFolder = useCallback(
    async (handle: DirHandleLike, target: SlothSpecsProject, quiet = false) => {
      setFolderStatus('syncing');
      setFolderError(null);
      try {
        const res = await syncProjectToFolder(handle, target);
        folderMetaRef.current = {
          lastWrittenJson: res.jsonText,
          lastModified: res.lastModified,
        };
        pendingLocalSyncRef.current = false;
        setFolderStatus('linked');
        setLastFolderSyncAt(nowTimeString());
        if (!quiet) {
          const total = res.writtenCount + res.removedCount;
          if (res.protectedPaths.length > 0) {
            pushToast(
              `Protected ${res.protectedPaths.length} hand-written file(s) from overwrite — consider setting Docs Folder to "docs/sloth-specs".`,
              'warning',
            );
          } else {
            pushToast(
              total > 0
                ? `Synced ${handle.name} (${res.writtenCount} written, ${res.removedCount} pruned, ${res.skippedCount} unchanged)`
                : `${handle.name} is already up to date`,
              'success',
            );
          }
        } else if (res.protectedPaths.length > 0) {
          pushToast(
            `Skipped ${res.protectedPaths.length} hand-written file(s) in ${handle.name} — set Docs Folder to "docs/sloth-specs" to isolate generated docs.`,
            'warning',
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Folder sync failed.';
        setFolderStatus('error');
        setFolderError(msg);
        if (!quiet) pushToast(`Folder sync failed: ${msg}`, 'error');
      }
    },
    [pushToast],
  );

  const checkLinkedFolderForUpdates = useCallback(
    async (handle: DirHandleLike, projectId: string, forceToastIfClean = false) => {
      if (isCheckingFolderRef.current) return;
      isCheckingFolderRef.current = true;
      try {
        // Also check gitignored .sloth-specs/work-queue.json for local agent updates
        const wqRead = await readWorkQueueFromFolder(handle);
        if (activeIdRef.current !== projectId) return;
        let reloadedQueue = false;
        if (wqRead.ok && wqRead.exists) {
          const wqMeta = workQueueMetaRef.current;
          if (wqRead.rawText !== wqMeta.lastWrittenJson) {
            const localCore = JSON.stringify({
              counter: workItemCounterRef.current,
              items: workItemsRef.current,
            });
            const diskCore = JSON.stringify({
              counter: wqRead.counter,
              items: wqRead.items,
            });
            workQueueMetaRef.current = {
              lastWrittenJson: wqRead.rawText,
              lastModified: wqRead.lastModified,
            };
            if (localCore !== diskCore) {
              workItemCounterRef.current = wqRead.counter;
              setWorkItemCounter(wqRead.counter);
              setWorkItems(wqRead.items);
              saveWorkItems({ projectId, counter: wqRead.counter, items: wqRead.items }).catch(() => {});
              reloadedQueue = true;
              pushToast(
                `Reloaded Work Queue updates from ${handle.name}/${LOCAL_WORK_QUEUE_PATH}`,
                'info',
              );
            }
          }
        }

        const readRes = await readProjectFromFolder(handle);
        if (activeIdRef.current !== projectId) return;
        if (!readRes.ok) {
          setFolderError(readRes.error);
          setFolderStatus('error');
          if (forceToastIfClean) pushToast(`Reload failed: ${readRes.error}`, 'error');
          return;
        }
        if (!readRes.exists) {
          if (forceToastIfClean && !reloadedQueue) {
            pushToast(`No docs/sloth-specs.json found in ${handle.name}.`, 'warning');
          }
          return;
        }

        const meta = folderMetaRef.current;
        if (
          readRes.rawText === meta.lastWrittenJson ||
          (meta.lastModified > 0 && readRes.lastModified <= meta.lastModified && readRes.rawText === meta.lastWrittenJson)
        ) {
          if (forceToastIfClean && !reloadedQueue) pushToast(`${handle.name} has no new changes on disk.`, 'info');
          return;
        }

        // Compare canonical JSON (externalized assetPath, no dataUrl) so hydrated assets never cause reload loops
        const currentProj = projectsRef.current.find((p) => p.id === projectId);
        if (
          currentProj &&
          serializeCanonicalProjectJson({ ...currentProj, id: '' }) ===
            serializeCanonicalProjectJson({ ...readRes.project, id: '' })
        ) {
          folderMetaRef.current = {
            lastWrittenJson: readRes.rawText,
            lastModified: readRes.lastModified,
          };
          if (forceToastIfClean && !reloadedQueue) pushToast(`${handle.name} is already up to date.`, 'info');
          return;
        }

        // First read after linking/reconnecting when we didn't write yet
        if (!meta.lastWrittenJson && readRes.lastModified === meta.lastModified) {
          if (forceToastIfClean && !reloadedQueue) pushToast(`${handle.name} is already up to date.`, 'info');
          return;
        }

        if (pendingLocalSyncRef.current && !forceToastIfClean) {
          setFolderConflict({
            project: readRes.project,
            rawText: readRes.rawText,
            lastModified: readRes.lastModified,
            path: readRes.path,
          });
          return;
        }

        // Apply reloaded project keeping local project ID so folder binding stays intact
        const merged: SlothSpecsProject = {
          ...readRes.project,
          id: projectId,
        };
        setProjects((prev) => prev.map((p) => (p.id === projectId ? merged : p)));
        saveProject(merged).catch(() => {});
        setFolderConflict(null);
        folderMetaRef.current = {
          lastWrittenJson: readRes.rawText,
          lastModified: readRes.lastModified,
        };

        // Regenerate changed docs + fenced AGENTS.md cleanly right away
        await writeProjectToLinkedFolder(handle, merged, true);
        pushToast(
          `Reloaded updates from ${handle.name}/${readRes.path} & refreshed docs`,
          'info',
        );
      } finally {
        isCheckingFolderRef.current = false;
      }
    },
    [pushToast, writeProjectToLinkedFolder],
  );

  // Load persisted state on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const backend = await getStorageBackendName();
        const storedTheme = await getMeta(META_THEME);
        const nextTheme: ThemeMode = storedTheme === 'light' ? 'light' : 'dark';
        applyThemeClass(nextTheme);

        const { projects: loaded, migratedCount } = await loadAllProjectsWithMigrationInfo();
        const storedActiveId = await getMeta(META_ACTIVE_PROJECT);
        if (cancelled) return;
        setStorageBackend(backend);
        setTheme(nextTheme);

        const storageWarn = getStorageWarning();
        if (storageWarn) {
          pushToast(storageWarn, 'warning');
        }

        const hashTarget =
          typeof window !== 'undefined' ? parseDeepLinkHash(window.location.hash) : { projectRef: null, entityId: null };

        if (loaded.length > 0) {
          setProjects(loaded);
          let target = loaded.find((p) => p.id === storedActiveId) ?? loaded[0];
          if (hashTarget.projectRef) {
            const refLower = hashTarget.projectRef.toLowerCase();
            const matched = loaded.find(
              (p) => (p.slug ?? '').toLowerCase() === refLower || (p.id ?? '').toLowerCase() === refLower,
            );
            if (matched) target = matched;
          }
          setActiveId(target.id);
          setSelectedIds(pickInitialSelection(target));

          if (hashTarget.projectRef || hashTarget.entityId) {
            try {
              applyDeepLink(hashTarget.projectRef, hashTarget.entityId, loaded);
            } catch (deepErr) {
              console.error('[sloth-specs] deep link failed:', deepErr);
            }
            if (typeof BroadcastChannel !== 'undefined') {
              try {
                const ch = channelRef.current ?? new BroadcastChannel(DEEP_LINK_CHANNEL);
                ch.postMessage({
                  type: 'navigate',
                  projectRef: hashTarget.projectRef,
                  entityId: hashTarget.entityId,
                });
                if (ch !== channelRef.current) ch.close();
              } catch {
                // BroadcastChannel optional
              }
            }
          }

          if (migratedCount > 0) {
            pushToast(
              `Upgraded ${migratedCount} project${migratedCount === 1 ? '' : 's'} to schema v${CURRENT_SCHEMA_VERSION}`,
              'info',
            );
          }
        } else {
          setProjects([]);
          setActiveId(null);
          setSelectedIds(EMPTY_SELECTION);
        }
      } catch (err) {
        console.error('[sloth-specs] startup failed:', err);
        if (!cancelled) {
          pushToast(
            err instanceof Error
              ? `Startup recovery: ${err.message}`
              : 'Startup recovery activated — local storage could not be read.',
            'warning',
          );
        }
      } finally {
        if (!cancelled) {
          initialDeepLinkDoneRef.current = true;
          setReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyDeepLink, pushToast]);

  // BroadcastChannel single-tab handoff + hashchange navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(DEEP_LINK_CHANNEL);
      channelRef.current = channel;
      channel.onmessage = (ev: MessageEvent) => {
        const data = ev.data as { type?: string; projectRef?: string | null; entityId?: string | null };
        if (data?.type === 'navigate' && (data.projectRef || data.entityId)) {
          applyDeepLink(data.projectRef ?? null, data.entityId ?? null);
          try {
            window.focus();
          } catch {
            // Browser may block programmatic focus
          }
        }
      };
    }

    const onHashChange = () => {
      if (!initialDeepLinkDoneRef.current) return;
      const { projectRef, entityId } = parseDeepLinkHash(window.location.hash);
      if (projectRef || entityId) {
        applyDeepLink(projectRef, entityId);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      if (channel) {
        channel.close();
        channelRef.current = null;
      }
    };
  }, [applyDeepLink]);

  // Keep URL hash updated with active project + highlighted entity
  useEffect(() => {
    if (!ready || !initialDeepLinkDoneRef.current || typeof window === 'undefined') return;
    if (!activeProject) {
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      return;
    }
    const nextHash = buildEntityHash(activeProject.slug, selectedIds.highlightEntityId);
    if (nextHash && window.location.hash !== nextHash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
    }
  }, [ready, activeProject?.slug, selectedIds.highlightEntityId, activeProject]);

  // Inspect stored folder handle whenever active project changes
  useEffect(() => {
    if (!ready) return;
    if (folderSyncTimerRef.current !== null) {
      window.clearTimeout(folderSyncTimerRef.current);
      folderSyncTimerRef.current = null;
    }
    pendingLocalSyncRef.current = false;
    setFolderConflict(null);
    setFolderError(null);

    if (!activeId) {
      folderHandleRef.current = null;
      setFolderStatus('unlinked');
      setFolderName(null);
      setLastFolderSyncAt(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const record = await getFolderHandle(activeId);
        if (cancelled) return;
        if (!record?.handle) {
          folderHandleRef.current = null;
          setFolderStatus('unlinked');
          setFolderName(null);
          setLastFolderSyncAt(null);
          return;
        }
        const handle = record.handle as DirHandleLike;
        folderHandleRef.current = handle;
        setFolderName(record.folderName || handle.name || 'Linked folder');
        folderMetaRef.current = { lastWrittenJson: '', lastModified: 0 };

        const perm = await queryFolderPermission(handle);
        if (cancelled) return;
        if (perm === 'granted') {
          setFolderStatus('linked');
          await checkLinkedFolderForUpdates(handle, activeId, false);
        } else {
          setFolderStatus('needs-permission');
        }
      } catch (err) {
        if (cancelled) return;
        folderHandleRef.current = null;
        setFolderStatus('error');
        setFolderError(err instanceof Error ? err.message : 'Unable to restore linked folder.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, activeId, checkLinkedFolderForUpdates]);

  // Watch linked folder for external agent edits on focus / visibility / interval
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const poll = () => {
      if (document.visibilityState === 'hidden') return;
      const handle = folderHandleRef.current;
      const currentId = activeIdRef.current;
      if (!handle || !currentId) return;
      if (folderStatusRef.current !== 'linked') return;
      void checkLinkedFolderForUpdates(handle, currentId, false);
    };

    const timer = window.setInterval(poll, FOLDER_POLL_MS);
    window.addEventListener('focus', poll);
    document.addEventListener('visibilitychange', poll);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', poll);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [checkLinkedFolderForUpdates]);

  const scheduleSave = useCallback((nextProject: SlothSpecsProject) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveProject(nextProject)
        .then(() => {
          setLastSavedAt(nowTimeString());
        })
        .catch(() => {
          // Non-fatal; storage adapter already falls back
        });
    }, AUTOSAVE_MS);
  }, []);

  const scheduleFolderSync = useCallback(
    (nextProject: SlothSpecsProject) => {
      const handle = folderHandleRef.current;
      if (!handle || folderStatusRef.current !== 'linked') return;
      pendingLocalSyncRef.current = true;
      if (folderSyncTimerRef.current !== null) {
        window.clearTimeout(folderSyncTimerRef.current);
      }
      folderSyncTimerRef.current = window.setTimeout(() => {
        if (folderHandleRef.current === handle && activeIdRef.current === nextProject.id) {
          void writeProjectToLinkedFolder(handle, nextProject, true);
        }
      }, FOLDER_AUTOSYNC_MS);
    },
    [writeProjectToLinkedFolder],
  );

  const updateProject = useCallback(
    (updater: (prev: SlothSpecsProject) => SlothSpecsProject, opts?: UpdateOptions) => {
      if (!activeId) return;
      const now = Date.now();
      setProjects((prevList) => {
        const current = prevList.find((p) => p.id === activeId);
        if (!current) return prevList;
        const updatedRaw = updater(current);
        if (updatedRaw === current) return prevList;
        const updated: SlothSpecsProject = {
          ...updatedRaw,
          slug: slugify(updatedRaw.name),
          updatedAt: new Date().toISOString(),
        };

        const coalesceKey = opts?.coalesceKey;
        const shouldCoalesce =
          coalesceKey &&
          lastCoalesceRef.current &&
          lastCoalesceRef.current.key === coalesceKey &&
          now - lastCoalesceRef.current.at < 900;

        if (!shouldCoalesce) {
          setPast((prevPast) => [...prevPast.slice(-(MAX_HISTORY - 1)), current]);
          setFuture([]);
        }
        lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;

        scheduleSave(updated);
        scheduleFolderSync(updated);
        return prevList.map((p) => (p.id === current.id ? updated : p));
      });
    },
    [activeId, scheduleSave, scheduleFolderSync],
  );

  const replaceActiveProject = useCallback(
    (next: SlothSpecsProject) => {
      if (!activeId) return;
      setProjects((prevList) => {
        const current = prevList.find((p) => p.id === activeId);
        if (current) {
          setPast((prevPast) => [...prevPast.slice(-(MAX_HISTORY - 1)), current]);
          setFuture([]);
        }
        const stamped = { ...next, updatedAt: new Date().toISOString() };
        scheduleSave(stamped);
        scheduleFolderSync(stamped);
        return prevList.map((p) => (p.id === activeId ? stamped : p));
      });
      setSelectedIds(pickInitialSelection(next));
    },
    [activeId, scheduleSave, scheduleFolderSync],
  );

  const undo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      const nextPast = prevPast.slice(0, -1);
      lastCoalesceRef.current = null;
      setProjects((prevList) => {
        const current = prevList.find((p) => p.id === activeId);
        if (current) {
          setFuture((prevFuture) => [current, ...prevFuture.slice(0, MAX_HISTORY - 1)]);
        }
        scheduleSave(previous);
        scheduleFolderSync(previous);
        return prevList.map((p) => (p.id === activeId ? previous : p));
      });
      return nextPast;
    });
  }, [activeId, scheduleSave, scheduleFolderSync]);

  const redo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      const remaining = prevFuture.slice(1);
      lastCoalesceRef.current = null;
      setProjects((prevList) => {
        const current = prevList.find((p) => p.id === activeId);
        if (current) {
          setPast((prevPast) => [...prevPast.slice(-(MAX_HISTORY - 1)), current]);
        }
        scheduleSave(next);
        scheduleFolderSync(next);
        return prevList.map((p) => (p.id === activeId ? next : p));
      });
      return remaining;
    });
  }, [activeId, scheduleSave, scheduleFolderSync]);

  // Global keyboard shortcuts: Undo/Redo and Quick Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        if (!activeProject) return;
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }
      if (key === 'z') {
        const target = e.target as HTMLElement | null;
        const isEditable =
          target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
        if (isEditable) return;
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
      } else if (key === 'y' && !e.shiftKey) {
        const target = e.target as HTMLElement | null;
        const isEditable =
          target &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
        if (isEditable) return;
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, activeProject]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      applyThemeClass(next);
      setMeta(META_THEME, next).catch(() => {});
      return next;
    });
  }, []);

  const setSelectedId = useCallback(
    <K extends keyof SelectedEntityIds>(key: K, value: SelectedEntityIds[K]) => {
      setSelectedIds((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const switchProject = useCallback(
    (id: string) => {
      const target = projects.find((p) => p.id === id);
      if (!target) return;
      setActiveId(target.id);
      setPast([]);
      setFuture([]);
      setFileHandle(null);
      setSelectedIds(pickInitialSelection(target));
      setMeta(META_ACTIVE_PROJECT, target.id).catch(() => {});
    },
    [projects],
  );

  const createProject = useCallback((name: string) => {
    const clean = name.trim() || 'Untitled Spec';
    const next = createBlankProject(clean);
    setProjects((prev) => [next, ...prev]);
    setActiveId(next.id);
    setPast([]);
    setFuture([]);
    setFileHandle(null);
    setSelectedIds(pickInitialSelection(next));
    setActiveNav('overview');
    saveProject(next).catch(() => {});
    setMeta(META_ACTIVE_PROJECT, next.id).catch(() => {});
    pushToast(`Created project "${next.name}"`, 'success');
  }, [pushToast]);

  const duplicateActiveProject = useCallback(() => {
    if (!activeProject) return;
    const copy: SlothSpecsProject = {
      ...(JSON.parse(JSON.stringify(activeProject)) as SlothSpecsProject),
      id: makeProjectId(),
      name: `${activeProject.name} (Copy)`,
      slug: slugify(`${activeProject.name}-copy`),
      updatedAt: new Date().toISOString(),
    };
    setProjects((prev) => [copy, ...prev]);
    setActiveId(copy.id);
    setPast([]);
    setFuture([]);
    setFileHandle(null);
    setSelectedIds(pickInitialSelection(copy));
    saveProject(copy).catch(() => {});
    setMeta(META_ACTIVE_PROJECT, copy.id).catch(() => {});
    pushToast(`Duplicated "${activeProject.name}"`, 'success');
  }, [activeProject, pushToast]);

  const renameActiveProject = useCallback(
    (name: string) => {
      if (!activeProject) return;
      const clean = name.trim();
      if (!clean) return;
      updateProject((prev) => ({ ...prev, name: clean, slug: slugify(clean) }));
      pushToast(`Renamed project to "${clean}"`, 'success');
    },
    [activeProject, updateProject, pushToast],
  );

  const deleteProject = useCallback(
    (id: string) => {
      const remaining = projects.filter((p) => p.id !== id);
      if (id === activeId && saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (id === activeId && folderSyncTimerRef.current !== null) {
        window.clearTimeout(folderSyncTimerRef.current);
        folderSyncTimerRef.current = null;
      }
      if (id === activeId && workSaveTimerRef.current !== null) {
        window.clearTimeout(workSaveTimerRef.current);
        workSaveTimerRef.current = null;
      }
      if (id === activeId && workFolderSyncTimerRef.current !== null) {
        window.clearTimeout(workFolderSyncTimerRef.current);
        workFolderSyncTimerRef.current = null;
      }
      deleteProjectById(id).catch(() => {});
      setProjects(remaining);
      setPast([]);
      setFuture([]);
      if (id === activeId) {
        setFileHandle(null);
        folderHandleRef.current = null;
        setFolderStatus('unlinked');
        setFolderName(null);
        setFolderConflict(null);
        workQueueMetaRef.current = { lastWrittenJson: '', lastModified: 0 };
        setWorkItems([]);
        setWorkItemCounter(0);
        workItemCounterRef.current = 0;
      }
      if (remaining.length === 0) {
        setActiveId(null);
        setSelectedIds(EMPTY_SELECTION);
        setSearchOpen(false);
        setMeta(META_ACTIVE_PROJECT, '').catch(() => {});
      } else if (id === activeId) {
        const next = remaining[0];
        setActiveId(next.id);
        setSelectedIds(pickInitialSelection(next));
        setMeta(META_ACTIVE_PROJECT, next.id).catch(() => {});
      }
      pushToast('Project deleted', 'info');
    },
    [projects, activeId, pushToast],
  );

  const loadSampleProject = useCallback(() => {
    const sample = createSampleProject();
    setProjects((prev) => [sample, ...prev]);
    setActiveId(sample.id);
    setPast([]);
    setFuture([]);
    setFileHandle(null);
    setSelectedIds(pickInitialSelection(sample));
    setActiveNav('overview');
    saveProject(sample).catch(() => {});
    setMeta(META_ACTIVE_PROJECT, sample.id).catch(() => {});
    pushToast('Loaded sample project: RustCalc', 'success');
  }, [pushToast]);

  const importProject = useCallback(
    (imported: SlothSpecsProject) => {
      const normalized = normalizeProject(imported);
      const withUniqueId: SlothSpecsProject = {
        ...normalized,
        id: makeProjectId(),
        updatedAt: new Date().toISOString(),
      };
      setProjects((prev) => [withUniqueId, ...prev]);
      setActiveId(withUniqueId.id);
      setPast([]);
      setFuture([]);
      setSelectedIds(pickInitialSelection(withUniqueId));
      setActiveNav('overview');
      saveProject(withUniqueId).catch(() => {});
      setMeta(META_ACTIVE_PROJECT, withUniqueId.id).catch(() => {});
      pushToast(`Imported "${withUniqueId.name}"`, 'success');
    },
    [pushToast],
  );

  const getDeepLinkUrl = useCallback(
    (entityId?: string) => {
      const targetId = entityId ?? selectedIds.highlightEntityId ?? 'OVERVIEW';
      return buildEntityDeepLink(project.slug || 'project', targetId, project.specAppUrl);
    },
    [project.slug, project.specAppUrl, selectedIds.highlightEntityId],
  );

  const bindAndSyncFolder = useCallback(
    async (projectId: string, handle: DirHandleLike, target: SlothSpecsProject) => {
      folderHandleRef.current = handle;
      setFolderName(handle.name);
      await saveFolderHandle(projectId, handle.name, handle);
      await writeProjectToLinkedFolder(handle, target, false);
      const wqRead = await readWorkQueueFromFolder(handle);
      if (wqRead.ok && wqRead.exists) {
        workItemCounterRef.current = wqRead.counter;
        setWorkItemCounter(wqRead.counter);
        setWorkItems(wqRead.items);
        workQueueMetaRef.current = {
          lastWrittenJson: wqRead.rawText,
          lastModified: wqRead.lastModified,
        };
        saveWorkItems({ projectId, counter: wqRead.counter, items: wqRead.items }).catch(() => {});
      } else if (workItemsRef.current.length > 0) {
        const wqRes = await syncWorkQueueToFolder(
          handle,
          target.slug,
          { counter: workItemCounterRef.current, items: workItemsRef.current },
          { baseUrl: target.specAppUrl, onlyIfExistsOrNonEmpty: true },
        );
        if (wqRes.jsonText) {
          workQueueMetaRef.current = {
            lastWrittenJson: wqRes.jsonText,
            lastModified: wqRes.lastModified,
          };
        }
      }
    },
    [writeProjectToLinkedFolder],
  );

  const linkProjectFolder = useCallback(async () => {
    if (!activeProject) return;
    const picked = await pickProjectFolder();
    if (!picked.ok) {
      if (!picked.cancelled) pushToast(picked.error, 'error');
      return;
    }
    const readRes = await readProjectFromFolder(picked.handle);
    if (!readRes.ok) {
      pushToast(`Folder contains invalid spec JSON: ${readRes.error}`, 'error');
      return;
    }
    if (readRes.exists) {
      setPendingFolderLink({
        handle: picked.handle,
        folderName: picked.handle.name,
        existingProject: readRes.project,
        rawText: readRes.rawText,
        lastModified: readRes.lastModified,
        path: readRes.path,
      });
      return;
    }
    await bindAndSyncFolder(activeProject.id, picked.handle, activeProject);
  }, [activeProject, bindAndSyncFolder, pushToast]);

  const openProjectFromFolder = useCallback(async () => {
    const picked = await pickProjectFolder();
    if (!picked.ok) {
      if (!picked.cancelled) pushToast(picked.error, 'error');
      return;
    }
    const readRes = await readProjectFromFolder(picked.handle);
    if (!readRes.ok) {
      pushToast(`Failed to load folder: ${readRes.error}`, 'error');
      return;
    }
    if (!readRes.exists) {
      pushToast(`No docs/sloth-specs.json found in ${picked.handle.name}.`, 'warning');
      return;
    }
    const normalized = normalizeProject(readRes.project);
    const existing = projectsRef.current.find((p) => p.id === normalized.id || p.slug === normalized.slug);
    const targetProject: SlothSpecsProject = existing
      ? { ...normalized, id: existing.id }
      : { ...normalized, id: makeProjectId() };

    if (existing) {
      setProjects((prev) => prev.map((p) => (p.id === existing.id ? targetProject : p)));
    } else {
      setProjects((prev) => [targetProject, ...prev]);
    }
    setActiveId(targetProject.id);
    setPast([]);
    setFuture([]);
    setSelectedIds(pickInitialSelection(targetProject));
    setActiveNav('overview');
    saveProject(targetProject).catch(() => {});
    setMeta(META_ACTIVE_PROJECT, targetProject.id).catch(() => {});
    folderHandleRef.current = picked.handle;
    setFolderName(picked.handle.name);
    folderMetaRef.current = {
      lastWrittenJson: readRes.rawText,
      lastModified: readRes.lastModified,
    };
    await saveFolderHandle(targetProject.id, picked.handle.name, picked.handle);
    await writeProjectToLinkedFolder(picked.handle, targetProject, true);
    const wqRead = await readWorkQueueFromFolder(picked.handle);
    if (wqRead.ok && wqRead.exists) {
      workItemCounterRef.current = wqRead.counter;
      setWorkItemCounter(wqRead.counter);
      setWorkItems(wqRead.items);
      workQueueMetaRef.current = {
        lastWrittenJson: wqRead.rawText,
        lastModified: wqRead.lastModified,
      };
      saveWorkItems({
        projectId: targetProject.id,
        counter: wqRead.counter,
        items: wqRead.items,
      }).catch(() => {});
    } else {
      workQueueMetaRef.current = { lastWrittenJson: '', lastModified: 0 };
    }
    pushToast(`Opened "${targetProject.name}" from ${picked.handle.name}`, 'success');
  }, [pushToast, writeProjectToLinkedFolder]);

  const confirmPendingFolderLink = useCallback(
    async (choice: 'load' | 'overwrite' | 'cancel') => {
      const pending = pendingFolderLink;
      setPendingFolderLink(null);
      if (!pending || choice === 'cancel' || !activeProject) return;

      if (choice === 'overwrite') {
        await bindAndSyncFolder(activeProject.id, pending.handle, activeProject);
        return;
      }

      const loaded: SlothSpecsProject = {
        ...normalizeProject(pending.existingProject),
        id: activeProject.id,
      };
      setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? loaded : p)));
      setPast([]);
      setFuture([]);
      setSelectedIds(pickInitialSelection(loaded));
      saveProject(loaded).catch(() => {});
      folderMetaRef.current = {
        lastWrittenJson: pending.rawText,
        lastModified: pending.lastModified,
      };
      await bindAndSyncFolder(activeProject.id, pending.handle, loaded);
    },
    [pendingFolderLink, activeProject, bindAndSyncFolder],
  );

  const reconnectProjectFolder = useCallback(async () => {
    const handle = folderHandleRef.current;
    const currentId = activeIdRef.current;
    if (!handle || !currentId) {
      await linkProjectFolder();
      return;
    }
    const perm = await requestFolderPermission(handle);
    if (perm !== 'granted') {
      setFolderStatus('needs-permission');
      pushToast(`Permission to access "${handle.name}" was not granted.`, 'warning');
      return;
    }
    setFolderStatus('linked');
    setFolderError(null);
    await checkLinkedFolderForUpdates(handle, currentId, false);
    pushToast(`Reconnected to ${handle.name}`, 'success');
  }, [linkProjectFolder, checkLinkedFolderForUpdates, pushToast]);

  const syncFolderNow = useCallback(async () => {
    const handle = folderHandleRef.current;
    if (!handle || !activeProject) {
      await linkProjectFolder();
      return;
    }
    if (folderStatusRef.current === 'needs-permission') {
      await reconnectProjectFolder();
      return;
    }
    await writeProjectToLinkedFolder(handle, activeProject, false);
  }, [activeProject, linkProjectFolder, reconnectProjectFolder, writeProjectToLinkedFolder]);

  const reloadFolderNow = useCallback(async () => {
    const handle = folderHandleRef.current;
    const currentId = activeIdRef.current;
    if (!handle || !currentId) return;
    if (folderStatusRef.current === 'needs-permission') {
      await reconnectProjectFolder();
      return;
    }
    await checkLinkedFolderForUpdates(handle, currentId, true);
  }, [reconnectProjectFolder, checkLinkedFolderForUpdates]);

  const resolveFolderConflict = useCallback(
    async (choice: 'disk' | 'local') => {
      const conflict = folderConflict;
      const handle = folderHandleRef.current;
      const currentId = activeIdRef.current;
      setFolderConflict(null);
      if (!conflict || !handle || !currentId) return;

      if (choice === 'disk') {
        const merged: SlothSpecsProject = { ...conflict.project, id: currentId };
        setProjects((prev) => prev.map((p) => (p.id === currentId ? merged : p)));
        saveProject(merged).catch(() => {});
        folderMetaRef.current = {
          lastWrittenJson: conflict.rawText,
          lastModified: conflict.lastModified,
        };
        pendingLocalSyncRef.current = false;
        await writeProjectToLinkedFolder(handle, merged, true);
        pushToast(`Kept disk changes from ${handle.name}/${conflict.path}`, 'info');
      } else if (activeProject) {
        await writeProjectToLinkedFolder(handle, activeProject, false);
      }
    },
    [folderConflict, activeProject, writeProjectToLinkedFolder, pushToast],
  );

  const unlinkProjectFolder = useCallback(async () => {
    if (!activeId) return;
    if (folderSyncTimerRef.current !== null) {
      window.clearTimeout(folderSyncTimerRef.current);
      folderSyncTimerRef.current = null;
    }
    if (workFolderSyncTimerRef.current !== null) {
      window.clearTimeout(workFolderSyncTimerRef.current);
      workFolderSyncTimerRef.current = null;
    }
    pendingLocalSyncRef.current = false;
    folderHandleRef.current = null;
    workQueueMetaRef.current = { lastWrittenJson: '', lastModified: 0 };
    await deleteFolderHandle(activeId);
    setFolderStatus('unlinked');
    setFolderName(null);
    setFolderConflict(null);
    setFolderError(null);
    pushToast('Unlinked repo folder (project remains saved in browser)', 'info');
  }, [activeId, pushToast]);

  const ejectProjectFolder = useCallback(async (strategy: EjectStrategy = 'remove'): Promise<boolean> => {
    const handle = folderHandleRef.current;
    if (!handle || !activeProject || !activeId) return false;
    if (folderStatusRef.current === 'needs-permission') {
      const perm = await requestFolderPermission(handle);
      if (perm !== 'granted') {
        pushToast('Permission required to eject from the linked folder.', 'warning');
        return false;
      }
    }
    try {
      const res = await ejectSlothSpecsFromFolder(handle, activeProject, strategy);
      if (folderSyncTimerRef.current !== null) {
        window.clearTimeout(folderSyncTimerRef.current);
        folderSyncTimerRef.current = null;
      }
      if (workFolderSyncTimerRef.current !== null) {
        window.clearTimeout(workFolderSyncTimerRef.current);
        workFolderSyncTimerRef.current = null;
      }
      pendingLocalSyncRef.current = false;
      folderHandleRef.current = null;
      workQueueMetaRef.current = { lastWrittenJson: '', lastModified: 0 };
      await deleteFolderHandle(activeId);
      setFolderStatus('unlinked');
      setFolderName(null);
      setFolderConflict(null);
      setFolderError(null);
      if (res.strategy === 'remove') {
        pushToast(
          `Removed Sloth Specs from ${handle.name} (${res.removedGeneratedCount} generated file(s) deleted${res.removedAgentsMd ? ', AGENTS.md removed' : res.updatedAgentsMd ? ', AGENTS.md stripped cleanly' : ''})`,
          'success',
        );
      } else {
        pushToast(
          `Detached ${handle.name} to standalone docs (${res.removedJson ? 'removed canonical JSON, ' : ''}updated AGENTS.md & ${res.writtenDocs} doc${res.writtenDocs === 1 ? '' : 's'})`,
          'success',
        );
      }
      return true;
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Eject failed.', 'error');
      return false;
    }
  }, [activeProject, activeId, pushToast]);

  // Load browser-local Work Queue whenever active project changes
  useEffect(() => {
    if (!ready) return;
    if (workSaveTimerRef.current !== null) {
      window.clearTimeout(workSaveTimerRef.current);
      workSaveTimerRef.current = null;
    }
    if (!activeId) {
      setWorkItems([]);
      setWorkItemCounter(0);
      workItemCounterRef.current = 0;
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const record = await loadWorkItems(activeId);
        if (cancelled) return;
        setWorkItems(record.items);
        setWorkItemCounter(record.counter);
        workItemCounterRef.current = record.counter;
      } catch {
        if (cancelled) return;
        setWorkItems([]);
        setWorkItemCounter(0);
        workItemCounterRef.current = 0;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, activeId]);

  const scheduleWorkSave = useCallback((projectId: string, counter: number, items: WorkItem[]) => {
    if (!projectId) return;
    if (workSaveTimerRef.current !== null) {
      window.clearTimeout(workSaveTimerRef.current);
    }
    workSaveTimerRef.current = window.setTimeout(() => {
      saveWorkItems({ projectId, counter, items }).catch(() => {});
    }, 250);

    const handle = folderHandleRef.current;
    if (handle && folderStatusRef.current === 'linked') {
      if (workFolderSyncTimerRef.current !== null) {
        window.clearTimeout(workFolderSyncTimerRef.current);
      }
      workFolderSyncTimerRef.current = window.setTimeout(() => {
        if (folderHandleRef.current !== handle || activeIdRef.current !== projectId) return;
        const proj = projectsRef.current.find((p) => p.id === projectId);
        void syncWorkQueueToFolder(
          handle,
          proj?.slug || 'project',
          { counter, items },
          { baseUrl: proj?.specAppUrl, onlyIfExistsOrNonEmpty: true },
        )
          .then((res) => {
            if (res.jsonText) {
              workQueueMetaRef.current = {
                lastWrittenJson: res.jsonText,
                lastModified: res.lastModified,
              };
            }
          })
          .catch(() => {});
      }, FOLDER_AUTOSYNC_MS);
    }
  }, []);

  const addWorkItem = useCallback(
    (kind: WorkItemKind): string => {
      if (!activeId) return '';
      const nextNum = workItemCounterRef.current + 1;
      workItemCounterRef.current = nextNum;
      const id = `WI-${pad2(nextNum)}`;
      const now = new Date().toISOString();
      const item: WorkItem = {
        id,
        kind,
        status: 'open',
        title: '',
        description: '',
        linkedIds: [],
        expectedBehavior: '',
        resolutionNote: '',
        createdAt: now,
        updatedAt: now,
      };
      setWorkItemCounter(nextNum);
      setWorkItems((prev) => {
        const next = [item, ...prev];
        scheduleWorkSave(activeId, nextNum, next);
        return next;
      });
      return id;
    },
    [activeId, scheduleWorkSave],
  );

  const updateWorkItem = useCallback(
    (id: string, patch: Partial<Omit<WorkItem, 'id' | 'createdAt'>>) => {
      if (!activeId) return;
      const now = new Date().toISOString();
      setWorkItems((prev) => {
        const next = prev.map((item) =>
          item.id === id ? { ...item, ...patch, updatedAt: now } : item,
        );
        scheduleWorkSave(activeId, workItemCounterRef.current, next);
        return next;
      });
    },
    [activeId, scheduleWorkSave],
  );

  const WORK_STATUS_ORDER: ReadonlyArray<WorkItemStatus> = [
    'open',
    'queued',
    'in_progress',
    'done',
  ];

  const cycleWorkItemStatus = useCallback(
    (id: string) => {
      if (!activeId) return;
      const now = new Date().toISOString();
      setWorkItems((prev) => {
        const next = prev.map((item) => {
          if (item.id !== id) return item;
          const idx = WORK_STATUS_ORDER.indexOf(item.status);
          const nextStatus = WORK_STATUS_ORDER[(idx + 1) % WORK_STATUS_ORDER.length];
          return { ...item, status: nextStatus, updatedAt: now };
        });
        scheduleWorkSave(activeId, workItemCounterRef.current, next);
        return next;
      });
    },
    [activeId, scheduleWorkSave],
  );

  const setWorkItemsStatus = useCallback(
    (ids: string[], status: WorkItemStatus) => {
      if (!activeId || ids.length === 0) return;
      const idSet = new Set(ids);
      const now = new Date().toISOString();
      setWorkItems((prev) => {
        const next = prev.map((item) =>
          idSet.has(item.id) ? { ...item, status, updatedAt: now } : item,
        );
        scheduleWorkSave(activeId, workItemCounterRef.current, next);
        return next;
      });
    },
    [activeId, scheduleWorkSave],
  );

  const reorderWorkItems = useCallback(
    (from: number, to: number) => {
      if (!activeId || from === to) return;
      setWorkItems((prev) => {
        if (from < 0 || from >= prev.length || to < 0 || to >= prev.length) return prev;
        const next = [...prev];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        scheduleWorkSave(activeId, workItemCounterRef.current, next);
        return next;
      });
    },
    [activeId, scheduleWorkSave],
  );

  const deleteWorkItem = useCallback(
    (id: string) => {
      if (!activeId) return;
      setWorkItems((prev) => {
        const next = prev.filter((item) => item.id !== id);
        scheduleWorkSave(activeId, workItemCounterRef.current, next);
        return next;
      });
    },
    [activeId, scheduleWorkSave],
  );

  const clearDoneWorkItems = useCallback(() => {
    if (!activeId) return;
    setWorkItems((prev) => {
      const next = prev.filter((item) => item.status !== 'done');
      scheduleWorkSave(activeId, workItemCounterRef.current, next);
      return next;
    });
  }, [activeId, scheduleWorkSave]);

  const replaceWorkQueue = useCallback(
    (record: { counter: number; items: WorkItem[] }) => {
      if (!activeId) return;
      workItemCounterRef.current = record.counter;
      setWorkItemCounter(record.counter);
      setWorkItems(record.items);
      saveWorkItems({ projectId: activeId, counter: record.counter, items: record.items }).catch(() => {});
      const handle = folderHandleRef.current;
      if (handle && folderStatusRef.current === 'linked') {
        const proj = projectsRef.current.find((p) => p.id === activeId);
        void syncWorkQueueToFolder(
          handle,
          proj?.slug || 'project',
          record,
          { baseUrl: proj?.specAppUrl, onlyIfExistsOrNonEmpty: true },
        )
          .then((res) => {
            if (res.jsonText) {
              workQueueMetaRef.current = {
                lastWrittenJson: res.jsonText,
                lastModified: res.lastModified,
              };
            }
          })
          .catch(() => {});
      }
    },
    [activeId],
  );

  const value: ProjectStoreValue = {
    ready,
    storageBackend,
    projects,
    activeProject,
    project,
    traceIndex,
    theme,
    toggleTheme,
    activeNav,
    setActiveNav,
    uiuxTab,
    setUiuxTab,
    designTab,
    setDesignTab,
    selectedIds,
    setSelectedId,
    updateProject,
    replaceActiveProject,
    createProject,
    duplicateActiveProject,
    renameActiveProject,
    deleteProject,
    switchProject,
    loadSampleProject,
    importProject,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undo,
    redo,
    jumpToEntity,
    getDeepLinkUrl,
    fileHandle,
    setFileHandle,
    folderStatus,
    folderName,
    lastFolderSyncAt,
    folderError,
    folderConflict,
    pendingFolderLink,
    linkProjectFolder,
    openProjectFromFolder,
    confirmPendingFolderLink,
    reconnectProjectFolder,
    syncFolderNow,
    reloadFolderNow,
    resolveFolderConflict,
    unlinkProjectFolder,
    ejectProjectFolder,
    workItems,
    workItemCounter,
    addWorkItem,
    updateWorkItem,
    cycleWorkItemStatus,
    setWorkItemsStatus,
    reorderWorkItems,
    deleteWorkItem,
    clearDoneWorkItems,
    replaceWorkQueue,
    searchOpen,
    setSearchOpen,
    lastSavedAt,
    toasts,
    pushToast,
    dismissToast,
  };

  return <ProjectStoreContext.Provider value={value}>{children}</ProjectStoreContext.Provider>;
};

export function useOptionalTraceIndex(): TraceabilityIndex | null {
  const ctx = useContext(ProjectStoreContext);
  return ctx?.traceIndex ?? null;
}

export function useProjectStore(): ProjectStoreValue {
  const ctx = useContext(ProjectStoreContext);
  if (!ctx) throw new Error('useProjectStore must be used inside ProjectStoreProvider');
  return ctx;
}
