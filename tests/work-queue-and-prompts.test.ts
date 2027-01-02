import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildAdoptRepoPrompt,
  buildAgentPrompt,
  collectReferencedEntityIds,
  suggestPromptMode,
} from '../src/engine/promptGenerator';
import { generateWikiFiles } from '../src/engine/exporters';
import { createSampleProject } from '../src/model/sampleProject';
import type { WorkItem } from '../src/model/types';
import {
  __resetStorageForTesting,
  deleteProjectById,
  loadWorkItems,
  saveProject,
  saveWorkItems,
} from '../src/store/storage';

function createMemoryLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeItem(overrides: Partial<WorkItem>): WorkItem {
  return {
    id: 'WI-01',
    kind: 'bug',
    status: 'open',
    title: 'Sample item',
    description: '',
    linkedIds: [],
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('Work Queue prompt generator', () => {
  it('suggests appropriate prompt mode from item kinds', () => {
    expect(suggestPromptMode([makeItem({ kind: 'bug' }), makeItem({ id: 'WI-02', kind: 'bug' })])).toBe('fix_bugs');
    expect(suggestPromptMode([makeItem({ kind: 'draft' })])).toBe('formalize_drafts');
    expect(suggestPromptMode([makeItem({ kind: 'change' })])).toBe('spec_and_audit');
    expect(suggestPromptMode([makeItem({ kind: 'bug' }), makeItem({ id: 'WI-02', kind: 'change' })])).toBe('spec_and_audit');
  });

  it('collects and deduplicates explicit linkedIds and inline @ID mentions', () => {
    const items = [
      makeItem({
        linkedIds: ['REQ-01.2', 'SCH-01'],
        description: 'Fails with @SCH-01 when triggering @RES-01.applyInput.',
        expectedBehavior: 'Matches @REQ-01.2 and @RULE-01',
      }),
      makeItem({
        id: 'WI-02',
        kind: 'change',
        linkedIds: ['ADR-01'],
        resolutionNote: 'Compare against @SCH-01',
      }),
    ];
    expect(collectReferencedEntityIds(items)).toEqual([
      'REQ-01.2',
      'SCH-01',
      'RES-01.applyInput',
      'RULE-01',
      'ADR-01',
    ]);
  });

  it('resolves entity context, deep links, constraints, and missing IDs across all 4 modes', () => {
    const project = createSampleProject();
    const bug = makeItem({
      id: 'WI-01',
      kind: 'bug',
      title: 'Divide by zero leaves stale operator',
      description: 'Entering `5 / 0 =` shows error on @SCH-01 but keeps old pendingOp.',
      expectedBehavior: 'Error clears pendingOp cleanly.',
      linkedIds: ['REQ-01.3', 'REQ-99.9'],
    });

    const fixPrompt = buildAgentPrompt(project, [bug], { mode: 'fix_bugs' });
    expect(fixPrompt).toContain('# RustCalc — Fix Bugs');
    expect(fixPrompt).toContain('### [WI-01]');
    expect(fixPrompt).toContain('https://specs.slothworks.studio/#p=rustcalc&id=WI-01');
    expect(fixPrompt).toContain('Do **not** silently alter requirements');
    expect(fixPrompt).toContain('.sloth-specs/work-queue.json');
    expect(fixPrompt).toContain('**REQ-01.3**');
    expect(fixPrompt).toContain('**SCH-01 — CalcState**');
    expect(fixPrompt).toContain('https://specs.slothworks.studio/#p=rustcalc&id=REQ-01.3');
    expect(fixPrompt).toContain('**REQ-99.9** *(not found in current spec');
    expect(fixPrompt).toContain('Project Non-Negotiables');
    expect(fixPrompt).toContain('ADR-01');
    expect(fixPrompt).toContain('## Design Rules');
    expect(fixPrompt).toContain('RULE-01');
    expect(fixPrompt).toContain('RULE-02');
    expect(fixPrompt).toContain('https://specs.slothworks.studio/#p=rustcalc&id=RULE-01');
    expect(fixPrompt).toContain('cargo test');

    const auditPrompt = buildAgentPrompt(project, [makeItem({ kind: 'change', title: 'Unit converter' })], {
      mode: 'spec_and_audit',
      includeDeepLinks: false,
      includeConstraints: false,
    });
    expect(auditPrompt).toContain('**Stop before writing application code**');
    expect(auditPrompt).toContain('sloth-specs validate');
    expect(auditPrompt).not.toContain('https://specs.slothworks.studio/#p=rustcalc');
    expect(auditPrompt).not.toContain('Project Non-Negotiables');
    expect(auditPrompt).not.toContain('## Design Rules');

    const buildPrompt = buildAgentPrompt(project, [makeItem({ kind: 'change', title: 'Unit converter' })], {
      mode: 'spec_audit_and_build',
    });
    expect(buildPrompt).toContain('vertical slices');

    const draftPrompt = buildAgentPrompt(project, [makeItem({ kind: 'draft', title: 'Keyboard search notes' })], {
      mode: 'formalize_drafts',
    });
    expect(draftPrompt).toContain('**Do not implement application code yet.**');
  });

  it('never leaks Work Queue data into exported repo files or docs/sloth-specs.json', () => {
    const project = createSampleProject();
    const files = generateWikiFiles(project);
    const canonical = files.find((f) => f.path === 'docs/sloth-specs.json')!;
    expect(canonical.content).not.toContain('workItems');
    expect(files.some((f) => f.path.includes('queue') || f.path.includes('bugs'))).toBe(false);
  });

  it('builds a staged Adopt Existing Repo prompt with optional Pass 3 discovery and draft staging', () => {
    const full = buildAdoptRepoPrompt({
      projectName: 'Inventory API',
      docsDir: 'docs/sloth-specs',
      includeCodebaseDiscovery: true,
      stageUncertainAsDrafts: true,
    });
    expect(full).toContain('docs/sloth-specs/sloth-specs.json');
    expect(full).toContain('schema/v6.json');
    expect(full).toContain('"layout": "split"');
    expect(full).toContain('Pass 1 — Inventory & Architecture Skeleton');
    expect(full).toContain('Pass 2 — Documented Features & Requirements');
    expect(full).toContain('Pass 3 — Undocumented / Shadow Feature Discovery');
    expect(full).toContain('"status": "proposed"');
    expect(full).toContain('Approve');
    expect(full).toContain('Verify');
    expect(full).toContain('discovered');
    expect(full).toContain('.sloth-specs/work-queue.json');
    expect(full).toContain('<!-- sloth-specs:generated -->');

    const docsOnly = buildAdoptRepoPrompt({
      projectName: 'Inventory API',
      docsDir: 'docs',
      includeCodebaseDiscovery: false,
    });
    expect(docsOnly).toContain('docs/sloth-specs.json');
    expect(docsOnly).not.toContain('Pass 3 — Undocumented / Shadow Feature Discovery');
  });
});

describe('Browser-local Work Queue storage', () => {
  let fakeLs: Storage;

  beforeEach(() => {
    __resetStorageForTesting();
    fakeLs = createMemoryLocalStorage();
    vi.stubGlobal('indexedDB', undefined);
    vi.stubGlobal('localStorage', fakeLs);
  });

  afterEach(() => {
    __resetStorageForTesting();
    vi.unstubAllGlobals();
  });

  it('persists work items separately from project JSON and cleans them up on project delete', async () => {
    const proj = createSampleProject();
    proj.id = 'proj-wq-1';
    await saveProject(proj);

    await saveWorkItems({
      projectId: proj.id,
      counter: 2,
      items: [
        makeItem({ id: 'WI-01', kind: 'bug', status: 'queued', title: 'Bug 1' }),
        makeItem({ id: 'WI-02', kind: 'change', status: 'open', title: 'Change 2' }),
      ],
    });

    // Confirm project record stays clean
    expect(fakeLs.getItem('sloth-specs:projects:v1')).not.toContain('Bug 1');

    const loaded = await loadWorkItems(proj.id);
    expect(loaded.counter).toBe(2);
    expect(loaded.items).toHaveLength(2);
    expect(loaded.items[0].status).toBe('queued');

    // Deleting the project also clears its Work Queue
    await deleteProjectById(proj.id);
    const afterDelete = await loadWorkItems(proj.id);
    expect(afterDelete.items).toHaveLength(0);
    expect(afterDelete.counter).toBe(0);
  });
});
