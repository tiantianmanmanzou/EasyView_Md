/** Parse `/skill` and `@mcp` tokens from the composer text. */

import { escapeHtml } from './escapeHtml';

const SKILL_TOKEN = /(?:^|[\s])\/([a-zA-Z0-9][\w.-]*)/g;
const MCP_TOKEN = /(?:^|[\s])@([a-zA-Z0-9][\w.-]*)/g;
/** Completed or in-progress mention tokens for composer/bubble highlight. */
const MENTION_HIGHLIGHT = /(^|[\s])([/@][^\s/@]*)/g;

export type MentionKind = 'skill' | 'mcp';

export interface ActiveMentionQuery {
  kind: MentionKind;
  /** Index of `/` or `@` in the full value. */
  triggerIndex: number;
  /** Text after the trigger up to the caret. */
  query: string;
}

export function extractMentionIds(text: string): { skillIds: string[]; mcpServerIds: string[] } {
  const skillIds = new Set<string>();
  const mcpServerIds = new Set<string>();
  for (const match of text.matchAll(SKILL_TOKEN)) {
    if (match[1]) skillIds.add(match[1].toLowerCase());
  }
  for (const match of text.matchAll(MCP_TOKEN)) {
    if (match[1]) mcpServerIds.add(match[1]);
  }
  return { skillIds: [...skillIds], mcpServerIds: [...mcpServerIds] };
}

/** Detect an unfinished `/` or `@` mention immediately before the caret. */
export function detectActiveMention(value: string, caret: number): ActiveMentionQuery | null {
  const before = value.slice(0, Math.max(0, caret));
  const match = before.match(/(?:^|[\s])([/@])([^\s/@]*)$/);
  if (!match || match.index === undefined) return null;
  const triggerChar = match[1]!;
  const query = match[2] ?? '';
  const triggerIndex = match.index + (match[0].startsWith('/') || match[0].startsWith('@') ? 0 : 1);
  return {
    kind: triggerChar === '/' ? 'skill' : 'mcp',
    triggerIndex,
    query,
  };
}

export function replaceActiveMention(
  value: string,
  caret: number,
  active: ActiveMentionQuery,
  insertionId: string,
): { value: string; caret: number } {
  const prefix = active.kind === 'skill' ? '/' : '@';
  const token = `${prefix}${insertionId} `;
  const end = caret;
  const next = `${value.slice(0, active.triggerIndex)}${token}${value.slice(end)}`;
  const nextCaret = active.triggerIndex + token.length;
  return { value: next, caret: nextCaret };
}

/** Escape text and wrap `/skill` / `@mcp` tokens for accent-colored display. */
export function formatMentionHighlightHtml(text: string): string {
  let result = '';
  let last = 0;
  for (const match of text.matchAll(MENTION_HIGHLIGHT)) {
    const index = match.index ?? 0;
    const lead = match[1] ?? '';
    const token = match[2] ?? '';
    if (!token) continue;
    const tokenStart = index + lead.length;
    result += escapeHtml(text.slice(last, tokenStart));
    result += `<span class="ai-chat-mention-token">${escapeHtml(token)}</span>`;
    last = tokenStart + token.length;
  }
  result += escapeHtml(text.slice(last));
  return result;
}
