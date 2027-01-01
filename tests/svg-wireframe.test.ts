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
    expect(svg).toContain('SHL-01 — Calculator Window');
    expect(svg).toContain('AREA-01 DisplayHeader');
    expect(svg).toContain('CMP-02 Arithmetic Keypad');
  });

  it('renders a Component SVG with schema badges, action markers, and XML escaping', () => {
    const sample = createSampleProject();
    const cmp = sample.components[0];
    cmp.title = 'Display <Live> & "Keys"';
    const svg = renderComponentToSvg(cmp);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('Display &lt;Live&gt; &amp; &quot;Keys&quot;');
    expect(svg).toContain('SCH-01.display');
    expect(svg).toContain('fn:RES-02.copy');
    expect(svg).toContain('modal:CMP-04');
    expect(svg.endsWith('</svg>')).toBe(true);
  });
});
