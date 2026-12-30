/**
 * Converts high-frequency pixel-mode trackpad wheel events into discrete line steps
 * when a terminal app enables mouse tracking (e.g. Claude Code / TUI apps).
 *
 * Why discrete steps instead of forwarding raw deltas:
 * xterm.js v6's CoreMouseService attenuates `|deltaY| < 50` by 0.3x AND
 * CoreBrowserTerminal emits at most ONE wheel report per DOM wheel event regardless
 * of how many lines were crossed. Emitting one calibrated synthetic wheel event per
 * accumulated step preserves both slow-scroll precision and fast-flick momentum.
 */
export class TerminalWheelCoalescer {
  private remainderY = 0;
  private lastTimestamp = 0;

  constructor(
    private readonly stepPx = 16,
    private readonly resetGapMs = 120,
    private readonly maxStepsPerEvent = 6,
  ) {}

  /**
   * Feed a pixel-mode `deltaY` and return signed step count to emit
   * (positive = scroll down, negative = scroll up, 0 = not yet one step).
   */
  accumulateSteps(deltaY: number, now: number): number {
    if (deltaY === 0) return 0;
    if (this.lastTimestamp > 0 && now - this.lastTimestamp > this.resetGapMs) {
      this.remainderY = 0;
    }
    if (this.remainderY !== 0 && Math.sign(this.remainderY) !== Math.sign(deltaY)) {
      this.remainderY = 0;
    }
    this.lastTimestamp = now;
    this.remainderY += deltaY;

    const rawSteps = Math.trunc(this.remainderY / this.stepPx);
    if (rawSteps === 0) return 0;
    this.remainderY -= rawSteps * this.stepPx;
    return Math.max(-this.maxStepsPerEvent, Math.min(this.maxStepsPerEvent, rawSteps));
  }

  reset(): void {
    this.remainderY = 0;
    this.lastTimestamp = 0;
  }
}
