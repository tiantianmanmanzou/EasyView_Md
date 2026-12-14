/** Class toggled on spreadsheet scrollbar hosts while they scroll (pair with CSS). */
export const SPREADSHEET_SCROLLING_CLASS = 'is-scrolling';

const DEFAULT_IDLE_MS = 900;

/**
 * Reveal transparent-until-interaction scrollbar thumbs while an x-spreadsheet
 * `.x-spreadsheet-scrollbar` is scrolling (wheel/trackpad/drag), not only on hover.
 */
export function attachSpreadsheetScrollbarReveal(
  mount: HTMLElement,
  options?: { idleMs?: number },
): () => void {
  const idleMs = options?.idleMs ?? DEFAULT_IDLE_MS;
  const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();

  const onScroll = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (!target.classList.contains('x-spreadsheet-scrollbar')) return;
    if (!mount.contains(target)) return;
    target.classList.add(SPREADSHEET_SCROLLING_CLASS);
    const prev = timers.get(target);
    if (prev !== undefined) clearTimeout(prev);
    timers.set(
      target,
      setTimeout(() => {
        target.classList.remove(SPREADSHEET_SCROLLING_CLASS);
        timers.delete(target);
      }, idleMs),
    );
  };

  mount.addEventListener('scroll', onScroll, { capture: true, passive: true });
  return () => {
    mount.removeEventListener('scroll', onScroll, true);
  };
}
