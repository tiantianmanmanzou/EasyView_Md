import { describe, expect, it } from 'vitest';
import { decideExternalPreviewReload } from './externalPreviewReload';

describe('decideExternalPreviewReload', () => {
  it('reloads a clean preview', () => {
    expect(decideExternalPreviewReload({ dirty: false, size: 2, mtime: 9, ignored: null })).toBe('reload');
  });

  it('prompts while the preview has unsaved edits', () => {
    expect(decideExternalPreviewReload({ dirty: true, size: 2, mtime: 9, ignored: null })).toBe('prompt');
  });

  it('does not prompt again for a stamp the user already kept', () => {
    expect(decideExternalPreviewReload({
      dirty: true,
      size: 2,
      mtime: 9,
      ignored: { size: 2, mtime: 9 },
    })).toBe('ignore');
  });

  it('prompts again when the disk copy changes after the user kept their edits', () => {
    expect(decideExternalPreviewReload({
      dirty: true,
      size: 3,
      mtime: 10,
      ignored: { size: 2, mtime: 9 },
    })).toBe('prompt');
  });
});
