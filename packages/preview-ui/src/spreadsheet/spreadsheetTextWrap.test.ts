import { describe, expect, it } from 'vitest';
import {
  countWrappedLines,
  fontSizePxFromPt,
  growAllWrappedRowHeights,
  growRowHeightForWrap,
  heightForWrappedLines,
  measureWrappedCellHeightPx,
  type WrapData,
} from './spreadsheetTextWrap';
import { ZOOM_REF, type SpreadsheetZoom } from './spreadsheetZoom';

describe('fontSizePxFromPt', () => {
  it('maps the x-spreadsheet pt table and falls back to the pt value', () => {
    expect(fontSizePxFromPt(10)).toBe(13);
    expect(fontSizePxFromPt(12)).toBe(16);
    expect(fontSizePxFromPt(99)).toBe(99);
    expect(fontSizePxFromPt(undefined)).toBe(13);
  });
});

describe('countWrappedLines', () => {
  it('keeps a short line as one row and splits on width and newlines', () => {
    const measure = (text: string) => text.length * 10;
    expect(countWrappedLines('abc', 100, measure, true)).toBe(1);
    expect(countWrappedLines('abcdefghij', 40, measure, true)).toBe(3);
    expect(countWrappedLines('ab\ncd', 100, measure, false)).toBe(2);
    expect(countWrappedLines('abcdefghij', 40, measure, false)).toBe(1);
  });
});

describe('heightForWrappedLines', () => {
  it('grows with line count using padding and line gap', () => {
    expect(heightForWrappedLines(1, 13)).toBe(5 * 2 + 2 + 15);
    expect(heightForWrappedLines(3, 13)).toBe(5 * 2 + 2 + 45);
  });

  it('scales padding and line gap with zoom so wrap height tracks cell zoom', () => {
    const at100 = heightForWrappedLines(3, 13, 1);
    const at200 = heightForWrappedLines(3, 26, 2);
    expect(at200 / at100).toBeCloseTo(2, 5);
  });
});

describe('measureWrappedCellHeightPx', () => {
  it('returns a taller box when wrap forces multiple lines', () => {
    const measure = (fragment: string) => fragment.length * 10;
    const single = measureWrappedCellHeightPx('hello', 200, { size: 10 }, true, measure);
    const wrapped = measureWrappedCellHeightPx('helloworld!!', 50, { size: 10 }, true, measure);
    expect(wrapped).toBeGreaterThan(single);
  });
});

describe('growRowHeightForWrap', () => {
  it('grows a wrapped row and never shrinks', () => {
    let height = 25;
    const data: WrapData = {
      rows: {
        height: 25,
        getHeight: () => height,
        setHeight: (_ri, next) => { height = next; },
        getCell: () => ({ text: 'abcdefghijklmnopqrstuvwxyz', style: 0 }),
        get: () => ({ cells: { 0: { text: 'abcdefghijklmnopqrstuvwxyz', style: 0 } } }),
      },
      cols: {
        getWidth: () => 40,
        setWidth: () => undefined,
      },
      styles: [{ textwrap: true, font: { size: 10, name: 'Arial' } }],
      getCellStyleOrDefault: () => ({ textwrap: true, font: { size: 10, name: 'Arial' } }),
    };
    const measure = (fragment: string) => fragment.length * 10;
    expect(growRowHeightForWrap(data, 0, measure)).toBe(true);
    expect(height).toBeGreaterThan(25);
    const after = height;
    expect(growRowHeightForWrap(data, 0, measure)).toBe(false);
    expect(height).toBe(after);
  });

  it('ignores cells that neither wrap nor contain soft breaks', () => {
    let height = 25;
    const data: WrapData = {
      rows: {
        height: 25,
        getHeight: () => height,
        setHeight: (_ri, next) => { height = next; },
        getCell: () => ({ text: 'abcdefghijklmnopqrstuvwxyz' }),
        get: () => ({ cells: { 0: { text: 'abcdefghijklmnopqrstuvwxyz' } } }),
      },
      cols: { getWidth: () => 40, setWidth: () => undefined },
      getCellStyleOrDefault: () => ({ textwrap: false }),
    };
    expect(growRowHeightForWrap(data, 0, (text) => text.length * 10)).toBe(false);
    expect(height).toBe(25);
  });

  it('measures wrap height in zoom space so a half-scale grid does not inflate row height', () => {
    const zoom: SpreadsheetZoom = { scale: 0.5 };
    const text = 'abcdefghij'.repeat(8);
    // Mimic canvas: glyph width tracks the px size embedded in the font CSS.
    const measure = (fragment: string, fontCss: string) => {
      const px = Number(/([\d.]+)px/.exec(fontCss)?.[1] ?? 13);
      return fragment.length * px * 0.6;
    };
    const atFull = measureWrappedCellHeightPx(text, 100, { size: 10 }, true, measure, 1);
    // Old bug: scaled column width + unscaled font → many more lines → huge visual height.
    const naiveHalf = measureWrappedCellHeightPx(text, 50, { size: 10 }, true, measure, 1);
    const scaledHalf = measureWrappedCellHeightPx(text, 50, { size: 10 }, true, measure, 0.5);
    expect(scaledHalf).toBeLessThan(atFull);
    expect(naiveHalf).toBeGreaterThan(scaledHalf * 1.5);

    let stored = 25;
    const data: WrapData = {
      [ZOOM_REF]: zoom,
      rows: {
        height: 25 * zoom.scale,
        getHeight: () => stored * zoom.scale,
        setHeight: (_ri, visual) => { stored = visual / zoom.scale; },
        getCell: () => ({ text, style: 0 }),
        get: () => ({ cells: { 0: { text, style: 0 } } }),
      },
      cols: {
        getWidth: () => 100 * zoom.scale,
        setWidth: () => undefined,
      },
      styles: [{ textwrap: true, font: { size: 10, name: 'Arial' } }],
      getCellStyleOrDefault: () => ({ textwrap: true, font: { size: 10, name: 'Arial' } }),
    };
    expect(growRowHeightForWrap(data, 0, measure)).toBe(true);
    // Stored (100%) height stays near the unscaled measure — not naiveHalf/scale.
    expect(stored).toBeLessThan(naiveHalf / zoom.scale * 0.6);
    expect(stored).toBeGreaterThan(atFull * 0.8);
    expect(stored).toBeLessThan(atFull * 1.6);
  });

  it('soft-breaks-only skips pure textwrap without newlines', () => {
    let height = 25;
    const data: WrapData = {
      rows: {
        height: 25,
        getHeight: () => height,
        setHeight: (_ri, next) => { height = next; },
        getCell: () => ({ text: 'abcdefghijklmnopqrstuvwxyz', style: 0 }),
        get: () => ({ cells: { 0: { text: 'abcdefghijklmnopqrstuvwxyz', style: 0 } } }),
      },
      cols: { getWidth: () => 40, setWidth: () => undefined },
      styles: [{ textwrap: true, font: { size: 10, name: 'Arial' } }],
      getCellStyleOrDefault: () => ({ textwrap: true, font: { size: 10, name: 'Arial' } }),
    };
    const measure = (fragment: string) => fragment.length * 10;
    expect(growRowHeightForWrap(data, 0, measure, 'soft-breaks-only')).toBe(false);
    expect(height).toBe(25);
    expect(growRowHeightForWrap(data, 0, measure, 'all-wrap')).toBe(true);
    expect(height).toBeGreaterThan(25);
  });

  it('soft-breaks-only still grows explicit newlines', () => {
    let height = 25;
    const data: WrapData = {
      rows: {
        height: 25,
        getHeight: () => height,
        setHeight: (_ri, next) => { height = next; },
        getCell: () => ({ text: 'ab\ncd\nef', style: 0 }),
        get: () => ({ cells: { 0: { text: 'ab\ncd\nef', style: 0 } } }),
      },
      cols: { getWidth: () => 200, setWidth: () => undefined },
      getCellStyleOrDefault: () => ({ textwrap: false, font: { size: 10, name: 'Arial' } }),
    };
    expect(growRowHeightForWrap(data, 0, () => 10, 'soft-breaks-only')).toBe(true);
    expect(height).toBeGreaterThan(25);
  });
});

describe('growAllWrappedRowHeights', () => {
  it('defaults to soft-breaks-only so load does not inflate textwrap rows', () => {
    let height = 25;
    const data: WrapData = {
      rows: {
        len: 1,
        height: 25,
        getHeight: () => height,
        setHeight: (_ri, next) => { height = next; },
        getCell: () => ({ text: 'abcdefghijklmnopqrstuvwxyz', style: 0 }),
        get: () => ({ cells: { 0: { text: 'abcdefghijklmnopqrstuvwxyz', style: 0 } } }),
      },
      cols: { getWidth: () => 40, setWidth: () => undefined },
      styles: [{ textwrap: true, font: { size: 10, name: 'Arial' } }],
      getCellStyleOrDefault: () => ({ textwrap: true, font: { size: 10, name: 'Arial' } }),
    };
    const measure = (fragment: string) => fragment.length * 10;
    expect(growAllWrappedRowHeights(data, measure)).toBe(false);
    expect(height).toBe(25);
    expect(growAllWrappedRowHeights(data, measure, 'all-wrap')).toBe(true);
    expect(height).toBeGreaterThan(25);
  });
});
