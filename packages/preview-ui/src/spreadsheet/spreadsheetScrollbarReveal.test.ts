// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachSpreadsheetScrollbarReveal,
  SPREADSHEET_SCROLLING_CLASS,
} from './spreadsheetScrollbarReveal';

describe('attachSpreadsheetScrollbarReveal', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('adds is-scrolling on scrollbar scroll and clears after idle', () => {
    vi.useFakeTimers();
    const mount = document.createElement('div');
    const bar = document.createElement('div');
    bar.className = 'x-spreadsheet-scrollbar vertical';
    mount.appendChild(bar);
    document.body.appendChild(mount);

    const dispose = attachSpreadsheetScrollbarReveal(mount, { idleMs: 100 });
    bar.dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(bar.classList.contains(SPREADSHEET_SCROLLING_CLASS)).toBe(true);

    vi.advanceTimersByTime(100);
    expect(bar.classList.contains(SPREADSHEET_SCROLLING_CLASS)).toBe(false);
    dispose();
  });

  it('ignores scroll events outside spreadsheet scrollbar hosts', () => {
    const mount = document.createElement('div');
    const other = document.createElement('div');
    mount.appendChild(other);
    document.body.appendChild(mount);
    attachSpreadsheetScrollbarReveal(mount);
    other.dispatchEvent(new Event('scroll', { bubbles: true }));
    expect(other.classList.contains(SPREADSHEET_SCROLLING_CLASS)).toBe(false);
  });
});
