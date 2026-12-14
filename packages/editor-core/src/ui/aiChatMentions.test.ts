import { describe, expect, it } from 'vitest';
import {
  detectActiveMention,
  extractMentionIds,
  formatMentionHighlightHtml,
  replaceActiveMention,
} from './aiChatMentions';

describe('aiChatMentions', () => {
  it('extracts skill and mcp ids from free text', () => {
    expect(extractMentionIds('use /demo and @playwright please /Other')).toEqual({
      skillIds: ['demo', 'other'],
      mcpServerIds: ['playwright'],
    });
  });

  it('detects active mention at caret and replaces it', () => {
    const value = 'hello /de';
    const active = detectActiveMention(value, value.length);
    expect(active).toEqual({ kind: 'skill', triggerIndex: 6, query: 'de' });
    expect(replaceActiveMention(value, value.length, active!, 'demo')).toEqual({
      value: 'hello /demo ',
      caret: 12,
    });
  });

  it('ignores mid-word characters', () => {
    expect(detectActiveMention('price/100', 9)).toBeNull();
  });

  it('highlights mention tokens with accent spans', () => {
    expect(formatMentionHighlightHtml('see @playwright and /demo <x>')).toBe(
      'see <span class="ai-chat-mention-token">@playwright</span> and <span class="ai-chat-mention-token">/demo</span> &lt;x&gt;',
    );
  });
});
