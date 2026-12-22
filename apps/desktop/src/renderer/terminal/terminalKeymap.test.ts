import { describe, expect, it } from 'vitest';
import { resolveTerminalKeyAction } from './terminalKeymap';

function key(overrides: Partial<{ type: string; key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }>) {
  return {
    type: 'keydown',
    key: '',
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    ...overrides,
  };
}

describe('resolveTerminalKeyAction', () => {
  it('sends ESC+CR on Shift+Enter for Claude Code / TUI multi-line input on both platforms', () => {
    expect(resolveTerminalKeyAction(key({ key: 'Enter', shiftKey: true }), { isMac: true, hasSelection: false }))
      .toEqual({ kind: 'send', data: '\x1b\r' });
    expect(resolveTerminalKeyAction(key({ key: 'Enter', shiftKey: true }), { isMac: false, hasSelection: false }))
      .toEqual({ kind: 'send', data: '\x1b\r' });
  });

  it('handles Windows Ctrl+C based on selection so SIGINT still works when nothing is selected', () => {
    expect(resolveTerminalKeyAction(key({ key: 'c', ctrlKey: true }), { isMac: false, hasSelection: true }))
      .toEqual({ kind: 'copy' });
    expect(resolveTerminalKeyAction(key({ key: 'c', ctrlKey: true }), { isMac: false, hasSelection: false }))
      .toEqual({ kind: 'passthrough' });
    expect(resolveTerminalKeyAction(key({ key: 'C', ctrlKey: true, shiftKey: true }), { isMac: false, hasSelection: false }))
      .toEqual({ kind: 'copy' });
  });

  it('handles macOS Cmd shortcuts', () => {
    expect(resolveTerminalKeyAction(key({ key: 'c', metaKey: true }), { isMac: true, hasSelection: true })).toEqual({ kind: 'copy' });
    expect(resolveTerminalKeyAction(key({ key: 'v', metaKey: true }), { isMac: true, hasSelection: false })).toEqual({ kind: 'paste' });
    expect(resolveTerminalKeyAction(key({ key: 'k', metaKey: true }), { isMac: true, hasSelection: false })).toEqual({ kind: 'clear' });
    expect(resolveTerminalKeyAction(key({ key: 'f', metaKey: true }), { isMac: true, hasSelection: false })).toEqual({ kind: 'search' });
    expect(resolveTerminalKeyAction(key({ key: 't', metaKey: true }), { isMac: true, hasSelection: false })).toEqual({ kind: 'newTab' });
  });

  it('handles Windows Ctrl+V paste and Ctrl+Shift+F search', () => {
    expect(resolveTerminalKeyAction(key({ key: 'v', ctrlKey: true }), { isMac: false, hasSelection: false })).toEqual({ kind: 'paste' });
    expect(resolveTerminalKeyAction(key({ key: 'F', ctrlKey: true, shiftKey: true }), { isMac: false, hasSelection: false })).toEqual({ kind: 'search' });
  });
});
