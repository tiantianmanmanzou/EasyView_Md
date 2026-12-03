import { describe, expect, it } from 'vitest';
import { resolveWindowBoundsForDisplays, windowBoundsForPersist } from './windowBoundsPersist';

describe('windowBoundsForPersist', () => {
  it('keeps the visible frame origin when maximized so reopen targets that display', () => {
    expect(windowBoundsForPersist({
      current: { x: -2560, y: 0, width: 2560, height: 1440 },
      normal: { x: 1601, y: 0, width: 1599, height: 1800 },
      maximized: true,
      fullScreen: false,
      displayId: 2,
    })).toEqual({
      x: -2560,
      y: 0,
      width: 1599,
      height: 1800,
      maximized: true,
      displayId: 2,
    });
  });

  it('uses the current frame when the window is not zoomed', () => {
    expect(windowBoundsForPersist({
      current: { x: 100, y: 80, width: 1200, height: 800 },
      normal: { x: 0, y: 0, width: 1440, height: 960 },
      maximized: false,
      fullScreen: false,
    })).toEqual({
      x: 100,
      y: 80,
      width: 1200,
      height: 800,
    });
  });

  it('keeps the visible origin in fullscreen and marks the flag', () => {
    expect(windowBoundsForPersist({
      current: { x: 3200, y: 0, width: 3024, height: 1964 },
      normal: { x: 3300, y: 100, width: 1100, height: 700 },
      maximized: false,
      fullScreen: true,
    })).toEqual({
      x: 3200,
      y: 0,
      width: 1100,
      height: 700,
      fullScreen: true,
    });
  });
});

describe('resolveWindowBoundsForDisplays', () => {
  const primary = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1080 } };
  const secondary = { id: 2, workArea: { x: -2560, y: 0, width: 2560, height: 1440 } };

  it('keeps absolute bounds when they still sit on the remembered display', () => {
    expect(resolveWindowBoundsForDisplays({
      x: -2000,
      y: 40,
      width: 1200,
      height: 800,
      displayId: 2,
    }, [primary, secondary])).toEqual({
      x: -2000,
      y: 40,
      width: 1200,
      height: 800,
      displayId: 2,
    });
  });

  it('re-homes onto the remembered display when coordinates no longer intersect it', () => {
    expect(resolveWindowBoundsForDisplays({
      x: 100,
      y: 80,
      width: 1200,
      height: 800,
      displayId: 2,
      maximized: true,
    }, [primary, secondary])).toEqual({
      x: -2560 + Math.floor((2560 - 1200) / 2),
      y: Math.floor((1440 - 800) / 2),
      width: 1200,
      height: 800,
      maximized: true,
      displayId: 2,
    });
  });

  it('falls back to a still-visible display when the remembered monitor is gone', () => {
    expect(resolveWindowBoundsForDisplays({
      x: 100,
      y: 80,
      width: 1200,
      height: 800,
      displayId: 99,
    }, [primary])).toEqual({
      x: 100,
      y: 80,
      width: 1200,
      height: 800,
      displayId: 1,
    });
  });
});
