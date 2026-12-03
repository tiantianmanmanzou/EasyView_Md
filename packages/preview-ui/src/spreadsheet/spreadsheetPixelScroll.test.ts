import { describe, expect, it, vi } from 'vitest';
import {
  firstVisibleIndex,
  patchPixelScrollData,
  patchPixelScrollTable,
  scrollRemainder,
  type PixelScrollData,
} from './spreadsheetPixelScroll';

describe('firstVisibleIndex', () => {
  const widths = [100, 80, 120];
  const sizeAt = (index: number) => widths[index] ?? 0;

  it('returns the start index at offset 0', () => {
    expect(firstVisibleIndex(0, 3, 0, sizeAt)).toBe(0);
  });

  it('keeps the partially visible column instead of snapping past it', () => {
    expect(firstVisibleIndex(0, 3, 1, sizeAt)).toBe(0);
    expect(firstVisibleIndex(0, 3, 99, sizeAt)).toBe(0);
    expect(firstVisibleIndex(0, 3, 100, sizeAt)).toBe(1);
    expect(firstVisibleIndex(0, 3, 150, sizeAt)).toBe(1);
    expect(firstVisibleIndex(0, 3, 180, sizeAt)).toBe(2);
  });
});

describe('scrollRemainder', () => {
  const widths = [100, 80, 120];
  const sizeAt = (index: number) => widths[index] ?? 0;

  it('is zero when scroll sits on a column edge', () => {
    expect(scrollRemainder(0, 0, 0, sizeAt)).toBe(0);
    expect(scrollRemainder(0, 1, 100, sizeAt)).toBe(0);
  });

  it('returns the within-column offset so headers can shift with the cells', () => {
    expect(scrollRemainder(0, 0, 40, sizeAt)).toBe(40);
    expect(scrollRemainder(0, 1, 130, sizeAt)).toBe(30);
  });
});

describe('patchPixelScrollData', () => {
  it('updates scroll.x to the exact pixel offset', () => {
    const scroll = { x: 0, y: 0, ri: 0, ci: 0 };
    const data: PixelScrollData = {
      scroll,
      freeze: [0, 0],
      cols: { len: 3, getWidth: (i) => [100, 80, 120][i]! },
      rows: { len: 3, getHeight: () => 25 },
    };
    patchPixelScrollData(data);
    const cb = vi.fn();
    data.scrollx?.(50, cb);
    expect(scroll.x).toBe(50);
    expect(scroll.ci).toBe(0);
    expect(cb).toHaveBeenCalledOnce();

    data.scrollx?.(100, cb);
    expect(scroll.x).toBe(100);
    expect(scroll.ci).toBe(1);
  });

  it('updates scroll.y the same way for rows', () => {
    const scroll = { x: 0, y: 0, ri: 0, ci: 0 };
    const data: PixelScrollData = {
      scroll,
      freeze: [0, 0],
      cols: { len: 1, getWidth: () => 100 },
      rows: { len: 4, getHeight: () => 25 },
    };
    patchPixelScrollData(data);
    data.scrolly?.(40, () => undefined);
    expect(scroll.y).toBe(40);
    expect(scroll.ri).toBe(1);
  });
});

describe('patchPixelScrollTable', () => {
  it('shifts freezeTotalWidth/Height by the within-cell scroll remainder during render', () => {
    const scroll = { x: 40, y: 10, ri: 0, ci: 0 };
    const data: PixelScrollData = {
      scroll,
      freeze: [0, 0],
      cols: { len: 3, getWidth: (i) => [100, 80, 120][i]! },
      rows: { len: 3, getHeight: () => 25 },
      freezeTotalWidth: () => 0,
      freezeTotalHeight: () => 0,
    };
    let seenWidth = 0;
    let seenHeight = 0;
    const table = {
      data,
      render() {
        seenWidth = data.freezeTotalWidth?.() ?? -1;
        seenHeight = data.freezeTotalHeight?.() ?? -1;
      },
    };
    patchPixelScrollTable(table);
    table.render();
    expect(seenWidth).toBe(-40);
    expect(seenHeight).toBe(-10);
    expect(data.freezeTotalWidth?.()).toBe(0);
    expect(data.freezeTotalHeight?.()).toBe(0);
  });
});
