/** Class toggled on a scroll host while it is actively scrolling (trackpad/wheel/drag). */
export const OVERLAY_SCROLLBAR_SCROLLING_CLASS = 'is-scrolling';

const DEFAULT_IDLE_MS = 900;
const installed = new WeakMap<Document, () => void>();

function scrollHostFromEvent(target: EventTarget | null): Element | null {
  if (target instanceof Document) return target.documentElement;
  if (target instanceof Element) return target;
  return null;
}

/**
 * Reveal overlay (transparent-until-interaction) scrollbars while a host scrolls,
 * even when the pointer is not hovering that panel. Pair with CSS
 * `.is-scrolling::-webkit-scrollbar-thumb` alongside `:hover` rules.
 */
export function installOverlayScrollbarReveal(
  doc: Document = document,
  options?: { idleMs?: number },
): () => void {
  const existing = installed.get(doc);
  if (existing) return existing;

  const idleMs = options?.idleMs ?? DEFAULT_IDLE_MS;
  const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();

  const onScroll = (event: Event) => {
    const host = scrollHostFromEvent(event.target);
    if (!host) return;
    host.classList.add(OVERLAY_SCROLLBAR_SCROLLING_CLASS);
    const prev = timers.get(host);
    if (prev !== undefined) clearTimeout(prev);
    timers.set(
      host,
      setTimeout(() => {
        host.classList.remove(OVERLAY_SCROLLBAR_SCROLLING_CLASS);
        timers.delete(host);
      }, idleMs),
    );
  };

  doc.addEventListener('scroll', onScroll, { capture: true, passive: true });

  const dispose = () => {
    doc.removeEventListener('scroll', onScroll, true);
    installed.delete(doc);
  };
  installed.set(doc, dispose);
  return dispose;
}
