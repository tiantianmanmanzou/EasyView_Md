import { describe, expect, it } from 'vitest';
import { TerminalWheelCoalescer } from './terminalWheelCoalescer';

describe('TerminalWheelCoalescer', () => {
  it('accumulates fine trackpad pixel deltas into discrete steps', () => {
    const coalescer = new TerminalWheelCoalescer(16, 120, 6);
    expect(coalescer.accumulateSteps(6, 100)).toBe(0);
    expect(coalescer.accumulateSteps(6, 116)).toBe(0);
    expect(coalescer.accumulateSteps(6, 132)).toBe(1);
    // 2px remainder carried over
    expect(coalescer.accumulateSteps(14, 148)).toBe(1);
  });

  it('preserves multi-line fast flicks up to maxStepsPerEvent', () => {
    const coalescer = new TerminalWheelCoalescer(16, 120, 6);
    expect(coalescer.accumulateSteps(64, 100)).toBe(4);
    expect(coalescer.accumulateSteps(-160, 116)).toBe(-6);
  });

  it('resets remainder when direction reverses or gesture pauses', () => {
    const coalescer = new TerminalWheelCoalescer(16, 120, 6);
    expect(coalescer.accumulateSteps(12, 100)).toBe(0);
    expect(coalescer.accumulateSteps(-8, 116)).toBe(0);
    expect(coalescer.accumulateSteps(-8, 132)).toBe(-1);
    expect(coalescer.accumulateSteps(12, 200)).toBe(0);
    expect(coalescer.accumulateSteps(10, 400)).toBe(0);
  });
});
