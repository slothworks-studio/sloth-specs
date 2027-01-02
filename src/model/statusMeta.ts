import type { FeatureKind, SpecStatus } from './types';

export interface SpecStatusMeta {
  label: string;
  shortLabel: string;
  description: string;
  strikethrough: boolean;
}

export const SPEC_STATUS_META: Record<SpecStatus, SpecStatusMeta> = {
  proposed: {
    label: 'Proposed',
    shortLabel: 'Proposed',
    description: 'Drafted (e.g. by an agent) and awaiting approval before implementation.',
    strikethrough: false,
  },
  open: {
    label: 'Open',
    shortLabel: 'Open',
    description: 'Approved and active for implementation or maintenance.',
    strikethrough: false,
  },
  done: {
    label: 'Done',
    shortLabel: 'Done',
    description: 'Implemented and verified.',
    strikethrough: false,
  },
  deferred: {
    label: 'Deferred',
    shortLabel: 'Deferred',
    description: 'Intentionally postponed; skipped by unlinked/unmounted/unassigned audit warnings.',
    strikethrough: false,
  },
  superseded: {
    label: 'Superseded',
    shortLabel: 'Superseded',
    description: 'Replaced by one or more newer entities listed in replacedBy.',
    strikethrough: true,
  },
};

/**
 * 1-click pill cycling order excludes `superseded` so items are never left
 * superseded without selecting replacement IDs via the inspector/header selector.
 */
export const CYCLE_STATUS_ORDER: SpecStatus[] = ['proposed', 'open', 'done', 'deferred'];

export function nextCycleStatus(current?: SpecStatus): SpecStatus {
  const effective: SpecStatus = current ?? 'open';
  if (effective === 'superseded') return 'open';
  const idx = CYCLE_STATUS_ORDER.indexOf(effective);
  if (idx === -1) return 'open';
  return CYCLE_STATUS_ORDER[(idx + 1) % CYCLE_STATUS_ORDER.length];
}

export interface FeatureKindMeta {
  label: string;
  shortLabel: string;
  description: string;
}

export const FEATURE_KIND_META: Record<FeatureKind, FeatureKindMeta> = {
  ui: {
    label: 'UI',
    shortLabel: 'UI',
    description: 'User-facing feature expected to link a UI Component or Resource/Function.',
  },
  library: {
    label: 'Library',
    shortLabel: 'Lib',
    description: 'Reusable package/module API; skips missing UI component warning when linked to a Module.',
  },
  concept: {
    label: 'Concept',
    shortLabel: 'Concept',
    description: 'Architectural/domain concept; skips missing UI component warning when linked to a Module.',
  },
};
