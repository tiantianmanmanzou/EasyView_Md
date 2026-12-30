import { describe, expect, it } from 'vitest';
import {
  TERMINAL_PANEL_DEFAULT_WIDTH,
  TERMINAL_PANEL_WIDTH_STORAGE_KEY,
  clampTerminalPanelWidth,
  loadTerminalPanelWidth,
  saveTerminalPanelWidth,
  terminalPanelMaxWidth,
} from './terminalPanelWidth';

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

describe('terminal panel width', () => {
  it('uses a dedicated storage key and keeps drag/restore caps aligned', () => {
    expect(TERMINAL_PANEL_WIDTH_STORAGE_KEY).toBe('easyview-desktop-terminal-width');
    expect(TERMINAL_PANEL_WIDTH_STORAGE_KEY).not.toBe('easyview-ai-chat-width');
    expect(terminalPanelMaxWidth(2000)).toBe(1400);
    expect(clampTerminalPanelWidth(1400, 2000)).toBe(1400);
  });

  it('restores a width that was dragged past the old 1200px clamp', () => {
    const storage = memoryStorage();
    saveTerminalPanelWidth(storage, 1400);
    expect(storage.data[TERMINAL_PANEL_WIDTH_STORAGE_KEY]).toBe('1400');
    expect(storage.data['easyview-ai-chat-width']).toBeUndefined();
    expect(loadTerminalPanelWidth(storage, 2000)).toBe(1400);
  });

  it('does not read the AI chat width key', () => {
    const storage = memoryStorage({ 'easyview-ai-chat-width': '900' });
    expect(loadTerminalPanelWidth(storage, 2000)).toBe(TERMINAL_PANEL_DEFAULT_WIDTH);
  });

  it('clamps a restored width to the current window drag cap', () => {
    const storage = memoryStorage({ [TERMINAL_PANEL_WIDTH_STORAGE_KEY]: '1400' });
    expect(loadTerminalPanelWidth(storage, 1600)).toBe(1120);
  });
});
