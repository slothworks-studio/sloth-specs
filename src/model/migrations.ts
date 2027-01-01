import {
  CROSS_CUTTING_CATEGORIES,
  CURRENT_SCHEMA_VERSION,
  MIN_SUPPORTED_SCHEMA_VERSION,
  STACK_CATEGORIES,
  type CrossCuttingCategory,
  type CrossCuttingEntry,
  type DocPageDef,
  type ScriptDef,
  type SlothSpecsProject,
  type StackCategory,
  type StackEntry,
  type TerminologyEntry,
} from './types';
import { makeTermId, nextId } from './ids';

const LEGACY_STACK_MAP: Array<
  [keyof NonNullable<SlothSpecsProject['overview']['stack']>, StackCategory]
> = [
  ['frontend', 'Frontend'],
  ['backend', 'Backend'],
  ['database', 'Database / Storage'],
  ['auth', 'Auth / Identity'],
  ['deployment', 'Infrastructure / Deploy'],
];

const LEGACY_CROSS_CUTTING_MAP: Array<
  [keyof NonNullable<SlothSpecsProject['overview']['crossCutting']>, CrossCuttingCategory]
> = [
  ['auth', 'Authentication & Authorization'],
  ['errorHandling', 'Error Handling & Retry'],
  ['testing', 'Testing Strategy'],
  ['security', 'Security & Privacy'],
];

const STACK_CATEGORY_SET = new Set<string>(STACK_CATEGORIES);
const CROSS_CUTTING_CATEGORY_SET = new Set<string>(CROSS_CUTTING_CATEGORIES);

function syncCounterMax(
  counters: Record<string, number>,
  prefix: string,
  ids: string[],
): { counters: Record<string, number>; changed: boolean } {
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  const prevVal = counters[prefix] ?? 0;
  let maxVal = prevVal;
  for (const id of ids) {
    const m = re.exec(id);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxVal) maxVal = n;
    }
  }
  if (maxVal === prevVal && prefix in counters) {
    return { counters, changed: false };
  }
  if (maxVal === prevVal && maxVal === 0 && !(prefix in counters)) {
    return { counters, changed: false };
  }
  return { counters: { ...counters, [prefix]: maxVal }, changed: maxVal !== prevVal };
}

function syncReqCounters(
  counters: Record<string, number>,
  features: Array<{ id?: string; requirements?: Array<{ id?: string }> }>,
): { counters: Record<string, number>; changed: boolean } {
  let next = counters;
  let changed = false;
  for (const feat of features) {
    const reqs = Array.isArray(feat?.requirements) ? feat.requirements : [];
    for (const req of reqs) {
      if (typeof req?.id !== 'string') continue;
      const m = /^REQ-(\d+)\.(\d+)$/.exec(req.id.trim());
      if (!m) continue;
      const key = `REQ:${m[1]}`;
      const num = Number.parseInt(m[2], 10);
      if (!Number.isFinite(num)) continue;
      const current = next[key] ?? 0;
      if (num > current) {
        if (next === counters) next = { ...counters };
        next[key] = num;
        changed = true;
      }
    }
  }
  return { counters: next, changed };
}

/**
 * Self-heals monotonic counters after manual or agent edits to docs/sloth-specs.json.
 * Only bumps counters upward when an existing entity ID exceeds the stored counter.
 */
export function syncAllCounters(
  working: Record<string, unknown>,
  initialCounters: Record<string, number>,
): { counters: Record<string, number>; changed: boolean } {
  let next = { ...initialCounters };
  let changed = false;

  const bump = (prefix: string, ids: Array<unknown>) => {
    const valid = ids.filter((v): v is string => typeof v === 'string');
    const res = syncCounterMax(next, prefix, valid);
    next = res.counters;
    if (res.changed) changed = true;
  };

  const overview = (working.overview ?? {}) as Record<string, unknown>;
  const schemas = Array.isArray(working.schemas) ? (working.schemas as Array<Record<string, unknown>>) : [];
  const resources = Array.isArray(working.resources) ? (working.resources as Array<Record<string, unknown>>) : [];
  const roles = Array.isArray(working.roles) ? (working.roles as Array<Record<string, unknown>>) : [];
  const features = Array.isArray(working.features) ? (working.features as Array<Record<string, unknown>>) : [];
  const shells = Array.isArray(working.shells) ? (working.shells as Array<Record<string, unknown>>) : [];
  const components = Array.isArray(working.components) ? (working.components as Array<Record<string, unknown>>) : [];
  const modules = Array.isArray(working.modules) ? (working.modules as Array<Record<string, unknown>>) : [];
  const pages = Array.isArray(working.pages) ? (working.pages as Array<Record<string, unknown>>) : [];
  const scripts = Array.isArray(working.scripts) ? (working.scripts as Array<Record<string, unknown>>) : [];
  const ds = (working.designSystem ?? {}) as Record<string, unknown>;

  const listIds = (arr: unknown): Array<unknown> =>
    Array.isArray(arr) ? arr.map((item) => (item && typeof item === 'object' ? (item as Record<string, unknown>).id : undefined)) : [];

  bump('SCH', listIds(schemas));
  bump('PROP', schemas.flatMap((s) => listIds(s.props)));
  bump('RES', listIds(resources));
  const fns = resources.flatMap((r) => (Array.isArray(r.functions) ? (r.functions as Array<Record<string, unknown>>) : []));
  bump('FN', fns.map((f) => f.id));
  bump('PARAM', fns.flatMap((f) => listIds(f.inputs)));
  bump('ROLE', listIds(roles));
  bump('FEAT', listIds(features));
  bump('SHL', listIds(shells));
  bump('AREA', shells.flatMap((s) => listIds(s.areas)));
  bump('NAV', shells.flatMap((s) => listIds(s.navRules)));
  bump('CMP', listIds(components));
  bump('BLK', components.flatMap((c) => listIds(c.blocks)));
  bump('MOD', listIds(modules));
  bump('ADR', listIds(overview.decisions));
  bump('STK', listIds(overview.stackItems));
  bump('CCC', listIds(overview.crossCuttingItems));
  bump('CLR', listIds(ds.colors));
  bump('TOK', listIds(ds.tokens));
  bump('RULE', listIds(ds.rules));
  bump('AST', listIds(ds.assets));
  bump('DOC', listIds(pages));
  bump('SCR', listIds(scripts));

  const reqRes = syncReqCounters(next, features as Array<{ id?: string; requirements?: Array<{ id?: string }> }>);
  next = reqRes.counters;
  if (reqRes.changed) changed = true;

  return { counters: next, changed };
}

function normalizeStackItems(
  overview: Record<string, unknown>,
  counters: Record<string, number>,
): { stackItems: StackEntry[]; counters: Record<string, number>; changed: boolean } {
  let nextCounters = { ...counters };
  let changed = false;
  let stackItems: StackEntry[] = [];

  if (Array.isArray(overview.stackItems)) {
    stackItems = overview.stackItems
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => {
        let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
        if (!id) {
          const gen = nextId(nextCounters, 'STK');
          nextCounters = gen.counters;
          id = gen.id;
          changed = true;
        }
        const rawCat = typeof item.category === 'string' ? item.category : 'Other';
        const category: StackCategory = STACK_CATEGORY_SET.has(rawCat)
          ? (rawCat as StackCategory)
          : 'Other';
        const name = typeof item.name === 'string' ? item.name : '';
        return { id, category, name };
      });
  } else {
    changed = true;
    const legacy = overview.stack as Record<string, unknown> | undefined;
    if (legacy && typeof legacy === 'object') {
      for (const [key, category] of LEGACY_STACK_MAP) {
        const val = typeof legacy[key] === 'string' ? legacy[key].trim() : '';
        if (!val) continue;
        const gen = nextId(nextCounters, 'STK');
        nextCounters = gen.counters;
        stackItems.push({ id: gen.id, category, name: val });
      }
    }
  }

  if ('stack' in overview && overview.stack !== undefined) {
    changed = true;
  }

  nextCounters = syncCounterMax(
    nextCounters,
    'STK',
    stackItems.map((s) => s.id),
  ).counters;
  return { stackItems, counters: nextCounters, changed };
}

function normalizeCrossCuttingItems(
  overview: Record<string, unknown>,
  counters: Record<string, number>,
): { crossCuttingItems: CrossCuttingEntry[]; counters: Record<string, number>; changed: boolean } {
  let nextCounters = { ...counters };
  let changed = false;
  let crossCuttingItems: CrossCuttingEntry[] = [];

  if (Array.isArray(overview.crossCuttingItems)) {
    crossCuttingItems = overview.crossCuttingItems
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => {
        let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : '';
        if (!id) {
          const gen = nextId(nextCounters, 'CCC');
          nextCounters = gen.counters;
          id = gen.id;
          changed = true;
        }
        const rawCat = typeof item.category === 'string' ? item.category : 'Other';
        const category: CrossCuttingCategory = CROSS_CUTTING_CATEGORY_SET.has(rawCat)
          ? (rawCat as CrossCuttingCategory)
          : 'Other';
        const details = typeof item.details === 'string' ? item.details : '';
        return { id, category, details };
      });
  } else {
    changed = true;
    const legacy = overview.crossCutting as Record<string, unknown> | undefined;
    if (legacy && typeof legacy === 'object') {
      for (const [key, category] of LEGACY_CROSS_CUTTING_MAP) {
        const val = typeof legacy[key] === 'string' ? legacy[key].trim() : '';
        if (!val) continue;
        const gen = nextId(nextCounters, 'CCC');
        nextCounters = gen.counters;
        crossCuttingItems.push({ id: gen.id, category, details: val });
      }
    }
  }

  if ('crossCutting' in overview && overview.crossCutting !== undefined) {
    changed = true;
  }

  nextCounters = syncCounterMax(
    nextCounters,
    'CCC',
    crossCuttingItems.map((c) => c.id),
  ).counters;
  return { crossCuttingItems, counters: nextCounters, changed };
}

type MigrationStep = {
  from: number;
  to: number;
  description: string;
  run: (raw: Record<string, unknown>) => Record<string, unknown>;
};

/**
 * Ordered step-by-step schema migrations.
 * Whenever CURRENT_SCHEMA_VERSION increments, append a new step here so every
 * historical project version upgrades cleanly in sequence.
 */
const MIGRATION_STEPS: MigrationStep[] = [
  {
    from: 1,
    to: 2,
    description: 'Migrate overview.stack and overview.crossCutting into flexible category lists',
    run: (raw) => {
      const overview = (raw.overview ?? {}) as Record<string, unknown>;
      const initialCounters = { ...((raw.counters as Record<string, number>) ?? {}) };

      const stackRes = normalizeStackItems(overview, initialCounters);
      const crossRes = normalizeCrossCuttingItems(overview, stackRes.counters);

      const nextOverview: Record<string, unknown> = {
        ...overview,
        stackItems: stackRes.stackItems,
        crossCuttingItems: crossRes.crossCuttingItems,
      };
      delete nextOverview.stack;
      delete nextOverview.crossCutting;

      return {
        ...raw,
        schemaVersion: 2,
        counters: crossRes.counters,
        overview: nextOverview,
      };
    },
  },
  {
    from: 2,
    to: 3,
    description: 'Add optional pages (DOC-XX), scripts (SCR-XX), and specAppUrl fields',
    run: (raw) => {
      const counters = { ...((raw.counters as Record<string, number>) ?? {}) };
      if (typeof counters.DOC !== 'number') counters.DOC = 0;
      if (typeof counters.SCR !== 'number') counters.SCR = 0;
      return {
        ...raw,
        schemaVersion: 3,
        counters,
        pages: Array.isArray(raw.pages) ? raw.pages : [],
        scripts: Array.isArray(raw.scripts) ? raw.scripts : [],
      };
    },
  },
];

export interface MigrationResult {
  project: SlothSpecsProject;
  migrated: boolean;
  fromVersion: number;
  toVersion: number;
  appliedSteps: string[];
}

export function isSupportedSchemaVersion(version: unknown): version is number {
  return (
    typeof version === 'number' &&
    Number.isInteger(version) &&
    version >= MIN_SUPPORTED_SCHEMA_VERSION &&
    version <= CURRENT_SCHEMA_VERSION
  );
}

/**
 * Upgrades any project from a supported historical schemaVersion up to CURRENT_SCHEMA_VERSION
 * and normalizes optional/newer fields in place (returning a new object).
 */
export function migrateProject(input: unknown): MigrationResult {
  const rawObj = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const rawVersion = rawObj.schemaVersion;
  const fromVersion = isSupportedSchemaVersion(rawVersion) ? rawVersion : MIN_SUPPORTED_SCHEMA_VERSION;

  let working: Record<string, unknown> = { ...rawObj };
  let version = fromVersion;
  const appliedSteps: string[] = [];

  while (version < CURRENT_SCHEMA_VERSION) {
    const step = MIGRATION_STEPS.find((m) => m.from === version);
    if (!step) {
      throw new Error(`Missing migration step from schemaVersion ${version} to ${CURRENT_SCHEMA_VERSION}.`);
    }
    working = step.run(working);
    appliedSteps.push(`v${step.from}->v${step.to}: ${step.description}`);
    version = step.to;
  }

  // Also ensure any legacy fields inside an already-v2 object are cleanly normalized
  const overviewRaw = (working.overview ?? {}) as Record<string, unknown>;
  const countersRaw = { ...((working.counters as Record<string, number>) ?? {}) };
  const stackNorm = normalizeStackItems(overviewRaw, countersRaw);
  const crossNorm = normalizeCrossCuttingItems(overviewRaw, stackNorm.counters);

  const normalizedOverview = {
    summary: typeof overviewRaw.summary === 'string' ? overviewRaw.summary : '',
    stackItems: stackNorm.stackItems,
    nonNegotiables: Array.isArray(overviewRaw.nonNegotiables)
      ? (overviewRaw.nonNegotiables as string[])
      : [],
    crossCuttingItems: crossNorm.crossCuttingItems,
    decisions: Array.isArray(overviewRaw.decisions)
      ? (overviewRaw.decisions as SlothSpecsProject['overview']['decisions'])
      : [],
  };

  const ds = working.designSystem as Partial<NonNullable<SlothSpecsProject['designSystem']>> | undefined;
  const designSystem = {
    colors: Array.isArray(ds?.colors) ? ds.colors : [],
    tokens: Array.isArray(ds?.tokens) ? ds.tokens : [],
    rules: Array.isArray(ds?.rules) ? ds.rules : [],
    assets: Array.isArray(ds?.assets) ? ds.assets : [],
  };

  const rawTerminology = working.terminology;
  const terminology: TerminologyEntry[] = Array.isArray(rawTerminology)
    ? rawTerminology
        .filter((e): e is TerminologyEntry => Boolean(e && typeof e === 'object'))
        .map((e) => ({
          id: typeof e.id === 'string' && e.id.trim() ? e.id : makeTermId(),
          term: typeof e.term === 'string' ? e.term : '',
          meaning: typeof e.meaning === 'string' ? e.meaning : '',
        }))
    : [];

  let nextCounters = crossNorm.counters;
  let pagesChanged = false;
  const pages: DocPageDef[] = Array.isArray(working.pages)
    ? (working.pages as Array<Record<string, unknown>>)
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
        .map((p) => {
          let id = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : '';
          if (!id) {
            const gen = nextId(nextCounters, 'DOC');
            nextCounters = gen.counters;
            id = gen.id;
            pagesChanged = true;
          }
          return {
            id,
            title: typeof p.title === 'string' ? p.title : '',
            summary: typeof p.summary === 'string' ? p.summary : '',
            content: typeof p.content === 'string' ? p.content : '',
          };
        })
    : [];

  let scriptsChanged = false;
  const scripts: ScriptDef[] = Array.isArray(working.scripts)
    ? (working.scripts as Array<Record<string, unknown>>)
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s) => {
          let id = typeof s.id === 'string' && s.id.trim() ? s.id.trim() : '';
          if (!id) {
            const gen = nextId(nextCounters, 'SCR');
            nextCounters = gen.counters;
            id = gen.id;
            scriptsChanged = true;
          }
          return {
            id,
            name: typeof s.name === 'string' ? s.name : '',
            usage: typeof s.usage === 'string' ? s.usage : '',
            command: typeof s.command === 'string' ? s.command : '',
            parameters: typeof s.parameters === 'string' ? s.parameters : '',
            notes: typeof s.notes === 'string' ? s.notes : '',
          };
        })
    : [];

  const specAppUrlRaw = typeof working.specAppUrl === 'string' ? working.specAppUrl.trim() : '';
  const specAppUrl = specAppUrlRaw || undefined;

  const counterSync = syncAllCounters(
    {
      ...working,
      overview: normalizedOverview,
      designSystem,
      pages,
      scripts,
    },
    nextCounters,
  );
  nextCounters = counterSync.counters;

  const features = Array.isArray(working.features)
    ? (working.features as SlothSpecsProject['features']).map((f) => ({
        ...f,
        requirements: (Array.isArray(f.requirements) ? f.requirements : []).map((r) => ({
          ...r,
          tags: Array.isArray(r.tags) ? r.tags : [],
        })),
      }))
    : [];

  const shells = Array.isArray(working.shells)
    ? (working.shells as SlothSpecsProject['shells']).map((s) => ({
        ...s,
        assetIds: Array.isArray(s.assetIds) ? s.assetIds : [],
      }))
    : [];

  const components = Array.isArray(working.components)
    ? (working.components as SlothSpecsProject['components']).map((c) => ({
        ...c,
        assetIds: Array.isArray(c.assetIds) ? c.assetIds : [],
      }))
    : [];

  const project: SlothSpecsProject = {
    ...(working as unknown as SlothSpecsProject),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    ...(specAppUrl ? { specAppUrl } : {}),
    counters: nextCounters,
    overview: normalizedOverview,
    terminology,
    pages,
    scripts,
    features,
    shells,
    components,
    designSystem,
  };
  if (!specAppUrl) {
    delete project.specAppUrl;
  }

  const migrated =
    appliedSteps.length > 0 ||
    stackNorm.changed ||
    crossNorm.changed ||
    pagesChanged ||
    scriptsChanged ||
    counterSync.changed;

  return {
    project,
    migrated,
    fromVersion,
    toVersion: CURRENT_SCHEMA_VERSION,
    appliedSteps,
  };
}
