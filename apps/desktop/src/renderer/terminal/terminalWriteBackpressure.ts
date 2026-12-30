export const TERMINAL_WRITE_HIGH_WATERMARK = 256 * 1024;
export const TERMINAL_WRITE_LOW_WATERMARK = 64 * 1024;

export class TerminalWriteBackpressure {
  pending = 0;
  paused = false;

  constructor(
    private readonly pause: () => void,
    private readonly resume: () => void,
    private readonly highWatermark = TERMINAL_WRITE_HIGH_WATERMARK,
    private readonly lowWatermark = TERMINAL_WRITE_LOW_WATERMARK,
  ) {}

  beginWrite(size: number): void {
    if (size <= 0) return;
    this.pending += size;
    if (!this.paused && this.pending >= this.highWatermark) {
      this.paused = true;
      this.pause();
    }
  }

  endWrite(size: number): void {
    if (size <= 0) return;
    this.pending = Math.max(0, this.pending - size);
    if (this.paused && this.pending <= this.lowWatermark) {
      this.paused = false;
      this.resume();
    }
  }

  reset(): void {
    this.pending = 0;
    if (!this.paused) return;
    this.paused = false;
    this.resume();
  }
}
