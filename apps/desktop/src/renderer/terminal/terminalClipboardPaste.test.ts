import { describe, expect, it } from 'vitest';
import {
  clipboardDataHasImage,
  resolveTerminalPaste,
  TERMINAL_IMAGE_PASTE_CONTROL_CHAR,
} from './terminalClipboardPaste';

describe('clipboardDataHasImage', () => {
  it('detects image entries in items or files', () => {
    expect(clipboardDataHasImage({
      getData: () => '',
      items: [{ type: 'image/png' }],
    })).toBe(true);

    expect(clipboardDataHasImage({
      getData: () => '',
      files: [{ type: 'image/jpeg' }],
    })).toBe(true);

    expect(clipboardDataHasImage({
      getData: () => 'hello',
      items: [{ type: 'text/plain' }],
    })).toBe(false);

    expect(clipboardDataHasImage(null)).toBe(false);
  });
});

describe('resolveTerminalPaste', () => {
  it('prefers text when clipboard contains text', async () => {
    const result = await resolveTerminalPaste({
      readText: async () => 'echo hi',
      hasImage: async () => true,
    });
    expect(result).toEqual({ kind: 'text', text: 'echo hi' });
  });

  it('returns Ctrl+V control char when clipboard has an image and no text', async () => {
    const result = await resolveTerminalPaste({
      readText: async () => '',
      hasImage: async () => true,
    });
    expect(result).toEqual({ kind: 'imageControl', data: TERMINAL_IMAGE_PASTE_CONTROL_CHAR });
  });

  it('falls back to image check when readText rejects', async () => {
    const result = await resolveTerminalPaste({
      readText: async () => { throw new Error('denied'); },
      hasImage: async () => true,
    });
    expect(result).toEqual({ kind: 'imageControl', data: '\x16' });
  });

  it('returns none when clipboard is empty', async () => {
    const result = await resolveTerminalPaste({
      readText: async () => '',
      hasImage: async () => false,
    });
    expect(result).toEqual({ kind: 'none' });
  });
});
