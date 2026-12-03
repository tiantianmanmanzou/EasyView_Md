import { expect, it } from 'vitest';
import { windowBoundsContainPoint } from './windowHitTest';

it('reports whether a screen point lies inside window bounds', () => {
  const bounds = { x: 100, y: 50, width: 800, height: 600 };
  expect(windowBoundsContainPoint(bounds, { x: 100, y: 50 })).toBe(true);
  expect(windowBoundsContainPoint(bounds, { x: 500, y: 300 })).toBe(true);
  expect(windowBoundsContainPoint(bounds, { x: 899, y: 649 })).toBe(true);
  expect(windowBoundsContainPoint(bounds, { x: 900, y: 300 })).toBe(false);
  expect(windowBoundsContainPoint(bounds, { x: 500, y: 650 })).toBe(false);
  expect(windowBoundsContainPoint(bounds, { x: 99, y: 50 })).toBe(false);
});
