/** @vitest-environment jsdom */
import { describe, expect, it } from 'vitest';
import {
  applyChangeMarkerVisibility,
  nextChangeMarkerVisibility,
  normalizeChangeMarkerVisibility,
  readChangeMarkerVisibility,
  writeChangeMarkerVisibility,
  CHANGE_MARKER_VISIBILITY_STORAGE_KEY,
} from './changeMarkerVisibility';

describe('changeMarkerVisibility', () => {
  it('cycles both → left → right → none → both', () => {
    expect(nextChangeMarkerVisibility('both')).toBe('left');
    expect(nextChangeMarkerVisibility('left')).toBe('right');
    expect(nextChangeMarkerVisibility('right')).toBe('none');
    expect(nextChangeMarkerVisibility('none')).toBe('both');
  });

  it('normalizes unknown values to both', () => {
    expect(normalizeChangeMarkerVisibility('nope')).toBe('both');
    expect(normalizeChangeMarkerVisibility(null)).toBe('both');
    expect(normalizeChangeMarkerVisibility('right')).toBe('right');
  });

  it('persists and applies the mode on documentElement', () => {
    const storage = new Map<string, string>();
    writeChangeMarkerVisibility('left', {
      setItem: (key, value) => {
        storage.set(key, value);
      },
    });
    expect(storage.get(CHANGE_MARKER_VISIBILITY_STORAGE_KEY)).toBe('left');
    expect(
      readChangeMarkerVisibility({
        getItem: (key) => storage.get(key) ?? null,
      }),
    ).toBe('left');

    applyChangeMarkerVisibility('right');
    expect(document.documentElement.dataset.easyviewChangeMarkers).toBe('right');
    applyChangeMarkerVisibility('none');
    expect(document.documentElement.dataset.easyviewChangeMarkers).toBe('none');
  });
});
