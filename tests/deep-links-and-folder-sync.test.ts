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
  SLOTH_SPECS_END,
  SLOTH_SPECS_START,
} from '../src/engine/exporters';
import { resolveWikiRelativePath } from '../src/components/common/WikiDocPreview';
import {
  CANONICAL_SPEC_PATH,
  createMemoryDirHandle,
  ejectSlothSpecsFromFolder,
  readProjectFromFolder,
  syncProjectToFolder,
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
    repo.seedTextFile('docs/features/FEAT-99-stale.md', '# Old feature\n');

    const sample = createSampleProject();
    const first = await syncProjectToFolder(repo, sample);
    expect(first.writtenCount).toBeGreaterThan(10);
    expect(first.removedCount).toBe(1);

    const files1 = repo.dumpTextFiles();
    expect(files1[CANONICAL_SPEC_PATH]).toBeDefined();
    expect(files1['docs/features/FEAT-99-stale.md']).toBeUndefined();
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
      expect(reloaded.project.scripts?.some((s) => s.id === 'SCR-09')).toBe(true);
      expect(reloaded.project.counters.SCR).toBe(9);
      expect(reloaded.migrated).toBe(true);
      // Clean re-migration after repair is a no-op
      expect(migrateProject(reloaded.project).migrated).toBe(false);
    }

    // Eject removes docs/sloth-specs.json, strips markers, preserves custom rules & docs
    const ejectRes = await ejectSlothSpecsFromFolder(repo, sample);
    expect(ejectRes.removedJson).toBe(true);
    const afterEject = repo.dumpTextFiles();
    expect(afterEject[CANONICAL_SPEC_PATH]).toBeUndefined();
    expect(afterEject['AGENTS.md']).toContain('# My Custom Rules');
    expect(afterEject['AGENTS.md']).not.toContain(SLOTH_SPECS_START);
    expect(afterEject['AGENTS.md']).not.toContain('docs/sloth-specs.json');
    expect(afterEject['docs/scripts.md']).toContain('SCR-01');
    expect(afterEject['docs/pages/DOC-01-keyboard-shortcuts.md']).toContain('Keyboard Shortcuts');
  });
});
