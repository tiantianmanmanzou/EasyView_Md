import { describe, expect, it } from 'vitest';
import {
  TERMINAL_FONT_DEFAULT,
  TERMINAL_FONT_FAMILIES,
  TERMINAL_FONT_STORAGE_KEY,
  loadTerminalFont,
  saveTerminalFont,
  terminalFontFamily,
} from './terminalFont';

function memoryStorage(initial: Record<string, string> = {}): Pick<Storage, 'getItem' | 'setItem'> & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('terminal font', () => {
  it('defaults to Sarasa Mono SC and only accepts the three monospace choices', () => {
    expect(TERMINAL_FONT_STORAGE_KEY).toBe('easyview-desktop-terminal-font');
    expect(TERMINAL_FONT_DEFAULT).toBe('sarasa');
    expect(terminalFontFamily('sarasa')).toContain('"Sarasa Mono SC"');
    expect(TERMINAL_FONT_FAMILIES.sfMono.startsWith('"SF Mono"')).toBe(true);
    expect(TERMINAL_FONT_FAMILIES.menlo.startsWith('Menlo')).toBe(true);
    expect(loadTerminalFont(memoryStorage())).toBe('sarasa');
    expect(loadTerminalFont(memoryStorage({ [TERMINAL_FONT_STORAGE_KEY]: 'pingFang' }))).toBe('sarasa');
  });

  it('remembers the chosen monospace font', () => {
    const storage = memoryStorage();
    saveTerminalFont(storage, 'menlo');
    expect(loadTerminalFont(storage)).toBe('menlo');
  });
});
