/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';

import { createParser, parseMarkdown } from './MarkdownParser';
import { docToMarkdown } from './MarkdownSerializer';
import { normalizeEscapedInlineMarkdownOutsideFences } from './MarkdownTableRules';

function roundTrip(markdown: string): string {
  const doc = parseMarkdown(markdown, createParser());
  expect(doc).not.toBeNull();
  return docToMarkdown(doc!).trimEnd();
}

function hasStrong(markdown: string, text: string): boolean {
  const doc = parseMarkdown(markdown, createParser())!;
  let found = false;
  doc.descendants((node) => {
    if (node.isText && node.text === text && node.marks.some((m) => m.type.name === 'strong')) {
      found = true;
    }
    return true;
  });
  return found;
}

describe('CJK-friendly bold', () => {
  it('parses ** next to CJK punctuation as strong', () => {
    expect(hasStrong('中文，**加粗**。', '加粗')).toBe(true);
    expect(hasStrong('（**加粗**）', '加粗')).toBe(true);
    expect(hasStrong('「**加粗**」', '加粗')).toBe(true);
    expect(hasStrong('这是**加粗**文本', '加粗')).toBe(true);
  });

  it('serializes CJK bold as ** without backslash escapes', () => {
    const saved = roundTrip('中文，**加粗**。');
    expect(saved).toContain('**加粗**');
    expect(saved).not.toContain('\\*');
  });

  it('recovers previously escaped \\*\\* into bold and does not re-escape', () => {
    const saved = roundTrip('中文，\\*\\*加粗\\*\\*。');
    expect(hasStrong('中文，\\*\\*加粗\\*\\*。', '加粗')).toBe(true);
    expect(saved).toContain('**加粗**');
    expect(saved).not.toContain('\\*\\*');
  });

  it('leaves fenced code escapes untouched', () => {
    const source = '正文\n\n```md\n\\*\\*示例\\*\\*\n```\n';
    expect(normalizeEscapedInlineMarkdownOutsideFences(source)).toBe(source);
  });

  it('keeps __underline__ as underline, not strong', () => {
    const doc = parseMarkdown('中文，__下划线__。', createParser())!;
    let underline = false;
    let strong = false;
    doc.descendants((node) => {
      if (node.isText && node.text === '下划线') {
        underline = node.marks.some((m) => m.type.name === 'underline');
        strong = node.marks.some((m) => m.type.name === 'strong');
      }
      return true;
    });
    expect(underline).toBe(true);
    expect(strong).toBe(false);
  });
});
