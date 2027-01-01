import { GRAPH_KIND_META, type GraphLayoutResult } from './graphLayout';
import { escapeXml } from './svgWireframe';

function truncateText(text: string, maxChars: number): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

export function renderGraphToSvg(
  layout: Omit<GraphLayoutResult, 'countsByKind'>,
  options?: { title?: string; subtitle?: string },
): string {
  const title = options?.title ?? 'Architecture Graph';
  const subtitle =
    options?.subtitle ??
    `${layout.nodes.length} node${layout.nodes.length === 1 ? '' : 's'} • ${layout.edges.length} link${layout.edges.length === 1 ? '' : 's'}`;

  const headerH = 56;
  const footerH = 26;
  const padX = 24;
  const b = layout.bounds;
  const contentW = Math.max(640, Math.ceil(b.width));
  const contentH = Math.max(240, Math.ceil(b.height));
  const svgW = contentW + padX * 2;
  const svgH = headerH + contentH + footerH;
  const offsetX = padX - b.minX + (contentW - b.width) / 2;
  const offsetY = headerH - b.minY + (contentH - b.height) / 2;

  const nodeMap = new Map(layout.nodes.map((n) => [n.id, n]));
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" font-family="ui-sans-serif, system-ui, sans-serif">`,
  );
  parts.push(
    `<defs><marker id="qs-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b"/></marker></defs>`,
  );
  parts.push(`<rect width="${svgW}" height="${svgH}" fill="#f8fafc"/>`);
  parts.push(`<rect x="1" y="1" width="${svgW - 2}" height="${svgH - 2}" fill="none" stroke="#cbd5e1" stroke-width="2"/>`);
  parts.push(`<text x="${padX}" y="28" font-size="16" font-weight="700" fill="#0f172a">${escapeXml(title)}</text>`);
  parts.push(`<text x="${padX}" y="45" font-size="11" fill="#475569">${escapeXml(subtitle)}</text>`);
  parts.push(`<rect x="${padX}" y="${headerH}" width="${contentW}" height="${contentH}" rx="8" fill="#ffffff" stroke="#e2e8f0" stroke-width="1"/>`);

  parts.push(`<g transform="translate(${offsetX.toFixed(1)} ${offsetY.toFixed(1)})">`);

  // Edges
  for (const edge of layout.edges) {
    const from = nodeMap.get(edge.fromId);
    const to = nodeMap.get(edge.toId);
    if (!from || !to) continue;

    if (edge.isSelfLoop) {
      const sx = from.x + from.w - 18;
      const sy = from.y;
      parts.push(
        `<path d="M ${sx} ${sy} C ${sx} ${sy - 44}, ${sx + 56} ${sy - 44}, ${from.x + from.w} ${sy + 18}" fill="none" stroke="#64748b" stroke-width="1.4" marker-end="url(#qs-arrow)"/>`,
      );
      if (edge.label) {
        parts.push(
          `<text x="${sx + 26}" y="${sy - 29}" text-anchor="middle" font-size="9.5" font-family="ui-monospace, monospace" fill="#334155">${escapeXml(truncateText(edge.label, 18))}</text>`,
        );
      }
      continue;
    }

    const goRight = to.x >= from.x;
    const x1 = goRight ? from.x + from.w : from.x;
    const y1 = from.y + from.h / 2;
    const x2 = goRight ? to.x : to.x + to.w;
    const y2 = to.y + to.h / 2;
    const bend = Math.max(40, Math.abs(x2 - x1) * 0.45);
    const c1x = goRight ? x1 + bend : x1 - bend;
    const c2x = goRight ? x2 - bend : x2 + bend;
    parts.push(
      `<path d="M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}" fill="none" stroke="#64748b" stroke-width="1.4" marker-end="url(#qs-arrow)"/>`,
    );
    if (edge.label) {
      const lx = (x1 + x2) / 2;
      const ly = (y1 + y2) / 2;
      const label = truncateText(edge.label, 22);
      const pillW = Math.min(156, label.length * 6.2 + 12);
      parts.push(
        `<rect x="${(lx - pillW / 2).toFixed(1)}" y="${(ly - 8).toFixed(1)}" width="${pillW.toFixed(1)}" height="15" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.6"/>`,
      );
      parts.push(
        `<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle" font-size="9" font-family="ui-monospace, monospace" fill="#334155">${escapeXml(label)}</text>`,
      );
    }
  }

  // Nodes
  for (const node of layout.nodes) {
    const meta = GRAPH_KIND_META[node.kind];
    parts.push(`<g transform="translate(${node.x} ${node.y})">`);
    parts.push(
      `<rect width="${node.w}" height="${node.h}" rx="8" fill="#ffffff" stroke="${meta.stroke}" stroke-width="1.6"/>`,
    );
    parts.push(
      `<rect width="${node.w}" height="22" rx="8" fill="${meta.stroke}" fill-opacity="0.14"/>`,
    );
    parts.push(
      `<rect y="14" width="${node.w}" height="8" fill="${meta.stroke}" fill-opacity="0.14"/>`,
    );
    parts.push(
      `<text x="10" y="14" font-size="9.5" font-weight="700" font-family="ui-monospace, monospace" fill="#0f172a">${escapeXml(`${meta.label} · ${node.id}`)}</text>`,
    );
    parts.push(
      `<text x="10" y="38" font-size="12" font-weight="700" fill="#0f172a">${escapeXml(truncateText(node.title, 28))}</text>`,
    );
    if (node.subtitle) {
      parts.push(
        `<text x="10" y="51" font-size="10" fill="#475569">${escapeXml(truncateText(node.subtitle, 32))}</text>`,
      );
    }
    if (node.detailLines && node.detailLines.length > 0) {
      parts.push(
        `<line x1="8" y1="58" x2="${node.w - 8}" y2="58" stroke="${meta.stroke}" stroke-opacity="0.28" stroke-width="1"/>`,
      );
      node.detailLines.forEach((line, i) => {
        parts.push(
          `<text x="10" y="${72 + i * 15}" font-size="9.5" font-family="ui-monospace, monospace" fill="#334155">${escapeXml(truncateText(line, 30))}</text>`,
        );
      });
    }
    parts.push('</g>');
  }

  parts.push('</g>');
  parts.push(
    `<text x="${padX}" y="${svgH - 9}" font-size="10" fill="#64748b">Generated deterministically by sloth-specs</text>`,
  );
  parts.push('</svg>');
  return parts.join('\n');
}
