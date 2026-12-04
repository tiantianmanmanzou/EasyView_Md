import { describe, expect, it, vi } from 'vitest';
import type { XsSpreadsheetLike } from './xSpreadsheetTypes';
import {
  bindSpreadsheetZoom,
  clampZoom,
  fitZoomPercent,
  refreshSpreadsheetLayout,
  spreadsheetMountSizeChanged,
  spreadsheetZoomScale,
  ZOOM_REF,
  zoomChoices,
  zoomPercentAfterWheel,
} from './spreadsheetZoom';

describe('spreadsheet zoom', () => {
  it('scales grid metrics for paint and stores unscaled sizes on resize', () => {
    const cols = {
      width: 100,
      indexWidth: 60,
      _: { 0: { width: 229 } } as Record<number, { width?: number }>,
      isHide: () => false,
      getWidth(i: number) {
        const col = this._[i];
        return col?.width ?? this.width;
      },
      setWidth(i: number, width: number) {
        this._[i] = { width };
      },
    };
    const rows = {
      height: 25,
      _: { 0: { height: 34, cells: { 0: { text: '标题', merge: [0, 5] as [number, number] } } } } as Record<number, { height?: number; cells?: Record<number, { text?: string; merge?: [number, number] }> }>,
      isHide: () => false,
      get(i: number) { return this._[i]; },
      getHeight(i: number) {
        const row = this.get(i);
        return row?.height ?? this.height;
      },
      setHeight(i: number, height: number) {
        this._[i] = { ...this._[i], height };
      },
    };
    const fonts: string[] = [];
    const positions: Array<{ text: string; y: number }> = [];
    const draw = {
      ctx: {
        font: '',
        save() {},
        restore() {},
        beginPath() {},
        measureText: (t: string) => ({ width: String(t).length * 8 }),
      } as unknown as CanvasRenderingContext2D,
      el: { dataset: {} as Record<string, string> },
      attr(options: Record<string, unknown>) {
        if (typeof options.font === 'string') {
          this.ctx.font = options.font;
          fonts.push(options.font);
        }
        return this;
      },
      fillText(text: string, _x: number, y: number) {
        positions.push({ text, y });
        return this;
      },
      line() { return this; },
      text(_text: string, _box: unknown, _attr?: Record<string, unknown>) {
        return this;
      },
    };
    const zoom = { scale: 0.85 };
    const spreadsheet = { datas: [{ cols, rows }], sheet: { table: { draw } } } as unknown as XsSpreadsheetLike;
    bindSpreadsheetZoom(spreadsheet, zoom);

    expect(spreadsheetZoomScale(spreadsheet.datas![0])).toBe(0.85);
    expect((spreadsheet.datas![0] as { [ZOOM_REF]?: { scale: number } })[ZOOM_REF]?.scale).toBe(0.85);
    expect(cols.getWidth(0)).toBeCloseTo(229 * 0.85);
    expect(cols.getWidth(3)).toBeCloseTo(100 * 0.85);
    expect(cols.indexWidth).toBeCloseTo(60 * 0.85);
    expect(rows.getHeight(0)).toBeCloseTo(34 * 0.85);
    expect(rows.getHeight(2)).toBeCloseTo(25 * 0.85);
    expect(rows.height).toBeCloseTo(25 * 0.85);
    expect(fitZoomPercent(spreadsheet, 60 + 229 + 100 * 5, zoom.scale)).toBe(100);
    // Excel often sizes every column up to XFD; only columns holding cells count.
    for (let i = 1; i < 16384; i += 1) cols._[i] = { width: 100 };
    expect(fitZoomPercent(spreadsheet, 60 + 229 + 100 * 5, zoom.scale)).toBe(100);
    for (let i = 1; i < 16384; i += 1) delete cols._[i];

    cols.setWidth(0, 200);
    expect(cols._[0]?.width).toBeCloseTo(200 / 0.85);
    expect(cols.getWidth(0)).toBeCloseTo(200);

    draw.text(
      '标题',
      { x: 0, y: 0, width: 100, height: 40, padding: 5 },
      { font: { size: 26.666, name: 'Arial' }, align: 'left', valign: 'middle' },
    );
    // npx(26.666*0.85) at dpr=1 → 22px (already zoom-scaled size).
    expect(fonts[0]).toMatch(/22px Arial/);
    expect(clampZoom(8)).toBe(10);
    expect(zoomChoices(85)).toContain(85);
  });

  it('scales font, line gap and padding together so multi-line text tracks cell zoom', () => {
    const seen: string[] = [];
    const ys: number[] = [];
    const draw = {
      ctx: {
        font: '',
        save() {},
        restore() {},
        beginPath() {},
        measureText: (t: string) => ({ width: String(t).length * 10 }),
      } as unknown as CanvasRenderingContext2D,
      el: { dataset: {} as Record<string, string> },
      attr(options: Record<string, unknown>) {
        if (typeof options.font === 'string') {
          this.ctx.font = options.font;
          seen.push(options.font);
        }
        return this;
      },
      fillText(_text: string, _x: number, y: number) {
        ys.push(y);
        return this;
      },
      line() { return this; },
      text(_t: string, _b: unknown, _a?: Record<string, unknown>, _wrap?: boolean) { return this; },
    };
    const zoom = { scale: 2 };
    const cols = { width: 100, indexWidth: 60, _: {}, isHide: () => false, getWidth: () => 100, setWidth: () => undefined };
    const rows = { height: 25, _: {}, isHide: () => false, get: () => undefined, getHeight: () => 25, setHeight: () => undefined };
    bindSpreadsheetZoom(
      { datas: [{ cols, rows }], sheet: { table: { draw } } } as unknown as XsSpreadsheetLike,
      zoom,
    );
    // Soft-broken lines: gap must be (13+2)*2 = 30, not 13*2+2 = 28.
    draw.text(
      'a\nb\nc',
      { x: 0, y: 0, width: 200, height: 200, padding: 5 },
      { font: { size: 13, name: 'Arial' }, align: 'left', valign: 'top', color: '#000' },
      false,
    );
    expect(seen[0]).toMatch(/26px Arial/);
    expect(ys.length).toBe(3);
    expect(ys[1]! - ys[0]!).toBe(30);
    expect(ys[2]! - ys[1]!).toBe(30);
    // Top padding scales: 5 * 2 = 10.
    expect(ys[0]).toBe(10);
  });

  it('maps trackpad pinch deltas onto zoom percent', () => {
    expect(zoomPercentAfterWheel(100, 0)).toBe(100);
    expect(zoomPercentAfterWheel(100, 100)).toBeLessThan(100);
    expect(zoomPercentAfterWheel(100, -100)).toBeGreaterThan(100);
    expect(zoomPercentAfterWheel(10, 500)).toBe(10);
    expect(zoomPercentAfterWheel(400, -500)).toBe(400);
  });

  it('only reports mount size changes beyond epsilon (ResizeObserver anti-thrash)', () => {
    const host = {};
    expect(spreadsheetMountSizeChanged(host, 800, 600)).toBe(true);
    expect(spreadsheetMountSizeChanged(host, 800, 600)).toBe(false);
    expect(spreadsheetMountSizeChanged(host, 801, 600)).toBe(false);
    expect(spreadsheetMountSizeChanged(host, 820, 600)).toBe(true);
  });

  it('reloads the sheet on layout refresh so a wider mount does not leave a blank strip', () => {
    const reload = vi.fn();
    const reRender = vi.fn();
    const resetAreaOffset = vi.fn();
    refreshSpreadsheetLayout({ sheet: { reload }, reRender } as XsSpreadsheetLike);
    expect(reload).toHaveBeenCalled();
    expect(reRender).not.toHaveBeenCalled();

    refreshSpreadsheetLayout({
      reRender,
      sheet: { selector: { hideClipboard() {}, resetAreaOffset } },
    } as XsSpreadsheetLike);
    expect(reRender).toHaveBeenCalled();
    expect(resetAreaOffset).toHaveBeenCalled();
  });
});
