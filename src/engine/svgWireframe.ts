import type { ComponentDef, ControlType, ShellDef, WireframeBlock } from '../model/types';
import { GRID_DIMS } from '../model/grid';

export function escapeXml(text: string): string {
  return (text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(text: string, maxChars: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

function controlTypeGlyphSvg(type: ControlType, x: number, y: number, w: number, h: number): string {
  const pad = Math.min(8, Math.min(w, h) * 0.14);
  const ix = x + pad;
  const iy = y + pad;
  const iw = Math.max(4, w - pad * 2);
  const ih = Math.max(4, h - pad * 2);

  switch (type) {
    case 'heading':
      return `<line x1="${ix}" y1="${y + h - 8}" x2="${ix + iw * 0.6}" y2="${y + h - 8}" stroke="#334155" stroke-width="2" />`;
    case 'button':
      return `<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" rx="6" fill="#0ea5e9" fill-opacity="0.16" stroke="#0284c7" stroke-width="1.5" />`;
    case 'input':
      return `<rect x="${ix}" y="${iy + ih * 0.18}" width="${iw}" height="${Math.max(10, ih * 0.64)}" rx="3" fill="#ffffff" stroke="#475569" stroke-width="1.2" />`;
    case 'select': {
      const cx = ix + iw - 12;
      const cy = iy + ih / 2;
      return `<rect x="${ix}" y="${iy + ih * 0.18}" width="${iw}" height="${Math.max(10, ih * 0.64)}" rx="3" fill="#ffffff" stroke="#475569" stroke-width="1.2" /><path d="M${cx - 4} ${cy - 2} L${cx} ${cy + 2} L${cx + 4} ${cy - 2}" fill="none" stroke="#334155" stroke-width="1.5" />`;
    }
    case 'toggle': {
      const ty = y + h / 2 - 7;
      return `<rect x="${ix}" y="${ty}" width="26" height="14" rx="7" fill="#cbd5e1" stroke="#475569" stroke-width="1" /><circle cx="${ix + 19}" cy="${ty + 7}" r="4.5" fill="#0284c7" />`;
    }
    case 'list': {
      const lines: string[] = [];
      const rowCount = Math.min(5, Math.max(2, Math.floor(ih / 18)));
      for (let i = 1; i < rowCount; i += 1) {
        const ly = iy + (ih * i) / rowCount;
        lines.push(`<line x1="${ix}" y1="${ly}" x2="${ix + iw}" y2="${ly}" stroke="#94a3b8" stroke-dasharray="3 2" stroke-width="1" />`);
      }
      return lines.join('');
    }
    case 'card':
      return `<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" rx="4" fill="#f8fafc" stroke="#64748b" stroke-width="1.2" />`;
    case 'nav': {
      const items: string[] = [];
      const count = Math.min(4, Math.max(2, Math.floor(ih / 20)));
      for (let i = 0; i < count; i += 1) {
        const ry = iy + 6 + i * ((ih - 10) / count);
        items.push(`<rect x="${ix + 2}" y="${ry}" width="${iw * 0.7}" height="5" rx="2" fill="#94a3b8" />`);
      }
      return items.join('');
    }
    case 'tabs': {
      const tw = iw / 3;
      return [0, 1, 2]
        .map(
          (i) =>
            `<rect x="${ix + i * tw + 1}" y="${iy}" width="${Math.max(4, tw - 3)}" height="${Math.min(18, ih * 0.5)}" rx="2" fill="${i === 0 ? '#0ea5e9' : '#cbd5e1'}" fill-opacity="${i === 0 ? '0.35' : '0.5'}" stroke="#64748b" stroke-width="1" />`,
        )
        .join('');
    }
    case 'media':
      return `<rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="#e2e8f0" stroke="#64748b" stroke-width="1" /><line x1="${ix}" y1="${iy}" x2="${ix + iw}" y2="${iy + ih}" stroke="#94a3b8" stroke-width="1" /><line x1="${ix + iw}" y1="${iy}" x2="${ix}" y2="${iy + ih}" stroke="#94a3b8" stroke-width="1" />`;
    case 'hotspot':
      return `<rect x="${x + 2}" y="${y + 2}" width="${Math.max(4, w - 4)}" height="${Math.max(4, h - 4)}" rx="4" fill="#f59e0b" fill-opacity="0.12" stroke="#d97706" stroke-dasharray="5 3" stroke-width="1.5" />`;
    case 'slot':
      return `<rect x="${x + 2}" y="${y + 2}" width="${Math.max(4, w - 4)}" height="${Math.max(4, h - 4)}" rx="4" fill="#e2e8f0" fill-opacity="0.35" stroke="#64748b" stroke-dasharray="4 4" stroke-width="1.2" />`;
  }
}

function actionBadgeText(block: WireframeBlock): string | null {
  if (!block.action) return null;
  switch (block.action.type) {
    case 'load_component':
      return `-> ${block.action.componentId}`;
    case 'switch_shell':
      return `=> ${block.action.targetShellId}`;
    case 'open_modal':
      return `modal:${block.action.componentId}`;
    case 'call_resource':
      return `fn:${block.action.resourceRef}`;
  }
}

export function renderShellToSvg(shell: ShellDef, components: ComponentDef[]): string {
  const { cols, rows } = GRID_DIMS[shell.density];
  const cell = shell.density === 'lg' ? 32 : shell.density === 'md' ? 44 : 52;
  const padX = 24;
  const headerH = 58;
  const footerH = 26;
  const gridW = cols * cell;
  const gridH = rows * cell;
  const svgW = gridW + padX * 2;
  const svgH = headerH + gridH + footerH;
  const cmpMap = new Map(components.map((c) => [c.id, c]));

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">`,
  );
  parts.push(`<rect width="${svgW}" height="${svgH}" fill="#f8fafc" />`);
  parts.push(`<rect x="1" y="1" width="${svgW - 2}" height="${svgH - 2}" fill="none" stroke="#cbd5e1" stroke-width="2" />`);
  // Header
  parts.push(
    `<text x="${padX}" y="28" font-size="16" font-weight="700" fill="#0f172a">${escapeXml(`${shell.id} — ${shell.title}`)}</text>`,
  );
  parts.push(
    `<text x="${padX}" y="46" font-size="11" fill="#475569">${escapeXml(`Shell • ${shell.density.toUpperCase()} (${cols}×${rows} square grid) • ${shell.areas.length} areas • ${shell.navRules.length} nav rules`)}</text>`,
  );

  // Grid background
  parts.push(`<rect x="${padX}" y="${headerH}" width="${gridW}" height="${gridH}" fill="#ffffff" stroke="#334155" stroke-width="1.5" />`);
  for (let c = 1; c < cols; c += 1) {
    const gx = padX + c * cell;
    parts.push(`<line x1="${gx}" y1="${headerH}" x2="${gx}" y2="${headerH + gridH}" stroke="#e2e8f0" stroke-width="1" />`);
  }
  for (let r = 1; r < rows; r += 1) {
    const gy = headerH + r * cell;
    parts.push(`<line x1="${padX}" y1="${gy}" x2="${padX + gridW}" y2="${gy}" stroke="#e2e8f0" stroke-width="1" />`);
  }

  // Areas
  for (const area of shell.areas) {
    const ax = padX + area.x * cell;
    const ay = headerH + area.y * cell;
    const aw = area.w * cell;
    const ah = area.h * cell;
    parts.push(
      `<rect x="${ax + 2}" y="${ay + 2}" width="${Math.max(4, aw - 4)}" height="${Math.max(4, ah - 4)}" rx="4" fill="#0ea5e9" fill-opacity="0.06" stroke="#0284c7" stroke-width="1.5" />`,
    );
    // Miniature nested component silhouettes
    const defaultCmp = area.defaultComponentId ? cmpMap.get(area.defaultComponentId) : undefined;
    if (defaultCmp) {
      const cDims = GRID_DIMS[defaultCmp.density];
      const innerX = ax + 8;
      const innerY = ay + 36;
      const innerW = Math.max(8, aw - 16);
      const innerH = Math.max(8, ah - 48);
      if (innerW > 20 && innerH > 20) {
        for (const blk of defaultCmp.blocks) {
          const bx = innerX + (blk.x / cDims.cols) * innerW;
          const by = innerY + (blk.y / cDims.rows) * innerH;
          const bw = Math.max(3, (blk.w / cDims.cols) * innerW);
          const bh = Math.max(3, (blk.h / cDims.rows) * innerH);
          parts.push(
            `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="#94a3b8" fill-opacity="0.2" stroke="#64748b" stroke-width="0.7" />`,
          );
        }
      }
    }

    const maxChars = Math.max(8, Math.floor((aw - 16) / 7));
    parts.push(
      `<text x="${ax + 8}" y="${ay + 18}" font-size="11" font-weight="700" fill="#0f172a">${escapeXml(truncateText(`${area.id} ${area.name}`, maxChars))}</text>`,
    );
    if (area.defaultComponentId) {
      const cmpTitle = defaultCmp ? `${defaultCmp.id} ${defaultCmp.title}` : area.defaultComponentId;
      parts.push(
        `<text x="${ax + 8}" y="${ay + 31}" font-size="9.5" fill="#0369a1">${escapeXml(truncateText(`default: ${cmpTitle}`, maxChars + 4))}</text>`,
      );
    }
    const tags = [...area.featureIds, ...area.schemaIds];
    if (tags.length > 0 && ah >= 54) {
      parts.push(
        `<text x="${ax + 8}" y="${ay + ah - 8}" font-size="9" fill="#475569">${escapeXml(truncateText(tags.join(' '), maxChars + 6))}</text>`,
      );
    }
  }

  // Footer
  parts.push(
    `<text x="${padX}" y="${svgH - 9}" font-size="10" fill="#64748b">Generated deterministically by sloth-specs</text>`,
  );
  parts.push('</svg>');
  return parts.join('\n');
}

export function renderComponentToSvg(component: ComponentDef): string {
  const { cols, rows } = GRID_DIMS[component.density];
  const cell = component.density === 'lg' ? 32 : component.density === 'md' ? 44 : 52;
  const padX = 24;
  const headerH = 58;
  const footerH = 26;
  const gridW = cols * cell;
  const gridH = rows * cell;
  const svgW = gridW + padX * 2;
  const svgH = headerH + gridH + footerH;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">`,
  );
  parts.push(`<rect width="${svgW}" height="${svgH}" fill="#f8fafc" />`);
  parts.push(`<rect x="1" y="1" width="${svgW - 2}" height="${svgH - 2}" fill="none" stroke="#cbd5e1" stroke-width="2" />`);
  parts.push(
    `<text x="${padX}" y="28" font-size="16" font-weight="700" fill="#0f172a">${escapeXml(`${component.id} — ${component.title} [${component.kind}]`)}</text>`,
  );
  parts.push(
    `<text x="${padX}" y="46" font-size="11" fill="#475569">${escapeXml(`Component • ${component.density.toUpperCase()} (${cols}×${rows} square grid) • ${component.blocks.length} blocks`)}</text>`,
  );

  // Grid background
  parts.push(`<rect x="${padX}" y="${headerH}" width="${gridW}" height="${gridH}" fill="#ffffff" stroke="#334155" stroke-width="1.5" />`);
  for (let c = 1; c < cols; c += 1) {
    const gx = padX + c * cell;
    parts.push(`<line x1="${gx}" y1="${headerH}" x2="${gx}" y2="${headerH + gridH}" stroke="#e2e8f0" stroke-width="1" />`);
  }
  for (let r = 1; r < rows; r += 1) {
    const gy = headerH + r * cell;
    parts.push(`<line x1="${padX}" y1="${gy}" x2="${padX + gridW}" y2="${gy}" stroke="#e2e8f0" stroke-width="1" />`);
  }

  for (const blk of component.blocks) {
    const bx = padX + blk.x * cell;
    const by = headerH + blk.y * cell;
    const bw = blk.w * cell;
    const bh = blk.h * cell;

    parts.push(
      `<rect x="${bx + 1}" y="${by + 1}" width="${Math.max(4, bw - 2)}" height="${Math.max(4, bh - 2)}" rx="3" fill="#f1f5f9" stroke="#334155" stroke-width="1.2" />`,
    );
    parts.push(controlTypeGlyphSvg(blk.controlType, bx + 1, by + 1, Math.max(4, bw - 2), Math.max(4, bh - 2)));

    const maxChars = Math.max(6, Math.floor((bw - 14) / 6.5));
    const displayLabel = blk.label || blk.controlType;
    parts.push(
      `<text x="${bx + 8}" y="${by + 16}" font-size="10.5" font-weight="700" fill="#0f172a">${escapeXml(truncateText(displayLabel, maxChars))}</text>`,
    );

    const schemaBadge = blk.schemaId
      ? blk.schemaProp
        ? `${blk.schemaId}.${blk.schemaProp}`
        : blk.schemaId
      : null;
    const actionBadge = actionBadgeText(blk);
    const metaParts: string[] = [blk.controlType];
    if (schemaBadge) metaParts.push(schemaBadge);
    if (actionBadge) metaParts.push(actionBadge);

    if (bh >= 32) {
      parts.push(
        `<text x="${bx + 8}" y="${by + bh - 7}" font-size="9" fill="${actionBadge ? '#0369a1' : '#475569'}">${escapeXml(truncateText(metaParts.join(' • '), maxChars + 6))}</text>`,
      );
    }

    if (actionBadge) {
      parts.push(`<circle cx="${bx + bw - 9}" cy="${by + 9}" r="4" fill="#d97706" />`);
    }
  }

  parts.push(
    `<text x="${padX}" y="${svgH - 9}" font-size="10" fill="#64748b">Generated deterministically by sloth-specs</text>`,
  );
  parts.push('</svg>');
  return parts.join('\n');
}
