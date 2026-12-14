import { describe, expect, it } from 'vitest';
import {
  clampThemeDepth,
  resolveThemeDepthColors,
  themeDepthDeltaFromWheel,
} from './theme-depth';

describe('theme depth', () => {
  it('clamps depth to 0..1', () => {
    expect(clampThemeDepth(-1)).toBe(0);
    expect(clampThemeDepth(0.5)).toBe(0.5);
    expect(clampThemeDepth(2)).toBe(1);
  });

  it('resolves distinct mid-axis colors for light/gray/dark', () => {
    const light = resolveThemeDepthColors('light', 0.5);
    const gray = resolveThemeDepthColors('gray', 0.5);
    const dark = resolveThemeDepthColors('dark', 0.5);
    expect(light.background).toBe('#ffffff');
    expect(gray.background).toBe('#b0b6c0');
    expect(dark.background).toBe('#1e1e1e');
  });

  it('maps trackpad wheel deltas into small depth steps', () => {
    expect(themeDepthDeltaFromWheel(120)).toBeGreaterThan(0);
    expect(themeDepthDeltaFromWheel(-120)).toBeLessThan(0);
    expect(Math.abs(themeDepthDeltaFromWheel(5000))).toBeLessThanOrEqual(0.1);
  });
});
