/** First-byte wait before a coalesced IPC flush. Short enough for interactive echo. */
export const TERMINAL_OUTPUT_COALESCE_MS = 8;
/** Flush immediately once a session buffer reaches this many UTF-16 code units. */
export const TERMINAL_OUTPUT_COALESCE_MAX_CHARS = 16 * 1024;
/** Safety cap while waiting for an unclosed DEC 2026 synchronized output frame to finish. */
export const TERMINAL_SYNC_FRAME_MAX_CHARS = 128 * 1024;
/** Window after user input during which non-sync output flushes immediately for zero-lag echo. */
export const TERMINAL_INPUT_ECHO_WINDOW_MS = 120;

const DEC_SYNC_BEGIN = '\x1b[?2026h';
const DEC_SYNC_END = '\x1b[?2026l';

export class TerminalOutputCoalescer {
  private readonly buffers = new Map<string, string>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly lastInputAt = new Map<string, number>();

  constructor(
    private readonly emit: (sessionId: string, data: string) => void,
    private readonly delayMs = TERMINAL_OUTPUT_COALESCE_MS,
    private readonly maxChars = TERMINAL_OUTPUT_COALESCE_MAX_CHARS,
    private readonly now: () => number = () => Date.now(),
  ) {}

  notifyInput(sessionId: string): void {
    this.lastInputAt.set(sessionId, this.now());
  }

  push(sessionId: string, data: string): void {
    if (!data) return;
    const next = (this.buffers.get(sessionId) ?? '') + data;
    this.buffers.set(sessionId, next);

    const lastBegin = next.lastIndexOf(DEC_SYNC_BEGIN);
    const lastEnd = next.lastIndexOf(DEC_SYNC_END);
    const hasOpenSyncFrame = lastBegin !== -1 && lastBegin > lastEnd;
    const hasClosedSyncFrame = lastEnd !== -1 && lastEnd > lastBegin;

    if (hasClosedSyncFrame) {
      this.flush(sessionId);
      return;
    }

    if (hasOpenSyncFrame) {
      if (next.length >= TERMINAL_SYNC_FRAME_MAX_CHARS) {
        this.flush(sessionId);
        return;
      }
    } else {
      const lastInput = this.lastInputAt.get(sessionId);
      const recentInput = lastInput !== undefined && this.now() - lastInput <= TERMINAL_INPUT_ECHO_WINDOW_MS;
      if (recentInput || next.length >= this.maxChars) {
        this.flush(sessionId);
        return;
      }
    }

    if (this.timers.has(sessionId)) return;
    this.timers.set(sessionId, setTimeout(() => {
      this.flush(sessionId);
    }, this.delayMs));
  }

  flush(sessionId: string): void {
    const timer = this.timers.get(sessionId);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(sessionId);
    }
    const data = this.buffers.get(sessionId);
    this.buffers.delete(sessionId);
    if (data) this.emit(sessionId, data);
  }

  dispose(sessionId: string): void {
    this.lastInputAt.delete(sessionId);
    this.flush(sessionId);
  }

  disposeAll(): void {
    this.lastInputAt.clear();
    const sessionIds = new Set([...this.buffers.keys(), ...this.timers.keys()]);
    for (const sessionId of sessionIds) this.flush(sessionId);
  }
}
