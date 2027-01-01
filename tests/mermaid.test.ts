import { describe, expect, it } from 'vitest';
import {
  generateModuleArchitectureDiagram,
  generateNavigationFlowchart,
  generateSchemaErDiagram,
} from '../src/engine/mermaid';
import { createSampleProject } from '../src/model/sampleProject';

function hasBalancedQuotes(mermaidCode: string): boolean {
  for (const line of mermaidCode.split('\n')) {
    const count = (line.match(/"/g) ?? []).length;
    if (count % 2 !== 0) return false;
  }
  return true;
}

describe('Mermaid diagram generators', () => {
  it('generates valid ER diagram with cardinality for single and list refs', () => {
    const sample = createSampleProject();
    const er = generateSchemaErDiagram(sample);
    expect(er.startsWith('erDiagram')).toBe(true);
    expect(er).toContain('SCH_03_Reading }o--|| SCH_02_SensorNode : "node"');
    expect(er).toContain('SCH_04_FieldReport ||--o{ SCH_03_Reading : "readings"');
    expect(hasBalancedQuotes(er)).toBe(true);
  });

  it('generates valid Module Architecture flowchart with via labels', () => {
    const sample = createSampleProject();
    const arch = generateModuleArchitectureDiagram(sample);
    expect(arch.startsWith('flowchart LR')).toBe(true);
    expect(arch).toContain('MOD_01 -->|"HTTPS / JSON"| MOD_02');
    expect(hasBalancedQuotes(arch)).toBe(true);
  });

  it('generates valid Navigation flowchart with shells, components, and actions', () => {
    const sample = createSampleProject();
    const nav = generateNavigationFlowchart(sample);
    expect(nav.startsWith('flowchart TD')).toBe(true);
    expect(nav).toContain('subgraph SG_SHL_01');
    expect(nav).toContain('subgraph SG_SHL_02');
    expect(nav).toContain('CMP_01 -->|"shell: Sign Out"| SHL_02');
    expect(nav).toContain('CMP_01 -.->|"modal: Inspect Report"| CMP_04');
    expect(hasBalancedQuotes(nav)).toBe(true);
  });

  it('escapes special characters in titles safely', () => {
    const sample = createSampleProject();
    sample.modules[0].title = 'Tablet "Pro" [v2] <beta>';
    sample.modules[0].dependsOn[0].via = 'REST / "JSON" | TLS';
    const arch = generateModuleArchitectureDiagram(sample);
    expect(arch).not.toContain('<beta>');
    expect(arch).not.toContain('[v2]');
    expect(hasBalancedQuotes(arch)).toBe(true);
  });
});
