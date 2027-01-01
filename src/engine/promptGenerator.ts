import type { SlothSpecsProject, WorkItem } from '../model/types';
import { formatFunctionSignature, formatTypeRef } from '../model/ids';
import { buildEntityDeepLink, normalizeSpecAppUrl } from '../model/deepLinks';
import { extractMentionIds } from './traceability';

export type PromptMode =
  | 'fix_bugs'
  | 'spec_and_audit'
  | 'spec_audit_and_build'
  | 'formalize_drafts';

export interface PromptModeMeta {
  label: string;
  description: string;
  defaultMarkInProgress: boolean;
}

export const PROMPT_MODE_META: Record<PromptMode, PromptModeMeta> = {
  fix_bugs: {
    label: 'Fix Bugs',
    description: 'Fix code & tests against existing requirements without distorting valid specs.',
    defaultMarkInProgress: true,
  },
  spec_and_audit: {
    label: 'Spec & Audit First',
    description: 'Audit for contradictions, update docs/sloth-specs.json, and stop for review before coding.',
    defaultMarkInProgress: false,
  },
  spec_audit_and_build: {
    label: 'Spec, Audit & Build',
    description: 'Audit, update docs/sloth-specs.json, then implement in vertical slices if unblocked.',
    defaultMarkInProgress: true,
  },
  formalize_drafts: {
    label: 'Formalize Drafts',
    description: 'Convert rough notes into structured features, requirements, schemas, and modules.',
    defaultMarkInProgress: false,
  },
};

export interface GeneratePromptOptions {
  mode: PromptMode;
  includeDeepLinks?: boolean;
  includeConstraints?: boolean;
}

export function suggestPromptMode(items: WorkItem[]): PromptMode {
  if (items.length === 0) return 'spec_and_audit';
  if (items.every((i) => i.kind === 'bug')) return 'fix_bugs';
  if (items.every((i) => i.kind === 'draft')) return 'formalize_drafts';
  return 'spec_and_audit';
}

export function collectReferencedEntityIds(items: WorkItem[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  const push = (raw: string) => {
    const id = raw.trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    ordered.push(id);
  };

  for (const item of items) {
    for (const id of item.linkedIds ?? []) {
      push(id);
    }
    for (const id of extractMentionIds(item.description)) {
      push(id);
    }
    if (item.expectedBehavior) {
      for (const id of extractMentionIds(item.expectedBehavior)) {
        push(id);
      }
    }
    if (item.resolutionNote) {
      for (const id of extractMentionIds(item.resolutionNote)) {
        push(id);
      }
    }
  }

  return ordered;
}

function buildSchemaTitles(project: SlothSpecsProject): Record<string, string> {
  const map: Record<string, string> = {};
  for (const s of project.schemas) {
    map[s.id] = s.title;
  }
  return map;
}

function resolveEntityContextLine(
  project: SlothSpecsProject,
  id: string,
  schemaTitles: Record<string, string>,
  baseUrl: string,
  includeDeepLinks: boolean,
): string {
  const linkSuffix = includeDeepLinks
    ? ` — [open](${buildEntityDeepLink(project.slug || 'project', id, baseUrl)})`
    : '';

  // Requirement REQ-XX.Y
  if (id.startsWith('REQ-')) {
    for (const feat of project.features) {
      const req = feat.requirements.find((r) => r.id === id);
      if (req) {
        const refs = [
          ...req.schemaIds,
          ...req.resourceRefs,
          ...req.componentIds,
          ...req.roleIds,
        ];
        const refText = refs.length > 0 ? ` (links: ${refs.join(', ')})` : '';
        return `- **${req.id}** *(under \`${feat.id}\` ${feat.title})*${linkSuffix}: ${req.text || '(empty)'}${refText}`;
      }
    }
  }

  // Feature FEAT-XX
  if (id.startsWith('FEAT-')) {
    const feat = project.features.find((f) => f.id === id);
    if (feat) {
      const parent = feat.parentFeatureId ? `, parent: \`${feat.parentFeatureId}\`` : '';
      return `- **${feat.id} — ${feat.title}** (\`${feat.priority}\`, ${feat.requirements.length} reqs${parent})${linkSuffix}: ${feat.description || '(no description)'}`;
    }
  }

  // Schema SCH-XX
  if (id.startsWith('SCH-')) {
    const sch = project.schemas.find((s) => s.id === id);
    if (sch) {
      const fields =
        sch.props.length > 0
          ? sch.props.map((p) => `\`${p.name}: ${formatTypeRef(p.type, { schemaTitles })}\``).join(', ')
          : '(no fields)';
      return `- **${sch.id} — ${sch.title}**${linkSuffix}: ${fields}`;
    }
  }

  // Resource or Resource function RES-XX / RES-XX.fn
  if (id.startsWith('RES-')) {
    const [resId, fnName] = id.split('.');
    const res = project.resources.find((r) => r.id === resId);
    if (res) {
      if (fnName) {
        const fn = res.functions.find((f) => f.name === fnName);
        if (fn) {
          return `- **${id}** (${res.title}, \`${res.kind}\`)${linkSuffix}: \`${formatFunctionSignature(res, fn)}\` — ${fn.description || '(no description)'}`;
        }
      } else {
        const sigs = res.functions.map((f) => `\`${formatFunctionSignature(res, f)}\``).join('; ');
        return `- **${res.id} — ${res.title}** (\`${res.kind}\`)${linkSuffix}: ${sigs || res.description || '(no functions)'}`;
      }
    }
  }

  // Role
  if (id.startsWith('ROLE-')) {
    const role = project.roles.find((r) => r.id === id);
    if (role) {
      return `- **${role.id} — ${role.title}**${linkSuffix}: ${role.relationship || role.goals || '(no details)'}`;
    }
  }

  // Shell or Shell/Area
  if (id.includes('/AREA-')) {
    const [shlId, areaId] = id.split('/');
    const shl = project.shells.find((s) => s.id === shlId);
    const area = shl?.areas.find((a) => a.id === areaId);
    if (shl && area) {
      return `- **${shl.id}/${area.id} — ${area.name}** (shell: ${shl.title}, default: ${area.defaultComponentId ?? 'none'})${linkSuffix}`;
    }
  }
  if (id.startsWith('SHL-')) {
    const shl = project.shells.find((s) => s.id === id);
    if (shl) {
      const areas = shl.areas.map((a) => `${a.id} ${a.name}`).join(', ') || 'none';
      return `- **${shl.id} — ${shl.title}** (\`${shl.density}\`, areas: ${areas})${linkSuffix}`;
    }
  }

  // Component
  if (id.startsWith('CMP-')) {
    const cmp = project.components.find((c) => c.id === id);
    if (cmp) {
      return `- **${cmp.id} — ${cmp.title}** (\`${cmp.kind}\`, ${cmp.blocks.length} blocks)${linkSuffix}: ${cmp.description || '(no description)'}`;
    }
  }

  // Module
  if (id.startsWith('MOD-')) {
    const mod = project.modules.find((m) => m.id === id);
    if (mod) {
      const boundary = mod.doesNotOwn ? ` Does NOT own: ${mod.doesNotOwn}` : '';
      return `- **${mod.id} — ${mod.title}** (\`${mod.platform || 'unassigned'}\`)${linkSuffix}: ${mod.description || '(no description)'}${boundary}`;
    }
  }

  // ADR
  if (id.startsWith('ADR-')) {
    const adr = project.overview.decisions.find((d) => d.id === id);
    if (adr) {
      return `- **${adr.id} — ${adr.title}**${linkSuffix}: ${adr.decision || '(no decision text)'}`;
    }
  }

  // Design system items
  const ds = project.designSystem;
  if (ds) {
    if (id.startsWith('RULE-')) {
      const rule = ds.rules.find((r) => r.id === id);
      if (rule) {
        return `- **${rule.id} — ${rule.title}**${linkSuffix}: ${rule.text || '(no rule text)'}`;
      }
    }
    if (id.startsWith('CLR-')) {
      const clr = ds.colors.find((c) => c.id === id);
      if (clr) {
        return `- **${clr.id} — ${clr.name}** (\`${clr.role}\`, light \`${clr.lightHex}\`${clr.darkHex ? `, dark \`${clr.darkHex}\`` : ''})${linkSuffix}`;
      }
    }
    if (id.startsWith('TOK-')) {
      const tok = ds.tokens.find((t) => t.id === id);
      if (tok) {
        return `- **${tok.id} — \`${tok.name}\`** (\`${tok.category}\` = \`${tok.value}\`)${linkSuffix}`;
      }
    }
    if (id.startsWith('AST-')) {
      const ast = ds.assets.find((a) => a.id === id);
      if (ast) {
        return `- **${ast.id} — ${ast.title}** (\`${ast.kind}\`)${linkSuffix}`;
      }
    }
  }

  // Additional Pages & Scripts
  if (id.startsWith('DOC-')) {
    const page = (project.pages ?? []).find((p) => p.id === id);
    if (page) {
      return `- **${page.id} — ${page.title || page.id}**${linkSuffix}: ${page.summary || '(additional documentation page)'}`;
    }
  }
  if (id.startsWith('SCR-')) {
    const scr = (project.scripts ?? []).find((s) => s.id === id);
    if (scr) {
      return `- **${scr.id} — ${scr.name || scr.id}** (\`${scr.command}\`)${linkSuffix}${scr.usage ? ` — ${scr.usage}` : ''}`;
    }
  }

  return `- **${id}** *(not found in current spec — may have been renamed or deleted)*`;
}

function modeInstructions(mode: PromptMode, includeDeepLinks: boolean): string[] {
  const deepLinkNote = includeDeepLinks
    ? 'Whenever referencing or questioning a spec ID, format it as a clickable deep link.'
    : 'Reference stable spec IDs clearly (`REQ-XX.Y`, `FEAT-XX`, `SCH-XX`, etc.).';

  switch (mode) {
    case 'fix_bugs':
      return [
        '1. Investigate and fix each bug below against the referenced requirements and constraints.',
        '2. Run the relevant test/check scripts documented below and add regression tests where practical.',
        `3. Do **not** silently alter requirements to fit broken behavior. If a requirement itself is ambiguous or contradicted by the codebase, stop and flag it clearly. ${deepLinkNote}`,
        '4. Set verified requirements\' `status` to `"done"` in `docs/sloth-specs.json` (and update `WI-XX` `status` / `resolutionNote` in `.sloth-specs/work-queue.json` if present locally — do not commit `.sloth-specs/`).',
        '5. Summarize root cause, files changed, verification results, and which `WI-XX` items are ready to mark **Done**.',
      ];
    case 'spec_and_audit':
      return [
        '1. **Audit first** against Non-Negotiables, ADRs, Design Rules, Schemas, and Module boundaries. Flag any breaking impacts or contradictions clearly before making edits.',
        '2. Update `docs/sloth-specs.json` directly (preserve existing IDs, increment `counters.<PREFIX>` for any newly added entities, never reuse deleted IDs, and do not hand-edit generated SVGs or `docs/traceability.md`). If `sloth-specs` CLI is available, run `sloth-specs validate` (or `sloth-specs sync`) after editing.',
        `3. **Stop before writing application code** so I can review the updated spec, graphs, and Health Audit before queueing for build. ${deepLinkNote}`,
        '4. Reply with a concise summary of every added/updated ID, any open questions or contradictions, and a recommended build order.',
      ];
    case 'spec_audit_and_build':
      return [
        '1. Audit the proposed changes against Non-Negotiables, ADRs, Design Rules, Schemas, and Module boundaries. If a blocking contradiction exists, stop and ask before coding.',
        '2. Update `docs/sloth-specs.json` directly (preserve existing IDs, increment `counters.<PREFIX>`, never hand-edit generated SVGs or `docs/traceability.md`). If `sloth-specs` CLI is available, run `sloth-specs validate` (or `sloth-specs sync`) after editing.',
        '3. Implement the approved changes in **vertical slices** with tests and run the relevant scripts below.',
        '4. Flip verified requirements\' `status` to `"done"` in `docs/sloth-specs.json` (and update `WI-XX` `status` / `resolutionNote` in `.sloth-specs/work-queue.json` if present locally — do not commit `.sloth-specs/`).',
        `5. Summarize spec IDs updated, code changes, verification output, and which \`WI-XX\` items are ready to mark **Done**. ${deepLinkNote}`,
      ];
    case 'formalize_drafts':
      return [
        '1. Convert the rough draft notes below into structured entities (`FEAT-XX`, `REQ-XX.Y`, `SCH-XX`, `RES-XX`, `CMP-XX`/`SHL-XX`, `MOD-XX`, `DOC-XX`, etc.) inside `docs/sloth-specs.json`.',
        '2. Follow existing project conventions: reference schemas via `ref(SCH-XX)`, increment `counters.<PREFIX>`, keep IDs monotonic, and avoid duplicating existing features or rules. Run `sloth-specs validate` (or `sloth-specs sync`) if available after editing.',
        `3. **Do not implement application code yet.** Flag any gaps, ambiguities, or contradictions with existing requirements. ${deepLinkNote}`,
        '4. Summarize the new/updated IDs and any questions to clarify before moving items to **Queued**.',
      ];
  }
}

export function buildAgentPrompt(
  project: SlothSpecsProject,
  items: WorkItem[],
  options: GeneratePromptOptions,
): string {
  const includeDeepLinks = options.includeDeepLinks !== false;
  const includeConstraints = options.includeConstraints !== false;
  const baseUrl = normalizeSpecAppUrl(project.specAppUrl);
  const schemaTitles = buildSchemaTitles(project);
  const referencedIds = collectReferencedEntityIds(items);

  const lines: string[] = [
    `# ${project.name} — ${PROMPT_MODE_META[options.mode].label}`,
    '',
    '## Instructions',
    ...modeInstructions(options.mode, includeDeepLinks),
    '',
    `## Work Items (${items.length})`,
  ];

  if (items.length === 0) {
    lines.push('_No work items selected._');
  } else {
    for (const item of items) {
      const kindTag = item.kind.toUpperCase();
      const itemLinkSuffix = includeDeepLinks
        ? ` — [open](${buildEntityDeepLink(project.slug || 'project', item.id, baseUrl)})`
        : '';
      lines.push(
        '',
        `### [${item.id}] (${kindTag} · ${item.status}) ${item.title.trim() || 'Untitled item'}${itemLinkSuffix}`,
      );
      if (item.description.trim()) {
        lines.push(item.description.trim());
      } else {
        lines.push('_(No description provided.)_');
      }
      if (item.expectedBehavior?.trim()) {
        lines.push('', `**Expected / Repro:** ${item.expectedBehavior.trim()}`);
      }
      const itemLinks = item.linkedIds.map((id) =>
        includeDeepLinks
          ? `[\`${id}\`](${buildEntityDeepLink(project.slug || 'project', id, baseUrl)})`
          : `\`${id}\``,
      );
      if (itemLinks.length > 0) {
        lines.push('', `**Tagged:** ${itemLinks.join(', ')}`);
      }
    }
  }

  if (referencedIds.length > 0) {
    lines.push('', '## Referenced Spec Context');
    for (const id of referencedIds) {
      lines.push(resolveEntityContextLine(project, id, schemaTitles, baseUrl, includeDeepLinks));
    }
  }

  if (includeConstraints) {
    const nonNeg = project.overview.nonNegotiables.filter((n) => n.trim().length > 0);
    if (nonNeg.length > 0) {
      lines.push('', '## Project Non-Negotiables');
      for (const rule of nonNeg) {
        lines.push(`- ${rule}`);
      }
    }

    const adrs = project.overview.decisions;
    if (adrs.length > 0) {
      lines.push('', '## Key Architecture Decisions (ADRs)');
      for (const adr of adrs) {
        const suffix = includeDeepLinks
          ? ` ([open](${buildEntityDeepLink(project.slug || 'project', adr.id, baseUrl)}))`
          : '';
        lines.push(`- **${adr.id} — ${adr.title}**${suffix}`);
      }
    }

    const designRules = project.designSystem?.rules ?? [];
    if (designRules.length > 0) {
      lines.push('', '## Design Rules');
      for (const rule of designRules) {
        const cat = rule.category?.trim() ? ` (${rule.category.trim()})` : '';
        const suffix = includeDeepLinks
          ? ` ([open](${buildEntityDeepLink(project.slug || 'project', rule.id, baseUrl)}))`
          : '';
        const text = rule.text.trim() ? `: ${rule.text.trim()}` : '';
        lines.push(`- **${rule.id} — ${rule.title || rule.id}**${cat}${suffix}${text}`);
      }
    }

    const scripts = project.scripts ?? [];
    if (scripts.length > 0) {
      lines.push('', '## Documented Scripts & Checks');
      for (const scr of scripts) {
        const usage = scr.usage.trim() ? ` (${scr.usage.trim()})` : '';
        lines.push(`- \`${scr.id}\` **${scr.name || scr.id}**${usage}: \`${scr.command.trim()}\``);
      }
    }
  }

  lines.push('');
  return lines.join('\n');
}
