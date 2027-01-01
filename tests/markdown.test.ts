import { describe, expect, it } from 'vitest';
import {
  parseInlineMarkdown,
  parseMarkdownBlocks,
  type InlineNode,
} from '../src/components/common/MarkdownText';

function flattenText(nodes: InlineNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === 'text' || n.type === 'code') return n.value;
      return flattenText(n.children);
    })
    .join('');
}

describe('parseMarkdownBlocks', () => {
  it('parses headings, horizontal rules, blockquotes, and fenced code blocks', () => {
    const blocks = parseMarkdownBlocks([
      '# Title',
      '### Section',
      '---',
      '> Quoted line 1',
      '> Quoted line 2',
      '```ts',
      'const x = @SCH-01;',
      '```',
    ].join('\n'));

    expect(blocks).toEqual([
      { type: 'heading', level: 1, text: 'Title' },
      { type: 'heading', level: 3, text: 'Section' },
      { type: 'hr' },
      { type: 'blockquote', lines: ['Quoted line 1', 'Quoted line 2'] },
      { type: 'code', lang: 'ts', value: 'const x = @SCH-01;' },
    ]);
  });

  it('parses unordered lists (*, -, +), ordered lists, and 1-level indented sub-items', () => {
    const blocks = parseMarkdownBlocks([
      'Intro line',
      '',
      '* interact_studio',
      '  - nested detail',
      '+ plus item',
      '',
      '1. First',
      '2. Second',
      '  1. Sub-step',
    ].join('\n'));

    expect(blocks).toEqual([
      { type: 'paragraph', lines: ['Intro line'] },
      {
        type: 'ul',
        items: [
          {
            text: 'interact_studio',
            children: [{ text: 'nested detail', children: [] }],
          },
          { text: 'plus item', children: [] },
        ],
      },
      {
        type: 'ol',
        items: [
          { text: 'First', children: [] },
          {
            text: 'Second',
            children: [{ text: 'Sub-step', children: [] }],
          },
        ],
      },
    ]);
  });

  it('keeps single newlines inside a paragraph and splits on blank lines', () => {
    const blocks = parseMarkdownBlocks('Line A\nLine B\n\nParagraph 2');
    expect(blocks).toEqual([
      { type: 'paragraph', lines: ['Line A', 'Line B'] },
      { type: 'paragraph', lines: ['Paragraph 2'] },
    ]);
  });
});

describe('parseInlineMarkdown', () => {
  it('never italicizes underscores inside snake_case identifiers', () => {
    const nodes = parseInlineMarkdown('interact_studio and interact_[name tbd] and foo_bar_baz');
    expect(nodes.some((n) => n.type === 'em' || n.type === 'strong')).toBe(false);
    expect(flattenText(nodes)).toBe('interact_studio and interact_[name tbd] and foo_bar_baz');
  });

  it('parses bold, italic, strikethrough, inline code, and preserves @ID mentions in text nodes', () => {
    const nodes = parseInlineMarkdown(
      '**bold** *italic* _word_ __strong__ ~~old~~ `code *literal* @SCH-01` ref @SCH-02',
    );
    expect(nodes.find((n) => n.type === 'strong' && flattenText(n.children) === 'bold')).toBeTruthy();
    expect(nodes.find((n) => n.type === 'strong' && flattenText(n.children) === 'strong')).toBeTruthy();
    expect(nodes.find((n) => n.type === 'em' && flattenText(n.children) === 'italic')).toBeTruthy();
    expect(nodes.find((n) => n.type === 'em' && flattenText(n.children) === 'word')).toBeTruthy();
    expect(nodes.find((n) => n.type === 'del' && flattenText(n.children) === 'old')).toBeTruthy();
    expect(nodes.find((n) => n.type === 'code' && n.value === 'code *literal* @SCH-01')).toBeTruthy();
    expect(
      nodes.some((n) => n.type === 'text' && n.value.includes('@SCH-02')),
    ).toBe(true);
  });

  it('allows http/https links and rejects unsafe schemes like javascript: or data:', () => {
    const safe = parseInlineMarkdown('[Docs](https://specs.slothworks.studio)');
    expect(safe).toEqual([
      {
        type: 'link',
        href: 'https://specs.slothworks.studio',
        children: [{ type: 'text', value: 'Docs' }],
      },
    ]);

    const unsafe = parseInlineMarkdown('[Bad](javascript:alert(1)) [Data](data:text/html,hi)');
    expect(unsafe.some((n) => n.type === 'link')).toBe(false);
  });
});
