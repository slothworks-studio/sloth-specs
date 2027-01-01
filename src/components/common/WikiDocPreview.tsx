import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import type { ExportFile } from '../../engine/exporters';
import { parseDeepLinkHash } from '../../model/deepLinks';

export function headingAnchor(text: string): string {
  return text
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function resolveWikiRelativePath(
  currentPath: string,
  rawHref: string,
): { path: string; anchor: string | null } | null {
  const href = rawHref.trim();
  if (!href || /^(?:https?:|mailto:|data:|javascript:)/i.test(href)) {
    return null;
  }

  const hashIdx = href.indexOf('#');
  const pathPart = hashIdx === -1 ? href : href.slice(0, hashIdx);
  const anchor = hashIdx === -1 ? null : href.slice(hashIdx + 1) || null;

  if (!pathPart) {
    return { path: currentPath, anchor };
  }

  const baseDir = currentPath.includes('/')
    ? currentPath.slice(0, currentPath.lastIndexOf('/'))
    : '';

  const segments = pathPart.startsWith('/')
    ? pathPart.split('/')
    : [...(baseDir ? baseDir.split('/') : []), ...pathPart.split('/')];

  const resolved: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      resolved.pop();
    } else {
      resolved.push(seg);
    }
  }

  const joined = resolved.join('/');
  if (!joined) return null;
  return { path: joined, anchor };
}

type DocBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'ul'; items: Array<{ text: string; checked?: boolean }> }
  | { type: 'ol'; items: string[] }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'code'; lang?: string; value: string }
  | { type: 'image'; alt: string; src: string }
  | { type: 'hr' };

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let buf = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      buf += '|';
      i += 1;
      continue;
    }
    if (trimmed[i] === '|') {
      cells.push(buf.trim());
      buf = '';
      continue;
    }
    buf += trimmed[i];
  }
  cells.push(buf.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseDocBlocks(input: string): DocBlock[] {
  const lines = input.replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Strip HTML comment markers (e.g. <!-- sloth-specs:start -->) in preview mode
    if (/^<!--.*-->$/.test(trimmed)) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fence = /^```([\w+-]*)\s*$/.exec(trimmed);
    if (fence) {
      const lang = fence[1] || undefined;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'code', lang, value: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+)$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Standalone image line ![alt](src)
    const imgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(trimmed);
    if (imgMatch) {
      blocks.push({ type: 'image', alt: imgMatch[1], src: imgMatch[2].trim() });
      i += 1;
      continue;
    }

    // Heading
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1].length as 1 | 2 | 3 | 4,
        text: heading[2].trim(),
      });
      i += 1;
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim().length > 0) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Unordered / task list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: Array<{ text: string; checked?: boolean }> = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const body = lines[i].replace(/^\s*[-*+]\s+/, '').trim();
        const task = /^\[( |x|X)\]\s+(.*)$/.exec(body);
        if (task) {
          items.push({ text: task[2], checked: task[1].toLowerCase() === 'x' });
        } else {
          items.push({ text: body });
        }
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, '').trim());
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        /^<!--.*-->$/.test(curTrim) ||
        /^```/.test(curTrim) ||
        /^(#{1,4})\s+/.test(curTrim) ||
        /^(?:---+|\*\*\*+)$/.test(curTrim) ||
        /^!\[[^\]]*\]\([^)]+\)$/.test(curTrim) ||
        curTrim.startsWith('>') ||
        /^\s*[-*+]\s+/.test(cur) ||
        /^\s*\d+\.\s+/.test(cur) ||
        (curTrim.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(curTrim);
      i += 1;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paraLines });
    } else {
      blocks.push({ type: 'paragraph', lines: [trimmed] });
      i += 1;
    }
  }

  return blocks;
}

const CodeBlockView: React.FC<{ lang?: string; value: string }> = ({ lang, value }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="rounded-lg border qs-border-subtle bg-slate-950/90 text-slate-100 overflow-hidden my-3">
      <div className="px-3 py-1 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between text-[10px] font-mono text-slate-400">
        <span>{lang || 'text'}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-cyan-300 cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3 text-xs font-mono leading-relaxed overflow-x-auto whitespace-pre">
        {value}
      </pre>
    </div>
  );
};

export interface WikiDocPreviewProps {
  currentPath: string;
  content: string;
  wikiFiles: ExportFile[];
  projectSlug: string;
  onNavigate: (path: string, anchor: string | null) => void;
  onDeepLink?: (entityId: string) => void;
}

export const WikiDocPreview: React.FC<WikiDocPreviewProps> = ({
  currentPath,
  content,
  wikiFiles,
  projectSlug,
  onNavigate,
  onDeepLink,
}) => {
  const fileMap = useMemo(
    () => new Map(wikiFiles.map((f) => [f.path, f])),
    [wikiFiles],
  );
  const blocks = useMemo(() => parseDocBlocks(content), [content]);

  const renderImage = (alt: string, rawSrc: string, key: React.Key) => {
    const resolved = resolveWikiRelativePath(currentPath, rawSrc);
    const target = resolved ? fileMap.get(resolved.path) : undefined;
    if (!target) {
      return (
        <span key={key} className="inline-block text-xs font-mono qs-muted italic">
          [Image: {alt || rawSrc}]
        </span>
      );
    }
    if (target.kind === 'svg') {
      return (
        <figure key={key} className="my-3 space-y-1.5">
          <div
            className="w-full max-w-4xl overflow-auto [&_svg]:block [&_svg]:max-w-full [&_svg]:h-auto [&_svg]:bg-white [&_svg]:rounded-lg [&_svg]:border [&_svg]:border-slate-300/60 [&_svg]:p-2 [&_svg:not([width])]:w-full"
            dangerouslySetInnerHTML={{ __html: target.content }}
          />
          {alt ? <figcaption className="text-[11px] qs-muted">{alt}</figcaption> : null}
        </figure>
      );
    }
    if (target.kind === 'binary' && target.dataUrl) {
      return (
        <figure key={key} className="my-3 space-y-1.5">
          <img
            src={target.dataUrl}
            alt={alt || target.path}
            className="max-w-full max-h-[60vh] rounded-lg border qs-border-subtle bg-white"
          />
          {alt ? <figcaption className="text-[11px] qs-muted">{alt}</figcaption> : null}
        </figure>
      );
    }
    return null;
  };

  const renderInline = (text: string, allowLinks = true): React.ReactNode[] => {
    const nodes: React.ReactNode[] = [];
    let buf = '';
    let i = 0;

    const flush = () => {
      if (buf.length > 0) {
        nodes.push(buf);
        buf = '';
      }
    };

    while (i < text.length) {
      const ch = text[i];

      // Line break <br />
      if (/^<br\s*\/?>/i.test(text.slice(i))) {
        flush();
        const match = /^<br\s*\/?>/i.exec(text.slice(i))!;
        nodes.push(<br key={`br-${i}`} />);
        i += match[0].length;
        continue;
      }

      // Inline image ![alt](src)
      if (ch === '!' && text[i + 1] === '[') {
        const mid = text.indexOf('](', i + 2);
        const end = mid > -1 ? text.indexOf(')', mid + 2) : -1;
        if (mid > -1 && end > mid + 2) {
          flush();
          const alt = text.slice(i + 2, mid);
          const src = text.slice(mid + 2, end);
          nodes.push(renderImage(alt, src, `img-${i}`));
          i = end + 1;
          continue;
        }
      }

      // Inline code `...`
      if (ch === '`') {
        const end = text.indexOf('`', i + 1);
        if (end > i + 1) {
          flush();
          nodes.push(
            <code
              key={`c-${i}`}
              className="font-mono text-[0.9em] px-1 py-0.5 rounded bg-slate-500/15 border qs-border-subtle"
            >
              {text.slice(i + 1, end)}
            </code>,
          );
          i = end + 1;
          continue;
        }
      }

      // Link [label](href)
      if (allowLinks && ch === '[') {
        const mid = text.indexOf('](', i + 1);
        const end = mid > -1 ? text.indexOf(')', mid + 2) : -1;
        if (mid > i + 1 && end > mid + 2) {
          const label = text.slice(i + 1, mid);
          const href = text.slice(mid + 2, end).trim();
          if (label.length > 0 && !label.includes('\n')) {
            flush();
            const isHttp = /^https?:\/\//i.test(href);
            if (isHttp) {
              const hashPos = href.indexOf('#');
              const parsed = hashPos > -1 ? parseDeepLinkHash(href.slice(hashPos)) : null;
              if (
                onDeepLink &&
                parsed?.entityId &&
                parsed.projectRef?.toLowerCase() === projectSlug.toLowerCase()
              ) {
                nodes.push(
                  <button
                    key={`dl-${i}`}
                    type="button"
                    onClick={() => onDeepLink(parsed.entityId!)}
                    className="text-cyan-600 dark:text-cyan-400 underline decoration-cyan-500/50 hover:decoration-cyan-400 cursor-pointer"
                    title={`Jump to ${parsed.entityId} in editor`}
                  >
                    {renderInline(label, false)}
                  </button>,
                );
              } else {
                nodes.push(
                  <a
                    key={`a-${i}`}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-cyan-600 dark:text-cyan-400 underline decoration-cyan-500/50 hover:decoration-cyan-400 inline-flex items-center gap-0.5"
                  >
                    {renderInline(label, false)}
                    <ExternalLink className="w-3 h-3 inline shrink-0" />
                  </a>,
                );
              }
            } else {
              const resolved = resolveWikiRelativePath(currentPath, href);
              if (resolved && (fileMap.has(resolved.path) || resolved.path === currentPath)) {
                nodes.push(
                  <button
                    key={`nav-${i}`}
                    type="button"
                    data-wiki-link={resolved.path}
                    onClick={() => onNavigate(resolved.path, resolved.anchor)}
                    className="text-cyan-600 dark:text-cyan-400 underline decoration-cyan-500/50 hover:decoration-cyan-400 cursor-pointer"
                  >
                    {renderInline(label, false)}
                  </button>,
                );
              } else {
                nodes.push(
                  <span key={`lnk-${i}`} className="font-mono text-[0.9em] qs-muted">
                    {renderInline(label, false)}
                  </span>,
                );
              }
            }
            i = end + 1;
            continue;
          }
        }
      }

      // Bold **...**
      if (text.startsWith('**', i) && i + 2 < text.length && !/\s/.test(text[i + 2])) {
        const end = text.indexOf('**', i + 2);
        if (end > i + 2) {
          flush();
          nodes.push(
            <strong key={`b-${i}`} className="font-semibold">
              {renderInline(text.slice(i + 2, end), allowLinks)}
            </strong>,
          );
          i = end + 2;
          continue;
        }
      }

      // Italic *...*
      if (ch === '*' && text[i + 1] !== '*' && i + 1 < text.length && !/\s/.test(text[i + 1])) {
        const end = text.indexOf('*', i + 1);
        if (end > i + 1 && text[end - 1] !== ' ') {
          flush();
          nodes.push(
            <em key={`em-${i}`} className="italic">
              {renderInline(text.slice(i + 1, end), allowLinks)}
            </em>,
          );
          i = end + 1;
          continue;
        }
      }

      // Underscore italic _..._ protected against snake_case
      if (
        ch === '_' &&
        text[i + 1] !== '_' &&
        (i === 0 || /[\s([{"'`\-—–]/.test(text[i - 1])) &&
        i + 1 < text.length &&
        !/\s/.test(text[i + 1])
      ) {
        const end = text.indexOf('_', i + 1);
        const after = text[end + 1];
        if (
          end > i + 1 &&
          text[end - 1] !== ' ' &&
          (after === undefined || /[\s.,;:!?)\]}"'`\-—–]/.test(after))
        ) {
          flush();
          nodes.push(
            <em key={`u-${i}`} className="italic">
              {renderInline(text.slice(i + 1, end), allowLinks)}
            </em>,
          );
          i = end + 1;
          continue;
        }
      }

      // Strikethrough ~~...~~
      if (text.startsWith('~~', i) && i + 2 < text.length && !/\s/.test(text[i + 2])) {
        const end = text.indexOf('~~', i + 2);
        if (end > i + 2) {
          flush();
          nodes.push(
            <del key={`d-${i}`} className="line-through opacity-75">
              {renderInline(text.slice(i + 2, end), allowLinks)}
            </del>,
          );
          i = end + 2;
          continue;
        }
      }

      buf += ch;
      i += 1;
    }

    flush();
    return nodes;
  };

  return (
    <article
      data-testid="export-doc-preview"
      className="max-w-4xl qs-panel rounded-xl border qs-border-subtle p-5 sm:p-7 space-y-3 text-sm leading-relaxed"
    >
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          const anchor = headingAnchor(block.text);
          const cls =
            block.level === 1
              ? 'text-xl font-bold tracking-tight pb-2 border-b qs-border-subtle mt-1'
              : block.level === 2
                ? 'text-base font-bold tracking-tight pt-3 pb-1 border-b qs-border-subtle'
                : block.level === 3
                  ? 'text-sm font-semibold pt-2'
                  : 'text-xs font-semibold uppercase tracking-wider qs-muted pt-1.5';
          const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3' | 'h4';
          return (
            <Tag key={idx} id={`wiki-h-${anchor}`} className={cls}>
              {renderInline(block.text)}
            </Tag>
          );
        }

        if (block.type === 'hr') {
          return <hr key={idx} className="border-slate-500/25 my-4" />;
        }

        if (block.type === 'image') {
          return renderImage(block.alt, block.src, idx);
        }

        if (block.type === 'code') {
          return <CodeBlockView key={idx} lang={block.lang} value={block.value} />;
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-cyan-500/60 pl-3.5 py-1 text-xs qs-muted italic space-y-1 bg-cyan-500/5 rounded-r"
            >
              {block.lines.map((line, li) => (
                <p key={li}>{renderInline(line)}</p>
              ))}
            </blockquote>
          );
        }

        if (block.type === 'table') {
          return (
            <div key={idx} className="overflow-x-auto my-2 rounded-lg border qs-border-subtle">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="qs-surface-2/80 border-b qs-border-subtle">
                    {block.headers.map((h, hi) => (
                      <th key={hi} className="py-2 px-3 font-semibold text-[11px] uppercase tracking-wider qs-muted">
                        {renderInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-500/15">
                  {block.rows.map((row, ri) => (
                    <tr key={ri} className="hover:bg-slate-500/5 align-top">
                      {block.headers.map((_, ci) => (
                        <td key={ci} className="py-2 px-3 break-words">
                          {renderInline(row[ci] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={idx} className="space-y-1 pl-1">
              {block.items.map((item, li) => (
                <li key={li} className="flex items-start gap-2">
                  {item.checked !== undefined ? (
                    <input
                      type="checkbox"
                      checked={item.checked}
                      readOnly
                      className="mt-1 accent-emerald-500 shrink-0"
                    />
                  ) : (
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-cyan-400/70 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1">{renderInline(item.text)}</span>
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={idx} className="list-decimal pl-5 space-y-1">
              {block.items.map((item, li) => (
                <li key={li} className="pl-1">
                  {renderInline(item)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={idx} className="leading-relaxed">
            {block.lines.map((line, li) => (
              <React.Fragment key={li}>
                {li > 0 && <br />}
                {renderInline(line)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </article>
  );
};
