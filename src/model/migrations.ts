import {
  CROSS_CUTTING_CATEGORIES,
  CURRENT_SCHEMA_VERSION,
  MIN_SUPPORTED_SCHEMA_VERSION,
  STACK_CATEGORIES,
  type CrossCuttingCategory,
  type CrossCuttingEntry,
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
  prefix: 'STK' | 'CCC',
  ids: string[],
): Record<string, number> {
  const re = new RegExp(`^${prefix}-(\\d+)$`);
  let maxVal = counters[prefix] ?? 0;
  for (const id of ids) {
    const m = re.exec(id);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxVal) maxVal = n;
    }
  }
  return { ...counters, [prefix]: maxVal };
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
  );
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
  );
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
    counters: crossNorm.counters,
    overview: normalizedOverview,
    terminology,
    features,
    shells,
    components,
    designSystem,
  };

  const migrated = appliedSteps.length > 0 || stackNorm.changed || crossNorm.changed;

  return {
    project,
    migrated,
    fromVersion,
    toVersion: CURRENT_SCHEMA_VERSION,
    appliedSteps,
  };
}
