import JSZip from 'jszip';
import {
  CURRENT_SCHEMA_VERSION,
  type BlockAction,
  type SlothSpecsProject,
  type ShellDef,
  type ComponentDef,
} from '../model/types';
import {
  assetPathForDocsDir,
  DEFAULT_DOCS_DIR,
  formatFunctionSignature,
  formatTypeRef,
  normalizeDocsDir,
  slugify,
  specPathForDocsDir,
} from '../model/ids';
import { GRID_DIMS } from '../model/grid';
import {
  AUDIT_RULE_LABELS,
  buildTraceabilityIndex,
  buildTraceabilityMatrix,
  MENTION_REGEX,
} from './traceability';
import {
  generateModuleArchitectureDiagram,
  generateNavigationFlowchart,
  generateSchemaErDiagram,
} from './mermaid';
import { renderComponentToSvg, renderShellToSvg } from './svgWireframe';
import {
  buildSystemGraph,
  computeGraphLayout,
  DEFAULT_SYSTEM_GRAPH_KINDS,
} from './graphLayout';
import { renderGraphToSvg } from './graphSvg';
import {
  assetExportFilename,
  computeContrastRatio,
  contrastGrade,
  dataUrlToBytes,
  decodeHtmlAssetContent,
  formatByteSize,
  generateDesignSystemCss,
  isHtmlAsset,
} from './designSystem';

import { buildEntityDeepLink, normalizeSpecAppUrl } from '../model/deepLinks';

export const SLOTH_SPECS_START = '<!-- sloth-specs:start -->';
export const SLOTH_SPECS_END = '<!-- sloth-specs:end -->';
export const SLOTH_SPECS_GENERATED_MARKER = '<!-- sloth-specs:generated -->';

export interface ExportFile {
  path: string;
  content: string;
  kind: 'markdown' | 'svg' | 'binary' | 'json' | 'html';
  dataUrl?: string;
}

/**
 * Recursively sorts object keys lexicographically so JSON diffs stay minimal and deterministic.
 */
export function stableSortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stableSortKeys(item));
  }
  if (value && typeof value === 'object') {
    const src = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(src).sort((a, b) => a.localeCompare(b))) {
      const v = src[key];
      if (v === undefined) continue;
      sorted[key] = stableSortKeys(v);
    }
    return sorted;
  }
  return value;
}

export function stableJsonStringify(value: unknown): string {
  return `${JSON.stringify(stableSortKeys(value), null, 2)}\n`;
}

export interface WikiExportOptions {
  standalone?: boolean;
  includeCanonicalJson?: boolean;
  baseUrl?: string;
  docsDir?: string;
}

export function markGeneratedMarkdown(content: string): string {
  if (content.startsWith(`${SLOTH_SPECS_GENERATED_MARKER}\n`)) return content;
  return `${SLOTH_SPECS_GENERATED_MARKER}\n${content}`;
}

export function markGeneratedSvg(svg: string): string {
  if (svg.includes(SLOTH_SPECS_GENERATED_MARKER)) return svg;
  const openTagEnd = svg.indexOf('>');
  if (openTagEnd === -1) return svg;
  return `${svg.slice(0, openTagEnd + 1)}\n${SLOTH_SPECS_GENERATED_MARKER}${svg.slice(openTagEnd + 1)}`;
}

export function featureFilename(id: string, title: string): string {
  return `${id}-${slugify(title)}.md`;
}

export function pageFilename(id: string, title: string): string {
  return `${id}-${slugify(title)}.md`;
}

function wireframeFilename(id: string, title: string): string {
  return `${id}-${slugify(title)}.svg`;
}

function formatActionSummary(action?: BlockAction): string {
  if (!action) return '—';
  switch (action.type) {
    case 'load_component':
      return `Load ${action.componentId} into ${action.targetAreaId}${action.targetShellId ? ` (${action.targetShellId})` : ''}`;
    case 'switch_shell':
      return `Switch to ${action.targetShellId}`;
    case 'open_modal':
      return `Open modal ${action.componentId}`;
    case 'call_resource':
      return `Call \`${action.resourceRef}()\``;
  }
}

function resolveMentionsToWikiLinks(
  text: string,
  project: SlothSpecsProject,
  fromSubdir: boolean | 'features' | 'pages',
): string {
  if (!text) return '';
  const subdir = fromSubdir === true ? 'features' : fromSubdir === false ? null : fromSubdir;
  const prefix = subdir ? '../' : './';
  const featMap = new Map(project.features.map((f) => [f.id, f]));
  const pageMap = new Map((project.pages ?? []).map((p) => [p.id, p]));
  return text.replace(new RegExp(MENTION_REGEX.source, 'g'), (_full, id: string) => {
    const anchor = id.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (id.startsWith('SCH-')) return `[\`${id}\`](${prefix}data-model.md#${anchor})`;
    if (id.startsWith('RES-')) {
      const parent = id.split('.')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-');
      return `[\`${id}\`](${prefix}resources.md#${parent})`;
    }
    if (id.startsWith('ROLE-')) return `[\`${id}\`](${prefix}roles.md#${anchor})`;
    if (id.startsWith('FEAT-')) {
      const f = featMap.get(id);
      if (f) {
        const target =
          subdir === 'features'
            ? `./${featureFilename(f.id, f.title)}`
            : `${prefix}features/${featureFilename(f.id, f.title)}`;
        return `[\`${id}\`](${target})`;
      }
      return `\`${id}\``;
    }
    if (id.startsWith('REQ-')) {
      const m = /^REQ-(\d+)\./.exec(id);
      const feat = m ? featMap.get(`FEAT-${m[1]}`) : undefined;
      if (feat) {
        const target =
          subdir === 'features'
            ? `./${featureFilename(feat.id, feat.title)}#${anchor}`
            : `${prefix}features/${featureFilename(feat.id, feat.title)}#${anchor}`;
        return `[\`${id}\`](${target})`;
      }
      return `\`${id}\``;
    }
    if (id.startsWith('DOC-')) {
      const p = pageMap.get(id);
      if (p) {
        const target =
          subdir === 'pages'
            ? `./${pageFilename(p.id, p.title || p.id)}`
            : `${prefix}pages/${pageFilename(p.id, p.title || p.id)}`;
        return `[\`${id}\`](${target})`;
      }
      return `\`${id}\``;
    }
    if (id.startsWith('SCR-')) {
      return `[\`${id}\`](${prefix}scripts.md#${anchor})`;
    }
    if (id.startsWith('SHL-') || id.startsWith('CMP-')) {
      return `[\`${id}\`](${prefix}ui-ux.md#${anchor})`;
    }
    if (id.startsWith('MOD-')) return `[\`${id}\`](${prefix}modules.md#${anchor})`;
    if (id.startsWith('ADR-')) return `[\`${id}\`](${prefix}architecture.md#${anchor})`;
    if (id.startsWith('CLR-') || id.startsWith('TOK-') || id.startsWith('RULE-') || id.startsWith('AST-')) {
      return `[\`${id}\`](${prefix}design-system.md#${anchor})`;
    }
    return `\`${id}\``;
  });
}

function buildCompactAsciiGrid(
  density: 'sm' | 'md' | 'lg',
  items: Array<{ x: number; y: number; w: number; h: number; tag: string }>,
): string {
  const { cols, rows } = GRID_DIMS[density];
  const grid: string[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => '.'));
  for (const item of items) {
    const ch = item.tag.slice(0, 1).toUpperCase() || '#';
    for (let y = item.y; y < Math.min(rows, item.y + item.h); y += 1) {
      for (let x = item.x; x < Math.min(cols, item.x + item.w); x += 1) {
        grid[y][x] = ch;
      }
    }
  }
  return grid.map((row) => row.join('')).join('\n');
}

function escapeMdCell(value: string): string {
  return value.trim().replace(/\|/g, '\\|').replace(/\r?\n/g, '<br />');
}

function buildTerminologyMd(project: SlothSpecsProject): string {
  const entries = (project.terminology ?? []).filter(
    (entry) => entry.term.trim().length > 0 || entry.meaning.trim().length > 0,
  );
  const body =
    entries.length > 0
      ? [
          '| Term | Meaning |',
          '| :--- | :--- |',
          ...entries.map(
            (entry) =>
              `| **${escapeMdCell(entry.term) || '—'}** | ${escapeMdCell(entry.meaning) || '—'} |`,
          ),
        ].join('\n')
      : '_No terminology defined yet._';

  return [`# ${project.name} — Terminology`, '', body, ''].join('\n');
}

function buildScriptsMd(project: SlothSpecsProject): string {
  const scripts = project.scripts ?? [];
  const body =
    scripts.length > 0
      ? scripts
          .map((s) => {
            const lines: string[] = [
              `## ${s.id}: ${s.name || 'Untitled Script'}`,
              s.usage.trim() ? `- **Usage:** ${s.usage.trim()}` : '',
              '',
              '```sh',
              s.command.trim() || '# (command not set)',
              '```',
            ];
            if (s.parameters && s.parameters.trim()) {
              lines.push('', '**Parameters / Options**', '', '```text', s.parameters.trim(), '```');
            }
            if (s.notes.trim()) {
              lines.push('', resolveMentionsToWikiLinks(s.notes, project, false));
            }
            return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
          })
          .join('\n\n')
      : '_No scripts or utilities documented yet._';

  return [`# ${project.name} — Scripts & Utilities`, '', body, ''].join('\n');
}

function buildPageMd(project: SlothSpecsProject, pageId: string): string {
  const page = (project.pages ?? []).find((p) => p.id === pageId)!;
  const lines: string[] = [
    `# ${page.id}: ${page.title || 'Untitled Page'}`,
    '',
    page.summary.trim() ? `> ${resolveMentionsToWikiLinks(page.summary.trim(), project, 'pages')}` : '',
    '',
    resolveMentionsToWikiLinks(page.content || '_No content yet._', project, 'pages'),
    '',
  ];
  return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
}

export function buildAgentsMd(
  project: SlothSpecsProject,
  options?: { standalone?: boolean; baseUrl?: string; docsDir?: string },
): string {
  const standalone = options?.standalone === true;
  const docsDir = normalizeDocsDir(options?.docsDir ?? project.docsDir);
  const specPath = specPathForDocsDir(docsDir);
  const baseUrl = normalizeSpecAppUrl(options?.baseUrl ?? project.specAppUrl);
  const exampleReq =
    project.features.flatMap((f) => f.requirements)[0]?.id ??
    project.features[0]?.id ??
    'REQ-01.1';
  const exampleLink = buildEntityDeepLink(project.slug || 'project', exampleReq, baseUrl);

  const featLines = project.features
    .map((f) => `- [${f.id} — ${f.title}](${docsDir}/features/${featureFilename(f.id, f.title)}) (\`${f.priority}\`)`)
    .join('\n');
  const scriptLines = (project.scripts ?? [])
    .map((s) => `- [\`${s.id}\` — ${s.name || 'Untitled Script'}](${docsDir}/scripts.md#${s.id.toLowerCase()})${s.usage.trim() ? ` — ${s.usage.trim()}` : ''}${s.command.trim() ? ` (\`${s.command.trim()}\`)` : ''}`)
    .join('\n');
  const pageLines = (project.pages ?? [])
    .map((p) => `- [${p.id} — ${p.title || 'Untitled Page'}](${docsDir}/pages/${pageFilename(p.id, p.title || p.id)})${p.summary.trim() ? ` — ${p.summary.trim()}` : ''}`)
    .join('\n');

  const lines: string[] = [
    ...(standalone ? [] : [SLOTH_SPECS_START]),
    `# ${project.name} — Agent Instructions`,
    '',
    '## Source of Truth',
    `- Read [${docsDir}/architecture.md](${docsDir}/architecture.md) first as the authoritative architecture, module boundary, and decision record.`,
    `- Read [${docsDir}/terminology.md](${docsDir}/terminology.md) for project-specific terminology and definitions.`,
    `- Read [${docsDir}/scripts.md](${docsDir}/scripts.md) for project utility scripts, dev commands, and deployment steps.`,
    `- Follow [${docsDir}/data-model.md](${docsDir}/data-model.md) for all data shapes (\`ref(SCH-XX)\` — never duplicate embedded schemas).`,
    `- Follow [${docsDir}/resources.md](${docsDir}/resources.md) for typed external API/sensor/service contracts.`,
    `- Follow [${docsDir}/ui-ux.md](${docsDir}/ui-ux.md) and \`${docsDir}/wireframes/*.svg\` for coarse shell layouts and click-through navigation.`,
    `- Follow [${docsDir}/design-system.md](${docsDir}/design-system.md) for color palette, custom tokens, design rules, and \`${docsDir}/assets/*\` reference mockups.`,
    `- Check [${docsDir}/traceability.md](${docsDir}/traceability.md) to verify every feature, schema, resource, role, component, and module aligns.`,
    ...(standalone
      ? []
      : [
          `- Structured canonical spec: [\`${specPath}\`](${specPath}).`,
        ]),
    '',
    ...(standalone
      ? []
      : [
          '## Working with Sloth Specs',
          `- **Split JSON layout is the canonical editable spec.** Keep project-level metadata (overview, terminology, pages, scripts, schemas, resources, roles, modules, designSystem, counters) in [\`${specPath}\`](${specPath}) with \`"layout": "split"\`. Each feature, component, and shell lives in its own pretty-printed, sorted-key JSON file:`,
          `  - Features & requirements: \`${docsDir}/features/FEAT-XX.json\``,
          `  - Components: \`${docsDir}/components/CMP-XX.json\``,
          `  - Shells: \`${docsDir}/shells/SHL-XX.json\``,
          `  - Preserve stable IDs, never reuse deleted IDs, and keep keys sorted (single-file \`${specPath}\` is still read for backwards compatibility).`,
          `- **Do not hand-edit generated views** (\`${docsDir}/wireframes/*.svg\`, \`${docsDir}/traceability.md\`, or Mermaid diagrams in \`${docsDir}/*.md\`). Sloth Specs reloads the split JSON files and regenerates changed docs automatically.`,
          `- **Always deep-link IDs in conversation:** When discussing requirements, rules, schemas, scripts, or ADRs — especially when flagging a contradiction or asking for a decision — format IDs as clickable links using \`${baseUrl}/#p=${project.slug || 'project'}&id=<ID>\` (e.g., [\`${exampleReq}\`](${exampleLink})).`,
          `- **Keep scripts up to date:** Whenever you add or modify helper scripts, build commands, CI jobs, or deploy commands, update the \`scripts\` array in \`${specPath}\` (\`SCR-XX\`, free-text \`usage\`).`,
          '- **Do not edit outside the `sloth-specs` markers** when updating generated sections; custom project rules outside the markers are preserved.',
          '',
          '### Canonical JSON Edit Checklist',
          '- **Parallel-agent counters:** In split layout, avoid editing `counters` in `' + specPath + '` on feature branches to prevent merge conflicts — lagging `counters` are only a **warning** in `sloth-specs validate` and are auto-repaired by `sloth-specs sync` and browser reload. When adding IDs, pick an unused number higher than existing files (zero-padded requirement keys: `"REQ:05"` for `FEAT-05`; `"AREA"` for shell areas).',
          `- **5-state lifecycle \`status\` + \`replacedBy\`:** Features, requirements, components, and shells share \`status: "proposed" | "open" | "done" | "deferred" | "superseded"\`. Use \`"proposed"\` for newly drafted items awaiting review; flip verified items to \`"done"\` so \`${docsDir}/features/*.md\` renders \`- [x]\`; use \`"deferred"\` to suppress unlinked/unmounted/unassigned warnings; when setting \`"superseded"\`, populate \`replacedBy: ["<ID>", ...]\` (empty \`replacedBy\` is an audit error).`,
          '- **Feature `kind`:** Set optional `kind: "ui" | "library" | "concept"` (default `"ui"`) on `FEAT-XX`. `library` and `concept` features skip the "no linked UI component" warning as long as they are owned by a `MOD-XX`.',
          '- **Zero-warning traceability:** Add new `FEAT-XX` IDs to both owning `MOD-XX.featureIds` and `SHL-XX.featureIds` (plus `shellIds`/`componentIds`/`resourceIds` on modules); link active `ui` `REQ-XX.Y` to a `CMP-XX` or `RES-XX[.fn]`; mount every active `CMP-XX` in a shell area, nav rule, slot, or click-through action.',
          `- **Externalized assets (incl. HTML Prototypes):** Store images, SVGs, and interactive \`.html\` prototypes (\`kind: "Prototype"\`, \`mimeType: "text/html"\`) under \`${docsDir}/assets/\` and reference them with \`assetPath: "${docsDir}/assets/AST-XX-..."\` in \`${specPath}\` — do not inline base64 \`dataUrl\` blobs.`,
          `- **Overwrite protection:** Generated Markdown/SVG files carry \`${SLOTH_SPECS_GENERATED_MARKER}\`. Sloth Specs refuses to overwrite unmarked hand-written files; keep custom docs separate or set \`"docsDir": "docs/sloth-specs"\`.`,
          '- **Timestamps:** Format `updatedAt` as ISO-8601 UTC (`YYYY-MM-DDTHH:mm:ss.sssZ`).',
          '- **Local work queue:** If `.sloth-specs/work-queue.json` exists (gitignored), update `WI-XX` `status` and `resolutionNote` directly there; never commit `.sloth-specs/`.',
          '- **Validate & sync locally:** Run `sloth-specs validate` to check schema, counters, asset paths, and the 8-rule Health Audit, or `sloth-specs sync` to validate, repair counters, and regenerate Markdown, SVGs, split JSON files, and fenced `AGENTS.md`.',
          '',
        ]),
    '## Execution Guidelines',
    '1. Build in **vertical slices**, implementing one Feature (`FEAT-XX`) end-to-end at a time with tests.',
    '2. Keep stable IDs (`SCH-XX`, `RES-XX`, `ROLE-XX`, `FEAT-XX`, `REQ-XX.Y`, `SHL-XX`, `CMP-XX`, `MOD-XX`, `ADR-XX`) referenced in code comments or commit notes where helpful.',
    `3. Respect each module's **"Does NOT own"** boundary in [${docsDir}/modules.md](${docsDir}/modules.md).`,
    ...(standalone
      ? [`4. Keep [${docsDir}/scripts.md](${docsDir}/scripts.md) updated whenever helper scripts, test commands, or deploy steps change.`]
      : []),
    '',
    '## Scripts & Utilities',
    scriptLines || '- (No scripts documented yet.)',
    '',
    '## Feature Specs',
    featLines || '- (No features defined yet.)',
    '',
    '## Additional Details',
    pageLines || '- (No additional pages defined yet.)',
    ...(standalone ? [''] : ['', SLOTH_SPECS_END, '']),
  ];

  return lines.join('\n');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const MANAGED_BLOCK_RE = new RegExp(
  `${escapeRegExp(SLOTH_SPECS_START)}[\\s\\S]*?${escapeRegExp(SLOTH_SPECS_END)}`,
);

/**
 * Merges a generated managed AGENTS.md block into an existing file without wiping
 * user-authored rules outside the sloth-specs markers.
 */
export function mergeManagedAgentsMd(
  existingContent: string | null | undefined,
  managedAgentsMd: string,
): string {
  const managed = managedAgentsMd.trim();
  if (!existingContent || !existingContent.trim()) {
    return `${managed}\n`;
  }
  if (MANAGED_BLOCK_RE.test(existingContent)) {
    return `${existingContent.replace(MANAGED_BLOCK_RE, managed).replace(/\s+$/, '')}\n`;
  }
  return `${existingContent.replace(/\s+$/, '')}\n\n${managed}\n`;
}

/**
 * Replaces the managed sloth-specs block (or full generated AGENTS.md) with a
 * standalone version that drops all sloth-specs references while keeping user rules.
 */
export function ejectAgentsMdContent(
  existingContent: string | null | undefined,
  project: SlothSpecsProject,
  options?: { docsDir?: string },
): string {
  const standaloneBlock = buildAgentsMd(project, {
    standalone: true,
    docsDir: options?.docsDir ?? project.docsDir,
  }).trim();
  if (!existingContent || !existingContent.trim()) {
    return `${standaloneBlock}\n`;
  }
  if (MANAGED_BLOCK_RE.test(existingContent)) {
    return `${existingContent.replace(MANAGED_BLOCK_RE, standaloneBlock).replace(/\s+$/, '')}\n`;
  }
  // If no markers exist, only overwrite if the file clearly starts with our generated heading
  if (existingContent.trimStart().startsWith(`# ${project.name} — Agent Instructions`)) {
    return `${standaloneBlock}\n`;
  }
  return `${existingContent.replace(/\s+$/, '')}\n\n${standaloneBlock}\n`;
}

/**
 * Removes ONLY the fenced Sloth Specs instruction block from AGENTS.md,
 * leaving every non-Sloth-Specs rule/section untouched.
 */
export function stripManagedAgentsMd(
  existingContent: string | null | undefined,
): { content: string; removedEntireFile: boolean; stripped: boolean } {
  if (!existingContent) {
    return { content: '', removedEntireFile: false, stripped: false };
  }
  if (!MANAGED_BLOCK_RE.test(existingContent)) {
    return { content: existingContent, removedEntireFile: false, stripped: false };
  }
  const remaining = existingContent
    .replace(MANAGED_BLOCK_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!remaining) {
    return { content: '', removedEntireFile: true, stripped: true };
  }
  return { content: `${remaining}\n`, removedEntireFile: false, stripped: true };
}

function buildArchitectureMd(project: SlothSpecsProject): string {
  const modArchDiagram = generateModuleArchitectureDiagram(project);
  const stackItems = project.overview.stackItems ?? [];
  const legacyStack = project.overview.stack;
  const crossCuttingItems = project.overview.crossCuttingItems ?? [];
  const legacyCrossCutting = project.overview.crossCutting;

  const crossCuttingSection =
    crossCuttingItems.length > 0
      ? crossCuttingItems
          .map(
            (item) =>
              `- **${item.category}:** ${resolveMentionsToWikiLinks(item.details || '—', project, false)}`,
          )
          .join('\n')
      : legacyCrossCutting
        ? [
            `- **Authentication & Authorization:** ${resolveMentionsToWikiLinks(legacyCrossCutting.auth || '—', project, false)}`,
            `- **Error Handling & Retry:** ${resolveMentionsToWikiLinks(legacyCrossCutting.errorHandling || '—', project, false)}`,
            `- **Testing Strategy:** ${resolveMentionsToWikiLinks(legacyCrossCutting.testing || '—', project, false)}`,
            `- **Security & Privacy:** ${resolveMentionsToWikiLinks(legacyCrossCutting.security || '—', project, false)}`,
          ].join('\n')
        : '- _None listed._';

  const stackSection =
    stackItems.length > 0
      ? [
          '| Category | Product / Technology |',
          '| :--- | :--- |',
          ...stackItems.map((item) => `| ${item.category} | ${item.name || '—'} |`),
        ].join('\n')
      : legacyStack
        ? [
            '| Category | Product / Technology |',
            '| :--- | :--- |',
            `| Frontend | ${legacyStack.frontend || '—'} |`,
            `| Backend | ${legacyStack.backend || '—'} |`,
            `| Database / Storage | ${legacyStack.database || '—'} |`,
            `| Auth / Identity | ${legacyStack.auth || '—'} |`,
            `| Infrastructure / Deploy | ${legacyStack.deployment || '—'} |`,
          ].join('\n')
        : '_None listed._';

  const moduleRows =
    project.modules.length > 0
      ? project.modules
          .map((m) => {
            const owns = [
              ...m.featureIds,
              ...m.shellIds,
              ...m.componentIds,
              ...m.resourceIds,
            ].join(', ');
            return `| \`${m.id}\` ${m.title} | ${m.platform || '—'} | ${owns || '—'} | ${m.doesNotOwn || '—'} |`;
          })
          .join('\n')
      : '| — | — | — | — |';

  const adrSection =
    project.overview.decisions.length > 0
      ? project.overview.decisions
          .map(
            (d) =>
              `### ${d.id}: ${d.title}\n- **Decision:** ${resolveMentionsToWikiLinks(d.decision, project, false)}\n- **Rationale:** ${resolveMentionsToWikiLinks(d.rationale, project, false)}`,
          )
          .join('\n\n')
      : '_No architecture decision records captured yet._';

  const priorityRank = { must: 0, should: 1, nice: 2 };
  const orderedFeatures = [...project.features].sort(
    (a, b) => priorityRank[a.priority] - priorityRank[b.priority] || a.id.localeCompare(b.id),
  );
  const buildOrder =
    orderedFeatures.length > 0
      ? orderedFeatures
          .map(
            (f, i) =>
              `${i + 1}. [\`${f.id}\` — ${f.title}](./features/${featureFilename(f.id, f.title)}) (\`${f.priority}\`, ${f.requirements.length} reqs)`,
          )
          .join('\n')
      : '_No features defined yet._';

  return [
    `# ${project.name} — Architecture`,
    '',
    '## Project Summary',
    resolveMentionsToWikiLinks(project.overview.summary || '_No summary provided._', project, false),
    '',
    '## Tech Stack',
    stackSection,
    '',
    '## Non-Negotiables & Hard Constraints',
    project.overview.nonNegotiables.length > 0
      ? project.overview.nonNegotiables
          .map((n) => `- ${resolveMentionsToWikiLinks(n, project, false)}`)
          .join('\n')
      : '- _None listed._',
    '',
    '## Module Architecture Diagram',
    '![Module Architecture](./wireframes/architecture-modules.svg)',
    '',
    '```mermaid',
    modArchDiagram,
    '```',
    '',
    '## Module Responsibilities',
    '| Module | Platform | Owns | Does NOT Own |',
    '| :--- | :--- | :--- | :--- |',
    moduleRows,
    '',
    '## Cross-Cutting Concerns',
    crossCuttingSection,
    '',
    '## Decision Log (ADRs)',
    adrSection,
    '',
    '## Wiki Index',
    '- [terminology.md](./terminology.md) — Domain terms & definitions',
    '- [scripts.md](./scripts.md) — Project scripts, utilities & common commands',
    '- [data-model.md](./data-model.md) — Schemas & ER diagram',
    '- [resources.md](./resources.md) — External APIs, sensors, services & typed functions',
    '- [roles.md](./roles.md) — User roles & personas',
    '- [modules.md](./modules.md) — Deployable module details & dependencies',
    '- [ui-ux.md](./ui-ux.md) — Shells, components, nav flowchart & wireframe SVGs',
    '- [design-system.md](./design-system.md) — Palette, custom tokens, CSS variables, rules & assets',
    '- [traceability.md](./traceability.md) — Traceability matrix & Health Audit',
    ...(project.pages ?? []).map(
      (p) => `- [pages/${pageFilename(p.id, p.title || p.id)}](./pages/${pageFilename(p.id, p.title || p.id)}) — ${p.title || p.id}`,
    ),
    '',
    '## Recommended Feature Build Order',
    buildOrder,
    '',
  ].join('\n');
}

function buildDataModelMd(project: SlothSpecsProject): string {
  const schemaTitles: Record<string, string> = {};
  for (const s of project.schemas) schemaTitles[s.id] = s.title;

  const sections =
    project.schemas.length > 0
      ? project.schemas
          .map((s) => {
            const rows =
              s.props.length > 0
                ? s.props
                    .map(
                      (p) =>
                        `| \`${p.name}\` | \`${formatTypeRef(p.type, { schemaTitles })}\` | ${p.type.optional ? 'Yes' : 'No'} | ${p.notes ? resolveMentionsToWikiLinks(p.notes, project, false) : '—'} |`,
                    )
                    .join('\n')
                : '| _none_ | — | — | — |';
            return [
              `## ${s.id}: ${s.title}`,
              s.description ? resolveMentionsToWikiLinks(s.description, project, false) : '',
              '',
              '| Property | Type | Optional | Notes |',
              '| :--- | :--- | :--- | :--- |',
              rows,
            ].join('\n');
          })
          .join('\n\n')
      : '_No schemas defined yet._';

  return [
    `# ${project.name} — Data Model`,
    '',
    '> Schemas reference other schemas strictly via `ref(SCH-XX)` (never embedded copies).',
    '',
    '## Entity-Relationship Diagram',
    '![Schema Reference Graph](./wireframes/data-model-er.svg)',
    '',
    '```mermaid',
    generateSchemaErDiagram(project),
    '```',
    '',
    sections,
    '',
  ].join('\n');
}

function buildResourcesMd(project: SlothSpecsProject): string {
  const schemaTitles: Record<string, string> = {};
  for (const s of project.schemas) schemaTitles[s.id] = s.title;

  const body =
    project.resources.length > 0
      ? project.resources
          .map((r) => {
            const fnRows =
              r.functions.length > 0
                ? r.functions
                    .map((fn) => {
                      const sig = formatFunctionSignature(r, fn);
                      const inputs =
                        fn.inputs.length > 0
                          ? fn.inputs
                              .map((inp) => {
                                const typeStr = formatTypeRef(inp.type, { schemaTitles });
                                const link =
                                  inp.type.kind === 'ref' && inp.type.refSchemaId
                                    ? ` ([${inp.type.refSchemaId}](./data-model.md#${inp.type.refSchemaId.toLowerCase()}))`
                                    : '';
                                return `\`${inp.name}: ${typeStr}\`${link}`;
                              })
                              .join(', ')
                          : '—';
                      const ret = fn.returns
                        ? `\`${formatTypeRef(fn.returns, { schemaTitles })}\`${
                            fn.returns.kind === 'ref' && fn.returns.refSchemaId
                              ? ` ([${fn.returns.refSchemaId}](./data-model.md#${fn.returns.refSchemaId.toLowerCase()}))`
                              : ''
                          }`
                        : '`void`';
                      return `| \`${sig}\` | ${inputs} | ${ret} | ${resolveMentionsToWikiLinks(fn.description || '—', project, false)} |`;
                    })
                    .join('\n')
                : '| _none_ | — | — | — |';

            return [
              `## ${r.id}: ${r.title}`,
              `- **Kind:** \`${r.kind}\``,
              r.description ? `- **Description:** ${resolveMentionsToWikiLinks(r.description, project, false)}` : '',
              '',
              '| Signature | Inputs | Returns | Description |',
              '| :--- | :--- | :--- | :--- |',
              fnRows,
            ]
              .filter(Boolean)
              .join('\n');
          })
          .join('\n\n')
      : '_No resources defined yet._';

  return [`# ${project.name} — Resources & Interfaces`, '', body, ''].join('\n');
}

function buildRolesMd(project: SlothSpecsProject): string {
  const index = buildTraceabilityIndex(project);
  const body =
    project.roles.length > 0
      ? project.roles
          .map((role) => {
            const incoming = index.incoming.get(role.id) ?? [];
            const linkedFeatures = Array.from(
              new Set(incoming.filter((e) => e.fromKind === 'feature').map((e) => e.fromId)),
            );
            const linkedShells = Array.from(
              new Set(incoming.filter((e) => e.fromKind === 'shell').map((e) => e.fromId)),
            );
            return [
              `## ${role.id}: ${role.title}`,
              `- **Relationship:** ${resolveMentionsToWikiLinks(role.relationship || '—', project, false)}`,
              `- **Goals:** ${resolveMentionsToWikiLinks(role.goals || '—', project, false)}`,
              `- **Permissions:** ${resolveMentionsToWikiLinks(role.permissions || '—', project, false)}`,
              `- **Out of Scope:** ${resolveMentionsToWikiLinks(role.outOfScope || '—', project, false)}`,
              `- **Linked Features:** ${linkedFeatures.length > 0 ? linkedFeatures.join(', ') : '—'}`,
              `- **Linked Shells:** ${linkedShells.length > 0 ? linkedShells.join(', ') : '—'}`,
            ].join('\n');
          })
          .join('\n\n')
      : '_No roles defined yet._';

  return [`# ${project.name} — Roles & Personas`, '', body, ''].join('\n');
}

function buildModulesMd(project: SlothSpecsProject): string {
  const body =
    project.modules.length > 0
      ? project.modules
          .map((mod) => {
            const deps =
              mod.dependsOn.length > 0
                ? mod.dependsOn
                    .map((d) => `\`${d.moduleId}\`${d.via ? ` via ${d.via}` : ''}`)
                    .join(', ')
                : '—';
            return [
              `## ${mod.id}: ${mod.title}`,
              `- **Platform:** ${mod.platform || '—'}`,
              `- **Description:** ${resolveMentionsToWikiLinks(mod.description || '—', project, false)}`,
              `- **Does NOT Own:** ${resolveMentionsToWikiLinks(mod.doesNotOwn || '—', project, false)}`,
              `- **Features:** ${mod.featureIds.join(', ') || '—'}`,
              `- **Shells:** ${mod.shellIds.join(', ') || '—'}`,
              `- **Components:** ${mod.componentIds.join(', ') || '—'}`,
              `- **Resources:** ${mod.resourceIds.join(', ') || '—'}`,
              `- **Schemas:** ${mod.schemaIds.join(', ') || '—'}`,
              `- **Roles:** ${mod.roleIds.join(', ') || '—'}`,
              `- **Depends On:** ${deps}`,
            ].join('\n');
          })
          .join('\n\n')
      : '_No deployable modules defined yet._';

  return [
    `# ${project.name} — Deployable Modules`,
    '',
    '## Architecture Diagram',
    '![Module Architecture](./wireframes/architecture-modules.svg)',
    '',
    '```mermaid',
    generateModuleArchitectureDiagram(project),
    '```',
    '',
    body,
    '',
  ].join('\n');
}

function buildShellDocBlock(shl: ShellDef, project: SlothSpecsProject, includeSvgLink: boolean): string {
  const dims = GRID_DIMS[shl.density];
  const areaRows =
    shl.areas.length > 0
      ? shl.areas
          .map(
            (a) =>
              `| \`${a.id}\` | ${a.name} | \`(${a.x},${a.y}) ${a.w}×${a.h}\` | ${a.defaultComponentId ?? '—'} | ${a.featureIds.join(', ') || '—'} | ${a.schemaIds.join(', ') || '—'} |`,
          )
          .join('\n')
      : '| — | — | — | — | — | — |';
  const navRows =
    shl.navRules.length > 0
      ? shl.navRules
          .map(
            (n) =>
              `| ${n.trigger} | ${n.roleIds.join(', ') || 'All'} | ${n.targetShellId ?? '—'} | ${n.targetAreaId ?? '—'} | ${n.loadComponentId ?? '—'} | ${resolveMentionsToWikiLinks(n.notes || '—', project, false)} |`,
          )
          .join('\n')
      : '| — | — | — | — | — | — |';

  const svgFile = wireframeFilename(shl.id, shl.title);
  const visual = includeSvgLink
    ? `![${shl.id} ${shl.title}](./wireframes/${svgFile})`
    : [
        '```text',
        buildCompactAsciiGrid(
          shl.density,
          shl.areas.map((a) => ({ x: a.x, y: a.y, w: a.w, h: a.h, tag: a.name || a.id })),
        ),
        '```',
      ].join('\n');

  const docsDir = normalizeDocsDir(project.docsDir);
  const assetLines = (shl.assetIds ?? []).map((id) => {
    const asset = project.designSystem?.assets.find((a) => a.id === id);
    if (!asset) return `- \`${id}\``;
    const fname = assetExportFilename(asset);
    if (isHtmlAsset(asset)) {
      return includeSvgLink
        ? `- [${asset.id} — ${asset.title} (HTML Prototype)](./assets/${fname})`
        : `- \`${asset.id}\` — ${asset.title} (\`${assetPathForDocsDir(fname, docsDir)}\`, HTML Prototype)`;
    }
    return includeSvgLink
      ? `- ![${asset.title}](./assets/${fname}) (\`${asset.id}\` — ${asset.title})`
      : `- \`${asset.id}\` — ${asset.title} (\`${assetPathForDocsDir(fname, docsDir)}\`)`;
  });

  const shlStatus = shl.status ?? 'open';
  const shlReplacedBy =
    shl.replacedBy && shl.replacedBy.length > 0
      ? shl.replacedBy.map((id) => resolveMentionsToWikiLinks(`@${id}`, project, false)).join(', ')
      : '';

  return [
    `### ${shl.id}: ${shl.title}`,
    `- **Status:** \`${shlStatus}\``,
    shlReplacedBy ? `- **Replaced by:** ${shlReplacedBy}` : '',
    `- **Grid:** \`${shl.density}\` (${dims.cols}×${dims.rows} equal squares)`,
    shl.description ? `- **Description:** ${resolveMentionsToWikiLinks(shl.description, project, false)}` : '',
    '',
    visual,
    assetLines.length > 0 ? `\n**Reference Assets**\n\n${assetLines.join('\n')}` : '',
    '',
    '| Area | Name | Rect | Default Component | Features | Schemas |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    areaRows,
    '',
    '**Navigation Rules**',
    '',
    '| Trigger | Roles | Target Shell | Target Area | Load Component | Notes |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    navRows,
  ]
    .filter(Boolean)
    .join('\n');
}

function buildComponentDocBlock(cmp: ComponentDef, project: SlothSpecsProject, includeSvgLink: boolean): string {
  const dims = GRID_DIMS[cmp.density];
  const blockRows =
    cmp.blocks.length > 0
      ? cmp.blocks
          .map((b) => {
            const schema = b.schemaId
              ? b.schemaProp
                ? `\`${b.schemaId}.${b.schemaProp}\``
                : `\`${b.schemaId}\``
              : '—';
            const links = [...b.featureIds, ...b.reqIds].join(', ') || '—';
            const slotNote = b.slotComponentId ? `Slot → \`${b.slotComponentId}\`` : '';
            const actionOrSlot = [slotNote, b.action ? formatActionSummary(b.action) : '']
              .filter(Boolean)
              .join('; ') || '—';
            return `| \`${b.controlType}\` | ${b.label || '—'} | \`(${b.x},${b.y}) ${b.w}×${b.h}\` | ${schema} | ${links} | ${actionOrSlot} |`;
          })
          .join('\n')
      : '| — | — | — | — | — | — |';

  const svgFile = wireframeFilename(cmp.id, cmp.title);
  const visual = includeSvgLink
    ? `![${cmp.id} ${cmp.title}](./wireframes/${svgFile})`
    : [
        '```text',
        buildCompactAsciiGrid(
          cmp.density,
          cmp.blocks.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, tag: b.label || b.controlType })),
        ),
        '```',
      ].join('\n');

  const docsDir = normalizeDocsDir(project.docsDir);
  const assetLines = (cmp.assetIds ?? []).map((id) => {
    const asset = project.designSystem?.assets.find((a) => a.id === id);
    if (!asset) return `- \`${id}\``;
    const fname = assetExportFilename(asset);
    if (isHtmlAsset(asset)) {
      return includeSvgLink
        ? `- [${asset.id} — ${asset.title} (HTML Prototype)](./assets/${fname})`
        : `- \`${asset.id}\` — ${asset.title} (\`${assetPathForDocsDir(fname, docsDir)}\`, HTML Prototype)`;
    }
    return includeSvgLink
      ? `- ![${asset.title}](./assets/${fname}) (\`${asset.id}\` — ${asset.title})`
      : `- \`${asset.id}\` — ${asset.title} (\`${assetPathForDocsDir(fname, docsDir)}\`)`;
  });

  const cmpStatus = cmp.status ?? 'open';
  const cmpReplacedBy =
    cmp.replacedBy && cmp.replacedBy.length > 0
      ? cmp.replacedBy.map((id) => resolveMentionsToWikiLinks(`@${id}`, project, false)).join(', ')
      : '';

  return [
    `### ${cmp.id}: ${cmp.title} (${cmp.kind})`,
    `- **Status:** \`${cmpStatus}\``,
    cmpReplacedBy ? `- **Replaced by:** ${cmpReplacedBy}` : '',
    `- **Grid:** \`${cmp.density}\` (${dims.cols}×${dims.rows} equal squares)`,
    cmp.description ? `- **Description:** ${resolveMentionsToWikiLinks(cmp.description, project, false)}` : '',
    '',
    visual,
    assetLines.length > 0 ? `\n**Reference Assets**\n\n${assetLines.join('\n')}` : '',
    '',
    '| Control | Label | Rect | Schema Binding | Features / Reqs | Action / Slot |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    blockRows,
  ]
    .filter(Boolean)
    .join('\n');
}

function buildUiUxMd(project: SlothSpecsProject, includeSvgLinks: boolean): string {
  const shells =
    project.shells.length > 0
      ? project.shells.map((s) => buildShellDocBlock(s, project, includeSvgLinks)).join('\n\n')
      : '_No shells defined yet._';
  const cmps =
    project.components.length > 0
      ? project.components.map((c) => buildComponentDocBlock(c, project, includeSvgLinks)).join('\n\n')
      : '_No components defined yet._';

  return [
    `# ${project.name} — UI / UX & Click-Through Wireframes`,
    '',
    '## Navigation Flowchart',
    '```mermaid',
    generateNavigationFlowchart(project),
    '```',
    '',
    '## Shells',
    shells,
    '',
    '## Components',
    cmps,
    '',
  ].join('\n');
}

function buildFeatureMd(project: SlothSpecsProject, featId: string): string {
  const feat = project.features.find((f) => f.id === featId)!;
  const index = buildTraceabilityIndex(project);
  const linkedCmps = new Set<string>();
  const linkedShells = new Set<string>();
  for (const e of index.incoming.get(feat.id) ?? []) {
    if (e.fromKind === 'component') linkedCmps.add(e.fromId);
    if (e.fromKind === 'shell') linkedShells.add(e.fromId);
  }
  for (const req of feat.requirements) {
    for (const c of req.componentIds) linkedCmps.add(c);
  }

  const childFeatures = project.features.filter((f) => f.parentFeatureId === feat.id);
  const parentFeat = feat.parentFeatureId
    ? project.features.find((f) => f.id === feat.parentFeatureId)
    : undefined;

  const formatReqLine = (r: typeof feat.requirements[number]) => {
    const tags = [
      ...r.schemaIds.map((id) => `[\`${id}\`](../data-model.md#${id.toLowerCase()})`),
      ...r.resourceRefs.map((id) => `[\`${id}\`](../resources.md#${id.split('.')[0].toLowerCase()})`),
      ...r.roleIds.map((id) => `[\`${id}\`](../roles.md#${id.toLowerCase()})`),
      ...r.componentIds.map((id) => `[\`${id}\`](../ui-ux.md#${id.toLowerCase()})`),
    ];
    const resolvedBody = resolveMentionsToWikiLinks(r.text, project, true);
    const repLinks =
      r.replacedBy && r.replacedBy.length > 0
        ? r.replacedBy.map((id) => resolveMentionsToWikiLinks(`@${id}`, project, true)).join(', ')
        : '';
    if (r.status === 'superseded') {
      return `- **~~${r.id}~~:** ~~${resolvedBody}~~ *(superseded${repLinks ? ` — replaced by ${repLinks}` : ''})*${tags.length > 0 ? ` — _(${tags.join(', ')})_` : ''}`;
    }
    const statusNote =
      r.status === 'done'
        ? ' *(done)*'
        : r.status === 'deferred'
          ? ' *(deferred)*'
          : r.status === 'proposed'
            ? ' *(proposed)*'
            : '';
    return `- **${r.id}:** ${resolvedBody}${statusNote}${tags.length > 0 ? ` — _(${tags.join(', ')})_` : ''}`;
  };

  let reqSection: string;
  if (feat.requirements.length === 0) {
    reqSection = '- _No requirements added yet._';
  } else if (feat.requirements.some((r) => (r.tags ?? []).length > 0)) {
    const groups = new Map<string, typeof feat.requirements>();
    for (const r of feat.requirements) {
      const key = r.tags && r.tags.length > 0 ? r.tags[0] : 'General';
      const list = groups.get(key) ?? [];
      list.push(r);
      groups.set(key, list);
    }
    reqSection = Array.from(groups.entries())
      .map(([group, list]) => `### ${group}\n${list.map(formatReqLine).join('\n')}`)
      .join('\n\n');
  } else {
    reqSection = feat.requirements.map(formatReqLine).join('\n');
  }

  const acceptance =
    feat.requirements.length > 0
      ? feat.requirements
          .map((r) => {
            if (r.status === 'done') return `- [x] \`${r.id}\` implemented and verified.`;
            if (r.status === 'deferred') return `- [ ] \`${r.id}\` _(deferred — out of current build scope)_.`;
            if (r.status === 'proposed') return `- [ ] \`${r.id}\` _(proposed — awaiting approval)_.`;
            if (r.status === 'superseded') {
              const repLinks =
                r.replacedBy && r.replacedBy.length > 0
                  ? ` — replaced by ${r.replacedBy.map((id) => resolveMentionsToWikiLinks(`@${id}`, project, true)).join(', ')}`
                  : '';
              return `- [ ] ~~\`${r.id}\`~~ _(superseded${repLinks})_.`;
            }
            return `- [ ] \`${r.id}\` implemented and verified.`;
          })
          .join('\n')
      : `- [ ] \`${feat.id}\` implemented and verified.`;

  const featStatus = feat.status ?? 'open';
  const featKind = feat.kind ?? 'ui';
  const featReplacedBy =
    feat.replacedBy && feat.replacedBy.length > 0
      ? feat.replacedBy.map((id) => resolveMentionsToWikiLinks(`@${id}`, project, true)).join(', ')
      : '';

  return [
    `# ${feat.id}: ${feat.title}`,
    '',
    `- **Kind:** \`${featKind}\``,
    `- **Status:** \`${featStatus}\``,
    featReplacedBy ? `- **Replaced by:** ${featReplacedBy}` : '',
    `- **Priority:** \`${feat.priority}\``,
    parentFeat
      ? `- **Parent Feature:** [\`${parentFeat.id}\` — ${parentFeat.title}](./${featureFilename(parentFeat.id, parentFeat.title)})`
      : '',
    childFeatures.length > 0
      ? `- **Sub-Features:** ${childFeatures.map((c) => `[\`${c.id}\` — ${c.title}](./${featureFilename(c.id, c.title)})`).join(', ')}`
      : '',
    `- **Roles:** ${feat.roleIds.join(', ') || '—'}`,
    `- **Schemas:** ${feat.schemaIds.join(', ') || '—'}`,
    `- **Resources:** ${feat.resourceRefs.join(', ') || '—'}`,
    `- **UI Components:** ${Array.from(linkedCmps).sort().join(', ') || '—'}`,
    `- **Shells:** ${Array.from(linkedShells).sort().join(', ') || '—'}`,
    '',
    '## Overview',
    resolveMentionsToWikiLinks(feat.description || '_No description._', project, true),
    '',
    '## Requirements',
    reqSection,
    '',
    '## Acceptance Criteria',
    acceptance,
    '',
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');
}

function buildDesignSystemMd(project: SlothSpecsProject, includeAssetLinks: boolean): string {
  const ds = project.designSystem ?? { colors: [], tokens: [], rules: [], assets: [] };
  const surfaceLight = ds.colors.find((c) => c.role === 'Surface')?.lightHex ?? '#ffffff';
  const surfaceDark = ds.colors.find((c) => c.role === 'Surface')?.darkHex ?? '#111827';

  const colorRows =
    ds.colors.length > 0
      ? ds.colors
          .map((c) => {
            const lRatio = computeContrastRatio(c.lightHex, surfaceLight);
            const dRatio = c.darkHex ? computeContrastRatio(c.darkHex, surfaceDark) : null;
            const contrastStr =
              c.role === 'Surface'
                ? '—'
                : `${lRatio ?? '—'}:1 (${contrastGrade(lRatio).label})${c.darkHex ? ` / Dark ${dRatio ?? '—'}:1` : ''}`;
            return `| \`${c.id}\` ${c.name} | ${c.role} | \`${c.lightHex}\` | \`${c.darkHex ?? '—'}\` | ${contrastStr} | ${resolveMentionsToWikiLinks(c.usage || '—', project, false)} |`;
          })
          .join('\n')
      : '| — | — | — | — | — | — |';

  const tokenRows =
    ds.tokens.length > 0
      ? ds.tokens
          .map((t) => `| \`${t.name}\` | ${t.category} | \`${t.value}\` | ${resolveMentionsToWikiLinks(t.notes || '—', project, false)} |`)
          .join('\n')
      : '| — | — | — | — |';

  const ruleLines =
    ds.rules.length > 0
      ? ds.rules
          .map((r) => `- **${r.id} — ${r.title}** (${r.category ?? 'General'}): ${resolveMentionsToWikiLinks(r.text || '—', project, false)}`)
          .join('\n')
      : '_No design rules defined yet._';

  const docsDir = normalizeDocsDir(project.docsDir);
  const assetLines =
    ds.assets.length > 0
      ? ds.assets
          .map((a) => {
            const fn = assetExportFilename(a);
            const size = formatByteSize(a.byteSize);
            const dims = a.width && a.height ? `${a.width}×${a.height}` : '—';
            const link = includeAssetLinks
              ? isHtmlAsset(a)
                ? `[Open HTML Prototype](./assets/${fn})`
                : `![${a.title}](./assets/${fn})`
              : `\`${assetPathForDocsDir(fn, docsDir)}\``;
            return `- **${a.id} — ${a.title}** (\`${a.kind}\`, ${dims}, ${size})${a.notes ? `: ${resolveMentionsToWikiLinks(a.notes, project, false)}` : ''}\n  ${link}`;
          })
          .join('\n')
      : '_No reference assets uploaded yet._';

  return [
    `# ${project.name} — Design System & Style Guide`,
    '',
    '## Color Palette',
    '| Color | Role | Light Hex | Dark Hex | Contrast vs Surface | Usage |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    colorRows,
    '',
    '## Design Tokens',
    '| Token | Category | Value | Notes |',
    '| :--- | :--- | :--- | :--- |',
    tokenRows,
    '',
    '## CSS Custom Properties',
    '```css',
    generateDesignSystemCss(ds),
    '```',
    '',
    '## Design Rules',
    ruleLines,
    '',
    '## Reference Assets',
    assetLines,
    '',
  ].join('\n');
}

function buildTraceabilityMd(project: SlothSpecsProject): string {
  const index = buildTraceabilityIndex(project);
  const matrix = buildTraceabilityMatrix(project, index);
  const errors = index.audit.filter((a) => a.severity === 'error');
  const warnings = index.audit.filter((a) => a.severity === 'warning');

  const matrixRows =
    matrix.length > 0
      ? matrix
          .map(
            (row) =>
              `| \`${row.featureId}\` ${row.featureTitle} | \`${row.priority}\` | ${row.roleIds.join(', ') || '—'} | ${row.schemaIds.join(', ') || '—'} | ${row.resourceRefs.join(', ') || '—'} | ${[...row.componentIds, ...row.shellIds].join(', ') || '—'} | ${row.moduleIds.join(', ') || '—'} |`,
          )
          .join('\n')
      : '| — | — | — | — | — | — | — |';

  const auditRows =
    index.audit.length > 0
      ? index.audit
          .map(
            (a) =>
              `| \`${a.severity.toUpperCase()}\` | ${AUDIT_RULE_LABELS[a.rule]} | \`${a.entityId}\` | ${a.message} |`,
          )
          .join('\n')
      : '| `OK` | All checks passed | — | Zero traceability issues found. |';

  return [
    `# ${project.name} — Traceability Matrix & Health Audit`,
    '',
    `- **Total Entities:** ${index.totalEntities}`,
    `- **Total Links:** ${index.totalLinks}`,
    `- **Errors:** ${errors.length}`,
    `- **Warnings:** ${warnings.length}`,
    '',
    '## Traceability Matrix',
    '| Feature | Priority | Roles | Schemas | Resources | UI (Components / Shells) | Modules |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    matrixRows,
    '',
    '## Automated Health Audit',
    '| Severity | Rule | Entity | Message |',
    '| :--- | :--- | :--- | :--- |',
    auditRows,
    '',
  ].join('\n');
}

/**
 * Serializes the canonical single-file `docs/sloth-specs.json` representation:
 * adds `$schema`, sorts keys deterministically, strips transient `sortOrder`
 * (since array order is preserved directly in single-file mode), and externalizes
 * design-system asset payloads to `assetPath` (omitting inline `dataUrl` blobs).
 */
export function serializeCanonicalProjectJson(
  project: SlothSpecsProject,
  options?: { baseUrl?: string; docsDir?: string },
): string {
  const baseUrl = normalizeSpecAppUrl(options?.baseUrl ?? project.specAppUrl);
  const docsDir = normalizeDocsDir(options?.docsDir ?? project.docsDir);
  const { designSystem, features, shells, components, ...rest } = project;
  const canonicalDesignSystem = designSystem
    ? {
        ...designSystem,
        assets: designSystem.assets.map((asset) => {
          const { dataUrl, ...assetMeta } = asset;
          return {
            ...assetMeta,
            assetPath:
              dataUrl || !asset.assetPath?.trim()
                ? assetPathForDocsDir(assetExportFilename(asset), docsDir)
                : asset.assetPath.trim(),
          };
        }),
      }
    : undefined;

  const stripTransient = <T extends { sortOrder?: number; status?: string; replacedBy?: string[] }>(item: T) => {
    const copy = { ...item, status: item.status ?? 'open' };
    delete copy.sortOrder;
    if (!copy.replacedBy || copy.replacedBy.length === 0) delete copy.replacedBy;
    return copy;
  };

  const canonical: Record<string, unknown> = {
    $schema: `${baseUrl}/schema/v${CURRENT_SCHEMA_VERSION}.json`,
    ...rest,
    ...(docsDir !== DEFAULT_DOCS_DIR ? { docsDir } : {}),
    features: features.map((f) => ({
      ...stripTransient(f),
      kind: f.kind ?? 'ui',
      requirements: f.requirements.map((r) => {
        const rc = { ...r, status: r.status ?? 'open' };
        if (!rc.replacedBy || rc.replacedBy.length === 0) delete rc.replacedBy;
        return rc;
      }),
    })),
    shells: shells.map(stripTransient),
    components: components.map(stripTransient),
    ...(canonicalDesignSystem ? { designSystem: canonicalDesignSystem } : {}),
  };

  return stableJsonStringify(canonical);
}

/**
 * Serializes a project into the v6 split JSON layout to avoid multi-agent merge conflicts:
 * - `<docsDir>/sloth-specs.json` (manifest with `layout: "split"`, omitting features/shells/components)
 * - `<docsDir>/features/FEAT-XX.json`
 * - `<docsDir>/components/CMP-XX.json`
 * - `<docsDir>/shells/SHL-XX.json`
 */
export function serializeSplitProjectFiles(
  project: SlothSpecsProject,
  options?: { baseUrl?: string; docsDir?: string },
): ExportFile[] {
  const baseUrl = normalizeSpecAppUrl(options?.baseUrl ?? project.specAppUrl);
  const docsDir = normalizeDocsDir(options?.docsDir ?? project.docsDir);
  const { designSystem, features, shells, components, ...rest } = project;
  const canonicalDesignSystem = designSystem
    ? {
        ...designSystem,
        assets: designSystem.assets.map((asset) => {
          const { dataUrl, ...assetMeta } = asset;
          return {
            ...assetMeta,
            assetPath:
              dataUrl || !asset.assetPath?.trim()
                ? assetPathForDocsDir(assetExportFilename(asset), docsDir)
                : asset.assetPath.trim(),
          };
        }),
      }
    : undefined;

  const manifest: Record<string, unknown> = {
    $schema: `${baseUrl}/schema/v${CURRENT_SCHEMA_VERSION}.json`,
    ...rest,
    layout: 'split',
    ...(docsDir !== DEFAULT_DOCS_DIR ? { docsDir } : {}),
    ...(canonicalDesignSystem ? { designSystem: canonicalDesignSystem } : {}),
  };

  const out: ExportFile[] = [
    {
      path: specPathForDocsDir(docsDir),
      content: stableJsonStringify(manifest),
      kind: 'json',
    },
  ];

  features.forEach((feat, idx) => {
    const cleanFeat = {
      ...feat,
      kind: feat.kind ?? 'ui',
      status: feat.status ?? 'open',
      sortOrder: idx,
      requirements: feat.requirements.map((r) => {
        const rc = { ...r, status: r.status ?? 'open' };
        if (!rc.replacedBy || rc.replacedBy.length === 0) delete rc.replacedBy;
        return rc;
      }),
    };
    if (!cleanFeat.replacedBy || cleanFeat.replacedBy.length === 0) delete cleanFeat.replacedBy;
    out.push({
      path: `${docsDir}/features/${feat.id}.json`,
      content: stableJsonStringify(cleanFeat),
      kind: 'json',
    });
  });

  components.forEach((cmp, idx) => {
    const cleanCmp = {
      ...cmp,
      status: cmp.status ?? 'open',
      sortOrder: idx,
    };
    if (!cleanCmp.replacedBy || cleanCmp.replacedBy.length === 0) delete cleanCmp.replacedBy;
    out.push({
      path: `${docsDir}/components/${cmp.id}.json`,
      content: stableJsonStringify(cleanCmp),
      kind: 'json',
    });
  });

  shells.forEach((shl, idx) => {
    const cleanShl = {
      ...shl,
      status: shl.status ?? 'open',
      sortOrder: idx,
    };
    if (!cleanShl.replacedBy || cleanShl.replacedBy.length === 0) delete cleanShl.replacedBy;
    out.push({
      path: `${docsDir}/shells/${shl.id}.json`,
      content: stableJsonStringify(cleanShl),
      kind: 'json',
    });
  });

  return out;
}

export function generateWikiFiles(
  project: SlothSpecsProject,
  options?: WikiExportOptions,
): ExportFile[] {
  const standalone = options?.standalone === true;
  const includeCanonicalJson =
    options?.includeCanonicalJson !== undefined ? options.includeCanonicalJson : !standalone;
  const baseUrl = normalizeSpecAppUrl(options?.baseUrl ?? project.specAppUrl);
  const docsDir = normalizeDocsDir(options?.docsDir ?? project.docsDir);
  const wrapMd = (content: string) => (standalone ? content : markGeneratedMarkdown(content));
  const wrapSvg = (svg: string) => (standalone ? svg : markGeneratedSvg(svg));

  const files: ExportFile[] = [
    { path: 'AGENTS.md', content: buildAgentsMd(project, { standalone, baseUrl, docsDir }), kind: 'markdown' },
    { path: `${docsDir}/architecture.md`, content: wrapMd(buildArchitectureMd(project)), kind: 'markdown' },
    { path: `${docsDir}/terminology.md`, content: wrapMd(buildTerminologyMd(project)), kind: 'markdown' },
    { path: `${docsDir}/scripts.md`, content: wrapMd(buildScriptsMd(project)), kind: 'markdown' },
    { path: `${docsDir}/data-model.md`, content: wrapMd(buildDataModelMd(project)), kind: 'markdown' },
    { path: `${docsDir}/resources.md`, content: wrapMd(buildResourcesMd(project)), kind: 'markdown' },
    { path: `${docsDir}/roles.md`, content: wrapMd(buildRolesMd(project)), kind: 'markdown' },
    { path: `${docsDir}/modules.md`, content: wrapMd(buildModulesMd(project)), kind: 'markdown' },
    { path: `${docsDir}/ui-ux.md`, content: wrapMd(buildUiUxMd(project, true)), kind: 'markdown' },
    { path: `${docsDir}/design-system.md`, content: wrapMd(buildDesignSystemMd(project, true)), kind: 'markdown' },
  ];

  for (const page of project.pages ?? []) {
    files.push({
      path: `${docsDir}/pages/${pageFilename(page.id, page.title || page.id)}`,
      content: wrapMd(buildPageMd(project, page.id)),
      kind: 'markdown',
    });
  }

  for (const feat of project.features) {
    files.push({
      path: `${docsDir}/features/${featureFilename(feat.id, feat.title)}`,
      content: wrapMd(buildFeatureMd(project, feat.id)),
      kind: 'markdown',
    });
  }

  for (const shl of project.shells) {
    files.push({
      path: `${docsDir}/wireframes/${wireframeFilename(shl.id, shl.title)}`,
      content: wrapSvg(renderShellToSvg(shl, project.components)),
      kind: 'svg',
    });
  }

  for (const cmp of project.components) {
    files.push({
      path: `${docsDir}/wireframes/${wireframeFilename(cmp.id, cmp.title)}`,
      content: wrapSvg(renderComponentToSvg(cmp)),
      kind: 'svg',
    });
  }

  // Deterministic Graph SVGs
  const modBuilt = buildSystemGraph(project, { visibleKinds: ['module'] });
  const modLayout = computeGraphLayout(modBuilt.nodes, modBuilt.edges, { mode: 'module' });
  files.push({
    path: `${docsDir}/wireframes/architecture-modules.svg`,
    content: wrapSvg(renderGraphToSvg(modLayout, { title: `${project.name} — Module Architecture` })),
    kind: 'svg',
  });

  const erBuilt = buildSystemGraph(project, { visibleKinds: ['schema'] });
  const erLayout = computeGraphLayout(erBuilt.nodes, erBuilt.edges, { mode: 'schema' });
  files.push({
    path: `${docsDir}/wireframes/data-model-er.svg`,
    content: wrapSvg(renderGraphToSvg(erLayout, { title: `${project.name} — Schema Reference Graph` })),
    kind: 'svg',
  });

  const sysBuilt = buildSystemGraph(project, { visibleKinds: DEFAULT_SYSTEM_GRAPH_KINDS });
  const sysLayout = computeGraphLayout(sysBuilt.nodes, sysBuilt.edges, { mode: 'system' });
  files.push({
    path: `${docsDir}/wireframes/system-overview.svg`,
    content: wrapSvg(renderGraphToSvg(sysLayout, { title: `${project.name} — System Overview Graph` })),
    kind: 'svg',
  });

  // Design system reference assets (only emit payload files when dataUrl is hydrated)
  for (const asset of project.designSystem?.assets ?? []) {
    if (!asset.dataUrl) continue;
    const fname = assetExportFilename(asset);
    if (isHtmlAsset(asset)) {
      files.push({
        path: assetPathForDocsDir(fname, docsDir),
        content: decodeHtmlAssetContent(asset),
        kind: 'html',
      });
    } else if (asset.mimeType === 'image/svg+xml' || fname.endsWith('.svg')) {
      const svgText = new TextDecoder().decode(dataUrlToBytes(asset.dataUrl));
      files.push({
        path: assetPathForDocsDir(fname, docsDir),
        content: svgText,
        kind: 'svg',
      });
    } else {
      files.push({
        path: assetPathForDocsDir(fname, docsDir),
        content: `[Binary image asset: ${asset.title} (${formatByteSize(asset.byteSize)})]`,
        kind: 'binary',
        dataUrl: asset.dataUrl,
      });
    }
  }

  files.push({
    path: `${docsDir}/traceability.md`,
    content: wrapMd(buildTraceabilityMd(project)),
    kind: 'markdown',
  });

  if (includeCanonicalJson) {
    files.push(...serializeSplitProjectFiles(project, { baseUrl, docsDir }));
  }

  return files;
}

export function generateSingleFileMarkdown(project: SlothSpecsProject): string {
  const parts: string[] = [
    `# ${project.name} — Combined System Specification`,
    '',
    `> Generated by \`sloth-specs\` (schemaVersion: ${project.schemaVersion}) on ${project.updatedAt}.`,
    '',
    '## Table of Contents',
    '- [Architecture](#architecture)',
    '- [Terminology](#terminology)',
    '- [Scripts & Utilities](#scripts--utilities)',
    '- [Data Model](#data-model)',
    '- [Resources & Interfaces](#resources--interfaces)',
    '- [Roles & Personas](#roles--personas)',
    '- [Features & Requirements](#features--requirements)',
    '- [Additional Pages](#additional-pages)',
    '- [UI / UX & Wireframes](#ui--ux--wireframes)',
    '- [Design System & Style Guide](#design-system--style-guide)',
    '- [Deployable Modules](#deployable-modules)',
    '- [Traceability Matrix & Health Audit](#traceability-matrix--health-audit)',
    '',
    '---',
    '',
    buildArchitectureMd(project).replace(/^# .+\n/, '## Architecture\n'),
    '---',
    '',
    buildTerminologyMd(project).replace(/^# .+\n/, '## Terminology\n'),
    '---',
    '',
    buildScriptsMd(project).replace(/^# .+\n/, '## Scripts & Utilities\n'),
    '---',
    '',
    buildDataModelMd(project).replace(/^# .+\n/, '## Data Model\n'),
    '---',
    '',
    buildResourcesMd(project).replace(/^# .+\n/, '## Resources & Interfaces\n'),
    '---',
    '',
    buildRolesMd(project).replace(/^# .+\n/, '## Roles & Personas\n'),
    '---',
    '',
    '## Features & Requirements',
    '',
    project.features.length > 0
      ? project.features
          .map((f) => buildFeatureMd(project, f.id).replace(/^# /, '### '))
          .join('\n\n')
      : '_No features defined yet._',
    '',
    '---',
    '',
    '## Additional Pages',
    '',
    (project.pages ?? []).length > 0
      ? (project.pages ?? [])
          .map((p) => buildPageMd(project, p.id).replace(/^# /, '### '))
          .join('\n\n')
      : '_No additional pages defined yet._',
    '',
    '---',
    '',
    buildUiUxMd(project, false).replace(/^# .+\n/, '## UI / UX & Wireframes\n'),
    '---',
    '',
    buildDesignSystemMd(project, false).replace(/^# .+\n/, '## Design System & Style Guide\n'),
    '---',
    '',
    buildModulesMd(project).replace(/^# .+\n/, '## Deployable Modules\n'),
    '---',
    '',
    buildTraceabilityMd(project).replace(/^# .+\n/, '## Traceability Matrix & Health Audit\n'),
  ];
  return parts.join('\n');
}

function populateZip(zip: JSZip, project: SlothSpecsProject, options?: WikiExportOptions): void {
  for (const file of generateWikiFiles(project, options)) {
    if (file.kind === 'binary' && file.dataUrl) {
      zip.file(file.path, dataUrlToBytes(file.dataUrl));
    } else {
      zip.file(file.path, file.content);
    }
  }
}

export async function buildWikiZipUint8Array(
  project: SlothSpecsProject,
  options?: WikiExportOptions,
): Promise<Uint8Array> {
  const zip = new JSZip();
  populateZip(zip, project, options);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export async function buildWikiZipBlob(
  project: SlothSpecsProject,
  options?: WikiExportOptions,
): Promise<Blob> {
  const zip = new JSZip();
  populateZip(zip, project, options);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}
