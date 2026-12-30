/**
 * Prevents IME-generated `ArrowLeft` (sent by Chinese IMEs after auto-pairing
 * brackets like `（）`, `【】`, `《》`, `“”`) from racing ahead of xterm.js's
 * `setTimeout(..., 0)` punctuation flush (`CompositionHelper._handleAnyTextareaChanges`).
 *
 * Without this guard, PTY receives `\x1b[D` before `（）`, causing `中台` + `（）`
 * to become `中（）台` instead of `中台（|）`.
 */
export class TerminalImeOrderGuard {
  private pendingImeFlush = false;
  private deferredKeys: string[] = [];
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly writeToPty: (data: string) => void,
    private readonly fallbackDelayMs = 20,
  ) {}

  /**
   * Observe a `keydown` event before xterm.js processes it.
   * Returns `true` when the key was deferred (caller should preventDefault and return false).
   */
  handleKeyDown(
    event: { type: string; key: string; keyCode: number; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean },
    applicationCursorKeysMode: boolean,
  ): boolean {
    if (event.type !== 'keydown') return false;

    if (event.keyCode === 229 || event.key === 'Process') {
      this.armPendingWindow();
      return false;
    }

    if (
      this.pendingImeFlush
      && event.key === 'ArrowLeft'
      && !event.ctrlKey
      && !event.metaKey
      && !event.altKey
      && !event.shiftKey
    ) {
      this.deferredKeys.push(applicationCursorKeysMode ? '\x1bOD' : '\x1b[D');
      return true;
    }

    return false;
  }

  /**
   * Called right after `terminal.onData` writes committed text to PTY.
   * Flushes any deferred cursor keys in the exact order they arrived.
   */
  onDataWritten(): void {
    if (!this.pendingImeFlush) return;
    this.flushDeferred();
  }

  dispose(): void {
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.pendingImeFlush = false;
    this.deferredKeys = [];
  }

  private armPendingWindow(): void {
    this.pendingImeFlush = true;
    if (this.fallbackTimer !== null) clearTimeout(this.fallbackTimer);
    this.fallbackTimer = setTimeout(() => {
      this.flushDeferred();
    }, this.fallbackDelayMs);
  }

  private flushDeferred(): void {
    if (this.fallbackTimer !== null) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.pendingImeFlush = false;
    if (this.deferredKeys.length === 0) return;
    const keys = this.deferredKeys;
    this.deferredKeys = [];
    for (const seq of keys) {
      this.writeToPty(seq);
    }
  }
}
