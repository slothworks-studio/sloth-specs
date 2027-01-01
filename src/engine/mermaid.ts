import type { SlothSpecsProject, TypeRef } from '../model/types';

export function escapeMermaidLabel(text: string): string {
  return (text || '')
    .replace(/\r?\n/g, ' ')
    .replace(/"/g, "'")
    .replace(/[<>{}\[\]|`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeMermaidId(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!cleaned) return 'node_x';
  return /^[0-9]/.test(cleaned) ? `n_${cleaned}` : cleaned;
}

function formatErType(t: TypeRef): string {
  let base: string;
  if (t.kind === 'ref') {
    base = sanitizeMermaidId(t.refSchemaId || 'SCH_REF');
  } else {
    base = t.scalarType ?? 'string';
  }
  const listSuffix = t.isList ? '_list' : '';
  const optSuffix = t.optional ? '_opt' : '';
  return `${base}${listSuffix}${optSuffix}`;
}

export function generateSchemaErDiagram(project: SlothSpecsProject): string {
  if (project.schemas.length === 0) {
    return ['erDiagram', '  NO_SCHEMAS {', '    string note "Add schemas to render ER diagram"', '  }'].join('\n');
  }

  const lines: string[] = ['erDiagram'];
  const schemaNodeId = new Map<string, string>();
  for (const sch of project.schemas) {
    schemaNodeId.set(sch.id, sanitizeMermaidId(`${sch.id}_${sch.title}`));
  }

  for (const sch of project.schemas) {
    const nodeId = schemaNodeId.get(sch.id)!;
    lines.push(`  ${nodeId} {`);
    if (sch.props.length === 0) {
      lines.push('    string _empty "no properties"');
    } else {
      for (const prop of sch.props) {
        const typeToken = formatErType(prop.type);
        const propName = sanitizeMermaidId(prop.name || 'field');
        const notesParts: string[] = [];
        if (prop.type.kind === 'ref' && prop.type.refSchemaId) {
          notesParts.push(`ref ${prop.type.refSchemaId}${prop.type.isList ? '[]' : ''}${prop.type.optional ? '?' : ''}`);
        } else if (prop.type.scalarType === 'enum' && prop.type.enumValues?.length) {
          notesParts.push(prop.type.enumValues.join(' / '));
        }
        if (prop.notes) notesParts.push(prop.notes);
        const comment = notesParts.length > 0 ? ` "${escapeMermaidLabel(notesParts.join(' - '))}"` : '';
        lines.push(`    ${typeToken} ${propName}${comment}`);
      }
    }
    lines.push('  }');
  }

  for (const sch of project.schemas) {
    const fromNode = schemaNodeId.get(sch.id)!;
    for (const prop of sch.props) {
      if (prop.type.kind === 'ref' && prop.type.refSchemaId) {
        const toNode = schemaNodeId.get(prop.type.refSchemaId);
        if (!toNode) continue;
        const relation = prop.type.isList ? '||--o{' : '}o--||';
        const label = escapeMermaidLabel(prop.name || 'ref');
        lines.push(`  ${fromNode} ${relation} ${toNode} : "${label}"`);
      }
    }
  }

  return lines.join('\n');
}

export function generateModuleArchitectureDiagram(project: SlothSpecsProject): string {
  if (project.modules.length === 0) {
    return ['flowchart LR', '  empty["No deployable modules defined yet"]'].join('\n');
  }

  const lines: string[] = ['flowchart LR'];
  const modIds = new Set(project.modules.map((m) => m.id));

  for (const mod of project.modules) {
    const nid = sanitizeMermaidId(mod.id);
    const title = escapeMermaidLabel(mod.title);
    const platform = escapeMermaidLabel(mod.platform || 'Platform');
    const summary = `${mod.featureIds.length}F / ${mod.shellIds.length}S / ${mod.componentIds.length}C / ${mod.resourceIds.length}R`;
    lines.push(`  ${nid}["${mod.id}: ${title} (${platform}) - ${summary}"]`);
  }

  for (const mod of project.modules) {
    const fromNode = sanitizeMermaidId(mod.id);
    for (const dep of mod.dependsOn) {
      if (!modIds.has(dep.moduleId)) continue;
      const toNode = sanitizeMermaidId(dep.moduleId);
      const via = dep.via ? escapeMermaidLabel(dep.via) : '';
      if (via) {
        lines.push(`  ${fromNode} -->|"${via}"| ${toNode}`);
      } else {
        lines.push(`  ${fromNode} --> ${toNode}`);
      }
    }
  }

  return lines.join('\n');
}

export function generateNavigationFlowchart(project: SlothSpecsProject): string {
  if (project.shells.length === 0 && project.components.length === 0) {
    return ['flowchart TD', '  empty["No shells or components defined yet"]'].join('\n');
  }

  const lines: string[] = ['flowchart TD'];
  const cmpMap = new Map(project.components.map((c) => [c.id, c]));
  const shlMap = new Map(project.shells.map((s) => [s.id, s]));
  const areaToShell = new Map<string, string>();
  const declaredNodes = new Set<string>();

  for (const shl of project.shells) {
    const sgId = sanitizeMermaidId(`SG_${shl.id}`);
    lines.push(`  subgraph ${sgId}["${shl.id}: ${escapeMermaidLabel(shl.title)}"]`);
    const shlNode = sanitizeMermaidId(shl.id);
    lines.push(`    ${shlNode}["${shl.id}: ${escapeMermaidLabel(shl.title)}"]`);
    declaredNodes.add(shlNode);

    for (const area of shl.areas) {
      areaToShell.set(area.id, shl.id);
      const areaNode = sanitizeMermaidId(`${shl.id}_${area.id}`);
      const defaultLabel = area.defaultComponentId ? ` (${area.defaultComponentId})` : '';
      lines.push(`    ${areaNode}["${area.id}: ${escapeMermaidLabel(area.name)}${defaultLabel}"]`);
      declaredNodes.add(areaNode);
      if (area.defaultComponentId && cmpMap.has(area.defaultComponentId)) {
        const cmpNode = sanitizeMermaidId(area.defaultComponentId);
        if (!declaredNodes.has(cmpNode)) {
          const cmp = cmpMap.get(area.defaultComponentId)!;
          lines.push(`    ${cmpNode}(["${cmp.id}: ${escapeMermaidLabel(cmp.title)}"])`);
          declaredNodes.add(cmpNode);
        }
        lines.push(`    ${areaNode} --- ${cmpNode}`);
      }
    }
    lines.push('  end');
  }

  // Ensure unmounted components are also declared if referenced
  for (const cmp of project.components) {
    const cmpNode = sanitizeMermaidId(cmp.id);
    if (!declaredNodes.has(cmpNode)) {
      lines.push(`  ${cmpNode}(["${cmp.id}: ${escapeMermaidLabel(cmp.title)}"])`);
      declaredNodes.add(cmpNode);
    }
  }

  // Navigation rules
  for (const shl of project.shells) {
    const fromNode = sanitizeMermaidId(shl.id);
    for (const rule of shl.navRules) {
      const label = escapeMermaidLabel(rule.trigger || 'nav');
      if (rule.targetShellId && shlMap.has(rule.targetShellId)) {
        lines.push(`  ${fromNode} -->|"${label}"| ${sanitizeMermaidId(rule.targetShellId)}`);
      }
      if (rule.loadComponentId && cmpMap.has(rule.loadComponentId)) {
        lines.push(`  ${fromNode} -.->|"${label}"| ${sanitizeMermaidId(rule.loadComponentId)}`);
      }
    }
  }

  // Component block click-through actions
  const seenEdges = new Set<string>();
  const addEdge = (line: string) => {
    if (!seenEdges.has(line)) {
      seenEdges.add(line);
      lines.push(line);
    }
  };
  for (const cmp of project.components) {
    const fromNode = sanitizeMermaidId(cmp.id);
    for (const blk of cmp.blocks) {
      if (!blk.action) continue;
      const lbl = escapeMermaidLabel(blk.label || blk.controlType);
      if (blk.action.type === 'load_component' && cmpMap.has(blk.action.componentId)) {
        addEdge(`  ${fromNode} -->|"load: ${lbl}"| ${sanitizeMermaidId(blk.action.componentId)}`);
      } else if (blk.action.type === 'switch_shell' && shlMap.has(blk.action.targetShellId)) {
        addEdge(`  ${fromNode} -->|"shell: ${lbl}"| ${sanitizeMermaidId(blk.action.targetShellId)}`);
      } else if (blk.action.type === 'open_modal' && cmpMap.has(blk.action.componentId)) {
        addEdge(`  ${fromNode} -.->|"modal: ${lbl}"| ${sanitizeMermaidId(blk.action.componentId)}`);
      } else if (blk.action.type === 'call_resource') {
        const resNode = sanitizeMermaidId(`RESREF_${blk.action.resourceRef}`);
        if (!declaredNodes.has(resNode)) {
          lines.push(`  ${resNode}{{"${escapeMermaidLabel(blk.action.resourceRef)}"}}`);
          declaredNodes.add(resNode);
        }
        addEdge(`  ${fromNode} -.->|"call: ${lbl}"| ${resNode}`);
      }
    }
  }

  return lines.join('\n');
}
