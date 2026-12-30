import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TerminalImeOrderGuard } from './terminalImeOrderGuard';

const keyEvent = (overrides: Partial<{ type: string; key: string; keyCode: number; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }>) => ({
  type: 'keydown',
  key: '',
  keyCode: 0,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...overrides,
});

describe('TerminalImeOrderGuard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('defers ArrowLeft triggered right after IME keyCode 229 until punctuation data is written', () => {
    const written: string[] = [];
    const guard = new TerminalImeOrderGuard((data) => written.push(data));

    expect(guard.handleKeyDown(keyEvent({ key: 'Process', keyCode: 229 }), false)).toBe(false);
    expect(guard.handleKeyDown(keyEvent({ key: 'ArrowLeft', keyCode: 37 }), false)).toBe(true);
    expect(written).toEqual([]);

    // Simulated xterm.js setTimeout(0) committing paired brackets
    written.push('（）');
    guard.onDataWritten();

    expect(written).toEqual(['（）', '\x1b[D']);
  });

  it('uses application cursor sequence when applicationCursorKeysMode is enabled', () => {
    const written: string[] = [];
    const guard = new TerminalImeOrderGuard((data) => written.push(data));

    guard.handleKeyDown(keyEvent({ key: 'Process', keyCode: 229 }), true);
    expect(guard.handleKeyDown(keyEvent({ key: 'ArrowLeft', keyCode: 37 }), true)).toBe(true);

    written.push('（）');
    guard.onDataWritten();

    expect(written).toEqual(['（）', '\x1bOD']);
  });

  it('passes normal ArrowLeft through when no IME punctuation is pending', () => {
    const written: string[] = [];
    const guard = new TerminalImeOrderGuard((data) => written.push(data));

    expect(guard.handleKeyDown(keyEvent({ key: 'ArrowLeft', keyCode: 37 }), false)).toBe(false);
    expect(written).toEqual([]);
  });

  it('flushes deferred ArrowLeft via fallback timer if IME emits no data', () => {
    const written: string[] = [];
    const guard = new TerminalImeOrderGuard((data) => written.push(data), 20);

    guard.handleKeyDown(keyEvent({ key: 'Process', keyCode: 229 }), false);
    expect(guard.handleKeyDown(keyEvent({ key: 'ArrowLeft', keyCode: 37 }), false)).toBe(true);

    vi.advanceTimersByTime(20);
    expect(written).toEqual(['\x1b[D']);
  });
});
