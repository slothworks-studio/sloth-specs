import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  buildWikiZipUint8Array,
  generateSingleFileMarkdown,
  generateWikiFiles,
  SLOTH_SPECS_GENERATED_MARKER,
  SLOTH_SPECS_START,
  stripManagedAgentsMd,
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
      'docs/scripts.md',
      'docs/data-model.md',
      'docs/resources.md',
      'docs/roles.md',
      'docs/modules.md',
      'docs/ui-ux.md',
      'docs/design-system.md',
      'docs/traceability.md',
      'docs/sloth-specs.json',
      'docs/features/FEAT-01.json',
      'docs/features/FEAT-02.json',
      'docs/features/FEAT-03.json',
      'docs/features/FEAT-04.json',
      'docs/components/CMP-01.json',
      'docs/components/CMP-02.json',
      'docs/components/CMP-03.json',
      'docs/components/CMP-04.json',
      'docs/shells/SHL-01.json',
      'docs/shells/SHL-02.json',
      'docs/pages/DOC-01-keyboard-shortcuts.md',
      'docs/pages/DOC-02-precision-formatting-rules.md',
      'docs/features/FEAT-01-basic-arithmetic-evaluation.md',
      'docs/features/FEAT-02-keyboard-clipboard-ergonomics.md',
      'docs/features/FEAT-03-calculation-history-tape.md',
      'docs/features/FEAT-04-recall-past-result.md',
      'docs/wireframes/SHL-01-calculator-window.svg',
      'docs/wireframes/SHL-02-compact-mini-mode.svg',
      'docs/wireframes/CMP-01-display-toolbar.svg',
      'docs/wireframes/CMP-02-arithmetic-keypad.svg',
      'docs/wireframes/CMP-03-history-tape-panel.svg',
      'docs/wireframes/CMP-04-keyboard-shortcuts-modal.svg',
      'docs/wireframes/architecture-modules.svg',
      'docs/wireframes/data-model-er.svg',
      'docs/wireframes/system-overview.svg',
      'docs/assets/AST-01-calculator-layout-mockup.svg',
    ].sort();

    expect(paths).toEqual(expectedCore);

    const agents = await loaded.file('AGENTS.md')!.async('string');
    expect(agents).toContain(SLOTH_SPECS_START);
    expect(agents).toContain('docs/terminology.md');
    expect(agents).toContain('docs/scripts.md');
    expect(agents).toContain('docs/pages/DOC-01-keyboard-shortcuts.md');
    expect(agents).toContain('docs/sloth-specs.json');
    expect(agents).toContain('Canonical JSON Edit Checklist');
    expect(agents).toContain('sloth-specs validate');
    expect(agents).toContain('https://specs.slothworks.studio/#p=rustcalc&id=REQ-01.1');

    const canonicalRaw = await loaded.file('docs/sloth-specs.json')!.async('string');
    const canonical = JSON.parse(canonicalRaw) as {
      $schema?: string;
      layout?: string;
      schemaVersion: number;
      features?: unknown;
      components?: unknown;
      shells?: unknown;
      designSystem?: { assets: Array<Record<string, unknown>> };
    };
    expect(canonical.$schema).toBe('https://specs.slothworks.studio/schema/v6.json');
    expect(canonical.schemaVersion).toBe(6);
    expect(canonical.layout).toBe('split');
    expect(canonical.features).toBeUndefined();
    expect(canonical.components).toBeUndefined();
    expect(canonical.shells).toBeUndefined();
    expect(canonical.designSystem?.assets[0].assetPath).toBe('docs/assets/AST-01-calculator-layout-mockup.svg');
    expect('dataUrl' in (canonical.designSystem?.assets[0] ?? {})).toBe(false);

    const feat1Split = JSON.parse(await loaded.file('docs/features/FEAT-01.json')!.async('string')) as Record<string, unknown>;
    expect(feat1Split.id).toBe('FEAT-01');
    expect(feat1Split.kind).toBe('ui');
    expect(feat1Split.sortOrder).toBe(0);
    // Keys are deterministically sorted
    const keys = Object.keys(feat1Split);
    expect(keys).toEqual([...keys].sort((a, b) => a.localeCompare(b)));

    const terminology = await loaded.file('docs/terminology.md')!.async('string');
    expect(terminology).toContain('| Term | Meaning |');
    expect(terminology).toContain('| **Accumulator** |');

    const scripts = await loaded.file('docs/scripts.md')!.async('string');
    expect(scripts).toContain('## SCR-01: Run Desktop App');
    expect(scripts).toContain('cargo run');
    expect(scripts).toContain('## SCR-02: Run Test Suite');

    const doc1 = await loaded.file('docs/pages/DOC-01-keyboard-shortcuts.md')!.async('string');
    expect(doc1).toContain('# DOC-01: Keyboard Shortcuts');
    expect(doc1).toContain('../resources.md#res-01');

    const dataModel = await loaded.file('docs/data-model.md')!.async('string');
    expect(dataModel).toContain('```mermaid\nerDiagram');

    const arch = await loaded.file('docs/architecture.md')!.async('string');
    expect(arch.startsWith(`${SLOTH_SPECS_GENERATED_MARKER}\n`)).toBe(true);
    expect(arch).toContain('```mermaid\nflowchart LR');
    expect(arch).toContain('Does NOT Own');
    expect(arch).toContain('./terminology.md');
    expect(arch).toContain('./scripts.md');

    const uiux = await loaded.file('docs/ui-ux.md')!.async('string');
    expect(uiux).toContain('```mermaid\nflowchart TD');
    expect(uiux).toContain('./wireframes/SHL-01-calculator-window.svg');

    const feat1 = await loaded.file('docs/features/FEAT-01-basic-arithmetic-evaluation.md')!.async('string');
    expect(feat1).toContain('## Acceptance Criteria');
    expect(feat1).toContain('### Input');
    expect(feat1).toContain('- [ ] `REQ-01.1`');

    const designDoc = await loaded.file('docs/design-system.md')!.async('string');
    expect(designDoc).toContain('--color-equals-cyan');
    expect(designDoc).toContain('AST-01-calculator-layout-mockup.svg');

    const archSvg = await loaded.file('docs/wireframes/architecture-modules.svg')!.async('string');
    expect(archSvg.startsWith('<svg')).toBe(true);
    expect(archSvg).toContain('rustcalc-ui');

    const svg1 = await loaded.file('docs/wireframes/SHL-01-calculator-window.svg')!.async('string');
    expect(svg1.startsWith('<svg')).toBe(true);
    expect(svg1).toContain(SLOTH_SPECS_GENERATED_MARKER);
    expect(svg1.endsWith('</svg>')).toBe(true);
  });

  it('supports branded docsDir prefixing and strips standalone markers cleanly', async () => {
    const sample = { ...createSampleProject(), docsDir: 'docs/sloth-specs' };
    const files = generateWikiFiles(sample);
    expect(files.some((f) => f.path === 'docs/sloth-specs/sloth-specs.json')).toBe(true);
    expect(files.some((f) => f.path === 'docs/sloth-specs/architecture.md')).toBe(true);
    expect(files.some((f) => f.path === 'docs/sloth-specs/assets/AST-01-calculator-layout-mockup.svg')).toBe(true);
    const agents = files.find((f) => f.path === 'AGENTS.md')!.content;
    expect(agents).toContain('docs/sloth-specs/sloth-specs.json');
    expect(agents).toContain('docs/sloth-specs/features/');
    const canonical = JSON.parse(files.find((f) => f.path === 'docs/sloth-specs/sloth-specs.json')!.content);
    expect(canonical.docsDir).toBe('docs/sloth-specs');
    expect(canonical.designSystem.assets[0].assetPath).toBe('docs/sloth-specs/assets/AST-01-calculator-layout-mockup.svg');

    // stripManagedAgentsMd keeps user rules and marks empty files removable
    const strippedKeep = stripManagedAgentsMd(`# Team Rules\n- Keep me.\n\n${agents}\n## Footer\n- Also keep.\n`);
    expect(strippedKeep.stripped).toBe(true);
    expect(strippedKeep.removedEntireFile).toBe(false);
    expect(strippedKeep.content).toContain('# Team Rules');
    expect(strippedKeep.content).toContain('## Footer');
    expect(strippedKeep.content).not.toContain(SLOTH_SPECS_START);

    const strippedEmpty = stripManagedAgentsMd(agents);
    expect(strippedEmpty.removedEntireFile).toBe(true);
    expect(strippedEmpty.content).toBe('');

    const untouched = stripManagedAgentsMd('# Custom Only\n- No markers here.\n');
    expect(untouched.stripped).toBe(false);
    expect(untouched.removedEntireFile).toBe(false);
  });

  it('produces standalone ejected ZIP omitting docs/sloth-specs.json and sloth-specs markers', async () => {
    const sample = createSampleProject();
    const zipBytes = await buildWikiZipUint8Array(sample, { standalone: true });
    const loaded = await JSZip.loadAsync(zipBytes);
    expect(loaded.file('docs/sloth-specs.json')).toBeNull();
    const agents = await loaded.file('AGENTS.md')!.async('string');
    expect(agents).not.toContain(SLOTH_SPECS_START);
    expect(agents).not.toContain(SLOTH_SPECS_GENERATED_MARKER);
    expect(agents).not.toContain('docs/sloth-specs.json');
    expect(agents).not.toContain('Working with Sloth Specs');
    expect(agents).not.toContain('Canonical JSON Edit Checklist');
    expect(agents).not.toContain('.sloth-specs/work-queue.json');
    expect(agents).toContain('docs/scripts.md');
    expect(agents).toContain('docs/pages/DOC-01-keyboard-shortcuts.md');
    const arch = await loaded.file('docs/architecture.md')!.async('string');
    expect(arch).not.toContain(SLOTH_SPECS_GENERATED_MARKER);
  });

  it('renders checked checkboxes for done, deferred, proposed, and superseded requirements with replacedBy in FEAT-XX.md', () => {
    const sample = createSampleProject();
    const feat3 = sample.features.find((f) => f.id === 'FEAT-03')!;
    feat3.kind = 'library';
    feat3.requirements[0].status = 'done';
    feat3.requirements[1].status = 'superseded';
    feat3.requirements[1].replacedBy = ['REQ-03.1'];
    feat3.requirements[2].status = 'deferred';
    const files = generateWikiFiles(sample);
    const feat3Md = files.find((f) => f.path === 'docs/features/FEAT-03-calculation-history-tape.md')!.content;
    expect(feat3Md).toContain('- **Kind:** `library`');
    expect(feat3Md).toContain('- [x] `REQ-03.1` implemented and verified.');
    expect(feat3Md).toContain('*(done)*');
    expect(feat3Md).toContain('~~`REQ-03.2`~~');
    expect(feat3Md).toContain('*(superseded — replaced by [`REQ-03.1`]');
    expect(feat3Md).toContain('- [ ] `REQ-03.3` _(deferred — out of current build scope)_.');
    expect(feat3Md).toContain('*(deferred)*');
  });

  it('exports HTML Prototype assets as UTF-8 .html files linked (not embedded) in Markdown', () => {
    const sample = createSampleProject();
    const protoHtml = '<!doctype html><html><body>Proto</body></html>';
    sample.designSystem!.assets.push({
      id: 'AST-02',
      title: 'Layout Proto',
      kind: 'Prototype',
      filename: 'proto.html',
      mimeType: 'text/html',
      dataUrl: `data:text/html;charset=utf-8,${encodeURIComponent(protoHtml)}`,
      byteSize: protoHtml.length,
    });
    sample.shells[0].assetIds = [...(sample.shells[0].assetIds ?? []), 'AST-02'];
    const files = generateWikiFiles(sample);
    const htmlFile = files.find((f) => f.path === 'docs/assets/AST-02-layout-proto.html');
    expect(htmlFile?.kind).toBe('html');
    expect(htmlFile?.content).toBe(protoHtml);
    const dsMd = files.find((f) => f.path === 'docs/design-system.md')!.content;
    expect(dsMd).toContain('[Open HTML Prototype](./assets/AST-02-layout-proto.html)');
    expect(dsMd).not.toContain('![Layout Proto](./assets/AST-02-layout-proto.html)');
    const uiMd = files.find((f) => f.path === 'docs/ui-ux.md')!.content;
    expect(uiMd).toContain('[AST-02 — Layout Proto (HTML Prototype)](./assets/AST-02-layout-proto.html)');
  });

  it('produces a single-file Markdown spec with Mermaid blocks, scripts, pages, and ASCII layouts', () => {
    const sample = createSampleProject();
    const md = generateSingleFileMarkdown(sample);
    const files = generateWikiFiles(sample);
    expect(files.length).toBe(38);
    expect(md).toContain('# RustCalc — Combined System Specification');
    expect(md).toContain('- [Terminology](#terminology)');
    expect(md).toContain('- [Scripts & Utilities](#scripts--utilities)');
    expect(md).toContain('- [Additional Pages](#additional-pages)');
    expect(md).toContain('## Terminology');
    expect(md).toContain('| **Accumulator** |');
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
