import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  TERMINAL_OUTPUT_COALESCE_MAX_CHARS,
  TERMINAL_OUTPUT_COALESCE_MS,
  TerminalOutputCoalescer,
} from './terminalOutputCoalescer';

describe('TerminalOutputCoalescer', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('merges consecutive chunks from the same session within 8ms and keeps byte order', () => {
    vi.useFakeTimers();
    const emit = vi.fn();
    const coalescer = new TerminalOutputCoalescer(emit);

    coalescer.push('s1', 'hel');
    coalescer.push('s1', 'lo');
    coalescer.push('s2', 'other');
    expect(emit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(TERMINAL_OUTPUT_COALESCE_MS - 1);
    expect(emit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenCalledWith('s1', 'hello');
    expect(emit).toHaveBeenCalledWith('s2', 'other');
  });

  it('flushes immediately when the buffer reaches 16KiB without dropping data', () => {
    vi.useFakeTimers();
    const emit = vi.fn();
    const coalescer = new TerminalOutputCoalescer(emit);
    const first = 'a'.repeat(TERMINAL_OUTPUT_COALESCE_MAX_CHARS - 2);
    coalescer.push('s1', first);
    expect(emit).not.toHaveBeenCalled();
    coalescer.push('s1', 'bc');
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('s1', `${first}bc`);
  });

  it('flushes remaining output before a session is disposed', () => {
    vi.useFakeTimers();
    const emit = vi.fn();
    const coalescer = new TerminalOutputCoalescer(emit);
    coalescer.push('s1', 'tail');
    coalescer.dispose('s1');
    expect(emit).toHaveBeenCalledWith('s1', 'tail');
    vi.advanceTimersByTime(TERMINAL_OUTPUT_COALESCE_MS);
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('flushes immediately after recent user input so interactive keystrokes have zero coalesce lag', () => {
    vi.useFakeTimers();
    const emit = vi.fn();
    let now = 1000;
    const coalescer = new TerminalOutputCoalescer(emit, TERMINAL_OUTPUT_COALESCE_MS, TERMINAL_OUTPUT_COALESCE_MAX_CHARS, () => now);

    coalescer.notifyInput('s1');
    coalescer.push('s1', 'a');
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('s1', 'a');

    // After echo window expires, normal coalescing resumes.
    now += 200;
    coalescer.push('s1', 'b');
    expect(emit).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(TERMINAL_OUTPUT_COALESCE_MS);
    expect(emit).toHaveBeenCalledTimes(2);
    expect(emit).toHaveBeenLastCalledWith('s1', 'b');
  });

  it('keeps DEC 2026 synchronized output frames intact and flushes immediately on ESU', () => {
    vi.useFakeTimers();
    const emit = vi.fn();
    const coalescer = new TerminalOutputCoalescer(emit);

    coalescer.notifyInput('s1');
    coalescer.push('s1', '\x1b[?2026hframe-part-1');
    expect(emit).not.toHaveBeenCalled();

    coalescer.push('s1', 'frame-part-2\x1b[?2026l');
    expect(emit).toHaveBeenCalledTimes(1);
    expect(emit).toHaveBeenCalledWith('s1', '\x1b[?2026hframe-part-1frame-part-2\x1b[?2026l');
  });
});
