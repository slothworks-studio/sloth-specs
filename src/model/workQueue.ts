import type { WorkItem } from './types';

export interface WorkItemQueueRecord {
  projectId: string;
  counter: number;
  items: WorkItem[];
}

export function normalizeWorkQueueRecord(projectId: string, raw: unknown): WorkItemQueueRecord {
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
