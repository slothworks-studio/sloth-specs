import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSlothSpecsJsonSchema, buildWorkQueueJsonSchema } from '../src/model/jsonSchema';
import { createSampleProject } from '../src/model/sampleProject';
import { runSyncCommand, runValidateCommand } from '../src/cli/commands';
import { createNodeDirHandle } from '../src/cli/nodeDirHandle';
import {
  CANONICAL_SPEC_PATH,
  LOCAL_WORK_QUEUE_PATH,
  syncProjectToFolder,
  syncWorkQueueToFolder,
} from '../src/store/folderSync';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sloth-specs-cli-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('JSON Schema generation', () => {
  it('emits valid Draft 2020-12 schemas for docs/sloth-specs.json v6 and work-queue-v1.json', () => {
    const specSchema = buildSlothSpecsJsonSchema() as Record<string, unknown>;
    expect(specSchema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(specSchema.$id).toBe('https://specs.slothworks.studio/schema/v6.json');
    expect(specSchema.title).toBe('SlothSpecsProject');
    const props = specSchema.properties as Record<string, unknown>;
    const defs = specSchema.$defs as Record<string, unknown>;
    expect((props.schemaVersion as Record<string, unknown>).const).toBe(6);
    expect(props.layout).toBeDefined();
    expect(props.docsDir).toBeDefined();
    expect(props.$schema).toBeDefined();
    expect(defs.SpecStatus).toBeDefined();
    expect(defs.FeatureKind).toBeDefined();

    const wqSchema = buildWorkQueueJsonSchema() as Record<string, unknown>;
    expect(wqSchema.$id).toBe('https://specs.slothworks.studio/schema/work-queue-v1.json');
    expect(wqSchema.title).toBe('SlothSpecsWorkQueue');
  });
});

describe('CLI validate & sync commands', () => {
  it('validates a split repo (counter drift = warning), catches missing assets & broken refs, and enforces --strict', async () => {
    const dir = makeTempDir();
    const sample = createSampleProject();
    await syncProjectToFolder(createNodeDirHandle(dir), sample);

    // Default sample has 0 errors, 1 intentional warning (REQ-03.3)
    const okRes = await runValidateCommand(dir);
    expect(okRes.ok).toBe(true);
    expect(okRes.exitCode).toBe(0);
    expect(okRes.isSplitLayout).toBe(true);
    expect(okRes.auditErrors).toHaveLength(0);
    expect(okRes.auditWarnings).toHaveLength(1);
    expect(okRes.counterDrifts).toHaveLength(0);
    expect(okRes.missingAssets).toHaveLength(0);

    // --strict fails on warning
    const strictRes = await runValidateCommand(dir, { strict: true });
    expect(strictRes.ok).toBe(false);
    expect(strictRes.exitCode).toBe(1);

    // Valid local work queue passes check
    await syncWorkQueueToFolder(createNodeDirHandle(dir), sample.slug, {
      counter: 1,
      items: [
        {
          id: 'WI-01',
          kind: 'bug',
          status: 'open',
          title: 'Test bug',
          description: 'Check @REQ-01.1',
          linkedIds: ['REQ-01.1'],
          createdAt: '2027-01-01T00:00:00.000Z',
          updatedAt: '2027-01-01T00:00:00.000Z',
        },
      ],
    });
    const withWq = await runValidateCommand(dir);
    expect(withWq.workQueue).toMatchObject({ present: true, valid: true, itemCount: 1 });

    // In split layout, lagging counters alone are a WARNING (exitCode 0 unless --strict)
    const specFile = path.join(dir, CANONICAL_SPEC_PATH);
    const feat1File = path.join(dir, 'docs/features/FEAT-01.json');
    const json = JSON.parse(fs.readFileSync(specFile, 'utf8'));
    json.counters.FEAT = 1;
    fs.writeFileSync(specFile, JSON.stringify(json, null, 2), 'utf8');
    const driftOnlyRes = await runValidateCommand(dir);
    expect(driftOnlyRes.ok).toBe(true);
    expect(driftOnlyRes.exitCode).toBe(0);
    expect(driftOnlyRes.counterDriftSeverity).toBe('warning');
    expect(driftOnlyRes.counterDrifts.some((d) => d.key === 'FEAT' && d.expectedMin === 4)).toBe(true);
    const driftStrictRes = await runValidateCommand(dir, { strict: true });
    expect(driftStrictRes.ok).toBe(false);

    // Broken reference + missing asset + superseded without replacedBy all fail validate
    const feat1 = JSON.parse(fs.readFileSync(feat1File, 'utf8'));
    feat1.description += ' @SCH-99';
    feat1.status = 'superseded';
    fs.writeFileSync(feat1File, JSON.stringify(feat1, null, 2), 'utf8');
    json.designSystem.assets.push({
      id: 'AST-02',
      title: 'Missing',
      kind: 'Mockup',
      filename: 'missing.png',
      mimeType: 'image/png',
      assetPath: 'docs/assets/AST-02-missing.png',
      byteSize: 10,
    });
    fs.writeFileSync(specFile, JSON.stringify(json, null, 2), 'utf8');

    const badRes = await runValidateCommand(dir);
    expect(badRes.ok).toBe(false);
    expect(badRes.exitCode).toBe(1);
    expect(badRes.missingAssets.some((a) => a.includes('AST-02'))).toBe(true);
    expect(badRes.auditErrors.some((e) => e.targetId === 'SCH-99')).toBe(true);
    expect(badRes.auditErrors.some((e) => e.rule === 'missing_replacement' && e.entityId === 'FEAT-01')).toBe(true);

    // Invalid local work queue also fails validate
    fs.writeFileSync(path.join(dir, LOCAL_WORK_QUEUE_PATH), '{"bad": true}', 'utf8');
    const badWqRes = await runValidateCommand(dir);
    expect(badWqRes.workQueue?.valid).toBe(false);
  });

  it('sync supports --dry-run, repairs counters, preserves custom AGENTS.md rules, and writes checked FEAT checkboxes', async () => {
    const dir = makeTempDir();
    const sample = createSampleProject();
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# Team Rules\n- Always run cargo fmt.\n', 'utf8');
    await syncProjectToFolder(createNodeDirHandle(dir), sample);

    // Edit split JSON directly: flip REQ-03.1 to done, REQ-03.3 to deferred, lower counter in manifest
    const specFile = path.join(dir, CANONICAL_SPEC_PATH);
    const feat3File = path.join(dir, 'docs/features/FEAT-03.json');
    const json = JSON.parse(fs.readFileSync(specFile, 'utf8'));
    json.counters.FEAT = 1;
    fs.writeFileSync(specFile, JSON.stringify(json, null, 2), 'utf8');
    const feat3 = JSON.parse(fs.readFileSync(feat3File, 'utf8'));
    feat3.requirements[0].status = 'done';
    feat3.requirements[2].status = 'deferred';
    fs.writeFileSync(feat3File, JSON.stringify(feat3, null, 2), 'utf8');

    // Dry-run reports pending writes without modifying FEAT-03 markdown
    const dryRes = await runSyncCommand(dir, { dryRun: true, strict: true });
    expect(dryRes.ok).toBe(true);
    expect(dryRes.auditWarnings).toHaveLength(0);
    expect(dryRes.writtenPaths).toContain('docs/features/FEAT-03-calculation-history-tape.md');
    const beforeMd = fs.readFileSync(path.join(dir, 'docs/features/FEAT-03-calculation-history-tape.md'), 'utf8');
    expect(beforeMd).toContain('- [ ] `REQ-03.1`');

    // Real sync updates docs, repairs counter, keeps custom AGENTS.md rules
    const realRes = await runSyncCommand(dir, { strict: true });
    expect(realRes.ok).toBe(true);
    expect(realRes.exitCode).toBe(0);
    const afterMd = fs.readFileSync(path.join(dir, 'docs/features/FEAT-03-calculation-history-tape.md'), 'utf8');
    expect(afterMd).toContain('- [x] `REQ-03.1` implemented and verified.');
    expect(afterMd).toContain('- [ ] `REQ-03.3` _(deferred — out of current build scope)_.');
    const afterAgents = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
    expect(afterAgents).toContain('# Team Rules');
    expect(afterAgents).toContain('Always run cargo fmt.');
    expect(afterAgents).toContain('Canonical JSON Edit Checklist');
    const repairedJson = JSON.parse(fs.readFileSync(specFile, 'utf8'));
    expect(repairedJson.counters.FEAT).toBe(4);
    expect(repairedJson.designSystem.assets[0].dataUrl).toBeUndefined();
  });

  it('auto-discovers branded docs/sloth-specs and protects unmarked hand-written docs during sync', async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, 'docs'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'docs/architecture.md'), '# Legacy Hand-Written Arch\n', 'utf8');
    const sample = { ...createSampleProject(), docsDir: 'docs/sloth-specs' };
    await syncProjectToFolder(createNodeDirHandle(dir), sample);

    const val = await runValidateCommand(dir);
    expect(val.ok).toBe(true);
    expect(val.specPath).toBe(path.join(dir, 'docs/sloth-specs/sloth-specs.json'));

    // Also verify overwrite protection inside a shared docs/ folder
    const sharedDir = makeTempDir();
    const sharedSample = createSampleProject();
    await syncProjectToFolder(createNodeDirHandle(sharedDir), sharedSample);
    fs.writeFileSync(path.join(sharedDir, 'docs/architecture.md'), '# Human Edited Architecture\n', 'utf8');

    const syncRes = await runSyncCommand(sharedDir);
    expect(syncRes.protectedPaths).toContain('docs/architecture.md');
    expect(fs.readFileSync(path.join(sharedDir, 'docs/architecture.md'), 'utf8')).toBe('# Human Edited Architecture\n');
    const strictSync = await runSyncCommand(sharedDir, { strict: true });
    expect(strictSync.ok).toBe(false);
    expect(strictSync.exitCode).toBe(1);
  });
});
