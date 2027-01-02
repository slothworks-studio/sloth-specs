import {
  ASSET_KINDS,
  CROSS_CUTTING_CATEGORIES,
  CURRENT_SCHEMA_VERSION,
  FEATURE_KINDS,
  MIN_SUPPORTED_SCHEMA_VERSION,
  SPEC_STATUSES,
  STACK_CATEGORIES,
  type AssetKind,
  type CrossCuttingCategory,
  type CrossCuttingEntry,
  type DocPageDef,
  type FeatureKind,
  type ScriptDef,
  type SlothSpecsProject,
  type SpecStatus,
  type StackCategory,
  type StackEntry,
  type TerminologyEntry,
} from './types';
import { makeProjectId, makeTermId, nextId, normalizeDocsDir, slugify } from './ids';

const ENTITY_ID_CORE =
  '(?:(?:SCH|RES|ROLE|FEAT|SHL|CMP|MOD|ADR|CLR|TOK|RULE|AST|DOC|SCR)-\\d+(?:\\.[A-Za-z0-9_]+)?|REQ-\\d+\\.\\d+)';
const ENTITY_ID_TOKEN_RE = new RegExp(ENTITY_ID_CORE, 'g');
const ENTITY_ID_LIST_CORE = `${ENTITY_ID_CORE}(?:\\s*(?:,|/|&|\\band\\b)\\s*@?${ENTITY_ID_CORE})*`;
const REPLACED_BY_CLAUSE_RE = new RegExp(
  `\\b(?:replaced|superseded)\\s+by\\s+@?(${ENTITY_ID_LIST_CORE})`,
  'gi',
);
const SUPERSEDED_SEE_CLAUSE_RE = new RegExp(
  `\\bsuperseded(?:\\s+by\\s+[^\\]\\n.;,]+)?\\s*,\\s*see\\s+@?(${ENTITY_ID_LIST_CORE})`,
  'gi',
);

/**
 * Extracts entity IDs mentioned after "Replaced by <ID>...", "Superseded by <ID>...",
 * or "Superseded[..., see @<ID>...]" in text or descriptions.
 */
export function extractReplacedByIds(text: string): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const source of [REPLACED_BY_CLAUSE_RE.source, SUPERSEDED_SEE_CLAUSE_RE.source]) {
    const clauseRe = new RegExp(source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = clauseRe.exec(text)) !== null) {
      const idRe = new RegExp(ENTITY_ID_TOKEN_RE.source, 'g');
      let idMatch: RegExpExecArray | null;
      while ((idMatch = idRe.exec(match[1])) !== null) {
        const id = idMatch[0];
        if (!seen.has(id)) {
          seen.add(id);
          out.push(id);
        }
      }
    }
  }
  return out;
}

const VALID_SPEC_STATUSES = new Set<string>(SPEC_STATUSES);
const VALID_FEATURE_KINDS = new Set<string>(FEATURE_KINDS);
const VALID_ASSET_KINDS = new Set<string>(ASSET_KINDS);

function isHtmlLikeAsset(mimeType: string, filename: string): boolean {
  const mime = mimeType.toLowerCase();
  const name = filename.toLowerCase();
  return mime.includes('html') || name.endsWith('.html') || name.endsWith('.htm');
}

function normalizeSupersededItem(
  item: Record<string, unknown>,
  textToScan: string,
): {
  status: SpecStatus;
  replacedBy?: string[];
  cleanedTags?: string[];
  changed: boolean;
} {
  let changed = false;
  const rawTags = Array.isArray(item.tags)
    ? item.tags.filter((t): t is string => typeof t === 'string')
    : undefined;
  let hasSupersededTag = false;
  let cleanedTags = rawTags;
  if (rawTags) {
    const filtered = rawTags.filter((t) => {
      if (t.trim().toLowerCase() === 'superseded') {
        hasSupersededTag = true;
        return false;
      }
      return true;
    });
    if (hasSupersededTag) {
      cleanedTags = filtered;
      changed = true;
    }
  }

  let status: SpecStatus = 'open';
  if (item.status !== undefined) {
    if (typeof item.status === 'string' && VALID_SPEC_STATUSES.has(item.status)) {
      status = item.status as SpecStatus;
    } else {
      changed = true;
    }
  }

  const existingReplacedBy = Array.isArray(item.replacedBy)
    ? Array.from(
        new Set(
          item.replacedBy
            .filter((v): v is string => typeof v === 'string')
            .map((v) => v.trim())
            .filter(Boolean),
        ),
      )
    : [];
  if (item.replacedBy !== undefined && !Array.isArray(item.replacedBy)) {
    changed = true;
  }

  const extracted = extractReplacedByIds(textToScan);
  const mergedSet = new Set<string>(existingReplacedBy);
  let addedReplacement = false;
  for (const id of extracted) {
    if (!mergedSet.has(id)) {
      mergedSet.add(id);
      addedReplacement = true;
    }
  }
  const merged = Array.from(mergedSet);
  if (addedReplacement) {
    changed = true;
  }

  if (hasSupersededTag && status !== 'superseded') {
    status = 'superseded';
    changed = true;
  } else if (addedReplacement && (item.status === undefined || status === 'open')) {
    status = 'superseded';
    changed = true;
  }

  return {
    status,
    replacedBy: merged.length > 0 ? merged : undefined,
    cleanedTags,
    changed,
  };
}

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
  {
    from: 3,
    to: 4,
    description: 'Add requirement status (open|done|deferred) and externalized assetPath support',
    run: (raw) => ({
      ...raw,
      schemaVersion: 4,
    }),
  },
  {
    from: 4,
    to: 5,
    description: 'Add optional docsDir path for branded docs folder and overwrite protection',
    run: (raw) => ({
      ...raw,
      schemaVersion: 5,
    }),
  },
  {
    from: 5,
    to: 6,
    description:
      'Add proposed/superseded statuses + replacedBy, feature kind, component/shell status, HTML Prototype assets, and split JSON layout support',
    run: (raw) => {
      const promoteObj = (item: Record<string, unknown>, text: string): Record<string, unknown> => {
        const res = normalizeSupersededItem(item, text);
        const out: Record<string, unknown> = {
          ...item,
          status: res.status,
        };
        if (res.replacedBy && res.replacedBy.length > 0) {
          out.replacedBy = res.replacedBy;
        } else {
          delete out.replacedBy;
        }
        if (res.cleanedTags !== undefined) {
          out.tags = res.cleanedTags;
        }
        return out;
      };

      const nextFeatures = Array.isArray(raw.features)
        ? (raw.features as unknown[]).map((f) => {
            if (!f || typeof f !== 'object' || Array.isArray(f)) return f;
            const feat = f as Record<string, unknown>;
            const promotedFeat = promoteObj(feat, typeof feat.description === 'string' ? feat.description : '');
            const nextReqs = Array.isArray(feat.requirements)
              ? (feat.requirements as unknown[]).map((r) => {
                  if (!r || typeof r !== 'object' || Array.isArray(r)) return r;
                  const req = r as Record<string, unknown>;
                  return promoteObj(req, typeof req.text === 'string' ? req.text : '');
                })
              : [];
            const rawKind = typeof feat.kind === 'string' && VALID_FEATURE_KINDS.has(feat.kind)
              ? feat.kind
              : 'ui';
            return {
              ...promotedFeat,
              kind: rawKind,
              requirements: nextReqs,
            };
          })
        : raw.features;

      const nextShells = Array.isArray(raw.shells)
        ? (raw.shells as unknown[]).map((s) => {
            if (!s || typeof s !== 'object' || Array.isArray(s)) return s;
            const shl = s as Record<string, unknown>;
            return promoteObj(shl, typeof shl.description === 'string' ? shl.description : '');
          })
        : raw.shells;

      const nextComponents = Array.isArray(raw.components)
        ? (raw.components as unknown[]).map((c) => {
            if (!c || typeof c !== 'object' || Array.isArray(c)) return c;
            const cmp = c as Record<string, unknown>;
            return promoteObj(cmp, typeof cmp.description === 'string' ? cmp.description : '');
          })
        : raw.components;

      return {
        ...raw,
        schemaVersion: 6,
        features: nextFeatures,
        shells: nextShells,
        components: nextComponents,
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
    assets: Array.isArray(ds?.assets)
      ? (ds.assets as unknown[])
          .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object' && !Array.isArray(a)))
          .map((a) => {
            const rawAssetPath = typeof a.assetPath === 'string' && a.assetPath.trim() ? a.assetPath.trim() : undefined;
            const rawByteSize = typeof a.byteSize === 'number' && Number.isFinite(a.byteSize) && a.byteSize >= 0 ? a.byteSize : 0;
            const mimeType = typeof a.mimeType === 'string' ? a.mimeType : 'application/octet-stream';
            const filename = typeof a.filename === 'string' ? a.filename : '';
            const rawKind = typeof a.kind === 'string' ? a.kind : '';
            const kind: AssetKind = VALID_ASSET_KINDS.has(rawKind)
              ? (rawKind as AssetKind)
              : isHtmlLikeAsset(mimeType, filename)
                ? 'Prototype'
                : 'Other';
            const asset: NonNullable<SlothSpecsProject['designSystem']>['assets'][number] = {
              ...(a as unknown as NonNullable<SlothSpecsProject['designSystem']>['assets'][number]),
              id: typeof a.id === 'string' ? a.id : '',
              title: typeof a.title === 'string' ? a.title : '',
              kind,
              filename,
              mimeType,
              dataUrl: typeof a.dataUrl === 'string' ? a.dataUrl : '',
              byteSize: rawByteSize,
            };
            if (rawAssetPath) {
              asset.assetPath = rawAssetPath;
            } else {
              delete asset.assetPath;
            }
            return asset;
          })
      : [],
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

  const docsDirRaw = typeof working.docsDir === 'string' ? working.docsDir.trim() : '';
  const docsDir = docsDirRaw ? normalizeDocsDir(docsDirRaw) : undefined;
  let docsDirChanged = false;
  if (docsDirRaw && docsDir !== working.docsDir) {
    docsDirChanged = true;
  }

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

  const asStr = (val: unknown, fallback = ''): string => (typeof val === 'string' ? val : fallback);
  const asStrArr = (val: unknown): string[] =>
    Array.isArray(val) ? val.filter((v): v is string => typeof v === 'string') : [];
  const asObjArr = (val: unknown): Array<Record<string, unknown>> =>
    Array.isArray(val)
      ? val.filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v)))
      : [];

  let structChanged = false;
  const projectName = typeof working.name === 'string' && working.name.trim() ? working.name : 'Untitled Spec';
  const projectId = typeof working.id === 'string' && working.id.trim() ? working.id : makeProjectId();
  const projectSlug = typeof working.slug === 'string' && working.slug.trim() ? working.slug : slugify(projectName);
  const projectUpdatedAt =
    typeof working.updatedAt === 'string' && working.updatedAt.trim()
      ? working.updatedAt
      : new Date().toISOString();
  if (
    projectName !== working.name ||
    projectId !== working.id ||
    projectSlug !== working.slug ||
    projectUpdatedAt !== working.updatedAt
  ) {
    structChanged = true;
  }

  const schemas: SlothSpecsProject['schemas'] = asObjArr(working.schemas).map((s) => {
    if (!Array.isArray(s.props) || typeof s.description !== 'string') structChanged = true;
    return {
      ...(s as unknown as SlothSpecsProject['schemas'][number]),
      id: asStr(s.id),
      title: asStr(s.title),
      description: asStr(s.description),
      props: asObjArr(s.props) as unknown as SlothSpecsProject['schemas'][number]['props'],
    };
  });
  if (!Array.isArray(working.schemas)) structChanged = true;

  const resources: SlothSpecsProject['resources'] = asObjArr(working.resources).map((r) => {
    if (!Array.isArray(r.functions) || typeof r.description !== 'string') structChanged = true;
    const fns = asObjArr(r.functions).map((fn) => {
      if (!Array.isArray(fn.inputs) || typeof fn.description !== 'string') structChanged = true;
      return {
        ...(fn as unknown as SlothSpecsProject['resources'][number]['functions'][number]),
        id: asStr(fn.id),
        name: asStr(fn.name),
        description: asStr(fn.description),
        inputs: asObjArr(fn.inputs) as unknown as SlothSpecsProject['resources'][number]['functions'][number]['inputs'],
      };
    });
    return {
      ...(r as unknown as SlothSpecsProject['resources'][number]),
      id: asStr(r.id),
      title: asStr(r.title),
      description: asStr(r.description),
      functions: fns,
    };
  });
  if (!Array.isArray(working.resources)) structChanged = true;

  const roles: SlothSpecsProject['roles'] = asObjArr(working.roles).map((r) => {
    if (
      typeof r.title !== 'string' ||
      typeof r.relationship !== 'string' ||
      typeof r.goals !== 'string' ||
      typeof r.permissions !== 'string'
    ) {
      structChanged = true;
    }
    return {
      ...(r as unknown as SlothSpecsProject['roles'][number]),
      id: asStr(r.id),
      title: asStr(r.title),
      relationship: asStr(r.relationship),
      goals: asStr(r.goals),
      permissions: asStr(r.permissions),
    };
  });
  if (!Array.isArray(working.roles)) structChanged = true;

  const VALID_PRIORITIES = new Set(['must', 'should', 'nice']);
  const normalizeSortOrder = (val: unknown): number | undefined =>
    typeof val === 'number' && Number.isFinite(val) ? val : undefined;

  const features: SlothSpecsProject['features'] = asObjArr(working.features).map((f) => {
    if (
      !Array.isArray(f.roleIds) ||
      !Array.isArray(f.schemaIds) ||
      !Array.isArray(f.resourceRefs) ||
      !Array.isArray(f.requirements) ||
      !VALID_PRIORITIES.has(f.priority as string)
    ) {
      structChanged = true;
    }
    if (f.kind !== undefined && (typeof f.kind !== 'string' || !VALID_FEATURE_KINDS.has(f.kind))) {
      structChanged = true;
    }
    const featKind: FeatureKind =
      typeof f.kind === 'string' && VALID_FEATURE_KINDS.has(f.kind) ? (f.kind as FeatureKind) : 'ui';
    const featSup = normalizeSupersededItem(f, asStr(f.description));
    if (featSup.changed) structChanged = true;
    const featSortOrder = normalizeSortOrder(f.sortOrder);

    const rawReqs = asObjArr(f.requirements).map((r) => {
      if (
        typeof r.text !== 'string' ||
        !Array.isArray(r.tags) ||
        !Array.isArray(r.schemaIds) ||
        !Array.isArray(r.resourceRefs) ||
        !Array.isArray(r.roleIds) ||
        !Array.isArray(r.componentIds)
      ) {
        structChanged = true;
      }
      const reqSup = normalizeSupersededItem(r, asStr(r.text));
      if (reqSup.changed) structChanged = true;
      const outReq: SlothSpecsProject['features'][number]['requirements'][number] = {
        ...(r as unknown as SlothSpecsProject['features'][number]['requirements'][number]),
        id: asStr(r.id),
        text: asStr(r.text),
        status: reqSup.status,
        tags: reqSup.cleanedTags ?? asStrArr(r.tags),
        schemaIds: asStrArr(r.schemaIds),
        resourceRefs: asStrArr(r.resourceRefs),
        roleIds: asStrArr(r.roleIds),
        componentIds: asStrArr(r.componentIds),
      };
      if (reqSup.replacedBy && reqSup.replacedBy.length > 0) {
        outReq.replacedBy = reqSup.replacedBy;
      } else {
        delete outReq.replacedBy;
      }
      return outReq;
    });

    const outFeat: SlothSpecsProject['features'][number] = {
      ...(f as unknown as SlothSpecsProject['features'][number]),
      id: asStr(f.id),
      title: asStr(f.title),
      description: asStr(f.description),
      priority: VALID_PRIORITIES.has(f.priority as string)
        ? (f.priority as SlothSpecsProject['features'][number]['priority'])
        : 'must',
      kind: featKind,
      status: featSup.status,
      roleIds: asStrArr(f.roleIds),
      schemaIds: asStrArr(f.schemaIds),
      resourceRefs: asStrArr(f.resourceRefs),
      requirements: rawReqs,
    };
    if (featSup.replacedBy && featSup.replacedBy.length > 0) {
      outFeat.replacedBy = featSup.replacedBy;
    } else {
      delete outFeat.replacedBy;
    }
    if (featSortOrder !== undefined) {
      outFeat.sortOrder = featSortOrder;
    } else {
      delete outFeat.sortOrder;
    }
    if (featSup.cleanedTags && featSup.cleanedTags.length === 0 && 'tags' in outFeat) {
      delete (outFeat as unknown as Record<string, unknown>).tags;
    } else if (featSup.cleanedTags !== undefined && 'tags' in outFeat) {
      (outFeat as unknown as Record<string, unknown>).tags = featSup.cleanedTags;
    }
    return outFeat;
  });
  if (!Array.isArray(working.features)) structChanged = true;

  const shells: SlothSpecsProject['shells'] = asObjArr(working.shells).map((s) => {
    if (
      !Array.isArray(s.areas) ||
      !Array.isArray(s.navRules) ||
      !Array.isArray(s.roleIds) ||
      !Array.isArray(s.featureIds)
    ) {
      structChanged = true;
    }
    const shlSup = normalizeSupersededItem(s, asStr(s.description));
    if (shlSup.changed) structChanged = true;
    const shlSortOrder = normalizeSortOrder(s.sortOrder);
    const areas = asObjArr(s.areas).map((a) => {
      if (!Array.isArray(a.featureIds) || !Array.isArray(a.schemaIds)) structChanged = true;
      return {
        ...(a as unknown as SlothSpecsProject['shells'][number]['areas'][number]),
        id: asStr(a.id),
        name: asStr(a.name),
        featureIds: asStrArr(a.featureIds),
        schemaIds: asStrArr(a.schemaIds),
      };
    });
    const navRules = asObjArr(s.navRules).map((n) => {
      if (!Array.isArray(n.roleIds)) structChanged = true;
      return {
        ...(n as unknown as SlothSpecsProject['shells'][number]['navRules'][number]),
        id: asStr(n.id),
        trigger: asStr(n.trigger),
        roleIds: asStrArr(n.roleIds),
      };
    });
    const outShl: SlothSpecsProject['shells'][number] = {
      ...(s as unknown as SlothSpecsProject['shells'][number]),
      id: asStr(s.id),
      title: asStr(s.title),
      description: asStr(s.description),
      status: shlSup.status,
      areas,
      navRules,
      roleIds: asStrArr(s.roleIds),
      featureIds: asStrArr(s.featureIds),
      assetIds: asStrArr(s.assetIds),
    };
    if (shlSup.replacedBy && shlSup.replacedBy.length > 0) {
      outShl.replacedBy = shlSup.replacedBy;
    } else {
      delete outShl.replacedBy;
    }
    if (shlSortOrder !== undefined) {
      outShl.sortOrder = shlSortOrder;
    } else {
      delete outShl.sortOrder;
    }
    if (shlSup.cleanedTags && shlSup.cleanedTags.length === 0 && 'tags' in outShl) {
      delete (outShl as unknown as Record<string, unknown>).tags;
    } else if (shlSup.cleanedTags !== undefined && 'tags' in outShl) {
      (outShl as unknown as Record<string, unknown>).tags = shlSup.cleanedTags;
    }
    return outShl;
  });
  if (!Array.isArray(working.shells)) structChanged = true;

  const components: SlothSpecsProject['components'] = asObjArr(working.components).map((c) => {
    if (!Array.isArray(c.blocks) || !Array.isArray(c.featureIds) || !Array.isArray(c.schemaIds)) {
      structChanged = true;
    }
    const cmpSup = normalizeSupersededItem(c, asStr(c.description));
    if (cmpSup.changed) structChanged = true;
    const cmpSortOrder = normalizeSortOrder(c.sortOrder);
    const blocks = asObjArr(c.blocks).map((b) => {
      if (!Array.isArray(b.featureIds) || !Array.isArray(b.reqIds)) structChanged = true;
      return {
        ...(b as unknown as SlothSpecsProject['components'][number]['blocks'][number]),
        id: asStr(b.id),
        label: asStr(b.label),
        featureIds: asStrArr(b.featureIds),
        reqIds: asStrArr(b.reqIds),
      };
    });
    const outCmp: SlothSpecsProject['components'][number] = {
      ...(c as unknown as SlothSpecsProject['components'][number]),
      id: asStr(c.id),
      title: asStr(c.title),
      description: asStr(c.description),
      status: cmpSup.status,
      blocks,
      featureIds: asStrArr(c.featureIds),
      schemaIds: asStrArr(c.schemaIds),
      assetIds: asStrArr(c.assetIds),
    };
    if (cmpSup.replacedBy && cmpSup.replacedBy.length > 0) {
      outCmp.replacedBy = cmpSup.replacedBy;
    } else {
      delete outCmp.replacedBy;
    }
    if (cmpSortOrder !== undefined) {
      outCmp.sortOrder = cmpSortOrder;
    } else {
      delete outCmp.sortOrder;
    }
    if (cmpSup.cleanedTags && cmpSup.cleanedTags.length === 0 && 'tags' in outCmp) {
      delete (outCmp as unknown as Record<string, unknown>).tags;
    } else if (cmpSup.cleanedTags !== undefined && 'tags' in outCmp) {
      (outCmp as unknown as Record<string, unknown>).tags = cmpSup.cleanedTags;
    }
    return outCmp;
  });
  if (!Array.isArray(working.components)) structChanged = true;

  const modules: SlothSpecsProject['modules'] = asObjArr(working.modules).map((m) => {
    if (
      !Array.isArray(m.featureIds) ||
      !Array.isArray(m.shellIds) ||
      !Array.isArray(m.componentIds) ||
      !Array.isArray(m.resourceIds) ||
      !Array.isArray(m.schemaIds) ||
      !Array.isArray(m.roleIds) ||
      !Array.isArray(m.dependsOn)
    ) {
      structChanged = true;
    }
    return {
      ...(m as unknown as SlothSpecsProject['modules'][number]),
      id: asStr(m.id),
      title: asStr(m.title),
      platform: asStr(m.platform),
      description: asStr(m.description),
      featureIds: asStrArr(m.featureIds),
      shellIds: asStrArr(m.shellIds),
      componentIds: asStrArr(m.componentIds),
      resourceIds: asStrArr(m.resourceIds),
      schemaIds: asStrArr(m.schemaIds),
      roleIds: asStrArr(m.roleIds),
      dependsOn: asObjArr(m.dependsOn) as unknown as SlothSpecsProject['modules'][number]['dependsOn'],
    };
  });
  if (!Array.isArray(working.modules)) structChanged = true;

  const project: SlothSpecsProject = {
    ...(working as unknown as SlothSpecsProject),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: projectId,
    name: projectName,
    slug: projectSlug,
    updatedAt: projectUpdatedAt,
    ...(specAppUrl ? { specAppUrl } : {}),
    ...(docsDir ? { docsDir } : {}),
    counters: nextCounters,
    overview: normalizedOverview,
    terminology,
    pages,
    scripts,
    schemas,
    resources,
    roles,
    features,
    shells,
    components,
    modules,
    designSystem,
  };
  if (!specAppUrl) {
    delete project.specAppUrl;
  }
  if (!docsDir) {
    delete project.docsDir;
  }
  // Strip JSON Schema annotation and transient split-layout marker cleanly without flagging a migration
  delete (project as unknown as Record<string, unknown>).$schema;
  delete (project as unknown as Record<string, unknown>).layout;

  const migrated =
    appliedSteps.length > 0 ||
    stackNorm.changed ||
    crossNorm.changed ||
    pagesChanged ||
    scriptsChanged ||
    counterSync.changed ||
    docsDirChanged ||
    structChanged;

  return {
    project,
    migrated,
    fromVersion,
    toVersion: CURRENT_SCHEMA_VERSION,
    appliedSteps,
  };
}
