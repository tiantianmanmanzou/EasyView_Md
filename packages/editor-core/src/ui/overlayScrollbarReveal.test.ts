/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OVERLAY_SCROLLBAR_SCROLLING_CLASS,
  installOverlayScrollbarReveal,
} from './overlayScrollbarReveal';

describe('installOverlayScrollbarReveal', () => {
  let dispose: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    dispose = installOverlayScrollbarReveal(document, { idleMs: 500 });
  });

  afterEach(() => {
    dispose();
    vi.useRealTimers();
  });

  it('adds is-scrolling on scroll and clears it after idle', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);

    // scroll does not bubble, but capture on document still sees descendant scroll events
    host.dispatchEvent(new Event('scroll', { bubbles: false }));
    expect(host.classList.contains(OVERLAY_SCROLLBAR_SCROLLING_CLASS)).toBe(true);

    vi.advanceTimersByTime(499);
    expect(host.classList.contains(OVERLAY_SCROLLBAR_SCROLLING_CLASS)).toBe(true);

    vi.advanceTimersByTime(1);
    expect(host.classList.contains(OVERLAY_SCROLLBAR_SCROLLING_CLASS)).toBe(false);

    host.remove();
  });

  it('is idempotent per document', () => {
    const again = installOverlayScrollbarReveal(document);
    expect(again).toBe(dispose);
  });
});
