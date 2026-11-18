/**
 * Visibility for Markdown change markers:
 * - left: content-side vertical bars (`.ai-left-markers`)
 * - right: scrollbar overview ticks (`.ai-scroll-markers`)
 */

export type ChangeMarkerVisibility = 'both' | 'left' | 'right' | 'none';

export const CHANGE_MARKER_VISIBILITY_STORAGE_KEY = 'easyview.md.changeMarkerVisibility';
export const CHANGE_MARKER_VISIBILITY_CYCLE: readonly ChangeMarkerVisibility[] = [
  'both',
  'left',
  'right',
  'none',
] as const;

const DATA_ATTR = 'easyviewChangeMarkers';

export function normalizeChangeMarkerVisibility(value: unknown): ChangeMarkerVisibility {
  if (value === 'left' || value === 'right' || value === 'none' || value === 'both') return value;
  return 'both';
}

export function nextChangeMarkerVisibility(current: ChangeMarkerVisibility): ChangeMarkerVisibility {
  const index = CHANGE_MARKER_VISIBILITY_CYCLE.indexOf(current);
  return CHANGE_MARKER_VISIBILITY_CYCLE[(index + 1) % CHANGE_MARKER_VISIBILITY_CYCLE.length];
}

export function readChangeMarkerVisibility(storage: Pick<Storage, 'getItem'> = localStorage): ChangeMarkerVisibility {
  try {
    return normalizeChangeMarkerVisibility(storage.getItem(CHANGE_MARKER_VISIBILITY_STORAGE_KEY));
  } catch {
    return 'both';
  }
}

export function writeChangeMarkerVisibility(
  mode: ChangeMarkerVisibility,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  try {
    storage.setItem(CHANGE_MARKER_VISIBILITY_STORAGE_KEY, mode);
  } catch {
    // Storage can be unavailable in restricted contexts.
  }
}

/** Apply mode to the document so CSS can hide left and/or right marker overlays. */
export function applyChangeMarkerVisibility(
  mode: ChangeMarkerVisibility,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset[DATA_ATTR] = mode;
}
