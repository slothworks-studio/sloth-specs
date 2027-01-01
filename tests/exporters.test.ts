import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  buildWikiZipUint8Array,
  generateSingleFileMarkdown,
  generateWikiFiles,
} from '../src/engine/exporters';
import { createSampleProject } from '../src/model/sampleProject';

describe('Wiki ZIP & Single-File Markdown exporters', () => {
  it('generates the exact spec file tree inside a valid ZIP archive', async () => {
    const sample = createSampleProject();
    const zipBytes = await buildWikiZipUint8Array(sample);
    const loaded = await JSZip.loadAsync(zipBytes);
    const paths = Object.values(loaded.files)
      .filter((entry) => !entry.dir)
      .map((entry) => entry.name)
      .sort();

    const expectedCore = [
      'AGENTS.md',
      'docs/architecture.md',
      'docs/terminology.md',
      'docs/data-model.md',
      'docs/resources.md',
      'docs/roles.md',
      'docs/modules.md',
      'docs/ui-ux.md',
      'docs/design-system.md',
      'docs/traceability.md',
      'docs/features/FEAT-01-discover-nearby-sensors.md',
      'docs/features/FEAT-02-capture-field-reading.md',
      'docs/features/FEAT-03-sync-review-reports.md',
      'docs/wireframes/SHL-01-main-app-shell.svg',
      'docs/wireframes/SHL-02-auth-shell.svg',
      'docs/wireframes/CMP-01-nav-rail.svg',
      'docs/wireframes/CMP-02-sensor-list.svg',
      'docs/wireframes/CMP-03-capture-form.svg',
      'docs/wireframes/CMP-04-report-detail.svg',
      'docs/wireframes/CMP-05-sign-in-form.svg',
      'docs/wireframes/architecture-modules.svg',
      'docs/wireframes/data-model-er.svg',
      'docs/wireframes/system-overview.svg',
      'docs/assets/AST-01-field-dashboard-mockup.svg',
    ].sort();

    expect(paths).toEqual(expectedCore);

    const agents = await loaded.file('AGENTS.md')!.async('string');
    expect(agents).toContain('docs/terminology.md');

    const terminology = await loaded.file('docs/terminology.md')!.async('string');
    expect(terminology).toContain('| Term | Meaning |');
    expect(terminology).toContain('| **BLE** |');

    const dataModel = await loaded.file('docs/data-model.md')!.async('string');
    expect(dataModel).toContain('```mermaid\nerDiagram');

    const arch = await loaded.file('docs/architecture.md')!.async('string');
    expect(arch).toContain('```mermaid\nflowchart LR');
    expect(arch).toContain('Does NOT Own');
    expect(arch).toContain('./terminology.md');
    expect(arch).toContain('- **Authentication & Authorization:**');
    expect(arch).toContain('- **Security & Privacy:**');

    const uiux = await loaded.file('docs/ui-ux.md')!.async('string');
    expect(uiux).toContain('```mermaid\nflowchart TD');
    expect(uiux).toContain('./wireframes/SHL-01-main-app-shell.svg');

    const feat1 = await loaded.file('docs/features/FEAT-01-discover-nearby-sensors.md')!.async('string');
    expect(feat1).toContain('## Acceptance Criteria');
    expect(feat1).toContain('### Discovery');
    expect(feat1).toContain('- [ ] `REQ-01.1`');

    const designDoc = await loaded.file('docs/design-system.md')!.async('string');
    expect(designDoc).toContain('--color-primary-cyan');
    expect(designDoc).toContain('AST-01-field-dashboard-mockup.svg');

    const archSvg = await loaded.file('docs/wireframes/architecture-modules.svg')!.async('string');
    expect(archSvg.startsWith('<svg')).toBe(true);
    expect(archSvg).toContain('Tablet PWA');

    const svg1 = await loaded.file('docs/wireframes/SHL-01-main-app-shell.svg')!.async('string');
    expect(svg1.startsWith('<svg')).toBe(true);
    expect(svg1.endsWith('</svg>')).toBe(true);
  });

  it('produces a single-file Markdown spec with Mermaid blocks and ASCII layouts', () => {
    const sample = createSampleProject();
    const md = generateSingleFileMarkdown(sample);
    const files = generateWikiFiles(sample);
    expect(files.length).toBe(24);
    expect(md).toContain('# FieldNote Sensor Hub — Combined System Specification');
    expect(md).toContain('- [Terminology](#terminology)');
    expect(md).toContain('## Terminology');
    expect(md).toContain('| **BLE** |');
    expect(md).toContain('## Design System & Style Guide');
    expect(md).toContain('```mermaid\nflowchart LR');
    expect(md).toContain('```mermaid\nerDiagram');
    expect(md).toContain('```mermaid\nflowchart TD');
    expect(md).toContain('```text');
    expect(md).toContain('REQ-03.3');
  });

  it('exports terminology cleanly without linking @IDs and escapes table characters', () => {
    const emptyProj = createSampleProject();
    delete emptyProj.terminology;
    const emptyFiles = generateWikiFiles(emptyProj);
    const emptyTermMd = emptyFiles.find((f) => f.path === 'docs/terminology.md')!.content;
    expect(emptyTermMd).toContain('_No terminology defined yet._');

    const escapedProj = createSampleProject();
    escapedProj.terminology = [
      { id: 'term-a', term: 'Foo | Bar', meaning: 'Line 1\nLine 2 referencing @SCH-01 as plain text' },
      { id: 'term-blank', term: '   ', meaning: '' },
    ];
    const escapedFiles = generateWikiFiles(escapedProj);
    const escapedTermMd = escapedFiles.find((f) => f.path === 'docs/terminology.md')!.content;
    expect(escapedTermMd).toContain('| **Foo \\| Bar** | Line 1<br />Line 2 referencing @SCH-01 as plain text |');
    expect(escapedTermMd).not.toContain('data-model.md#sch-01');
    expect(escapedTermMd).not.toContain('| **—** | — |');
  });
});
