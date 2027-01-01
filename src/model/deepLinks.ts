export const DEFAULT_SPEC_APP_URL = 'https://specs.slothworks.studio';

export function normalizeSpecAppUrl(url?: string): string {
  const trimmed = (url ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_SPEC_APP_URL;
  return trimmed;
}

export function buildEntityHash(projectSlug: string, entityId?: string | null): string {
  const params = new URLSearchParams();
  const slug = projectSlug.trim();
  if (slug) params.set('p', slug);
  const id = (entityId ?? '').trim();
  if (id) params.set('id', id);
  const qs = params.toString();
  return qs ? `#${qs}` : '';
}

export function buildEntityDeepLink(
  projectSlug: string,
  entityId: string,
  baseUrl?: string,
): string {
  const base = normalizeSpecAppUrl(baseUrl);
  const hash = buildEntityHash(projectSlug, entityId);
  return `${base}/${hash}`;
}

export interface ParsedDeepLink {
  projectRef: string | null;
  entityId: string | null;
}

export function parseDeepLinkHash(hash: string): ParsedDeepLink {
  const cleaned = hash.trim().replace(/^#/, '');
  if (!cleaned) {
    return { projectRef: null, entityId: null };
  }
  // Support both "#p=foo&id=REQ-01.1" and "#/p=foo&id=REQ-01.1"
  const query = cleaned.startsWith('?') ? cleaned.slice(1) : cleaned;
  const params = new URLSearchParams(query);
  const rawProject = params.get('p') ?? params.get('project');
  const rawEntity = params.get('id') ?? params.get('entity');
  const projectRef = rawProject && rawProject.trim() ? rawProject.trim() : null;
  const entityId = rawEntity && rawEntity.trim() ? rawEntity.trim() : null;
  return { projectRef, entityId };
}
