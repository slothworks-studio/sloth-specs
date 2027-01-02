import fs from 'node:fs';
import path from 'node:path';
import { assetExportFilename } from '../engine/designSystem';
import { buildTraceabilityIndex } from '../engine/traceability';
import { assetPathForDocsDir } from '../model/ids';
import { buildSlothSpecsJsonSchema, buildWorkQueueJsonSchema } from '../model/jsonSchema';
import { syncAllCounters } from '../model/migrations';
import type { AuditIssue } from '../engine/traceabilityTypes';
import {
  CANONICAL_SPEC_PATH,
  LOCAL_WORK_QUEUE_PATH,
  readProjectFromFolder,
  readWorkQueueFromFolder,
  SPEC_SEARCH_PATHS,
  syncProjectToFolder,
} from '../store/folderSync';
import { createNodeDirHandle } from './nodeDirHandle';

export interface CounterDrift {
  key: string;
  stored: number;
  expectedMin: number;
}

export interface ValidateCommandResult {
  ok: boolean;
  exitCode: 0 | 1;
  specPath: string;
  schemaVersion?: number;
  isSplitLayout?: boolean;
  error?: string;
  counterDrifts: CounterDrift[];
  counterDriftSeverity?: 'error' | 'warning';
  missingAssets: string[];
  auditErrors: AuditIssue[];
  auditWarnings: AuditIssue[];
  workQueue?: {
    present: boolean;
    valid: boolean;
    itemCount?: number;
    error?: string;
  };
}

export interface SyncCommandResult {
  ok: boolean;
  exitCode: 0 | 1;
  rootDir: string;
  specPath: string;
  dryRun: boolean;
  error?: string;
  writtenCount: number;
  skippedCount: number;
  removedCount: number;
  writtenPaths: string[];
  removedPaths: string[];
  protectedPaths: string[];
  auditErrors: AuditIssue[];
  auditWarnings: AuditIssue[];
}

function locateSpecFile(targetPath: string): { rootDir: string; specFile: string } | null {
  const abs = path.resolve(targetPath);
  if (!fs.existsSync(abs)) return null;
  const stat = fs.statSync(abs);
  if (stat.isFile()) {
    const dir = path.dirname(abs);
    let rootDir = dir;
    if (path.basename(dir) === 'sloth-specs' && path.basename(path.dirname(dir)) === 'docs') {
      rootDir = path.dirname(path.dirname(dir));
    } else if (path.basename(dir) === 'docs') {
      rootDir = path.dirname(dir);
    }
    return { rootDir, specFile: abs };
  }
  const candidates: string[] = [...SPEC_SEARCH_PATHS];
  const agentsPath = path.join(abs, 'AGENTS.md');
  if (fs.existsSync(agentsPath)) {
    const agentsText = fs.readFileSync(agentsPath, 'utf8');
    const m = /`([^`\n]+\/sloth-specs\.json)`/.exec(agentsText);
    if (m) {
      const cleaned = m[1].replace(/\\/g, '/').trim().replace(/^\/+/, '');
      if (cleaned && !cleaned.includes('..') && !candidates.includes(cleaned)) {
        candidates.unshift(cleaned);
      }
    }
  }
  for (const rel of candidates) {
    const full = path.join(abs, rel);
    if (fs.existsSync(full)) {
      return { rootDir: abs, specFile: full };
    }
  }
  return null;
}

function computeCounterDrifts(
  projectObj: Record<string, unknown>,
  rawCounters: Record<string, number>,
): CounterDrift[] {
  const storedCounters = { ...rawCounters };
  const synced = syncAllCounters(projectObj, storedCounters);
  if (!synced.changed) return [];
  const drifts: CounterDrift[] = [];
  for (const [key, expectedMin] of Object.entries(synced.counters)) {
    const stored = typeof storedCounters[key] === 'number' ? storedCounters[key] : 0;
    if (expectedMin > stored) {
      drifts.push({ key, stored, expectedMin });
    }
  }
  return drifts.sort((a, b) => a.key.localeCompare(b.key));
}

export async function runValidateCommand(
  targetPath: string,
  opts: { strict?: boolean } = {},
): Promise<ValidateCommandResult> {
  const located = locateSpecFile(targetPath);
  if (!located) {
    return {
      ok: false,
      exitCode: 1,
      specPath: path.resolve(targetPath),
      error: `Could not find ${CANONICAL_SPEC_PATH} or sloth-specs.json at "${targetPath}".`,
      counterDrifts: [],
      missingAssets: [],
      auditErrors: [],
      auditWarnings: [],
    };
  }

  const dirHandle = createNodeDirHandle(located.rootDir);
  const readRes = await readProjectFromFolder(dirHandle);
  if (!readRes.ok) {
    return {
      ok: false,
      exitCode: 1,
      specPath: located.specFile,
      error: readRes.error,
      counterDrifts: [],
      missingAssets: [],
      auditErrors: [],
      auditWarnings: [],
    };
  }
  if (!readRes.exists) {
    return {
      ok: false,
      exitCode: 1,
      specPath: located.specFile,
      error: `Could not load ${located.specFile}.`,
      counterDrifts: [],
      missingAssets: [],
      auditErrors: [],
      auditWarnings: [],
    };
  }

  const counterDrifts = computeCounterDrifts(
    readRes.project as unknown as Record<string, unknown>,
    readRes.rawCounters,
  );
  // In split layout, lagging counters are a warning (auto-repaired by sync/reload) so parallel agents do not conflict
  const counterDriftSeverity: 'error' | 'warning' = readRes.isSplitLayout ? 'warning' : 'error';

  const missingAssets: string[] = [];
  for (const asset of readRes.project.designSystem?.assets ?? []) {
    if (asset.dataUrl) continue;
    const relPath =
      asset.assetPath?.trim() ||
      assetPathForDocsDir(assetExportFilename(asset), readRes.project.docsDir);
    const fullAssetPath = path.join(located.rootDir, relPath);
    if (!fs.existsSync(fullAssetPath)) {
      missingAssets.push(`${asset.id} (${relPath})`);
    }
  }

  const index = buildTraceabilityIndex(readRes.project);
  const auditErrors = index.audit.filter((i) => i.severity === 'error');
  const auditWarnings = index.audit.filter((i) => i.severity === 'warning');

  const wqRead = await readWorkQueueFromFolder(dirHandle);
  const workQueue = !wqRead.ok
    ? { present: true, valid: false, error: wqRead.error }
    : wqRead.exists
      ? { present: true, valid: true, itemCount: wqRead.items.length }
      : { present: false, valid: true };

  const counterDriftFails =
    counterDrifts.length > 0 && (counterDriftSeverity === 'error' || opts.strict === true);

  const hasFailures =
    auditErrors.length > 0 ||
    missingAssets.length > 0 ||
    counterDriftFails ||
    !workQueue.valid ||
    (opts.strict === true && auditWarnings.length > 0);

  return {
    ok: !hasFailures,
    exitCode: hasFailures ? 1 : 0,
    specPath: path.join(located.rootDir, readRes.path),
    schemaVersion: readRes.fromVersion,
    isSplitLayout: readRes.isSplitLayout,
    counterDrifts,
    counterDriftSeverity,
    missingAssets,
    auditErrors,
    auditWarnings,
    workQueue,
  };
}

export async function runSyncCommand(
  targetDir: string,
  opts: { strict?: boolean; dryRun?: boolean } = {},
): Promise<SyncCommandResult> {
  const rootDir = path.resolve(targetDir);
  const dryRun = opts.dryRun === true;
  const dirHandle = createNodeDirHandle(rootDir);
  const readRes = await readProjectFromFolder(dirHandle);

  if (!readRes.ok) {
    return {
      ok: false,
      exitCode: 1,
      rootDir,
      specPath: path.join(rootDir, CANONICAL_SPEC_PATH),
      dryRun,
      error: readRes.error,
      writtenCount: 0,
      skippedCount: 0,
      removedCount: 0,
      writtenPaths: [],
      removedPaths: [],
      protectedPaths: [],
      auditErrors: [],
      auditWarnings: [],
    };
  }
  if (!readRes.exists) {
    return {
      ok: false,
      exitCode: 1,
      rootDir,
      specPath: path.join(rootDir, CANONICAL_SPEC_PATH),
      dryRun,
      error: `Could not find docs/sloth-specs/sloth-specs.json, docs/sloth-specs.json, or sloth-specs.json in "${rootDir}".`,
      writtenCount: 0,
      skippedCount: 0,
      removedCount: 0,
      writtenPaths: [],
      removedPaths: [],
      protectedPaths: [],
      auditErrors: [],
      auditWarnings: [],
    };
  }

  const index = buildTraceabilityIndex(readRes.project);
  const auditErrors = index.audit.filter((i) => i.severity === 'error');
  const auditWarnings = index.audit.filter((i) => i.severity === 'warning');

  const syncRes = await syncProjectToFolder(dirHandle, readRes.project, { dryRun });
  const hasFailures =
    auditErrors.length > 0 ||
    (opts.strict === true && (auditWarnings.length > 0 || syncRes.protectedPaths.length > 0));

  return {
    ok: !hasFailures,
    exitCode: hasFailures ? 1 : 0,
    rootDir,
    specPath: path.join(rootDir, readRes.path),
    dryRun,
    writtenCount: syncRes.writtenCount,
    skippedCount: syncRes.skippedCount,
    removedCount: syncRes.removedCount,
    writtenPaths: syncRes.writtenPaths,
    removedPaths: syncRes.removedPaths,
    protectedPaths: syncRes.protectedPaths,
    auditErrors,
    auditWarnings,
  };
}

export function runSchemaCommand(opts: { workQueue?: boolean; outPath?: string } = {}): string {
  const schemaObj = opts.workQueue ? buildWorkQueueJsonSchema() : buildSlothSpecsJsonSchema();
  const json = `${JSON.stringify(schemaObj, null, 2)}\n`;
  if (opts.outPath) {
    const abs = path.resolve(opts.outPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, json, 'utf8');
  }
  return json;
}

export function formatValidateReport(res: ValidateCommandResult): string {
  const lines: string[] = [];
  if (res.error) {
    lines.push(`ERROR: ${res.error}`);
    return lines.join('\n');
  }
  lines.push(
    `Spec: ${res.specPath} (schema v${res.schemaVersion ?? '?'}${res.isSplitLayout ? ', split layout' : ', single-file layout'})`,
  );
  const driftLabel = res.counterDriftSeverity === 'warning' ? 'COUNTER WARNING (split layout)' : 'COUNTER DRIFT';
  for (const drift of res.counterDrifts) {
    lines.push(`${driftLabel}: counters["${drift.key}"] is ${drift.stored}, expected >= ${drift.expectedMin}`);
  }
  for (const asset of res.missingAssets) {
    lines.push(`MISSING ASSET: ${asset}`);
  }
  for (const issue of res.auditErrors) {
    lines.push(`AUDIT ERROR [${issue.rule}] ${issue.entityId}: ${issue.message}`);
  }
  for (const issue of res.auditWarnings) {
    lines.push(`AUDIT WARNING [${issue.rule}] ${issue.entityId}: ${issue.message}`);
  }
  if (res.workQueue?.present) {
    if (res.workQueue.valid) {
      lines.push(`Work Queue: ${LOCAL_WORK_QUEUE_PATH} OK (${res.workQueue.itemCount ?? 0} items)`);
    } else {
      lines.push(`WORK QUEUE ERROR: ${res.workQueue.error}`);
    }
  }
  const warningSuffix =
    res.counterDriftSeverity === 'warning' && res.counterDrifts.length > 0
      ? `, ${res.counterDrifts.length} counter warning(s)`
      : '';
  lines.push(
    res.ok
      ? `OK: 0 errors, ${res.auditWarnings.length} warning(s)${warningSuffix}.`
      : `FAILED: ${res.auditErrors.length} audit error(s), ${res.counterDrifts.length} counter drift(s), ${res.missingAssets.length} missing asset(s), ${res.auditWarnings.length} warning(s).`,
  );
  return lines.join('\n');
}

export function formatSyncReport(res: SyncCommandResult): string {
  const lines: string[] = [];
  if (res.error) {
    lines.push(`ERROR: ${res.error}`);
    return lines.join('\n');
  }
  const modeLabel = res.dryRun ? '[dry-run] ' : '';
  lines.push(
    `${modeLabel}Synced ${res.specPath}: ${res.writtenCount} written, ${res.skippedCount} unchanged, ${res.removedCount} pruned.`,
  );
  for (const p of res.writtenPaths) {
    lines.push(`  write: ${p}`);
  }
  for (const p of res.removedPaths) {
    lines.push(`  prune: ${p}`);
  }
  for (const p of res.protectedPaths) {
    lines.push(`PROTECTED (not overwritten): ${p}`);
  }
  for (const issue of res.auditErrors) {
    lines.push(`AUDIT ERROR [${issue.rule}] ${issue.entityId}: ${issue.message}`);
  }
  for (const issue of res.auditWarnings) {
    lines.push(`AUDIT WARNING [${issue.rule}] ${issue.entityId}: ${issue.message}`);
  }
  lines.push(
    res.ok
      ? `OK: ${res.auditErrors.length} error(s), ${res.auditWarnings.length} warning(s).`
      : `FAILED: ${res.auditErrors.length} error(s), ${res.auditWarnings.length} warning(s).`,
  );
  return lines.join('\n');
}
