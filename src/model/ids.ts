import type {
  SlothSpecsProject,
  ResourceDef,
  ResourceFunction,
  StackCategory,
  StackEntry,
  TerminologyEntry,
  TypeRef,
} from './types';

export type IdPrefix =
  | 'SCH'
  | 'RES'
  | 'FN'
  | 'ROLE'
  | 'FEAT'
  | 'SHL'
  | 'AREA'
  | 'CMP'
  | 'MOD'
  | 'ADR'
  | 'BLK'
  | 'NAV'
  | 'PROP'
  | 'PARAM'
  | 'STK'
  | 'CLR'
  | 'TOK'
  | 'RULE'
  | 'AST';

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function slugify(text: string): string {
  const cleaned = text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'item';
}

export function sanitizeFnName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'unnamedFn';
  const cleaned = trimmed
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+/, '')
    .replace(/_+$/, '');
  if (!cleaned) return 'unnamedFn';
  return /^[0-9]/.test(cleaned) ? `fn_${cleaned}` : cleaned;
}

/**
 * Generates a monotonically increasing stable ID for the given prefix.
 * Mutates a shallow copy of counters and returns both the new ID and updated counters.
 */
export function nextId(
  counters: Record<string, number>,
  prefix: IdPrefix,
): { id: string; counters: Record<string, number> } {
  const nextNum = (counters[prefix] ?? 0) + 1;
  return {
    id: `${prefix}-${pad2(nextNum)}`,
    counters: {
      ...counters,
      [prefix]: nextNum,
    },
  };
}

/**
 * Generates a monotonically increasing requirement ID scoped to a feature (e.g. REQ-01.1).
 */
export function nextReqId(
  counters: Record<string, number>,
  featureId: string,
): { id: string; counters: Record<string, number> } {
  const match = /^FEAT-(\d+)$/.exec(featureId);
  const featNum = match ? match[1] : '00';
  const key = `REQ:${featNum}`;
  const nextNum = (counters[key] ?? 0) + 1;
  return {
    id: `REQ-${featNum}.${nextNum}`,
    counters: {
      ...counters,
      [key]: nextNum,
    },
  };
}

export function createDefaultTypeRef(overrides?: Partial<TypeRef>): TypeRef {
  return {
    kind: 'scalar',
    scalarType: 'string',
    isList: false,
    optional: false,
    ...overrides,
  };
}

export interface FormatTypeRefOptions {
  /** Optional map of schema ID -> title to enrich ref display */
  schemaTitles?: Record<string, string>;
}

export function formatTypeRef(typeRef: TypeRef, options?: FormatTypeRefOptions): string {
  let base: string;
  if (typeRef.kind === 'ref') {
    const refId = typeRef.refSchemaId || 'SCH-??';
    const title = options?.schemaTitles?.[refId];
    base = title ? `ref(${refId} ${title})` : `ref(${refId})`;
  } else {
    const scalar = typeRef.scalarType ?? 'string';
    if (scalar === 'enum' && typeRef.enumValues && typeRef.enumValues.length > 0) {
      base = `enum(${typeRef.enumValues.join('|')})`;
    } else {
      base = scalar;
    }
  }
  const withList = typeRef.isList ? `${base}[]` : base;
  return typeRef.optional ? `${withList}?` : withList;
}

export function formatFunctionSignature(resource: ResourceDef, fn: ResourceFunction): string {
  const args = fn.inputs.map((p) => `${p.name}: ${formatTypeRef(p.type)}`).join(', ');
  const ret = fn.returns ? ` -> ${formatTypeRef(fn.returns)}` : '';
  return `${resource.id}.${fn.name}(${args})${ret}`;
}

export function makeProjectId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `proj-${Date.now().toString(36)}-${rand}`;
}

export function makeTermId(): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return `term-${Date.now().toString(36)}-${rand}`;
}

export type ValidationResult =
  | { ok: true; project: SlothSpecsProject }
  | { ok: false; error: string };

const LEGACY_STACK_MAP: Array<[keyof NonNullable<SlothSpecsProject['overview']['stack']>, StackCategory]> = [
  ['frontend', 'Frontend'],
  ['backend', 'Backend'],
  ['database', 'Database / Storage'],
  ['auth', 'Auth / Identity'],
  ['deployment', 'Infrastructure / Deploy'],
];

/**
 * Ensures loaded/imported projects conform to the current shape, migrating legacy
 * fixed-slot `overview.stack` entries into `overview.stackItems` when absent.
 */
export function normalizeProject(project: SlothSpecsProject): SlothSpecsProject {
  let counters = { ...(project.counters ?? {}) };
  let stackItems: StackEntry[];

  if (Array.isArray(project.overview.stackItems)) {
    stackItems = project.overview.stackItems;
  } else {
    stackItems = [];
    const legacy = project.overview.stack;
    if (legacy && typeof legacy === 'object') {
      for (const [key, category] of LEGACY_STACK_MAP) {
        const val = typeof legacy[key] === 'string' ? legacy[key].trim() : '';
        if (!val) continue;
        const generated = nextId(counters, 'STK');
        counters = generated.counters;
        stackItems.push({ id: generated.id, category, name: val });
      }
    }
  }

  const ds = project.designSystem;
  const designSystem = {
    colors: Array.isArray(ds?.colors) ? ds.colors : [],
    tokens: Array.isArray(ds?.tokens) ? ds.tokens : [],
    rules: Array.isArray(ds?.rules) ? ds.rules : [],
    assets: Array.isArray(ds?.assets) ? ds.assets : [],
  };

  const terminology: TerminologyEntry[] = Array.isArray(project.terminology)
    ? project.terminology
        .filter((e): e is TerminologyEntry => Boolean(e && typeof e === 'object'))
        .map((e) => ({
          id: typeof e.id === 'string' && e.id.trim() ? e.id : makeTermId(),
          term: typeof e.term === 'string' ? e.term : '',
          meaning: typeof e.meaning === 'string' ? e.meaning : '',
        }))
    : [];

  return {
    ...project,
    counters,
    overview: {
      ...project.overview,
      stackItems,
    },
    terminology,
    features: project.features.map((f) => ({
      ...f,
      requirements: f.requirements.map((r) => ({
        ...r,
        tags: Array.isArray(r.tags) ? r.tags : [],
      })),
    })),
    shells: project.shells.map((s) => ({
      ...s,
      assetIds: Array.isArray(s.assetIds) ? s.assetIds : [],
    })),
    components: project.components.map((c) => ({
      ...c,
      assetIds: Array.isArray(c.assetIds) ? c.assetIds : [],
    })),
    designSystem,
  };
}

export function validateProjectJson(raw: unknown): ValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Project JSON must be an object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    return {
      ok: false,
      error: `Unsupported schemaVersion: ${String(obj.schemaVersion)} (expected 1).`,
    };
  }
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    return { ok: false, error: 'Project JSON is missing a valid "name" string.' };
  }
  const requiredArrays = [
    'schemas',
    'resources',
    'roles',
    'features',
    'shells',
    'components',
    'modules',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      return { ok: false, error: `Project JSON is missing required array "${key}".` };
    }
  }
  if (!obj.counters || typeof obj.counters !== 'object' || Array.isArray(obj.counters)) {
    return { ok: false, error: 'Project JSON is missing required "counters" object.' };
  }
  if (!obj.overview || typeof obj.overview !== 'object' || Array.isArray(obj.overview)) {
    return { ok: false, error: 'Project JSON is missing required "overview" object.' };
  }
  const overview = obj.overview as Record<string, unknown>;
  const hasStackItems = Array.isArray(overview.stackItems);
  const hasLegacyStack = Boolean(overview.stack && typeof overview.stack === 'object');
  if (!hasStackItems && !hasLegacyStack) {
    return { ok: false, error: 'Project overview is missing "stackItems" (or legacy "stack").' };
  }
  if (!overview.crossCutting || typeof overview.crossCutting !== 'object') {
    return { ok: false, error: 'Project overview is missing "crossCutting".' };
  }
  if (!Array.isArray(overview.nonNegotiables)) {
    return { ok: false, error: 'Project overview is missing "nonNegotiables" array.' };
  }
  if (!Array.isArray(overview.decisions)) {
    return { ok: false, error: 'Project overview is missing "decisions" array.' };
  }

  const normalized = normalizeProject({
    ...(obj as unknown as SlothSpecsProject),
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : makeProjectId(),
    slug: typeof obj.slug === 'string' && obj.slug.trim() ? obj.slug : slugify(obj.name),
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt
        : new Date().toISOString(),
  });

  return { ok: true, project: normalized };
}
