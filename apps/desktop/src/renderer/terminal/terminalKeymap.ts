export type TerminalKeyAction =
  | { kind: 'passthrough' }
  | { kind: 'send'; data: string }
  | { kind: 'copy' }
  | { kind: 'paste' }
  | { kind: 'clear' }
  | { kind: 'search' }
  | { kind: 'newTab' }
  | { kind: 'fontIncrease' }
  | { kind: 'fontDecrease' };

export interface TerminalKeyEventLike {
  type: string;
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/**
 * Resolve custom terminal shortcuts across macOS and Windows/Linux.
 * - Shift+Enter sends ESC+CR (\x1b\r) so Claude Code / TUI apps insert a newline instead of submitting.
 * - On Windows/Linux, Ctrl+C copies only when text is selected; otherwise it passes through as SIGINT (^C).
 */
export function resolveTerminalKeyAction(
  event: TerminalKeyEventLike,
  options: { isMac: boolean; hasSelection: boolean },
): TerminalKeyAction {
  if (event.type !== 'keydown') return { kind: 'passthrough' };

  const key = event.key.toLowerCase();

  // Claude Code / TUI multi-line input: Shift+Enter -> ESC + CR
  if (event.key === 'Enter' && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
    return { kind: 'send', data: '\x1b\r' };
  }

  if (options.isMac) {
    if (!event.metaKey || event.ctrlKey || event.altKey) return { kind: 'passthrough' };
    if (key === 'c' && !event.shiftKey) return options.hasSelection ? { kind: 'copy' } : { kind: 'passthrough' };
    if (key === 'v' && !event.shiftKey) return { kind: 'paste' };
    if (key === 'k' && !event.shiftKey) return { kind: 'clear' };
    if (key === 'f' && !event.shiftKey) return { kind: 'search' };
    if (key === 't' && !event.shiftKey) return { kind: 'newTab' };
    if (key === '=' || key === '+') return { kind: 'fontIncrease' };
    if (key === '-') return { kind: 'fontDecrease' };
    return { kind: 'passthrough' };
  }

  // Windows & Linux
  if (!event.ctrlKey || event.metaKey || event.altKey) return { kind: 'passthrough' };
  if (key === 'c' && event.shiftKey) return { kind: 'copy' };
  if (key === 'c' && !event.shiftKey && options.hasSelection) return { kind: 'copy' };
  if (key === 'v' && (event.shiftKey || !event.shiftKey)) return { kind: 'paste' };
  if (key === 'f' && event.shiftKey) return { kind: 'search' };
  if (key === 't' && event.shiftKey) return { kind: 'newTab' };
  if (key === 'l' && event.shiftKey) return { kind: 'clear' };
  if ((key === '=' || key === '+') && event.shiftKey) return { kind: 'fontIncrease' };
  if (key === '-' && event.shiftKey) return { kind: 'fontDecrease' };
  return { kind: 'passthrough' };
}
