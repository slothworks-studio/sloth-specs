import { describe, expect, it } from 'vitest';
import { renderComponentToSvg, renderShellToSvg } from '../src/engine/svgWireframe';
import { createSampleProject } from '../src/model/sampleProject';

describe('Deterministic SVG wireframe renderers', () => {
  it('renders a Shell SVG with areas and mounted default components', () => {
    const sample = createSampleProject();
    const svg = renderShellToSvg(sample.shells[0], sample.components);
    const svgRepeat = renderShellToSvg(sample.shells[0], sample.components);
    expect(svg).toBe(svgRepeat);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain('SHL-01 — Main App Shell');
    expect(svg).toContain('AREA-01 NavRail');
    expect(svg).toContain('CMP-02 Sensor List');
  });

  it('renders a Component SVG with schema badges, action markers, and XML escaping', () => {
    const sample = createSampleProject();
    const cmp = sample.components[1];
    cmp.title = 'Sensors <Live> & "Fleet"';
    const svg = renderComponentToSvg(cmp);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('Sensors &lt;Live&gt; &amp; &quot;Fleet&quot;');
    expect(svg).toContain('SCH-02.label');
    expect(svg).toContain('fn:RES-01.scanNodes');
    expect(svg).toContain('modal:CMP-04');
    expect(svg.endsWith('</svg>')).toBe(true);
  });
});
