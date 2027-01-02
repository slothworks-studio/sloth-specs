import type {
  AuditIssue,
  EntityInfo,
  EntityKind,
  SlothSpecsProject,
  ReferenceEdge,
  TraceabilityIndex,
  TraceabilityMatrixRow,
} from './traceabilityTypes';

export const MENTION_REGEX =
  /@((?:SCH|RES|ROLE|FEAT|SHL|CMP|MOD|ADR|CLR|TOK|RULE|AST|DOC|SCR)-\d+(?:\.[A-Za-z0-9_]+)?|REQ-\d+\.\d+)/g;

export interface MentionSegment {
  type: 'text' | 'mention';
  value: string;
  id?: string;
}

export function extractMentionIds(text: string): string[] {
  if (!text) return [];
  const ids: string[] = [];
  const regex = new RegExp(MENTION_REGEX.source, 'g');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    ids.push(match[1]);
  }
  return ids;
}

export function splitTextWithMentions(text: string): MentionSegment[] {
  if (!text) return [];
  const segments: MentionSegment[] = [];
  const regex = new RegExp(MENTION_REGEX.source, 'g');
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    segments.push({ type: 'mention', value: match[0], id: match[1] });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    segments.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return segments;
}

function pushEdge(map: Map<string, ReferenceEdge[]>, key: string, edge: ReferenceEdge): void {
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  // Avoid exact duplicates on the same source -> target + field
  const exists = list.some(
    (e) =>
      e.fromId === edge.fromId &&
      e.toId === edge.toId &&
      e.field === edge.field &&
      e.viaMention === edge.viaMention,
  );
  if (!exists) {
    list.push(edge);
  }
}

export function getEntityKindFromId(id: string): EntityKind {
  if (id.startsWith('SCH-')) return 'schema';
  if (id.startsWith('RES-') && id.includes('.')) return 'resource_fn';
  if (id.startsWith('RES-')) return 'resource';
  if (id.startsWith('ROLE-')) return 'role';
  if (id.startsWith('FEAT-')) return 'feature';
  if (id.startsWith('REQ-')) return 'requirement';
  if (id.includes('/AREA-') || id.startsWith('AREA-')) return 'area';
  if (id.startsWith('SHL-')) return 'shell';
  if (id.startsWith('CMP-')) return 'component';
  if (id.startsWith('MOD-')) return 'module';
  if (id.startsWith('ADR-')) return 'adr';
  if (id.startsWith('CLR-')) return 'color';
  if (id.startsWith('TOK-')) return 'token';
  if (id.startsWith('RULE-')) return 'design_rule';
  if (id.startsWith('AST-')) return 'asset';
  if (id.startsWith('DOC-')) return 'page';
  if (id.startsWith('SCR-')) return 'script';
  return 'unknown';
}

export function buildTraceabilityIndex(project: SlothSpecsProject): TraceabilityIndex {
  const entityMap = new Map<string, EntityInfo>();
  const outgoing = new Map<string, ReferenceEdge[]>();
  const incoming = new Map<string, ReferenceEdge[]>();
  const brokenRefs: Array<{ fromId: string; fromLabel: string; targetId: string; field: string; viaMention: boolean }> = [];

  // 1. Register all valid entities
  for (const s of project.schemas) {
    entityMap.set(s.id, { id: s.id, kind: 'schema', title: s.title });
  }
  for (const r of project.resources) {
    entityMap.set(r.id, { id: r.id, kind: 'resource', title: r.title });
    for (const fn of r.functions) {
      const fnRef = `${r.id}.${fn.name}`;
      entityMap.set(fnRef, {
        id: fnRef,
        kind: 'resource_fn',
        title: `${r.title} → ${fn.name}()`,
        parentId: r.id,
      });
    }
  }
  for (const role of project.roles) {
    entityMap.set(role.id, { id: role.id, kind: 'role', title: role.title });
  }
  for (const feat of project.features) {
    entityMap.set(feat.id, { id: feat.id, kind: 'feature', title: feat.title });
    for (const req of feat.requirements) {
      const snippet = req.text.replace(/\s+/g, ' ').trim().slice(0, 64);
      entityMap.set(req.id, {
        id: req.id,
        kind: 'requirement',
        title: snippet || feat.title,
        parentId: feat.id,
      });
    }
  }
  const areaToShell = new Map<string, string>();
  for (const shl of project.shells) {
    entityMap.set(shl.id, { id: shl.id, kind: 'shell', title: shl.title });
    for (const area of shl.areas) {
      areaToShell.set(area.id, shl.id);
      const qualified = `${shl.id}/${area.id}`;
      entityMap.set(qualified, {
        id: qualified,
        kind: 'area',
        title: area.name,
        parentId: shl.id,
      });
      entityMap.set(area.id, {
        id: area.id,
        kind: 'area',
        title: `${shl.id} / ${area.name}`,
        parentId: shl.id,
      });
    }
  }
  for (const cmp of project.components) {
    entityMap.set(cmp.id, { id: cmp.id, kind: 'component', title: cmp.title });
  }
  for (const mod of project.modules) {
    entityMap.set(mod.id, { id: mod.id, kind: 'module', title: mod.title });
  }
  for (const adr of project.overview.decisions) {
    entityMap.set(adr.id, { id: adr.id, kind: 'adr', title: adr.title });
  }
  const ds = project.designSystem;
  if (ds) {
    for (const c of ds.colors) {
      entityMap.set(c.id, { id: c.id, kind: 'color', title: c.name });
    }
    for (const t of ds.tokens) {
      entityMap.set(t.id, { id: t.id, kind: 'token', title: t.name });
    }
    for (const rule of ds.rules) {
      entityMap.set(rule.id, { id: rule.id, kind: 'design_rule', title: rule.title });
    }
    for (const asset of ds.assets) {
      entityMap.set(asset.id, { id: asset.id, kind: 'asset', title: asset.title });
    }
  }
  for (const page of project.pages ?? []) {
    entityMap.set(page.id, { id: page.id, kind: 'page', title: page.title || page.id });
  }
  for (const script of project.scripts ?? []) {
    entityMap.set(script.id, { id: script.id, kind: 'script', title: script.name || script.id });
  }

  const recordEdge = (
    fromId: string,
    fromKind: EntityKind,
    fromLabel: string,
    rawTargetId: string | undefined,
    field: string,
    viaMention = false,
  ) => {
    if (!rawTargetId || !rawTargetId.trim()) return;
    const toId = rawTargetId.trim();
    const targetInfo = entityMap.get(toId);
    const edge: ReferenceEdge = {
      fromId,
      fromKind,
      fromLabel,
      toId,
      toKind: targetInfo?.kind ?? getEntityKindFromId(toId),
      field,
      viaMention,
      broken: !targetInfo,
    };
    pushEdge(outgoing, fromId, edge);
    if (targetInfo) {
      pushEdge(incoming, toId, edge);
      // Propagate resource_fn incoming edges to parent RES-XX as well so Backlinks on RES-XX reflect function callers
      if (targetInfo.kind === 'resource_fn' && targetInfo.parentId) {
        pushEdge(incoming, targetInfo.parentId, edge);
      }
      // Propagate requirement incoming edges to parent FEAT-XX only when querying? No, keep direct edges clean and handle parent in audit.
    } else {
      brokenRefs.push({ fromId, fromLabel, targetId: toId, field, viaMention });
    }
  };

  const scanMentions = (
    fromId: string,
    fromKind: EntityKind,
    fromLabel: string,
    text: string | undefined,
    field: string,
  ) => {
    if (!text) return;
    for (const targetId of extractMentionIds(text)) {
      recordEdge(fromId, fromKind, fromLabel, targetId, field, true);
    }
  };

  // 2. Scan Overview & ADRs for @ID mentions
  scanMentions('OVERVIEW', 'unknown', 'Project Overview', project.overview.summary, 'summary');
  for (const nn of project.overview.nonNegotiables) {
    scanMentions('OVERVIEW', 'unknown', 'Project Overview', nn, 'nonNegotiables');
  }
  for (const item of project.overview.crossCuttingItems ?? []) {
    scanMentions('OVERVIEW', 'unknown', 'Project Overview', item.details, `crossCutting:${item.category}`);
  }
  for (const adr of project.overview.decisions) {
    scanMentions(adr.id, 'adr', adr.title, adr.decision, 'decision');
    scanMentions(adr.id, 'adr', adr.title, adr.rationale, 'rationale');
  }

  // 3. Scan Schemas
  for (const sch of project.schemas) {
    scanMentions(sch.id, 'schema', sch.title, sch.description, 'description');
    for (const prop of sch.props) {
      if (prop.type.kind === 'ref') {
        recordEdge(sch.id, 'schema', sch.title, prop.type.refSchemaId, `prop:${prop.name}`);
      }
      scanMentions(sch.id, 'schema', sch.title, prop.notes, `prop:${prop.name}.notes`);
    }
  }

  // 4. Scan Resources & Functions
  for (const res of project.resources) {
    scanMentions(res.id, 'resource', res.title, res.description, 'description');
    for (const fn of res.functions) {
      const fnRef = `${res.id}.${fn.name}`;
      const fnLabel = `${res.title} → ${fn.name}()`;
      scanMentions(fnRef, 'resource_fn', fnLabel, fn.description, 'description');
      for (const inp of fn.inputs) {
        if (inp.type.kind === 'ref') {
          recordEdge(fnRef, 'resource_fn', fnLabel, inp.type.refSchemaId, `input:${inp.name}`);
          recordEdge(res.id, 'resource', res.title, inp.type.refSchemaId, `fn:${fn.name}.input:${inp.name}`);
        }
      }
      if (fn.returns?.kind === 'ref') {
        recordEdge(fnRef, 'resource_fn', fnLabel, fn.returns.refSchemaId, 'returns');
        recordEdge(res.id, 'resource', res.title, fn.returns.refSchemaId, `fn:${fn.name}.returns`);
      }
    }
  }

  // 5. Scan Roles
  for (const role of project.roles) {
    scanMentions(role.id, 'role', role.title, role.relationship, 'relationship');
    scanMentions(role.id, 'role', role.title, role.goals, 'goals');
    scanMentions(role.id, 'role', role.title, role.permissions, 'permissions');
    scanMentions(role.id, 'role', role.title, role.outOfScope, 'outOfScope');
  }

  // 6. Scan Features & Requirements
  for (const feat of project.features) {
    scanMentions(feat.id, 'feature', feat.title, feat.description, 'description');
    if (feat.parentFeatureId) {
      recordEdge(feat.id, 'feature', feat.title, feat.parentFeatureId, 'parentFeature');
    }
    for (const repId of feat.replacedBy ?? []) {
      recordEdge(feat.id, 'feature', feat.title, repId, 'replacedBy');
    }
    for (const roleId of feat.roleIds) {
      recordEdge(feat.id, 'feature', feat.title, roleId, 'roles');
    }
    for (const schemaId of feat.schemaIds) {
      recordEdge(feat.id, 'feature', feat.title, schemaId, 'schemas');
    }
    for (const resRef of feat.resourceRefs) {
      recordEdge(feat.id, 'feature', feat.title, resRef, 'resources');
    }
    for (const req of feat.requirements) {
      const reqLabel = `${feat.title} (${req.id})`;
      scanMentions(req.id, 'requirement', reqLabel, req.text, 'text');
      for (const repId of req.replacedBy ?? []) {
        recordEdge(req.id, 'requirement', reqLabel, repId, 'replacedBy');
      }
      for (const schemaId of req.schemaIds) {
        recordEdge(req.id, 'requirement', reqLabel, schemaId, 'schemas');
      }
      for (const resRef of req.resourceRefs) {
        recordEdge(req.id, 'requirement', reqLabel, resRef, 'resources');
      }
      for (const roleId of req.roleIds) {
        recordEdge(req.id, 'requirement', reqLabel, roleId, 'roles');
      }
      for (const cmpId of req.componentIds) {
        recordEdge(req.id, 'requirement', reqLabel, cmpId, 'components');
      }
    }
  }

  // 7. Scan Shells, Areas & NavRules
  for (const shl of project.shells) {
    scanMentions(shl.id, 'shell', shl.title, shl.description, 'description');
    for (const repId of shl.replacedBy ?? []) {
      recordEdge(shl.id, 'shell', shl.title, repId, 'replacedBy');
    }
    for (const roleId of shl.roleIds) {
      recordEdge(shl.id, 'shell', shl.title, roleId, 'roles');
    }
    for (const featId of shl.featureIds) {
      recordEdge(shl.id, 'shell', shl.title, featId, 'features');
    }
    for (const assetId of shl.assetIds ?? []) {
      recordEdge(shl.id, 'shell', shl.title, assetId, 'assets');
    }
    for (const area of shl.areas) {
      const areaLabel = `${shl.title} / ${area.name}`;
      if (area.defaultComponentId) {
        recordEdge(shl.id, 'shell', areaLabel, area.defaultComponentId, `area:${area.name}.default`);
      }
      for (const featId of area.featureIds) {
        recordEdge(shl.id, 'shell', areaLabel, featId, `area:${area.name}.features`);
      }
      for (const schemaId of area.schemaIds) {
        recordEdge(shl.id, 'shell', areaLabel, schemaId, `area:${area.name}.schemas`);
      }
    }
    for (const rule of shl.navRules) {
      const ruleLabel = `${shl.title} (${rule.trigger})`;
      for (const roleId of rule.roleIds) {
        recordEdge(shl.id, 'shell', ruleLabel, roleId, `nav:${rule.trigger}.roles`);
      }
      if (rule.targetShellId) {
        recordEdge(shl.id, 'shell', ruleLabel, rule.targetShellId, `nav:${rule.trigger}.targetShell`);
      }
      if (rule.targetAreaId) {
        recordEdge(shl.id, 'shell', ruleLabel, rule.targetAreaId, `nav:${rule.trigger}.targetArea`);
      }
      if (rule.loadComponentId) {
        recordEdge(shl.id, 'shell', ruleLabel, rule.loadComponentId, `nav:${rule.trigger}.loadComponent`);
      }
      scanMentions(shl.id, 'shell', ruleLabel, rule.notes, `nav:${rule.trigger}.notes`);
    }
  }

  // 8. Scan Components & Blocks
  for (const cmp of project.components) {
    scanMentions(cmp.id, 'component', cmp.title, cmp.description, 'description');
    for (const repId of cmp.replacedBy ?? []) {
      recordEdge(cmp.id, 'component', cmp.title, repId, 'replacedBy');
    }
    for (const featId of cmp.featureIds) {
      recordEdge(cmp.id, 'component', cmp.title, featId, 'features');
    }
    for (const schemaId of cmp.schemaIds) {
      recordEdge(cmp.id, 'component', cmp.title, schemaId, 'schemas');
    }
    for (const assetId of cmp.assetIds ?? []) {
      recordEdge(cmp.id, 'component', cmp.title, assetId, 'assets');
    }
    for (const blk of cmp.blocks) {
      const blkLabel = `${cmp.title} → ${blk.label || blk.controlType}`;
      if (blk.schemaId) {
        recordEdge(cmp.id, 'component', blkLabel, blk.schemaId, `block:${blk.label}.schema`);
      }
      if (blk.slotComponentId) {
        recordEdge(cmp.id, 'component', blkLabel, blk.slotComponentId, `slot:${blk.label}`);
      }
      for (const featId of blk.featureIds) {
        recordEdge(cmp.id, 'component', blkLabel, featId, `block:${blk.label}.features`);
      }
      for (const reqId of blk.reqIds) {
        recordEdge(cmp.id, 'component', blkLabel, reqId, `block:${blk.label}.reqs`);
      }
      if (blk.action) {
        if (blk.action.type === 'load_component') {
          if (blk.action.targetShellId) {
            recordEdge(cmp.id, 'component', blkLabel, blk.action.targetShellId, `action:load.shell`);
          }
          recordEdge(cmp.id, 'component', blkLabel, blk.action.targetAreaId, `action:load.area`);
          recordEdge(cmp.id, 'component', blkLabel, blk.action.componentId, `action:load.component`);
        } else if (blk.action.type === 'switch_shell') {
          recordEdge(cmp.id, 'component', blkLabel, blk.action.targetShellId, `action:switch_shell`);
        } else if (blk.action.type === 'open_modal') {
          recordEdge(cmp.id, 'component', blkLabel, blk.action.componentId, `action:open_modal`);
        } else if (blk.action.type === 'call_resource') {
          recordEdge(cmp.id, 'component', blkLabel, blk.action.resourceRef, `action:call_resource`);
        }
      }
      scanMentions(cmp.id, 'component', blkLabel, blk.notes, `block:${blk.label}.notes`);
    }
  }

  // 9. Scan Modules
  for (const mod of project.modules) {
    scanMentions(mod.id, 'module', mod.title, mod.description, 'description');
    scanMentions(mod.id, 'module', mod.title, mod.doesNotOwn, 'doesNotOwn');
    for (const id of mod.featureIds) recordEdge(mod.id, 'module', mod.title, id, 'features');
    for (const id of mod.shellIds) recordEdge(mod.id, 'module', mod.title, id, 'shells');
    for (const id of mod.componentIds) recordEdge(mod.id, 'module', mod.title, id, 'components');
    for (const id of mod.resourceIds) recordEdge(mod.id, 'module', mod.title, id, 'resources');
    for (const id of mod.schemaIds) recordEdge(mod.id, 'module', mod.title, id, 'schemas');
    for (const id of mod.roleIds) recordEdge(mod.id, 'module', mod.title, id, 'roles');
    for (const dep of mod.dependsOn) {
      recordEdge(mod.id, 'module', mod.title, dep.moduleId, dep.via ? `dependsOn (${dep.via})` : 'dependsOn');
    }
  }

  // 9b. Scan Design System items for @ID mentions
  if (ds) {
    for (const c of ds.colors) {
      scanMentions(c.id, 'color', c.name, c.usage, 'usage');
    }
    for (const t of ds.tokens) {
      scanMentions(t.id, 'token', t.name, t.notes, 'notes');
    }
    for (const rule of ds.rules) {
      scanMentions(rule.id, 'design_rule', rule.title, rule.text, 'text');
    }
    for (const asset of ds.assets) {
      scanMentions(asset.id, 'asset', asset.title, asset.notes, 'notes');
    }
  }

  // 9c. Scan Additional Pages & Scripts for @ID mentions
  for (const page of project.pages ?? []) {
    scanMentions(page.id, 'page', page.title || page.id, page.content, 'content');
  }
  for (const script of project.scripts ?? []) {
    scanMentions(script.id, 'script', script.name || script.id, script.notes, 'notes');
  }

  // 10. Automated Health Audit (8 rules)
  const audit: AuditIssue[] = [];
  let issueIdx = 0;
  const addIssue = (issue: Omit<AuditIssue, 'id'>) => {
    issueIdx += 1;
    audit.push({ id: `AUD-${issueIdx}`, ...issue });
  };

  const isInactiveStatus = (status?: string) => status === 'deferred' || status === 'superseded';
  const packagedFeatures = new Set<string>();
  const packagedShells = new Set<string>();
  const packagedComponents = new Set<string>();
  const packagedResources = new Set<string>();
  for (const mod of project.modules) {
    for (const id of mod.featureIds) packagedFeatures.add(id);
    for (const id of mod.shellIds) packagedShells.add(id);
    for (const id of mod.componentIds) packagedComponents.add(id);
    for (const id of mod.resourceIds) packagedResources.add(id);
  }

  // Rule 1: Broken Reference (error)
  const seenBroken = new Set<string>();
  for (const br of brokenRefs) {
    const key = `${br.fromId}|${br.targetId}|${br.field}`;
    if (seenBroken.has(key)) continue;
    seenBroken.add(key);
    addIssue({
      rule: 'broken_reference',
      severity: 'error',
      entityId: br.fromId,
      targetId: br.targetId,
      message: `${br.fromId} references missing ID ${br.targetId} (${br.viaMention ? '@' : ''}${br.field}).`,
    });
  }

  // Rule 2: Orphan Schema (warning)
  for (const sch of project.schemas) {
    const refs = incoming.get(sch.id) ?? [];
    const referencedByValid = refs.some((e) => {
      if (e.fromId === sch.id) return false; // self-ref does not prevent being orphaned
      return (
        e.fromKind === 'schema' ||
        e.fromKind === 'resource' ||
        e.fromKind === 'resource_fn' ||
        e.fromKind === 'feature' ||
        e.fromKind === 'requirement' ||
        e.fromKind === 'shell' ||
        e.fromKind === 'component'
      );
    });
    if (!referencedByValid) {
      addIssue({
        rule: 'orphan_schema',
        severity: 'warning',
        entityId: sch.id,
        message: `${sch.id} (${sch.title}) is not referenced by any other Schema, Resource Function, Feature, Requirement, Shell Area, or Component.`,
      });
    }
  }

  // Rule 3: Unbacked Feature / Requirement (warning)
  const isResOrCmp = (targetId: string) => {
    const info = entityMap.get(targetId);
    if (!info) return false;
    return info.kind === 'component' || info.kind === 'resource' || info.kind === 'resource_fn';
  };
  const isFeatBacked = (feat: SlothSpecsProject['features'][number]): boolean => {
    const featOut = outgoing.get(feat.id) ?? [];
    const featIn = incoming.get(feat.id) ?? [];
    if (
      featOut.some((e) => isResOrCmp(e.toId)) ||
      featIn.some((e) => e.fromKind === 'component' || e.fromKind === 'resource' || e.fromKind === 'resource_fn')
    ) {
      return true;
    }
    return feat.requirements.some((req) => {
      const reqOut = outgoing.get(req.id) ?? [];
      const reqIn = incoming.get(req.id) ?? [];
      return (
        reqOut.some((e) => isResOrCmp(e.toId)) ||
        reqIn.some((e) => e.fromKind === 'component' || e.fromKind === 'resource' || e.fromKind === 'resource_fn')
      );
    });
  };
  for (const feat of project.features) {
    const featKind = feat.kind ?? 'ui';
    const isNonUiPackaged =
      (featKind === 'library' || featKind === 'concept') && packagedFeatures.has(feat.id);
    const featInactive = isInactiveStatus(feat.status);
    const directOrReqBacked = isFeatBacked(feat);
    for (const req of feat.requirements) {
      if (isInactiveStatus(req.status) || featInactive || isNonUiPackaged) continue;
      const reqOut = outgoing.get(req.id) ?? [];
      const reqIn = incoming.get(req.id) ?? [];
      const reqBacked =
        reqOut.some((e) => isResOrCmp(e.toId)) ||
        reqIn.some((e) => e.fromKind === 'component' || e.fromKind === 'resource' || e.fromKind === 'resource_fn');
      if (!reqBacked) {
        addIssue({
          rule: 'unbacked_feature_or_req',
          severity: 'warning',
          entityId: req.id,
          message: `Requirement ${req.id} in ${feat.id} has no linked UI Component or Resource/Function.`,
        });
      }
    }
    const allReqsInactive =
      feat.requirements.length > 0 && feat.requirements.every((r) => isInactiveStatus(r.status));
    const childBacked = project.features.some(
      (child) => child.parentFeatureId === feat.id && isFeatBacked(child),
    );
    if (!directOrReqBacked && !childBacked && !allReqsInactive && !featInactive && !isNonUiPackaged) {
      addIssue({
        rule: 'unbacked_feature_or_req',
        severity: 'warning',
        entityId: feat.id,
        message: `Feature ${feat.id} (${feat.title}) has zero linked UI Components and zero Resources/Functions.`,
      });
    }
  }

  // Rule 4: Unmounted Component (warning)
  const mountedCmpIds = new Set<string>();
  for (const shl of project.shells) {
    for (const area of shl.areas) {
      if (area.defaultComponentId) mountedCmpIds.add(area.defaultComponentId);
    }
    for (const rule of shl.navRules) {
      if (rule.loadComponentId) mountedCmpIds.add(rule.loadComponentId);
    }
  }
  for (const cmp of project.components) {
    for (const blk of cmp.blocks) {
      if (blk.slotComponentId) mountedCmpIds.add(blk.slotComponentId);
      if (blk.action?.type === 'load_component') mountedCmpIds.add(blk.action.componentId);
      if (blk.action?.type === 'open_modal') mountedCmpIds.add(blk.action.componentId);
    }
  }
  for (const cmp of project.components) {
    if (isInactiveStatus(cmp.status)) continue;
    if (!mountedCmpIds.has(cmp.id)) {
      addIssue({
        rule: 'unmounted_component',
        severity: 'warning',
        entityId: cmp.id,
        message: `Component ${cmp.id} (${cmp.title}) is not a Shell Area default, Nav Rule target, or click-through action target.`,
      });
    }
  }

  // Rule 5: Unpackaged Entity (warning) — Feature, Shell, Component, Resource not in any Module
  for (const feat of project.features) {
    if (isInactiveStatus(feat.status)) continue;
    if (!packagedFeatures.has(feat.id)) {
      addIssue({
        rule: 'unpackaged_entity',
        severity: 'warning',
        entityId: feat.id,
        message: `Feature ${feat.id} (${feat.title}) is not assigned to any Deployable Module.`,
      });
    }
  }
  for (const shl of project.shells) {
    if (isInactiveStatus(shl.status)) continue;
    if (!packagedShells.has(shl.id)) {
      addIssue({
        rule: 'unpackaged_entity',
        severity: 'warning',
        entityId: shl.id,
        message: `Shell ${shl.id} (${shl.title}) is not assigned to any Deployable Module.`,
      });
    }
  }
  for (const cmp of project.components) {
    if (isInactiveStatus(cmp.status)) continue;
    if (!packagedComponents.has(cmp.id)) {
      addIssue({
        rule: 'unpackaged_entity',
        severity: 'warning',
        entityId: cmp.id,
        message: `Component ${cmp.id} (${cmp.title}) is not assigned to any Deployable Module.`,
      });
    }
  }
  for (const res of project.resources) {
    if (!packagedResources.has(res.id)) {
      addIssue({
        rule: 'unpackaged_entity',
        severity: 'warning',
        entityId: res.id,
        message: `Resource ${res.id} (${res.title}) is not assigned to any Deployable Module.`,
      });
    }
  }

  // Rule 6: Unused Role (warning)
  for (const role of project.roles) {
    const refs = incoming.get(role.id) ?? [];
    const used = refs.some(
      (e) =>
        e.fromKind === 'feature' ||
        e.fromKind === 'requirement' ||
        e.fromKind === 'shell' ||
        e.fromKind === 'module',
    );
    if (!used) {
      addIssue({
        rule: 'unused_role',
        severity: 'warning',
        entityId: role.id,
        message: `Role ${role.id} (${role.title}) is not linked to any Feature, Requirement, Shell, Nav Rule, or Module.`,
      });
    }
  }

  // Rule 7: Empty Module (warning)
  for (const mod of project.modules) {
    const total =
      mod.featureIds.length +
      mod.shellIds.length +
      mod.componentIds.length +
      mod.resourceIds.length +
      mod.schemaIds.length +
      mod.roleIds.length;
    if (total === 0) {
      addIssue({
        rule: 'empty_module',
        severity: 'warning',
        entityId: mod.id,
        message: `Module ${mod.id} (${mod.title}) contains zero assigned entities.`,
      });
    }
  }

  // Rule 8: Missing Replacement (error)
  const checkSupersededReplacement = (id: string, label: string, status?: string, replacedBy?: string[]) => {
    if (status !== 'superseded') return;
    const validIds = (replacedBy ?? []).filter((v) => v.trim().length > 0);
    if (validIds.length === 0) {
      addIssue({
        rule: 'missing_replacement',
        severity: 'error',
        entityId: id,
        message: `${label} is marked "superseded" but replacedBy is empty.`,
      });
    }
  };
  for (const feat of project.features) {
    checkSupersededReplacement(feat.id, `Feature ${feat.id} (${feat.title})`, feat.status, feat.replacedBy);
    for (const req of feat.requirements) {
      checkSupersededReplacement(req.id, `Requirement ${req.id}`, req.status, req.replacedBy);
    }
  }
  for (const shl of project.shells) {
    checkSupersededReplacement(shl.id, `Shell ${shl.id} (${shl.title})`, shl.status, shl.replacedBy);
  }
  for (const cmp of project.components) {
    checkSupersededReplacement(cmp.id, `Component ${cmp.id} (${cmp.title})`, cmp.status, cmp.replacedBy);
  }

  const totalLinks = Array.from(outgoing.values()).reduce((sum, list) => sum + list.length, 0);

  return {
    entityMap,
    outgoing,
    incoming,
    audit,
    totalEntities:
      project.schemas.length +
      project.resources.length +
      project.roles.length +
      project.features.length +
      project.shells.length +
      project.components.length +
      project.modules.length +
      project.overview.decisions.length,
    totalLinks,
    areaToShell,
  };
}

export function buildTraceabilityMatrix(
  project: SlothSpecsProject,
  index: TraceabilityIndex,
): TraceabilityMatrixRow[] {
  const uniq = (items: string[]) => Array.from(new Set(items)).sort();
  return project.features.map((feat) => {
    const roleSet = new Set<string>(feat.roleIds);
    const schemaSet = new Set<string>(feat.schemaIds);
    const resSet = new Set<string>(feat.resourceRefs);
    const cmpSet = new Set<string>();
    const shlSet = new Set<string>();
    const modSet = new Set<string>();

    const checkEdge = (id: string) => {
      const info = index.entityMap.get(id);
      if (!info) return;
      if (info.kind === 'role') roleSet.add(id);
      if (info.kind === 'schema') schemaSet.add(id);
      if (info.kind === 'resource' || info.kind === 'resource_fn') resSet.add(id);
      if (info.kind === 'component') cmpSet.add(id);
      if (info.kind === 'shell') shlSet.add(id);
      if (info.kind === 'module') modSet.add(id);
    };

    for (const e of index.outgoing.get(feat.id) ?? []) checkEdge(e.toId);
    for (const e of index.incoming.get(feat.id) ?? []) checkEdge(e.fromId);
    for (const req of feat.requirements) {
      for (const r of req.roleIds) roleSet.add(r);
      for (const s of req.schemaIds) schemaSet.add(s);
      for (const rr of req.resourceRefs) resSet.add(rr);
      for (const c of req.componentIds) cmpSet.add(c);
      for (const e of index.outgoing.get(req.id) ?? []) checkEdge(e.toId);
      for (const e of index.incoming.get(req.id) ?? []) checkEdge(e.fromId);
    }

    // Any shell that mounts one of the linked components
    for (const shl of project.shells) {
      if (shl.featureIds.includes(feat.id)) shlSet.add(shl.id);
      for (const area of shl.areas) {
        if (area.featureIds.includes(feat.id)) shlSet.add(shl.id);
        if (area.defaultComponentId && cmpSet.has(area.defaultComponentId)) shlSet.add(shl.id);
      }
    }
    // Any module that includes this feature
    for (const mod of project.modules) {
      if (mod.featureIds.includes(feat.id)) modSet.add(mod.id);
    }

    return {
      featureId: feat.id,
      featureTitle: feat.title,
      priority: feat.priority,
      reqCount: feat.requirements.length,
      roleIds: uniq(Array.from(roleSet)),
      schemaIds: uniq(Array.from(schemaSet)),
      resourceRefs: uniq(Array.from(resSet)),
      componentIds: uniq(Array.from(cmpSet)),
      shellIds: uniq(Array.from(shlSet)),
      moduleIds: uniq(Array.from(modSet)),
    };
  });
}

export const AUDIT_RULE_LABELS: Record<AuditIssue['rule'], string> = {
  broken_reference: 'Broken Reference',
  orphan_schema: 'Unused Schema',
  unbacked_feature_or_req: 'Unlinked Feature / Requirement',
  unmounted_component: 'Unmounted Component',
  unpackaged_entity: 'Unassigned to Module',
  unused_role: 'Unused Role',
  empty_module: 'Empty Module',
  missing_replacement: 'Missing Replacement',
};
