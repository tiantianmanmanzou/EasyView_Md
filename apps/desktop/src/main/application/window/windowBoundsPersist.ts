import type { WindowBounds } from '../document/appState';

type Rect = { x: number; y: number; width: number; height: number };

export interface DisplayWorkArea {
  id: number;
  workArea: Rect;
}

/**
 * Build persisted geometry so reopen lands on the same display.
 * Maximized/fullscreen windows keep their on-screen x/y (from the visible frame)
 * and only borrow width/height from getNormalBounds for the un-zoomed size.
 * Using getNormalBounds for x/y is wrong on multi-monitor: macOS often keeps the
 * pre-zoom origin on another display after the window was maximized elsewhere.
 */
export function windowBoundsForPersist(input: {
  current: Rect;
  normal: Rect;
  maximized: boolean;
  fullScreen: boolean;
  displayId?: number;
}): WindowBounds {
  const useNormalSize = input.maximized || input.fullScreen;
  return {
    x: input.current.x,
    y: input.current.y,
    width: useNormalSize ? input.normal.width : input.current.width,
    height: useNormalSize ? input.normal.height : input.current.height,
    ...(input.maximized ? { maximized: true } : {}),
    ...(input.fullScreen ? { fullScreen: true } : {}),
    ...(input.displayId !== undefined ? { displayId: input.displayId } : {}),
  };
}

function overlapsWorkArea(area: Rect, work: Rect, minOverlap = 80): boolean {
  const overlapW = Math.min(area.x + area.width, work.x + work.width) - Math.max(area.x, work.x);
  const overlapH = Math.min(area.y + area.height, work.y + work.height) - Math.max(area.y, work.y);
  return overlapW > minOverlap && overlapH > minOverlap;
}

function centerOnWorkArea(work: Rect, width: number, height: number): Rect {
  const nextWidth = Math.min(width, work.width);
  const nextHeight = Math.min(height, work.height);
  return {
    x: work.x + Math.max(0, Math.floor((work.width - nextWidth) / 2)),
    y: work.y + Math.max(0, Math.floor((work.height - nextHeight) / 2)),
    width: nextWidth,
    height: nextHeight,
  };
}

function nearestDisplay(displays: DisplayWorkArea[], point: { x: number; y: number }): DisplayWorkArea {
  let best = displays[0]!;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const display of displays) {
    const work = display.workArea;
    const dx = point.x < work.x ? work.x - point.x
      : point.x > work.x + work.width ? point.x - (work.x + work.width) : 0;
    const dy = point.y < work.y ? work.y - point.y
      : point.y > work.y + work.height ? point.y - (work.y + work.height) : 0;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      best = display;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Place a saved frame back onto the current display layout.
 * Prefer the remembered `displayId`; if that monitor is gone, keep absolute x/y when still
 * visible, otherwise center on the nearest work area.
 */
export function resolveWindowBoundsForDisplays(
  bounds: WindowBounds,
  displays: DisplayWorkArea[],
): WindowBounds {
  const width = Math.max(960, Math.round(bounds.width));
  const height = Math.max(640, Math.round(bounds.height));
  const flags = {
    ...(bounds.maximized ? { maximized: true as const } : {}),
    ...(bounds.fullScreen ? { fullScreen: true as const } : {}),
  };

  if (displays.length === 0) {
    return {
      width,
      height,
      ...(bounds.x !== undefined ? { x: bounds.x } : {}),
      ...(bounds.y !== undefined ? { y: bounds.y } : {}),
      ...flags,
      ...(bounds.displayId !== undefined ? { displayId: bounds.displayId } : {}),
    };
  }

  const remembered = bounds.displayId !== undefined
    ? displays.find((display) => display.id === bounds.displayId)
    : undefined;
  const fallback = displays[0]!;
  const x = bounds.x ?? (remembered ?? fallback).workArea.x;
  const y = bounds.y ?? (remembered ?? fallback).workArea.y;
  const area = { x, y, width, height };

  if (remembered && overlapsWorkArea(area, remembered.workArea)) {
    return { x, y, width, height, ...flags, displayId: remembered.id };
  }

  if (remembered) {
    const placed = centerOnWorkArea(remembered.workArea, width, height);
    return { ...placed, ...flags, displayId: remembered.id };
  }

  const stillVisible = displays.find((display) => overlapsWorkArea(area, display.workArea));
  if (stillVisible) {
    return { x, y, width, height, ...flags, displayId: stillVisible.id };
  }

  const nearest = nearestDisplay(displays, { x, y });
  const placed = centerOnWorkArea(nearest.workArea, width, height);
  return { ...placed, ...flags, displayId: nearest.id };
}
