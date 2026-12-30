export const TERMINAL_FONT_STORAGE_KEY = 'easyview-desktop-terminal-font';
export const TERMINAL_FONTS = ['sarasa', 'sfMono', 'menlo'] as const;
export type TerminalFont = (typeof TERMINAL_FONTS)[number];
export const TERMINAL_FONT_DEFAULT: TerminalFont = 'sarasa';

export const TERMINAL_FONT_FAMILIES: Record<TerminalFont, string> = {
  sarasa: '"Sarasa Mono SC", "PingFang SC", "Hiragino Sans GB", "JetBrains Mono", "SF Mono", Menlo, Consolas, "Cascadia Mono", monospace',
  sfMono: '"SF Mono", "PingFang SC", "Hiragino Sans GB", Menlo, monospace',
  menlo: 'Menlo, "PingFang SC", "Hiragino Sans GB", monospace',
};

export function isTerminalFont(value: string): value is TerminalFont {
  return (TERMINAL_FONTS as readonly string[]).includes(value);
}

export function terminalFontFamily(font: TerminalFont): string {
  return TERMINAL_FONT_FAMILIES[font];
}

export function loadTerminalFont(storage: Pick<Storage, 'getItem'>): TerminalFont {
  try {
    const raw = storage.getItem(TERMINAL_FONT_STORAGE_KEY);
    if (raw && isTerminalFont(raw)) return raw;
  } catch {
    // Ignore storage read errors.
  }
  return TERMINAL_FONT_DEFAULT;
}

export function saveTerminalFont(storage: Pick<Storage, 'setItem'>, font: TerminalFont): void {
  try {
    storage.setItem(TERMINAL_FONT_STORAGE_KEY, font);
  } catch {
    // Ignore storage write errors.
  }
}
