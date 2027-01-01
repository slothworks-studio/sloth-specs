import React, { useMemo } from 'react';
import { MentionText } from './MentionInput';

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'code'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'del'; children: InlineNode[] }
  | { type: 'link'; href: string; children: InlineNode[] };

export interface MarkdownListItem {
  text: string;
  children: MarkdownListItem[];
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; lines: string[] }
  | { type: 'ul'; items: MarkdownListItem[] }
  | { type: 'ol'; items: MarkdownListItem[] }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'code'; lang?: string; value: string }
  | { type: 'hr' };

function isBoundaryBefore(ch: string | undefined): boolean {
  return ch === undefined || /[\s([{"'`\-—–]/.test(ch);
}

function isBoundaryAfter(ch: string | undefined): boolean {
  return ch === undefined || /[\s.,;:!?)\]}"'`\-—–]/.test(ch);
}

function isSafeHttpUrl(raw: string): boolean {
  return /^https?:\/\/\S+$/i.test(raw.trim());
}

function findClosingDelimiter(
  text: string,
  from: number,
  delim: string,
  requireBoundaryAfter = false,
): number {
  let idx = text.indexOf(delim, from);
  while (idx !== -1) {
    const insideChar = text[idx - 1];
    const afterChar = text[idx + delim.length];
    if (
      idx > from &&
      insideChar !== undefined &&
      !/\s/.test(insideChar) &&
      (!requireBoundaryAfter || isBoundaryAfter(afterChar))
    ) {
      // Avoid matching '**' as closing '*' inside single-star italic scan
      if (delim === '*' && afterChar === '*') {
        idx = text.indexOf(delim, idx + 2);
        continue;
      }
      return idx;
    }
    idx = text.indexOf(delim, idx + 1);
  }
  return -1;
}

export function parseInlineMarkdown(text: string, allowLinks = true): InlineNode[] {
  const nodes: InlineNode[] = [];
  let buf = '';
  let i = 0;

  const flush = () => {
    if (buf.length > 0) {
      nodes.push({ type: 'text', value: buf });
      buf = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // 1) Inline code span `...`
    if (ch === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        nodes.push({ type: 'code', value: text.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    // 2) Safe http(s) link [label](url)
    if (allowLinks && ch === '[') {
      const mid = text.indexOf('](', i + 1);
      if (mid > i + 1) {
        const closeParen = text.indexOf(')', mid + 2);
        if (closeParen > mid + 2) {
          const label = text.slice(i + 1, mid);
          const href = text.slice(mid + 2, closeParen).trim();
          if (label.length > 0 && !label.includes('\n') && isSafeHttpUrl(href)) {
            flush();
            nodes.push({
              type: 'link',
              href,
              children: parseInlineMarkdown(label, false),
            });
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // 3) Bold **...**
    if (text.startsWith('**', i) && i + 2 < text.length && !/\s/.test(text[i + 2])) {
      const end = findClosingDelimiter(text, i + 2, '**');
      if (end !== -1) {
        flush();
        nodes.push({
          type: 'strong',
          children: parseInlineMarkdown(text.slice(i + 2, end), allowLinks),
        });
        i = end + 2;
        continue;
      }
    }

    // 4) Strikethrough ~~...~~
    if (text.startsWith('~~', i) && i + 2 < text.length && !/\s/.test(text[i + 2])) {
      const end = findClosingDelimiter(text, i + 2, '~~');
      if (end !== -1) {
        flush();
        nodes.push({
          type: 'del',
          children: parseInlineMarkdown(text.slice(i + 2, end), allowLinks),
        });
        i = end + 2;
        continue;
      }
    }

    // 5) Word-boundary bold __...__
    if (
      text.startsWith('__', i) &&
      isBoundaryBefore(text[i - 1]) &&
      i + 2 < text.length &&
      !/\s/.test(text[i + 2])
    ) {
      const end = findClosingDelimiter(text, i + 2, '__', true);
      if (end !== -1) {
        flush();
        nodes.push({
          type: 'strong',
          children: parseInlineMarkdown(text.slice(i + 2, end), allowLinks),
        });
        i = end + 2;
        continue;
      }
    }

    // 6) Italic *...* (must not be ** or followed by whitespace)
    if (ch === '*' && text[i + 1] !== '*' && i + 1 < text.length && !/\s/.test(text[i + 1])) {
      const end = findClosingDelimiter(text, i + 1, '*');
      if (end !== -1) {
        flush();
        nodes.push({
          type: 'em',
          children: parseInlineMarkdown(text.slice(i + 1, end), allowLinks),
        });
        i = end + 1;
        continue;
      }
    }

    // 7) Word-boundary italic _..._ (protects snake_case like interact_studio)
    if (
      ch === '_' &&
      text[i + 1] !== '_' &&
      isBoundaryBefore(text[i - 1]) &&
      i + 1 < text.length &&
      !/\s/.test(text[i + 1])
    ) {
      const end = findClosingDelimiter(text, i + 1, '_', true);
      if (end !== -1) {
        flush();
        nodes.push({
          type: 'em',
          children: parseInlineMarkdown(text.slice(i + 1, end), allowLinks),
        });
        i = end + 1;
        continue;
      }
    }

    buf += ch;
    i += 1;
  }

  flush();
  return nodes;
}

const UL_RE = /^(\s*)([-*+])\s+(.*)$/;
const OL_RE = /^(\s*)(\d+)\.\s+(.*)$/;
const HEADING_RE = /^(#{1,4})\s+(.*)$/;
const HR_RE = /^\s*(?:---+|\*\*\*+)\s*$/;
const FENCE_RE = /^```([\w+-]*)\s*$/;
const QUOTE_RE = /^\s*>\s?(.*)$/;

function matchListLine(line: string): { kind: 'ul' | 'ol'; indent: number; text: string } | null {
  const ul = UL_RE.exec(line);
  if (ul) return { kind: 'ul', indent: ul[1].replace(/\t/g, '  ').length, text: ul[3] };
  const ol = OL_RE.exec(line);
  if (ol) return { kind: 'ol', indent: ol[1].replace(/\t/g, '  ').length, text: ol[3] };
  return null;
}

export function parseMarkdownBlocks(input: string): MarkdownBlock[] {
  const lines = input.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines between blocks
    if (line.trim().length === 0) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fence = FENCE_RE.exec(line.trim());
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
    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading
    const heading = HEADING_RE.exec(line);
    if (heading) {
      blocks.push({
        type: 'heading',
        level: heading[1].length as 1 | 2 | 3 | 4,
        text: heading[2].trim(),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (QUOTE_RE.test(line)) {
      const qLines: string[] = [];
      while (i < lines.length) {
        const qm = QUOTE_RE.exec(lines[i]);
        if (!qm) break;
        qLines.push(qm[1]);
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: qLines });
      continue;
    }

    // Lists (unordered / ordered with 1-level indented nesting)
    const listStart = matchListLine(line);
    if (listStart) {
      const kind = listStart.kind;
      const baseIndent = listStart.indent;
      const items: MarkdownListItem[] = [];
      while (i < lines.length) {
        const m = matchListLine(lines[i]);
        if (!m) break;
        if (m.indent >= baseIndent + 2 && items.length > 0) {
          items[items.length - 1].children.push({ text: m.text, children: [] });
          i += 1;
          continue;
        }
        if (m.kind !== kind && m.indent <= baseIndent) break;
        items.push({ text: m.text, children: [] });
        i += 1;
      }
      blocks.push({ type: kind, items });
      continue;
    }

    // Paragraph (stop before blank line or another block starter)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (cur.trim().length === 0) break;
      if (
        paraLines.length > 0 &&
        (FENCE_RE.test(cur.trim()) ||
          HR_RE.test(cur) ||
          HEADING_RE.test(cur) ||
          QUOTE_RE.test(cur) ||
          matchListLine(cur) !== null)
      ) {
        break;
      }
      paraLines.push(cur);
      i += 1;
    }
    blocks.push({ type: 'paragraph', lines: paraLines });
  }

  return blocks;
}

function renderInlineNodes(nodes: InlineNode[], enableMentions: boolean, keyPrefix: string): React.ReactNode {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return enableMentions ? (
          <MentionText key={key} text={node.value} />
        ) : (
          <React.Fragment key={key}>{node.value}</React.Fragment>
        );
      case 'code':
        return (
          <code
            key={key}
            className="font-mono text-[0.9em] px-1 py-0.5 rounded bg-slate-500/15 border qs-border-subtle"
          >
            {node.value}
          </code>
        );
      case 'strong':
        return (
          <strong key={key} className="font-semibold">
            {renderInlineNodes(node.children, enableMentions, key)}
          </strong>
        );
      case 'em':
        return (
          <em key={key} className="italic">
            {renderInlineNodes(node.children, enableMentions, key)}
          </em>
        );
      case 'del':
        return (
          <del key={key} className="line-through opacity-75">
            {renderInlineNodes(node.children, enableMentions, key)}
          </del>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-cyan-600 dark:text-cyan-400 underline underline-offset-2 hover:opacity-80"
          >
            {renderInlineNodes(node.children, enableMentions, key)}
          </a>
        );
    }
  });
}

function renderLines(lines: string[], enableMentions: boolean, keyPrefix: string): React.ReactNode {
  return lines.map((line, idx) => (
    <React.Fragment key={`${keyPrefix}-l${idx}`}>
      {idx > 0 && <br />}
      {renderInlineNodes(parseInlineMarkdown(line), enableMentions, `${keyPrefix}-l${idx}`)}
    </React.Fragment>
  ));
}

function renderListItems(
  items: MarkdownListItem[],
  listTag: 'ul' | 'ol',
  enableMentions: boolean,
  keyPrefix: string,
): React.ReactNode {
  return items.map((item, idx) => (
    <li key={`${keyPrefix}-i${idx}`} className="leading-relaxed">
      {renderInlineNodes(parseInlineMarkdown(item.text), enableMentions, `${keyPrefix}-i${idx}`)}
      {item.children.length > 0 &&
        (listTag === 'ul' ? (
          <ul className="list-disc pl-5 mt-1 space-y-0.5">
            {renderListItems(item.children, 'ul', enableMentions, `${keyPrefix}-i${idx}-sub`)}
          </ul>
        ) : (
          <ol className="list-decimal pl-5 mt-1 space-y-0.5">
            {renderListItems(item.children, 'ol', enableMentions, `${keyPrefix}-i${idx}-sub`)}
          </ol>
        ))}
    </li>
  ));
}

export interface MarkdownTextProps {
  text: string;
  enableMentions?: boolean;
  className?: string;
}

export const MarkdownText: React.FC<MarkdownTextProps> = ({
  text,
  enableMentions = true,
  className = '',
}) => {
  const blocks = useMemo(() => (text ? parseMarkdownBlocks(text) : []), [text]);
  if (blocks.length === 0) return null;

  // Keep single plain paragraph compact inside tight rows (Requirements, Non-Negotiables)
  if (blocks.length === 1 && blocks[0].type === 'paragraph') {
    return (
      <div className={`break-words leading-relaxed ${className}`}>
        {renderLines(blocks[0].lines, enableMentions, 'p0')}
      </div>
    );
  }

  return (
    <div className={`space-y-2 break-words ${className}`}>
      {blocks.map((block, idx) => {
        const key = `b${idx}`;
        switch (block.type) {
          case 'heading': {
            const cls =
              block.level === 1
                ? 'text-base font-bold'
                : block.level === 2
                  ? 'text-sm font-bold'
                  : block.level === 3
                    ? 'text-[13px] font-semibold'
                    : 'text-xs font-semibold uppercase tracking-wide qs-muted';
            return (
              <div key={key} className={cls}>
                {renderInlineNodes(parseInlineMarkdown(block.text), enableMentions, key)}
              </div>
            );
          }
          case 'paragraph':
            return (
              <p key={key} className="m-0 leading-relaxed">
                {renderLines(block.lines, enableMentions, key)}
              </p>
            );
          case 'ul':
            return (
              <ul key={key} className="list-disc pl-5 m-0 space-y-1">
                {renderListItems(block.items, 'ul', enableMentions, key)}
              </ul>
            );
          case 'ol':
            return (
              <ol key={key} className="list-decimal pl-5 m-0 space-y-1">
                {renderListItems(block.items, 'ol', enableMentions, key)}
              </ol>
            );
          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="border-l-2 border-cyan-500/60 pl-3 m-0 qs-muted italic leading-relaxed"
              >
                {renderLines(block.lines, enableMentions, key)}
              </blockquote>
            );
          case 'code':
            return (
              <pre
                key={key}
                className="font-mono text-xs rounded-lg border qs-border-subtle qs-bg p-2.5 m-0 overflow-x-auto leading-relaxed"
              >
                <code>{block.value}</code>
              </pre>
            );
          case 'hr':
            return <hr key={key} className="border-0 border-t qs-border-subtle my-2" />;
        }
      })}
    </div>
  );
};
