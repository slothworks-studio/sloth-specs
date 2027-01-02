import { describe, expect, it } from 'vitest';
import {
  buildEntityDeepLink,
  buildEntityHash,
  DEFAULT_SPEC_APP_URL,
  normalizeSpecAppUrl,
  parseDeepLinkHash,
} from '../src/model/deepLinks';
import {
  buildAgentsMd,
  ejectAgentsMdContent,
  generateWikiFiles,
  mergeManagedAgentsMd,
  serializeCanonicalProjectJson,
  SLOTH_SPECS_END,
  SLOTH_SPECS_GENERATED_MARKER,
  SLOTH_SPECS_START,
} from '../src/engine/exporters';
import { resolveWikiRelativePath } from '../src/components/common/WikiDocPreview';
import {
  CANONICAL_SPEC_PATH,
  createMemoryDirHandle,
  ejectSlothSpecsFromFolder,
  LOCAL_WORK_QUEUE_PATH,
  readProjectFromFolder,
  readWorkQueueFromFolder,
  syncProjectToFolder,
  syncWorkQueueToFolder,
} from '../src/store/folderSync';
import { createSampleProject } from '../src/model/sampleProject';
import { migrateProject } from '../src/model/migrations';

describe('Deep links', () => {
  it('normalizes spec app URLs and round-trips canonical & alias hashes', () => {
    expect(normalizeSpecAppUrl()).toBe(DEFAULT_SPEC_APP_URL);
    expect(normalizeSpecAppUrl('  https://my-specs.local:8121///  ')).toBe('https://my-specs.local:8121');

    const hash = buildEntityHash('rustcalc', 'REQ-01.2');
    expect(hash).toBe('#p=rustcalc&id=REQ-01.2');
    expect(parseDeepLinkHash(hash)).toEqual({ projectRef: 'rustcalc', entityId: 'REQ-01.2' });
    expect(parseDeepLinkHash('#project=rustcalc&entity=SCR-01')).toEqual({
      projectRef: 'rustcalc',
      entityId: 'SCR-01',
    });
    expect(parseDeepLinkHash('')).toEqual({ projectRef: null, entityId: null });

    const link = buildEntityDeepLink('rustcalc', 'DOC-01', 'https://specs.example.com/');
    expect(link).toBe('https://specs.example.com/#p=rustcalc&id=DOC-01');
  });
});

describe('Wiki preview relative link resolver', () => {
  it('resolves root, nested subdir, anchor-only, and ignores external links', () => {
    expect(resolveWikiRelativePath('AGENTS.md', 'docs/architecture.md')).toEqual({
      path: 'docs/architecture.md',
      anchor: null,
    });
    expect(resolveWikiRelativePath('docs/features/FEAT-01-x.md', '../data-model.md#sch-01')).toEqual({
      path: 'docs/data-model.md',
      anchor: 'sch-01',
    });
    expect(resolveWikiRelativePath('docs/pages/DOC-01-keys.md', './DOC-02-precision.md')).toEqual({
      path: 'docs/pages/DOC-02-precision.md',
      anchor: null,
    });
    expect(resolveWikiRelativePath('docs/ui-ux.md', '#components')).toEqual({
      path: 'docs/ui-ux.md',
      anchor: 'components',
    });
    expect(resolveWikiRelativePath('AGENTS.md', 'https://example.com')).toBeNull();
  });
});

describe('Managed AGENTS.md merge & standalone eject', () => {
  it('preserves user-authored instructions before and after sloth-specs markers', () => {
    const sample = createSampleProject();
    const managed = buildAgentsMd(sample, { baseUrl: 'https://specs.example.com' });
    expect(managed).toContain(SLOTH_SPECS_START);
    expect(managed).toContain(SLOTH_SPECS_END);
    expect(managed).toContain('docs/sloth-specs.json');
    expect(managed).toContain('https://specs.example.com/#p=rustcalc&id=REQ-01.1');

    // Existing file without markers appends managed block
    const appended = mergeManagedAgentsMd('# Custom Repo Rules\n- Always use pnpm.\n', managed);
    expect(appended).toContain('# Custom Repo Rules');
    expect(appended).toContain('- Always use pnpm.');
    expect(appended).toContain(SLOTH_SPECS_START);

    // Subsequent update replaces only between markers, preserving before & after
    const withFooter = `${appended}\n## Local Deploy Notes\n- Never force-push main.\n`;
    const updatedSample = { ...sample, name: 'RustCalc Pro' };
    const mergedAgain = mergeManagedAgentsMd(withFooter, buildAgentsMd(updatedSample));
    expect(mergedAgain).toContain('# Custom Repo Rules');
    expect(mergedAgain).toContain('## Local Deploy Notes');
    expect(mergedAgain).toContain('RustCalc Pro — Agent Instructions');
    expect(mergedAgain).not.toContain('RustCalc — Agent Instructions');

    // Eject removes sloth-specs markers, JSON rule, and deep-link rule while keeping custom sections & docs
    const ejected = ejectAgentsMdContent(mergedAgain, updatedSample);
    expect(ejected).toContain('# Custom Repo Rules');
    expect(ejected).toContain('## Local Deploy Notes');
    expect(ejected).toContain('docs/scripts.md');
    expect(ejected).toContain('docs/pages/DOC-01-keyboard-shortcuts.md');
    expect(ejected).not.toContain(SLOTH_SPECS_START);
    expect(ejected).not.toContain(SLOTH_SPECS_END);
    expect(ejected).not.toContain('docs/sloth-specs.json');
    expect(ejected).not.toContain('Working with Sloth Specs');
  });
});

describe('Folder sync engine & Eject (in-memory directory handle)', () => {
  it('syncs diff-only, prunes stale generated files, reloads agent edits with counter repair, and ejects cleanly', async () => {
    const repo = createMemoryDirHandle('rustcalc-repo');
    repo.seedTextFile('AGENTS.md', '# My Custom Rules\n- Run tests before commit.\n');
    repo.seedTextFile('docs/features/FEAT-99-stale.md', `${SLOTH_SPECS_GENERATED_MARKER}\n# Old feature\n`);
    repo.seedTextFile('docs/features/FEAT-99.json', '{"id":"FEAT-99"}\n');

    const sample = createSampleProject();
    const first = await syncProjectToFolder(repo, sample);
    expect(first.writtenCount).toBeGreaterThan(10);
    expect(first.removedCount).toBe(2);

    const files1 = repo.dumpTextFiles();
    expect(files1[CANONICAL_SPEC_PATH]).toBeDefined();
    expect(files1['docs/features/FEAT-01.json']).toBeDefined();
    expect(files1['docs/components/CMP-01.json']).toBeDefined();
    expect(files1['docs/shells/SHL-01.json']).toBeDefined();
    expect(files1['docs/features/FEAT-99-stale.md']).toBeUndefined();
    expect(files1['docs/features/FEAT-99.json']).toBeUndefined();
    expect(files1['AGENTS.md']).toContain('# My Custom Rules');
    expect(files1['AGENTS.md']).toContain(SLOTH_SPECS_START);

    // Second identical sync writes zero files
    const second = await syncProjectToFolder(repo, sample);
    expect(second.writtenCount).toBe(0);
    expect(second.removedCount).toBe(0);
    expect(second.skippedCount).toBe(generateWikiFiles(sample).length);

    // Simulate an agent editing docs/sloth-specs.json directly without bumping counters.SCR
    const edited = JSON.parse(files1[CANONICAL_SPEC_PATH]);
    edited.scripts.push({
      id: 'SCR-09',
      name: 'Agent Helper',
      usage: 'Deploy',
      command: './scripts/deploy.sh',
      notes: 'Added by agent',
    });
    repo.seedTextFile(CANONICAL_SPEC_PATH, JSON.stringify(edited, null, 2), first.lastModified + 5000);

    const reloaded = await readProjectFromFolder(repo);
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok && reloaded.exists) {
      expect(reloaded.isSplitLayout).toBe(true);
      expect(reloaded.project.scripts?.some((s) => s.id === 'SCR-09')).toBe(true);
      expect(reloaded.project.features).toHaveLength(sample.features.length);
      expect(reloaded.project.components).toHaveLength(sample.components.length);
      expect(reloaded.project.shells).toHaveLength(sample.shells.length);
      expect(reloaded.project.counters.SCR).toBe(9);
      expect(reloaded.migrated).toBe(true);
      // Clean re-migration after repair is a no-op
      expect(migrateProject(reloaded.project).migrated).toBe(false);
    }

    // Eject (detach strategy) removes split JSON files, strips markers, preserves custom rules & docs
    const ejectRes = await ejectSlothSpecsFromFolder(repo, sample, 'detach');
    expect(ejectRes.removedJson).toBe(true);
    const afterEject = repo.dumpTextFiles();
    expect(afterEject[CANONICAL_SPEC_PATH]).toBeUndefined();
    expect(afterEject['docs/features/FEAT-01.json']).toBeUndefined();
    expect(afterEject['docs/components/CMP-01.json']).toBeUndefined();
    expect(afterEject['docs/shells/SHL-01.json']).toBeUndefined();
    expect(afterEject['AGENTS.md']).toContain('# My Custom Rules');
    expect(afterEject['AGENTS.md']).not.toContain(SLOTH_SPECS_START);
    expect(afterEject['AGENTS.md']).not.toContain('docs/sloth-specs.json');
    expect(afterEject['docs/scripts.md']).toContain('SCR-01');
    expect(afterEject['docs/pages/DOC-01-keyboard-shortcuts.md']).toContain('Keyboard Shortcuts');
  });

  it('protects hand-written docs from overwrite, discovers branded docs/sloth-specs, and supports true removal eject', async () => {
    const repo = createMemoryDirHandle('inflight-repo');
    repo.seedTextFile('AGENTS.md', '# Existing Repo Rules\n- Keep this forever.\n');
    repo.seedTextFile('docs/architecture.md', '# Hand-Written Architecture\nDo NOT overwrite me.\n');
    repo.seedTextFile('docs/features/custom-notes.md', '# My Custom Feature Notes\n');

    const sample = createSampleProject();
    // Syncing into default 'docs/' must protect unmarked hand-written docs/architecture.md
    const guarded = await syncProjectToFolder(repo, sample);
    expect(guarded.protectedPaths).toContain('docs/architecture.md');
    const afterGuarded = repo.dumpTextFiles();
    expect(afterGuarded['docs/architecture.md']).toContain('Do NOT overwrite me.');
    expect(afterGuarded['docs/features/custom-notes.md']).toContain('My Custom Feature Notes');

    // Full removal eject removes ONLY marker-tagged generated docs and our AGENTS.md block
    const removedRes = await ejectSlothSpecsFromFolder(repo, sample, 'remove');
    expect(removedRes.strategy).toBe('remove');
    expect(removedRes.removedGeneratedCount).toBeGreaterThan(10);
    expect(removedRes.updatedAgentsMd).toBe(true);
    expect(removedRes.removedAgentsMd).toBe(false);
    const afterRemove = repo.dumpTextFiles();
    expect(afterRemove['AGENTS.md']).toContain('# Existing Repo Rules');
    expect(afterRemove['AGENTS.md']).not.toContain(SLOTH_SPECS_START);
    expect(afterRemove['docs/architecture.md']).toContain('Do NOT overwrite me.');
    expect(afterRemove['docs/features/custom-notes.md']).toContain('My Custom Feature Notes');
    expect(afterRemove['docs/data-model.md']).toBeUndefined();
    expect(afterRemove[CANONICAL_SPEC_PATH]).toBeUndefined();

    // Branded docs/sloth-specs folder isolates cleanly and auto-discovers on reload
    const branded = { ...sample, docsDir: 'docs/sloth-specs' };
    await syncProjectToFolder(repo, branded);
    const reloaded = await readProjectFromFolder(repo);
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok && reloaded.exists) {
      expect(reloaded.path).toBe('docs/sloth-specs/sloth-specs.json');
      expect(reloaded.project.docsDir).toBe('docs/sloth-specs');
    }
    expect(repo.dumpTextFiles()['docs/architecture.md']).toContain('Do NOT overwrite me.');
  });

  it('re-hydrates externalized SVG, binary PNG, and HTML Prototype assets from docs/assets/ without reload loops', async () => {
    const repo = createMemoryDirHandle('asset-repo');
    const sample = createSampleProject();
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
    const htmlText = '<!doctype html><html><body>Proto</body></html>';
    sample.counters.AST = 3;
    sample.designSystem!.assets.push(
      {
        id: 'AST-02',
        title: 'Binary Mockup',
        kind: 'Screenshot',
        filename: 'mockup.png',
        mimeType: 'image/png',
        dataUrl: `data:image/png;base64,${Buffer.from(pngBytes).toString('base64')}`,
        byteSize: pngBytes.byteLength,
      },
      {
        id: 'AST-03',
        title: 'Interactive Proto',
        kind: 'Prototype',
        filename: 'proto.html',
        mimeType: 'text/html',
        dataUrl: `data:text/html;charset=utf-8,${encodeURIComponent(htmlText)}`,
        byteSize: htmlText.length,
      },
    );
    await syncProjectToFolder(repo, sample);

    const diskFiles = repo.dumpTextFiles();
    const diskJson = JSON.parse(diskFiles[CANONICAL_SPEC_PATH]) as {
      designSystem: { assets: Array<Record<string, unknown>> };
    };
    expect(diskJson.designSystem.assets[0].dataUrl).toBeUndefined();
    expect(diskJson.designSystem.assets[0].assetPath).toBe('docs/assets/AST-01-calculator-layout-mockup.svg');
    expect(diskJson.designSystem.assets[1].dataUrl).toBeUndefined();
    expect(diskJson.designSystem.assets[1].assetPath).toBe('docs/assets/AST-02-binary-mockup.png');
    expect(diskJson.designSystem.assets[2].dataUrl).toBeUndefined();
    expect(diskJson.designSystem.assets[2].assetPath).toBe('docs/assets/AST-03-interactive-proto.html');
    expect(diskFiles['docs/assets/AST-03-interactive-proto.html']).toBe(htmlText);

    const reloaded = await readProjectFromFolder(repo);
    expect(reloaded.ok).toBe(true);
    if (reloaded.ok && reloaded.exists) {
      expect(reloaded.project.designSystem?.assets[0].dataUrl).toContain('data:image/svg+xml');
      expect(reloaded.project.designSystem?.assets[1].dataUrl).toContain('data:image/png;base64,');
      expect(reloaded.project.designSystem?.assets[2].dataUrl).toContain('data:text/html;charset=utf-8,');
      // Canonical serialization matches identically between memory & hydrated disk copy
      expect(serializeCanonicalProjectJson(reloaded.project)).toBe(serializeCanonicalProjectJson(sample));
    }
  });

  it('keeps reading legacy single-file v5 docs/sloth-specs.json and auto-migrates to split layout on sync', async () => {
    const repo = createMemoryDirHandle('legacy-single');
    const sample = createSampleProject();
    const legacySingle = { ...sample, schemaVersion: 5 };
    repo.seedTextFile(CANONICAL_SPEC_PATH, JSON.stringify(legacySingle, null, 2));

    const read = await readProjectFromFolder(repo);
    expect(read.ok).toBe(true);
    if (read.ok && read.exists) {
      expect(read.isSplitLayout).toBe(false);
      expect(read.fromVersion).toBe(5);
      expect(read.project.schemaVersion).toBe(6);
      await syncProjectToFolder(repo, read.project);
      const after = await readProjectFromFolder(repo);
      expect(after.ok && after.exists && after.isSplitLayout).toBe(true);
    }
  });

  it('syncs gitignored .sloth-specs/work-queue.json, preserves existing .gitignore entries, and removes it on eject', async () => {
    const repo = createMemoryDirHandle('wq-repo');
    repo.seedTextFile('.gitignore', 'node_modules/\ndist/');

    const sample = createSampleProject();
    // Empty queue does not touch .gitignore or create local queue dir
    const emptyRes = await syncWorkQueueToFolder(repo, sample.slug, { counter: 0, items: [] });
    expect(emptyRes.wrote).toBe(false);
    expect(emptyRes.updatedGitignore).toBe(false);
    expect(repo.dumpTextFiles()[LOCAL_WORK_QUEUE_PATH]).toBeUndefined();

    const item = {
      id: 'WI-01',
      kind: 'bug' as const,
      status: 'open' as const,
      title: 'Fix divide by zero',
      description: 'Check @REQ-01.3',
      linkedIds: ['REQ-01.3'],
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
    };
    const wqRes = await syncWorkQueueToFolder(repo, sample.slug, { counter: 1, items: [item] });
    expect(wqRes.wrote).toBe(true);
    expect(wqRes.updatedGitignore).toBe(true);

    const files = repo.dumpTextFiles();
    expect(files['.gitignore']).toContain('node_modules/');
    expect(files['.gitignore']).toContain('dist/');
    expect(files['.gitignore']).toContain('.sloth-specs/');
    expect(files[LOCAL_WORK_QUEUE_PATH]).toContain('work-queue-v1.json');

    const wqRead = await readWorkQueueFromFolder(repo);
    expect(wqRead.ok).toBe(true);
    if (wqRead.ok && wqRead.exists) {
      expect(wqRead.counter).toBe(1);
      expect(wqRead.items[0].title).toBe('Fix divide by zero');
    }

    // Re-syncing identical items does not rewrite file or duplicate .gitignore line
    const wqSecond = await syncWorkQueueToFolder(repo, sample.slug, { counter: 1, items: [item] });
    expect(wqSecond.wrote).toBe(false);
    expect(wqSecond.updatedGitignore).toBe(false);

    // Eject removes .sloth-specs/work-queue.json
    const ejectRes = await ejectSlothSpecsFromFolder(repo, sample, 'detach');
    expect(ejectRes.removedWorkQueue).toBe(true);
    expect(repo.dumpTextFiles()[LOCAL_WORK_QUEUE_PATH]).toBeUndefined();
  });
});
