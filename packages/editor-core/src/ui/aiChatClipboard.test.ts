/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { aiChatClipboardImages, isAiChatPasteShortcut } from './aiChatClipboard';

describe('aiChatClipboardImages', () => {
  it('reads a copied document image from HTML when the clipboard has no image file', async () => {
    const data = new DataTransfer();
    data.setData('text/plain', '![shot](./shot.png)');
    data.setData('text/html', '<img src="data:image/png;base64,AA==">');
    const pasted = aiChatClipboardImages(data);
    expect(pasted.files).toEqual([]);
    await expect(pasted.embedded).resolves.toEqual({ dataUrl: 'data:image/png;base64,AA==', name: 'image' });
  });

  it('leaves ordinary Markdown image text alone when the clipboard has no image bytes', () => {
    const data = new DataTransfer();
    data.setData('text/plain', '![shot](./shot.png)');
    expect(aiChatClipboardImages(data)).toEqual({ files: [], embedded: null });
  });

  it('prefers clipboard image files over an embedded data URL', () => {
    const data = new DataTransfer();
    const file = new File([Uint8Array.of(1, 2, 3)], 'icon.png', { type: 'image/png' });
    data.items.add(file);
    data.setData('text/html', '<img src="data:image/png;base64,AA==">');
    const pasted = aiChatClipboardImages(data);
    expect(pasted.embedded).toBeNull();
    expect(pasted.files.map((item) => item.name)).toEqual(['icon.png']);
  });

  it('treats Ctrl+V and Cmd+V as the same paste shortcut', () => {
    expect(isAiChatPasteShortcut({ key: 'v', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false })).toBe(true);
    expect(isAiChatPasteShortcut({ key: 'v', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false })).toBe(true);
    expect(isAiChatPasteShortcut({ key: 'v', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true })).toBe(false);
  });
});
