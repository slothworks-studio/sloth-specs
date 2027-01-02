import type { SlothSpecsProject, WorkItem } from '../model/types';
import {
  assetPathForDocsDir,
  normalizeDocsDir,
  specPathForDocsDir,
  validateProjectJson,
} from '../model/ids';
import { normalizeWorkQueueRecord } from '../model/workQueue';
import { normalizeSpecAppUrl } from '../model/deepLinks';
import {
  ejectAgentsMdContent,
  generateWikiFiles,
  mergeManagedAgentsMd,
  SLOTH_SPECS_GENERATED_MARKER,
  stripManagedAgentsMd,
  type WikiExportOptions,
} from '../engine/exporters';
import { assetExportFilename, bytesToDataUrl, dataUrlToBytes } from '../engine/designSystem';

export const CANONICAL_SPEC_PATH = 'docs/sloth-specs.json';
export const SPEC_SEARCH_PATHS = [
  'docs/sloth-specs/sloth-specs.json',
  'docs/sloth-specs.json',
  'sloth-specs.json',
] as const;
const FALLBACK_SPEC_PATH = 'sloth-specs.json';
export const LOCAL_WORK_QUEUE_DIR = '.sloth-specs';
export const LOCAL_WORK_QUEUE_PATH = '.sloth-specs/work-queue.json';
const MANAGED_SUBDIRS = ['features', 'pages', 'wireframes'] as const;
const SPLIT_JSON_SUBDIRS: ReadonlyArray<{ subdir: 'features' | 'components' | 'shells'; prefix: string }> = [
  { subdir: 'features', prefix: 'FEAT-' },
  { subdir: 'components', prefix: 'CMP-' },
  { subdir: 'shells', prefix: 'SHL-' },
];

export function buildSplitBundleFingerprint(entries: Array<{ path: string; text: string }>): string {
  return [...entries]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((e) => `${e.path}\0${e.text}`)
    .join('\n---SPLIT---\n');
}

function numericIdSuffix(id: unknown): number {
  if (typeof id !== 'string') return Number.POSITIVE_INFINITY;
  const m = /-(\d+)$/.exec(id);
  return m ? Number.parseInt(m[1], 10) : Number.POSITIVE_INFINITY;
}

function sortSplitEntities<T extends Record<string, unknown>>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const ao = typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder) ? a.sortOrder : Number.POSITIVE_INFINITY;
    const bo = typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder) ? b.sortOrder : Number.POSITIVE_INFINITY;
    if (ao !== bo) return ao - bo;
    const an = numericIdSuffix(a.id);
    const bn = numericIdSuffix(b.id);
    if (an !== bn) return an - bn;
    return String(a.id ?? '').localeCompare(String(b.id ?? ''));
  });
}

async function readSplitEntityDir(
  dirHandle: DirHandleLike,
  relDir: string,
  prefix: string,
): Promise<{ items: Array<Record<string, unknown>>; entries: Array<{ path: string; text: string }>; maxLastModified: number }> {
  const dir = await resolveDir(dirHandle, relDir.split('/'), false);
  if (!dir || typeof dir.entries !== 'function') {
    return { items: [], entries: [], maxLastModified: 0 };
  }
  const items: Array<Record<string, unknown>> = [];
  const entries: Array<{ path: string; text: string }> = [];
  let maxLastModified = 0;

  for await (const [name, entry] of dir.entries()) {
    if (entry.kind !== 'file') continue;
    if (!name.startsWith(prefix) || !name.endsWith('.json')) continue;
    const relPath = `${relDir}/${name}`;
    const fh = entry as FileHandleLike;
    const file = await fh.getFile();
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`${relPath}: Expected a JSON object.`);
    }
    items.push(parsed as Record<string, unknown>);
    entries.push({ path: relPath, text });
    if (file.lastModified > maxLastModified) maxLastModified = file.lastModified;
  }

  return { items: sortSplitEntities(items), entries, maxLastModified };
}

function isSplitJsonFilePath(relPath: string, docsDir: string): boolean {
  return SPLIT_JSON_SUBDIRS.some(
    ({ subdir, prefix }) =>
      relPath.startsWith(`${docsDir}/${subdir}/${prefix}`) && relPath.endsWith('.json'),
  );
}

export type EjectStrategy = 'detach' | 'remove';

export function isSafeToOverwriteGenerated(
  existingText: string,
  fileKind: 'markdown' | 'svg',
  projectName: string,
  relPath: string,
): boolean {
  if (existingText.includes(SLOTH_SPECS_GENERATED_MARKER)) return true;
  if (fileKind === 'svg') {
    return (
      existingText.includes('Generated deterministically by sloth-specs') ||
      (existingText.includes('<svg') && existingText.includes('qs-arrow'))
    );
  }
  // Legacy upgrade grace for unmarked v1–v4 Sloth Specs markdown exports
  const trimmed = existingText.trimStart();
  if (projectName && trimmed.startsWith(`# ${projectName} — `)) return true;
  if (relPath.includes('/features/') && /^# FEAT-\d+:/m.test(trimmed) && trimmed.includes('## Acceptance Criteria')) {
    return true;
  }
  if (relPath.includes('/pages/') && /^# DOC-\d+:/m.test(trimmed)) {
    return true;
  }
  return false;
}

async function discoverSpecPathHintFromAgentsMd(dirHandle: DirHandleLike): Promise<string | null> {
  const agents = await readTextFile(dirHandle, 'AGENTS.md');
  if (!agents) return null;
  const match = /`([^`\n]+\/sloth-specs\.json)`/.exec(agents.text);
  if (!match) return null;
  const candidate = match[1].replace(/\\/g, '/').trim().replace(/^\/+/, '');
  if (!candidate || candidate.includes('..')) return null;
  return candidate;
}

export interface WritableStreamLike {
  write: (data: string | Uint8Array | ArrayBuffer | Blob) => Promise<void>;
  close: () => Promise<void>;
}

export interface FileHandleLike {
  kind: 'file';
  name: string;
  getFile: () => Promise<{ text: () => Promise<string>; arrayBuffer: () => Promise<ArrayBuffer>; lastModified: number; size: number }>;
  createWritable: () => Promise<WritableStreamLike>;
}

export interface DirHandleLike {
  kind: 'directory';
  name: string;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<FileHandleLike>;
  getDirectoryHandle: (name: string, opts?: { create?: boolean }) => Promise<DirHandleLike>;
  removeEntry: (name: string, opts?: { recursive?: boolean }) => Promise<void>;
  entries?: () => AsyncIterable<[string, DirHandleLike | FileHandleLike]>;
  queryPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

interface DirPickerWindow {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirHandleLike>;
}

export function supportsDirectoryAccess(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as unknown as DirPickerWindow).showDirectoryPicker === 'function';
}

export async function pickProjectFolder(): Promise<
  { ok: true; handle: DirHandleLike } | { ok: false; error: string; cancelled?: boolean }
> {
  const w = window as unknown as DirPickerWindow;
  if (typeof w.showDirectoryPicker !== 'function') {
    return {
      ok: false,
      error: 'Directory sync requires a Chromium browser with File System Access API support.',
    };
  }
  try {
    const handle = await w.showDirectoryPicker({ mode: 'readwrite' });
    return { ok: true, handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, error: 'Cancelled', cancelled: true };
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to open folder.' };
  }
}

export async function queryFolderPermission(
  handle: DirHandleLike,
): Promise<'granted' | 'denied' | 'prompt'> {
  if (typeof handle.queryPermission !== 'function') return 'granted';
  try {
    return await handle.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'prompt';
  }
}

export async function requestFolderPermission(
  handle: DirHandleLike,
): Promise<'granted' | 'denied' | 'prompt'> {
  if (typeof handle.requestPermission !== 'function') return 'granted';
  try {
    return await handle.requestPermission({ mode: 'readwrite' });
  } catch {
    return 'denied';
  }
}

function splitPath(relPath: string): { dirs: string[]; filename: string } {
  const parts = relPath.split('/').filter(Boolean);
  const filename = parts.pop() ?? '';
  return { dirs: parts, filename };
}

function isNotFoundError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'name' in err &&
      (err as { name?: string }).name === 'NotFoundError',
  );
}

async function resolveDir(
  root: DirHandleLike,
  dirs: string[],
  create: boolean,
): Promise<DirHandleLike | null> {
  let curr = root;
  for (const part of dirs) {
    try {
      curr = await curr.getDirectoryHandle(part, { create });
    } catch (err) {
      if (!create && isNotFoundError(err)) return null;
      throw err;
    }
  }
  return curr;
}

async function getOptionalFileHandle(
  root: DirHandleLike,
  relPath: string,
): Promise<FileHandleLike | null> {
  const { dirs, filename } = splitPath(relPath);
  const dir = await resolveDir(root, dirs, false);
  if (!dir) return null;
  try {
    return await dir.getFileHandle(filename, { create: false });
  } catch (err) {
    if (isNotFoundError(err)) return null;
    throw err;
  }
}

async function readTextFile(root: DirHandleLike, relPath: string): Promise<{ text: string; lastModified: number } | null> {
  const fh = await getOptionalFileHandle(root, relPath);
  if (!fh) return null;
  const file = await fh.getFile();
  return { text: await file.text(), lastModified: file.lastModified };
}

async function readBinaryFile(root: DirHandleLike, relPath: string): Promise<Uint8Array | null> {
  const fh = await getOptionalFileHandle(root, relPath);
  if (!fh) return null;
  const file = await fh.getFile();
  return new Uint8Array(await file.arrayBuffer());
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

async function writeTextFileIfChanged(
  root: DirHandleLike,
  relPath: string,
  content: string,
): Promise<{ wrote: boolean; lastModified: number }> {
  const existing = await readTextFile(root, relPath);
  if (existing && existing.text === content) {
    return { wrote: false, lastModified: existing.lastModified };
  }
  const { dirs, filename } = splitPath(relPath);
  const dir = await resolveDir(root, dirs, true);
  if (!dir) throw new Error(`Unable to create directory for ${relPath}`);
  const fh = await dir.getFileHandle(filename, { create: true });
  const writable = await fh.createWritable();
  await writable.write(content);
  await writable.close();
  const file = await fh.getFile();
  return { wrote: true, lastModified: file.lastModified };
}

async function writeBinaryFileIfChanged(
  root: DirHandleLike,
  relPath: string,
  bytes: Uint8Array,
): Promise<{ wrote: boolean }> {
  const existing = await readBinaryFile(root, relPath);
  if (existing && bytesEqual(existing, bytes)) {
    return { wrote: false };
  }
  const { dirs, filename } = splitPath(relPath);
  const dir = await resolveDir(root, dirs, true);
  if (!dir) throw new Error(`Unable to create directory for ${relPath}`);
  const fh = await dir.getFileHandle(filename, { create: true });
  const writable = await fh.createWritable();
  await writable.write(bytes);
  await writable.close();
  return { wrote: true };
}

async function removeOptionalFile(root: DirHandleLike, relPath: string): Promise<boolean> {
  const { dirs, filename } = splitPath(relPath);
  const dir = await resolveDir(root, dirs, false);
  if (!dir) return false;
  try {
    await dir.getFileHandle(filename, { create: false });
  } catch (err) {
    if (isNotFoundError(err)) return false;
    throw err;
  }
  await dir.removeEntry(filename);
  return true;
}

export type ReadFolderResult =
  | {
      ok: true;
      exists: false;
      path: typeof CANONICAL_SPEC_PATH;
    }
  | {
      ok: true;
      exists: true;
      path: string;
      project: SlothSpecsProject;
      rawText: string;
      lastModified: number;
      migrated: boolean;
      fromVersion: number;
      isSplitLayout: boolean;
      rawCounters: Record<string, number>;
    }
  | {
      ok: false;
      error: string;
    };

export async function readProjectFromFolder(dirHandle: DirHandleLike): Promise<ReadFolderResult> {
  try {
    const candidates: string[] = [...SPEC_SEARCH_PATHS];
    const hint = await discoverSpecPathHintFromAgentsMd(dirHandle);
    if (hint && !candidates.includes(hint)) {
      candidates.unshift(hint);
    }

    let foundPath: string = CANONICAL_SPEC_PATH;
    let found: { text: string; lastModified: number } | null = null;
    for (const candidate of candidates) {
      const res = await readTextFile(dirHandle, candidate);
      if (res) {
        foundPath = candidate;
        found = res;
        break;
      }
    }
    if (!found) {
      return { ok: true, exists: false, path: CANONICAL_SPEC_PATH };
    }
    const parsed = JSON.parse(found.text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: `${foundPath}: Expected a JSON object.` };
    }
    const parsedObj = parsed as Record<string, unknown>;
    const rawCounters =
      parsedObj.counters && typeof parsedObj.counters === 'object' && !Array.isArray(parsedObj.counters)
        ? { ...(parsedObj.counters as Record<string, number>) }
        : {};

    // Infer docsDir from discovered non-default canonical path when not explicitly set inside JSON
    const inferredDocsDir =
      foundPath !== CANONICAL_SPEC_PATH && foundPath.includes('/')
        ? normalizeDocsDir(foundPath.slice(0, foundPath.lastIndexOf('/')))
        : undefined;
    const baseDocsDir =
      typeof parsedObj.docsDir === 'string' && parsedObj.docsDir.trim()
        ? normalizeDocsDir(parsedObj.docsDir)
        : inferredDocsDir ?? normalizeDocsDir(undefined);

    const isSplitLayout =
      parsedObj.layout === 'split' ||
      (!Array.isArray(parsedObj.features) &&
        !Array.isArray(parsedObj.components) &&
        !Array.isArray(parsedObj.shells));

    let combinedRaw: Record<string, unknown> = parsedObj;
    let fingerprintText = found.text;
    let maxLastModified = found.lastModified;

    if (isSplitLayout) {
      const featRes = await readSplitEntityDir(dirHandle, `${baseDocsDir}/features`, 'FEAT-');
      const cmpRes = await readSplitEntityDir(dirHandle, `${baseDocsDir}/components`, 'CMP-');
      const shlRes = await readSplitEntityDir(dirHandle, `${baseDocsDir}/shells`, 'SHL-');
      combinedRaw = {
        ...parsedObj,
        features: featRes.items.length > 0 || !Array.isArray(parsedObj.features) ? featRes.items : parsedObj.features,
        components: cmpRes.items.length > 0 || !Array.isArray(parsedObj.components) ? cmpRes.items : parsedObj.components,
        shells: shlRes.items.length > 0 || !Array.isArray(parsedObj.shells) ? shlRes.items : parsedObj.shells,
      };
      const allEntries = [
        { path: foundPath, text: found.text },
        ...featRes.entries,
        ...cmpRes.entries,
        ...shlRes.entries,
      ];
      fingerprintText = buildSplitBundleFingerprint(allEntries);
      maxLastModified = Math.max(
        found.lastModified,
        featRes.maxLastModified,
        cmpRes.maxLastModified,
        shlRes.maxLastModified,
      );
    }

    const validated = validateProjectJson(combinedRaw);
    if (!validated.ok) {
      return { ok: false, error: `${foundPath}: ${validated.error}` };
    }

    const effectiveDocsDir = validated.project.docsDir ?? inferredDocsDir;

    // Re-hydrate externalized asset payloads from <docsDir>/assets/* when dataUrl is omitted
    let hydratedProject: SlothSpecsProject = effectiveDocsDir
      ? { ...validated.project, docsDir: effectiveDocsDir }
      : validated.project;
    if (hydratedProject.designSystem && hydratedProject.designSystem.assets.length > 0) {
      const nextAssets = await Promise.all(
        hydratedProject.designSystem.assets.map(async (asset) => {
          if (asset.dataUrl) return asset;
          const relPath =
            asset.assetPath?.trim() ||
            assetPathForDocsDir(assetExportFilename(asset), effectiveDocsDir);
          const bytes = await readBinaryFile(dirHandle, relPath);
          if (!bytes || bytes.byteLength === 0) return asset;
          return {
            ...asset,
            assetPath: relPath,
            dataUrl: bytesToDataUrl(bytes, asset.mimeType),
            byteSize: asset.byteSize > 0 ? asset.byteSize : bytes.byteLength,
          };
        }),
      );
      hydratedProject = {
        ...hydratedProject,
        designSystem: {
          ...hydratedProject.designSystem,
          assets: nextAssets,
        },
      };
    }

    return {
      ok: true,
      exists: true,
      path: foundPath,
      project: hydratedProject,
      rawText: fingerprintText,
      lastModified: maxLastModified,
      migrated: validated.migrated,
      fromVersion: validated.fromVersion,
      isSplitLayout,
      rawCounters,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to read project from folder.',
    };
  }
}

export interface SyncFolderOptions extends WikiExportOptions {
  dryRun?: boolean;
}

export interface SyncFolderResult {
  writtenCount: number;
  skippedCount: number;
  removedCount: number;
  writtenPaths: string[];
  removedPaths: string[];
  protectedPaths: string[];
  jsonText: string;
  lastModified: number;
}

export async function syncProjectToFolder(
  dirHandle: DirHandleLike,
  project: SlothSpecsProject,
  options?: SyncFolderOptions,
): Promise<SyncFolderResult> {
  const dryRun = options?.dryRun === true;
  const docsDir = normalizeDocsDir(options?.docsDir ?? project.docsDir);
  const canonicalSpecPath = specPathForDocsDir(docsDir);
  const wikiFiles = generateWikiFiles(project, { ...options, docsDir });
  const expectedPaths = new Set(wikiFiles.map((f) => f.path));

  let writtenCount = 0;
  let skippedCount = 0;
  let removedCount = 0;
  const writtenPaths: string[] = [];
  const removedPaths: string[] = [];
  const protectedPaths: string[] = [];
  const splitEntries: Array<{ path: string; text: string }> = [];
  let maxLastModified = 0;

  for (const file of wikiFiles) {
    if (file.path === 'AGENTS.md') {
      const existing = await readTextFile(dirHandle, 'AGENTS.md');
      const merged = mergeManagedAgentsMd(existing?.text, file.content);
      if (dryRun) {
        if (!existing || existing.text !== merged) {
          writtenCount += 1;
          writtenPaths.push(file.path);
        } else {
          skippedCount += 1;
        }
        continue;
      }
      const res = await writeTextFileIfChanged(dirHandle, 'AGENTS.md', merged);
      if (res.wrote) {
        writtenCount += 1;
        writtenPaths.push(file.path);
      } else {
        skippedCount += 1;
      }
      continue;
    }

    if (file.kind === 'binary' && file.dataUrl) {
      const bytes = dataUrlToBytes(file.dataUrl);
      if (dryRun) {
        const existing = await readBinaryFile(dirHandle, file.path);
        if (!existing || !bytesEqual(existing, bytes)) {
          writtenCount += 1;
          writtenPaths.push(file.path);
        } else {
          skippedCount += 1;
        }
        continue;
      }
      const res = await writeBinaryFileIfChanged(dirHandle, file.path, bytes);
      if (res.wrote) {
        writtenCount += 1;
        writtenPaths.push(file.path);
      } else {
        skippedCount += 1;
      }
      continue;
    }

    const existing = await readTextFile(dirHandle, file.path);
    const isManagedTextDoc =
      (file.kind === 'markdown' || file.kind === 'svg') &&
      !file.path.includes('/assets/');
    if (
      existing &&
      isManagedTextDoc &&
      !isSafeToOverwriteGenerated(existing.text, file.kind as 'markdown' | 'svg', project.name, file.path)
    ) {
      protectedPaths.push(file.path);
      skippedCount += 1;
      continue;
    }

    const isSplitPart =
      file.kind === 'json' &&
      (file.path === canonicalSpecPath || isSplitJsonFilePath(file.path, docsDir));

    if (dryRun) {
      if (!existing || existing.text !== file.content) {
        writtenCount += 1;
        writtenPaths.push(file.path);
      } else {
        skippedCount += 1;
      }
      if (isSplitPart) {
        splitEntries.push({ path: file.path, text: file.content });
        const ts = existing?.lastModified ?? Date.now();
        if (ts > maxLastModified) maxLastModified = ts;
      }
      continue;
    }

    const res = await writeTextFileIfChanged(dirHandle, file.path, file.content);
    if (res.wrote) {
      writtenCount += 1;
      writtenPaths.push(file.path);
    } else {
      skippedCount += 1;
    }

    if (isSplitPart) {
      splitEntries.push({ path: file.path, text: file.content });
      if (res.lastModified > maxLastModified) maxLastModified = res.lastModified;
    }
  }

  const jsonText = splitEntries.length > 0 ? buildSplitBundleFingerprint(splitEntries) : '';
  const lastModified = maxLastModified > 0 ? maxLastModified : Date.now();

  // Clean up stale renamed generated files inside managed output subdirectories
  // (NEVER deletes unmarked user-authored files)
  for (const sub of MANAGED_SUBDIRS) {
    const dirPath = `${docsDir}/${sub}`;
    const dir = await resolveDir(dirHandle, dirPath.split('/'), false);
    if (!dir || typeof dir.entries !== 'function') continue;
    const toRemove: string[] = [];
    for await (const [name, entry] of dir.entries()) {
      if (entry.kind !== 'file') continue;
      if (!name.endsWith('.md') && !name.endsWith('.svg')) continue;
      const fullPath = `${dirPath}/${name}`;
      if (expectedPaths.has(fullPath)) continue;
      const existing = await readTextFile(dirHandle, fullPath);
      if (
        existing &&
        isSafeToOverwriteGenerated(
          existing.text,
          name.endsWith('.svg') ? 'svg' : 'markdown',
          project.name,
          fullPath,
        )
      ) {
        toRemove.push(name);
      }
    }
    for (const staleName of toRemove) {
      if (!dryRun) {
        await dir.removeEntry(staleName);
      }
      removedCount += 1;
      removedPaths.push(`${dirPath}/${staleName}`);
    }
  }

  // Clean up stale split JSON files (FEAT-*.json, CMP-*.json, SHL-*.json)
  for (const { subdir, prefix } of SPLIT_JSON_SUBDIRS) {
    const dirPath = `${docsDir}/${subdir}`;
    const dir = await resolveDir(dirHandle, dirPath.split('/'), false);
    if (!dir || typeof dir.entries !== 'function') continue;
    const toRemove: string[] = [];
    for await (const [name, entry] of dir.entries()) {
      if (entry.kind !== 'file') continue;
      if (!name.startsWith(prefix) || !name.endsWith('.json')) continue;
      const fullPath = `${dirPath}/${name}`;
      if (expectedPaths.has(fullPath)) continue;
      toRemove.push(name);
    }
    for (const staleName of toRemove) {
      if (!dryRun) {
        await dir.removeEntry(staleName);
      }
      removedCount += 1;
      removedPaths.push(`${dirPath}/${staleName}`);
    }
  }

  return {
    writtenCount,
    skippedCount,
    removedCount,
    writtenPaths,
    removedPaths,
    protectedPaths,
    jsonText,
    lastModified,
  };
}

export function serializeWorkQueueJson(
  projectSlug: string,
  record: { counter: number; items: WorkItem[] },
  options?: { baseUrl?: string; updatedAt?: string },
): string {
  const baseUrl = normalizeSpecAppUrl(options?.baseUrl);
  const payload = {
    $schema: `${baseUrl}/schema/work-queue-v1.json`,
    schemaVersion: 1,
    projectSlug,
    updatedAt: options?.updatedAt ?? new Date().toISOString(),
    counter: record.counter,
    items: record.items,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export async function ensureGitignoreIgnoresLocalDir(dirHandle: DirHandleLike): Promise<boolean> {
  const existing = await readTextFile(dirHandle, '.gitignore');
  const currentText = existing?.text ?? '';
  const hasRule = currentText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .some(
      (line) =>
        !line.startsWith('#') &&
        (line === LOCAL_WORK_QUEUE_DIR ||
          line === `${LOCAL_WORK_QUEUE_DIR}/` ||
          line === `/${LOCAL_WORK_QUEUE_DIR}` ||
          line === `/${LOCAL_WORK_QUEUE_DIR}/`),
    );
  if (hasRule) return false;
  const separator = !currentText
    ? ''
    : currentText.endsWith('\n')
      ? '\n'
      : '\n\n';
  const nextText = `${currentText}${separator}# Sloth Specs local-only work queue\n${LOCAL_WORK_QUEUE_DIR}/\n`;
  const res = await writeTextFileIfChanged(dirHandle, '.gitignore', nextText);
  return res.wrote;
}

export type ReadWorkQueueResult =
  | { ok: true; exists: false }
  | {
      ok: true;
      exists: true;
      counter: number;
      items: WorkItem[];
      rawText: string;
      lastModified: number;
    }
  | { ok: false; error: string };

export async function readWorkQueueFromFolder(dirHandle: DirHandleLike): Promise<ReadWorkQueueResult> {
  try {
    const found = await readTextFile(dirHandle, LOCAL_WORK_QUEUE_PATH);
    if (!found) return { ok: true, exists: false };
    const parsed = JSON.parse(found.text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: `${LOCAL_WORK_QUEUE_PATH}: Expected a JSON object.` };
    }
    if (!Array.isArray((parsed as Record<string, unknown>).items)) {
      return { ok: false, error: `${LOCAL_WORK_QUEUE_PATH}: Missing required "items" array.` };
    }
    const normalized = normalizeWorkQueueRecord('', parsed);
    return {
      ok: true,
      exists: true,
      counter: normalized.counter,
      items: normalized.items,
      rawText: found.text,
      lastModified: found.lastModified,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : `Failed to read ${LOCAL_WORK_QUEUE_PATH}.`,
    };
  }
}

export interface SyncWorkQueueResult {
  wrote: boolean;
  updatedGitignore: boolean;
  jsonText: string;
  lastModified: number;
}

export async function syncWorkQueueToFolder(
  dirHandle: DirHandleLike,
  projectSlug: string,
  record: { counter: number; items: WorkItem[] },
  options?: { baseUrl?: string; onlyIfExistsOrNonEmpty?: boolean },
): Promise<SyncWorkQueueResult> {
  const onlyIfExistsOrNonEmpty = options?.onlyIfExistsOrNonEmpty !== false;
  const existing = await readTextFile(dirHandle, LOCAL_WORK_QUEUE_PATH);
  if (onlyIfExistsOrNonEmpty && !existing && record.items.length === 0) {
    return { wrote: false, updatedGitignore: false, jsonText: '', lastModified: 0 };
  }
  const updatedGitignore = await ensureGitignoreIgnoresLocalDir(dirHandle);
  // Preserve existing timestamp when content (minus updatedAt) is identical
  const nextJson = serializeWorkQueueJson(projectSlug, record, { baseUrl: options?.baseUrl });
  if (existing) {
    try {
      const prevParsed = JSON.parse(existing.text) as Record<string, unknown>;
      const prevCore = JSON.stringify({ counter: prevParsed.counter, items: prevParsed.items });
      const nextCore = JSON.stringify({ counter: record.counter, items: record.items });
      if (prevCore === nextCore) {
        return {
          wrote: false,
          updatedGitignore,
          jsonText: existing.text,
          lastModified: existing.lastModified,
        };
      }
    } catch {
      // Fall through and rewrite invalid file
    }
  }
  const res = await writeTextFileIfChanged(dirHandle, LOCAL_WORK_QUEUE_PATH, nextJson);
  return {
    wrote: res.wrote,
    updatedGitignore,
    jsonText: nextJson,
    lastModified: res.lastModified,
  };
}

export interface EjectFolderResult {
  strategy: EjectStrategy;
  removedJson: boolean;
  removedWorkQueue: boolean;
  updatedAgentsMd: boolean;
  removedAgentsMd: boolean;
  removedGeneratedCount: number;
  writtenDocs: number;
  protectedPaths: string[];
}

async function isDirEmpty(dir: DirHandleLike): Promise<boolean> {
  if (typeof dir.entries !== 'function') return false;
  for await (const _entry of dir.entries()) {
    void _entry;
    return false;
  }
  return true;
}

async function removeDirIfEmpty(root: DirHandleLike, relDir: string): Promise<boolean> {
  const parts = relDir.split('/').filter(Boolean);
  if (parts.length === 0) return false;
  const leaf = parts.pop()!;
  const parent = await resolveDir(root, parts, false);
  if (!parent) return false;
  let target: DirHandleLike;
  try {
    target = await parent.getDirectoryHandle(leaf, { create: false });
  } catch (err) {
    if (isNotFoundError(err)) return false;
    throw err;
  }
  if (!(await isDirEmpty(target))) return false;
  try {
    await parent.removeEntry(leaf);
    return true;
  } catch {
    return false;
  }
}

export async function ejectSlothSpecsFromFolder(
  dirHandle: DirHandleLike,
  project: SlothSpecsProject,
  strategy: EjectStrategy = 'remove',
): Promise<EjectFolderResult> {
  const docsDir = normalizeDocsDir(project.docsDir);
  const canonicalSpecPath = specPathForDocsDir(docsDir);
  const protectedPaths: string[] = [];
  let writtenDocs = 0;
  let updatedAgentsMd = false;
  let removedAgentsMd = false;
  let removedGeneratedCount = 0;

  if (strategy === 'detach') {
    const standaloneFiles = generateWikiFiles(project, {
      standalone: true,
      includeCanonicalJson: false,
      docsDir,
    });
    for (const file of standaloneFiles) {
      if (file.path === 'AGENTS.md') {
        const existing = await readTextFile(dirHandle, 'AGENTS.md');
        const ejected = ejectAgentsMdContent(existing?.text, project, { docsDir });
        const res = await writeTextFileIfChanged(dirHandle, 'AGENTS.md', ejected);
        updatedAgentsMd = res.wrote;
        continue;
      }
      if (file.kind === 'binary' && file.dataUrl) {
        const res = await writeBinaryFileIfChanged(dirHandle, file.path, dataUrlToBytes(file.dataUrl));
        if (res.wrote) writtenDocs += 1;
        continue;
      }
      const existing = await readTextFile(dirHandle, file.path);
      const isManagedTextDoc =
        (file.kind === 'markdown' || file.kind === 'svg') &&
        !file.path.includes('/assets/');
      if (
        existing &&
        isManagedTextDoc &&
        !isSafeToOverwriteGenerated(existing.text, file.kind as 'markdown' | 'svg', project.name, file.path)
      ) {
        protectedPaths.push(file.path);
        continue;
      }
      const res = await writeTextFileIfChanged(dirHandle, file.path, file.content);
      if (res.wrote) writtenDocs += 1;
    }
  } else {
    // Full removal: strip only our fenced block from AGENTS.md & delete ONLY marker-tagged generated files
    const existingAgents = await readTextFile(dirHandle, 'AGENTS.md');
    if (existingAgents) {
      const stripped = stripManagedAgentsMd(existingAgents.text);
      if (stripped.stripped) {
        if (stripped.removedEntireFile) {
          await removeOptionalFile(dirHandle, 'AGENTS.md');
          removedAgentsMd = true;
        } else {
          await writeTextFileIfChanged(dirHandle, 'AGENTS.md', stripped.content);
          updatedAgentsMd = true;
        }
      }
    }

    const dirsToScan = [docsDir, ...MANAGED_SUBDIRS.map((sub) => `${docsDir}/${sub}`)];
    for (const relDir of dirsToScan) {
      const dir = await resolveDir(dirHandle, relDir.split('/'), false);
      if (!dir || typeof dir.entries !== 'function') continue;
      const toDelete: string[] = [];
      for await (const [name, entry] of dir.entries()) {
        if (entry.kind !== 'file') continue;
        if (!name.endsWith('.md') && !name.endsWith('.svg')) continue;
        const fullPath = `${relDir}/${name}`;
        const existing = await readTextFile(dirHandle, fullPath);
        if (existing && existing.text.includes(SLOTH_SPECS_GENERATED_MARKER)) {
          toDelete.push(name);
        }
      }
      for (const name of toDelete) {
        await dir.removeEntry(name);
        removedGeneratedCount += 1;
      }
    }
  }

  const candidateJsonPaths = Array.from(
    new Set([canonicalSpecPath, ...SPEC_SEARCH_PATHS, FALLBACK_SPEC_PATH]),
  );
  let removedJson = false;
  for (const jsonPath of candidateJsonPaths) {
    if (await removeOptionalFile(dirHandle, jsonPath)) {
      removedJson = true;
    }
  }

  // Remove split JSON files (FEAT-*.json, CMP-*.json, SHL-*.json) in both remove and detach modes
  for (const { subdir, prefix } of SPLIT_JSON_SUBDIRS) {
    const relDir = `${docsDir}/${subdir}`;
    const dir = await resolveDir(dirHandle, relDir.split('/'), false);
    if (!dir || typeof dir.entries !== 'function') continue;
    const toDelete: string[] = [];
    for await (const [name, entry] of dir.entries()) {
      if (entry.kind !== 'file') continue;
      if (!name.startsWith(prefix) || !name.endsWith('.json')) continue;
      toDelete.push(name);
    }
    for (const name of toDelete) {
      await dir.removeEntry(name);
      removedJson = true;
    }
  }

  const removedWorkQueue = await removeOptionalFile(dirHandle, LOCAL_WORK_QUEUE_PATH);
  if (removedWorkQueue) {
    await removeDirIfEmpty(dirHandle, LOCAL_WORK_QUEUE_DIR);
  }

  // Always prune empty split-only component/shell dirs
  await removeDirIfEmpty(dirHandle, `${docsDir}/components`);
  await removeDirIfEmpty(dirHandle, `${docsDir}/shells`);

  if (strategy === 'remove') {
    for (const sub of MANAGED_SUBDIRS) {
      await removeDirIfEmpty(dirHandle, `${docsDir}/${sub}`);
    }
    await removeDirIfEmpty(dirHandle, docsDir);
  }

  return {
    strategy,
    removedJson,
    removedWorkQueue,
    updatedAgentsMd,
    removedAgentsMd,
    removedGeneratedCount,
    writtenDocs,
    protectedPaths,
  };
}

export interface MemoryDirHandle extends DirHandleLike {
  dumpTextFiles: () => Record<string, string>;
  dumpBinaryFiles: () => Record<string, Uint8Array>;
  seedTextFile: (relPath: string, content: string, lastModified?: number) => void;
  seedBinaryFile: (relPath: string, bytes: Uint8Array, lastModified?: number) => void;
}

/**
 * In-memory DirHandleLike implementation for deterministic unit testing.
 */
export function createMemoryDirHandle(name = 'mock-repo'): MemoryDirHandle {
  const dirs = new Map<string, MemoryDirHandle>();
  const files = new Map<string, { bytes: Uint8Array; lastModified: number }>();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let tick = 1000;

  const makeFileHandle = (filename: string): FileHandleLike => ({
    kind: 'file',
    name: filename,
    async getFile() {
      const entry = files.get(filename);
      if (!entry) {
        const err = new Error(`Not found: ${filename}`);
        err.name = 'NotFoundError';
        throw err;
      }
      const copy = entry.bytes.slice();
      return {
        lastModified: entry.lastModified,
        size: copy.byteLength,
        async text() {
          return decoder.decode(copy);
        },
        async arrayBuffer() {
          return copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
        },
      };
    },
    async createWritable() {
      const chunks: Uint8Array[] = [];
      return {
        async write(data) {
          if (typeof data === 'string') {
            chunks.push(encoder.encode(data));
          } else if (data instanceof Uint8Array) {
            chunks.push(data.slice());
          } else if (data instanceof ArrayBuffer) {
            chunks.push(new Uint8Array(data.slice(0)));
          } else if (typeof Blob !== 'undefined' && data instanceof Blob) {
            chunks.push(new Uint8Array(await data.arrayBuffer()));
          }
        },
        async close() {
          const total = chunks.reduce((sum, c) => sum + c.length, 0);
          const merged = new Uint8Array(total);
          let offset = 0;
          for (const c of chunks) {
            merged.set(c, offset);
            offset += c.length;
          }
          tick += 1000;
          files.set(filename, { bytes: merged, lastModified: tick });
        },
      };
    },
  });

  const handle: MemoryDirHandle = {
    kind: 'directory',
    name,
    async getFileHandle(filename, opts) {
      if (!files.has(filename)) {
        if (!opts?.create) {
          const err = new Error(`Not found: ${filename}`);
          err.name = 'NotFoundError';
          throw err;
        }
        tick += 1000;
        files.set(filename, { bytes: new Uint8Array(), lastModified: tick });
      }
      return makeFileHandle(filename);
    },
    async getDirectoryHandle(dirname, opts) {
      let sub = dirs.get(dirname);
      if (!sub) {
        if (!opts?.create) {
          const err = new Error(`Not found: ${dirname}`);
          err.name = 'NotFoundError';
          throw err;
        }
        sub = createMemoryDirHandle(dirname);
        dirs.set(dirname, sub);
      }
      return sub;
    },
    async removeEntry(entryName) {
      if (!files.delete(entryName) && !dirs.delete(entryName)) {
        const err = new Error(`Not found: ${entryName}`);
        err.name = 'NotFoundError';
        throw err;
      }
    },
    async *entries() {
      for (const [k, v] of dirs.entries()) {
        yield [k, v];
      }
      for (const k of files.keys()) {
        yield [k, makeFileHandle(k)];
      }
    },
    dumpTextFiles() {
      const out: Record<string, string> = {};
      for (const [k, v] of files.entries()) {
        out[k] = decoder.decode(v.bytes);
      }
      for (const [dName, dHandle] of dirs.entries()) {
        for (const [subPath, subText] of Object.entries(dHandle.dumpTextFiles())) {
          out[`${dName}/${subPath}`] = subText;
        }
      }
      return out;
    },
    dumpBinaryFiles() {
      const out: Record<string, Uint8Array> = {};
      for (const [k, v] of files.entries()) {
        out[k] = v.bytes.slice();
      }
      for (const [dName, dHandle] of dirs.entries()) {
        for (const [subPath, subBytes] of Object.entries(dHandle.dumpBinaryFiles())) {
          out[`${dName}/${subPath}`] = subBytes;
        }
      }
      return out;
    },
    seedBinaryFile(relPath, bytes, lastModified) {
      const { dirs: pathDirs, filename } = splitPath(relPath);
      if (pathDirs.length > 0) {
        const [head, ...rest] = pathDirs;
        let sub = dirs.get(head);
        if (!sub) {
          sub = createMemoryDirHandle(head);
          dirs.set(head, sub);
        }
        const remaining = rest.length > 0 ? `${rest.join('/')}/${filename}` : filename;
        sub.seedBinaryFile(remaining, bytes, lastModified);
        return;
      }
      tick += 1000;
      files.set(filename, {
        bytes: bytes.slice(),
        lastModified: lastModified ?? tick,
      });
    },
    seedTextFile(relPath, content, lastModified) {
      const { dirs: pathDirs, filename } = splitPath(relPath);
      if (pathDirs.length > 0) {
        const [head, ...rest] = pathDirs;
        let sub = dirs.get(head);
        if (!sub) {
          sub = createMemoryDirHandle(head);
          dirs.set(head, sub);
        }
        const remaining = rest.length > 0 ? `${rest.join('/')}/${filename}` : filename;
        sub.seedTextFile(remaining, content, lastModified);
        return;
      }
      tick += 1000;
      files.set(filename, {
        bytes: encoder.encode(content),
        lastModified: lastModified ?? tick,
      });
    },
  };

  return handle;
}
