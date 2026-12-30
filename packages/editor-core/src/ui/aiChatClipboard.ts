import { clipboardImage, isApplePlatform, readClipboardDataTransfer, type ClipboardImage } from '../editor/ImagePaste';

export { isApplePlatform };

/** Image files on the clipboard. Prefer items so the same bitmap is not attached twice. */
export function aiChatClipboardImageFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  const fromItems: File[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file' || !item.type.startsWith('image/')) continue;
    const file = item.getAsFile();
    if (file) fromItems.push(file);
  }
  if (fromItems.length > 0) return fromItems;
  return Array.from(data.files ?? []).filter((file) => file.type.startsWith('image/'));
}

/**
 * Images the composer can attach. File bitmaps win; otherwise reuse the editor
 * clipboard reader so a copied document image (HTML data URL + Markdown text)
 * becomes an attachment instead of plain `![...](...)` text.
 */
export function aiChatClipboardImages(data: DataTransfer | null): {
  files: File[];
  embedded: Promise<ClipboardImage> | null;
} {
  const files = aiChatClipboardImageFiles(data);
  if (files.length > 0) return { files, embedded: null };
  return { files, embedded: clipboardImage(data) };
}

/** macOS pastes with Cmd+V. Ctrl+V is the same paste command and must read the same clipboard. */
export function isAiChatPasteShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): boolean {
  return event.key.toLowerCase() === 'v' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
}

export const readAiChatClipboardData = readClipboardDataTransfer;
