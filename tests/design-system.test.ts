import { describe, expect, it } from 'vitest';
import {
  bytesToDataUrl,
  computeContrastRatio,
  contrastGrade,
  dataUrlToBytes,
  decodeHtmlAssetContent,
  generateDesignSystemCss,
  getAssetExtension,
  isHtmlAsset,
} from '../src/engine/designSystem';
import { createSampleProject } from '../src/model/sampleProject';

describe('Design System utilities', () => {
  it('computes WCAG contrast ratios and grades accurately', () => {
    const bw = computeContrastRatio('#000000', '#ffffff');
    expect(bw).toBe(21);
    expect(contrastGrade(bw).label).toBe('AAA');

    const low = computeContrastRatio('#777777', '#888888');
    expect(low).not.toBeNull();
    expect(contrastGrade(low).label).toBe('Low');
    expect(computeContrastRatio('invalid', '#fff')).toBeNull();
  });

  it('generates :root and .dark CSS custom properties including custom token names', () => {
    const sample = createSampleProject();
    sample.designSystem!.tokens.push({
      id: 'TOK-99',
      name: 'panel-gap-custom',
      category: 'Spacing',
      value: '12px',
    });
    const css = generateDesignSystemCss(sample.designSystem!);
    expect(css).toContain(':root {');
    expect(css).toContain('.dark {');
    expect(css).toContain('--color-equals-cyan: #0284c7;');
    expect(css).toContain('--color-equals-cyan: #38bdf8;');
    expect(css).toContain('--radius-key: 8px;');
    expect(css).toContain('--panel-gap-custom: 12px;');
  });

  it('decodes both UTF-8 SVG and base64 binary data URLs into bytes', () => {
    const svgText = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
    const svgBytes = dataUrlToBytes(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`);
    expect(new TextDecoder().decode(svgBytes)).toBe(svgText);

    const pngBytes = dataUrlToBytes('data:image/png;base64,iVBORw0KGgo=');
    expect(pngBytes[0]).toBe(0x89);
    expect(pngBytes[1]).toBe(0x50);
    expect(pngBytes[2]).toBe(0x4e);
    expect(pngBytes[3]).toBe(0x47);
  });

  it('handles HTML Prototype assets (detection, extension, UTF-8 round-trip)', () => {
    const html = '<!doctype html><html><body><h1>Prototype</h1></body></html>';
    expect(isHtmlAsset({ mimeType: 'text/html', filename: 'demo.html' })).toBe(true);
    expect(isHtmlAsset({ mimeType: '', filename: 'demo.htm' })).toBe(true);
    expect(isHtmlAsset({ mimeType: 'image/svg+xml', filename: 'demo.svg' })).toBe(false);
    expect(getAssetExtension('text/html', 'demo.html')).toBe('html');

    const dataUrl = bytesToDataUrl(new TextEncoder().encode(html), 'text/html');
    expect(dataUrl.startsWith('data:text/html;charset=utf-8,')).toBe(true);
    expect(decodeHtmlAssetContent({ dataUrl })).toBe(html);
  });
});
