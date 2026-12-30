/**
 * Control character for Ctrl+V (ASCII SYN / 0x16).
 * Claude Code, Codex CLI, and other terminal AI CLIs listen for Ctrl+V to read
 * image data directly from the system clipboard and attach it as `[Image #N]`.
 */
export const TERMINAL_IMAGE_PASTE_CONTROL_CHAR = '\x16';

export type TerminalPasteOutcome =
  | { kind: 'text'; text: string }
  | { kind: 'imageControl'; data: string }
  | { kind: 'none' };

export interface ClipboardDataLike {
  getData(format: string): string;
  items?: ArrayLike<{ type: string }>;
  files?: ArrayLike<{ type: string }>;
}

export function clipboardDataHasImage(clipboardData: ClipboardDataLike | null | undefined): boolean {
  if (!clipboardData) return false;
  if (clipboardData.items) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      if (clipboardData.items[i]?.type?.startsWith('image/')) return true;
    }
  }
  if (clipboardData.files) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      if (clipboardData.files[i]?.type?.startsWith('image/')) return true;
    }
  }
  return false;
}

/**
 * Resolve what to send when a paste action is triggered programmatically
 * (e.g. Cmd+V / Ctrl+V keydown or context menu Paste).
 */
export async function resolveTerminalPaste(deps: {
  readText: () => Promise<string>;
  hasImage: () => Promise<boolean>;
}): Promise<TerminalPasteOutcome> {
  let text = '';
  try {
    text = await deps.readText();
  } catch {
    text = '';
  }
  if (text) {
    return { kind: 'text', text };
  }

  try {
    if (await deps.hasImage()) {
      return { kind: 'imageControl', data: TERMINAL_IMAGE_PASTE_CONTROL_CHAR };
    }
  } catch {
    // Ignore clipboard probe failures.
  }

  return { kind: 'none' };
}
