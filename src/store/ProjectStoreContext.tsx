import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  CURRENT_SCHEMA_VERSION,
  type DesignTab,
  type NavSection,
  type SlothSpecsProject,
  type UiUxTab,
} from '../model/types';
import { createBlankProject, createSampleProject } from '../model/sampleProject';
import { makeProjectId, normalizeProject, slugify } from '../model/ids';
import {
  deleteProjectById,
  getMeta,
  getStorageBackendName,
  loadAllProjectsWithMigrationInfo,
  saveProject,
  setMeta,
  type FilePickerHandle,
} from './storage';
import { buildTraceabilityIndex } from '../engine/traceability';
import type { TraceabilityIndex } from '../engine/traceabilityTypes';

const MAX_HISTORY = 50;
const AUTOSAVE_MS = 300;
const META_ACTIVE_PROJECT = 'activeProjectId';
const META_THEME = 'theme';

export type ThemeMode = 'dark' | 'light';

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
  fileHandle: FilePickerHandle | null;
  setFileHandle: (h: FilePickerHandle | null) => void;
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

  // Undo/redo stacks
  const [past, setPast] = useState<SlothSpecsProject[]>([]);
  const [future, setFuture] = useState<SlothSpecsProject[]>([]);
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load persisted state on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const backend = await getStorageBackendName();
      const storedTheme = await getMeta(META_THEME);
      const nextTheme: ThemeMode = storedTheme === 'light' ? 'light' : 'dark';
      applyThemeClass(nextTheme);

      const { projects: loaded, migratedCount } = await loadAllProjectsWithMigrationInfo();
      const storedActiveId = await getMeta(META_ACTIVE_PROJECT);
      if (cancelled) return;
      setStorageBackend(backend);
      setTheme(nextTheme);

      if (loaded.length > 0) {
        setProjects(loaded);
        const target = loaded.find((p) => p.id === storedActiveId) ?? loaded[0];
        setActiveId(target.id);
        setSelectedIds(pickInitialSelection(target));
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
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [pushToast]);

  const activeProject = useMemo(() => {
    if (!activeId) return null;
    return projects.find((p) => p.id === activeId) ?? null;
  }, [projects, activeId]);

  const project = activeProject ?? emptySentinel;

  const traceIndex = useMemo(() => buildTraceabilityIndex(project), [project]);

  const scheduleSave = useCallback((nextProject: SlothSpecsProject) => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveProject(nextProject)
        .then(() => {
          setLastSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        })
        .catch(() => {
          // Non-fatal; storage adapter already falls back
        });
    }, AUTOSAVE_MS);
  }, []);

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
        return prevList.map((p) => (p.id === current.id ? updated : p));
      });
    },
    [activeId, scheduleSave],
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
        return prevList.map((p) => (p.id === activeId ? stamped : p));
      });
      setSelectedIds(pickInitialSelection(next));
    },
    [activeId, scheduleSave],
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
        return prevList.map((p) => (p.id === activeId ? previous : p));
      });
      return nextPast;
    });
  }, [activeId, scheduleSave]);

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
        return prevList.map((p) => (p.id === activeId ? next : p));
      });
      return remaining;
    });
  }, [activeId, scheduleSave]);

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
        // Leave native text input undo alone only if user hasn't shifted? Let app handle Undo/Redo unless inside text inputs with no history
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
      deleteProjectById(id).catch(() => {});
      setProjects(remaining);
      setPast([]);
      setFuture([]);
      if (id === activeId) {
        setFileHandle(null);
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
    // Replace existing sample copy or add as a fresh project
    setProjects((prev) => [sample, ...prev]);
    setActiveId(sample.id);
    setPast([]);
    setFuture([]);
    setFileHandle(null);
    setSelectedIds(pickInitialSelection(sample));
    setActiveNav('overview');
    saveProject(sample).catch(() => {});
    setMeta(META_ACTIVE_PROJECT, sample.id).catch(() => {});
    pushToast('Loaded sample project: FieldNote Sensor Hub', 'success');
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

  const jumpToEntity = useCallback(
    (rawId: string) => {
      const id = rawId.trim();
      if (!id) return;
      if (id === 'OVERVIEW' || id.startsWith('ADR-')) {
        setActiveNav('overview');
        return;
      }
      if (id.startsWith('SCH-')) {
        setSelectedIds((prev) => ({ ...prev, schemaId: id }));
        setActiveNav('schemas');
        return;
      }
      if (id.startsWith('RES-')) {
        const resId = id.split('.')[0];
        setSelectedIds((prev) => ({ ...prev, resourceId: resId }));
        setActiveNav('resources');
        return;
      }
      if (id.startsWith('ROLE-')) {
        setSelectedIds((prev) => ({ ...prev, roleId: id }));
        setActiveNav('roles');
        return;
      }
      if (id.startsWith('FEAT-')) {
        setSelectedIds((prev) => ({ ...prev, featureId: id, highlightReqId: null }));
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
        }));
        setActiveNav('features');
        return;
      }
      if (id.includes('/AREA-')) {
        const [shlId, areaId] = id.split('/');
        setSelectedIds((prev) => ({ ...prev, shellId: shlId, highlightAreaId: areaId }));
        setUiuxTab('shells');
        setActiveNav('uiux');
        return;
      }
      if (id.startsWith('AREA-')) {
        const shlId = traceIndex.areaToShell.get(id);
        setSelectedIds((prev) => ({
          ...prev,
          shellId: shlId ?? prev.shellId,
          highlightAreaId: id,
        }));
        setUiuxTab('shells');
        setActiveNav('uiux');
        return;
      }
      if (id.startsWith('SHL-')) {
        setSelectedIds((prev) => ({ ...prev, shellId: id, highlightAreaId: null }));
        setUiuxTab('shells');
        setActiveNav('uiux');
        return;
      }
      if (id.startsWith('CMP-')) {
        setSelectedIds((prev) => ({ ...prev, componentId: id }));
        setUiuxTab('components');
        setActiveNav('uiux');
        return;
      }
      if (id.startsWith('MOD-')) {
        setSelectedIds((prev) => ({ ...prev, moduleId: id }));
        setActiveNav('modules');
        return;
      }
      if (id.startsWith('CLR-')) {
        setDesignTab('palette');
        setActiveNav('design');
        return;
      }
      if (id.startsWith('TOK-')) {
        setDesignTab('tokens');
        setActiveNav('design');
        return;
      }
      if (id.startsWith('RULE-')) {
        setDesignTab('rules');
        setActiveNav('design');
        return;
      }
      if (id.startsWith('AST-')) {
        setDesignTab('assets');
        setActiveNav('design');
      }
    },
    [traceIndex],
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
    fileHandle,
    setFileHandle,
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
