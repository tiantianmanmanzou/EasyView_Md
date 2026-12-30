import { describe, expect, it, vi } from 'vitest';
import {
  TERMINAL_WRITE_HIGH_WATERMARK,
  TERMINAL_WRITE_LOW_WATERMARK,
  TerminalWriteBackpressure,
} from './terminalWriteBackpressure';

describe('TerminalWriteBackpressure', () => {
  it('pauses when queued writes cross the high watermark and resumes after drain', () => {
    const pause = vi.fn();
    const resume = vi.fn();
    const flow = new TerminalWriteBackpressure(pause, resume);

    flow.beginWrite(TERMINAL_WRITE_HIGH_WATERMARK - 1);
    expect(pause).not.toHaveBeenCalled();
    flow.beginWrite(1);
    expect(pause).toHaveBeenCalledTimes(1);
    expect(flow.paused).toBe(true);

    flow.endWrite(TERMINAL_WRITE_HIGH_WATERMARK - TERMINAL_WRITE_LOW_WATERMARK - 1);
    expect(resume).not.toHaveBeenCalled();
    flow.endWrite(1);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(flow.paused).toBe(false);
  });

  it('clears a paused session so close cannot leave the PTY stopped', () => {
    const pause = vi.fn();
    const resume = vi.fn();
    const flow = new TerminalWriteBackpressure(pause, resume);
    flow.beginWrite(TERMINAL_WRITE_HIGH_WATERMARK);
    flow.reset();
    expect(resume).toHaveBeenCalledTimes(1);
    expect(flow.paused).toBe(false);
    expect(flow.pending).toBe(0);
  });
});
