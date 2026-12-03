import { describe, expect, it } from 'vitest';
import {
  parseWindowSession,
  PRIMARY_WINDOW_CONTEXT_ID,
  serializeWindowSession,
  shouldRestoreSessionWindow,
} from './windowSession';

describe('windowSession', () => {
  it('keeps secondary window ids and drops the primary context id', () => {
    const parsed = parseWindowSession({
      version: 1,
      windows: [
        { id: PRIMARY_WINDOW_CONTEXT_ID },
        { id: 'abc', editorOnly: true },
        { id: 'ws-123' },
        { id: '' },
        null,
      ],
    });
    expect(parsed.windows).toEqual([
      { id: 'abc', editorOnly: true },
      { id: 'ws-123' },
    ]);
    expect(JSON.parse(serializeWindowSession(parsed))).toEqual({
      version: 1,
      windows: [
        { id: 'abc', editorOnly: true },
        { id: 'ws-123' },
      ],
    });
  });

  it('restores workbench windows with tabs or a folder, and tear-offs only with tabs', () => {
    expect(shouldRestoreSessionWindow({ openTabCount: 1 })).toBe(true);
    expect(shouldRestoreSessionWindow({ openTabCount: 0, rootPath: '/tmp/proj' })).toBe(true);
    expect(shouldRestoreSessionWindow({ openTabCount: 0, editorOnly: true, rootPath: '/tmp/proj' })).toBe(false);
    expect(shouldRestoreSessionWindow({ openTabCount: 0, rootPath: null })).toBe(false);
  });
});
