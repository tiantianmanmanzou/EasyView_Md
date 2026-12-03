/**
 * Excel-like wrap: when a cell wraps (toolbar Text wrapping or soft returns), grow the row
 * so every line stays visible. x-data-spreadsheet paints wrap but never adjusts row height.
 */
import type { XsSpreadsheetInstance, XsSpreadsheetLike } from './xSpreadsheetTypes';
import { spreadsheetZoomScale, ZOOM_REF, type SpreadsheetZoom } from './spreadsheetZoom';

const CELL_PADDING = 5;
const LINE_GAP = 2;
const PATCH_FLAG = '__easyviewTextWrapAutoHeight';

/** Same pt→px table x-data-spreadsheet uses when painting cells. */
const FONT_SIZE_PX_BY_PT: Readonly<Record<number, number>> = {
  7.5: 10, 8: 11, 9: 12, 10: 13, 10.5: 14, 11: 15, 12: 16, 14: 18.7,
  15: 20, 16: 21.3, 18: 24, 22: 29.3, 24: 32, 26: 34.7, 36: 48, 42: 56,
};

export function fontSizePxFromPt(pt: number | undefined): number {
  if (typeof pt !== 'number' || !Number.isFinite(pt)) return 13;
  return FONT_SIZE_PX_BY_PT[pt] ?? pt;
}

/** Mirror `draw.js` text() line breaking (including the +1 per glyph). */
export function countWrappedLines(
  text: string,
  innerWidthPx: number,
  measure: (fragment: string) => number,
  wrap: boolean,
): number {
  if (!text) return 1;
  const widthLimit = Math.max(1, innerWidthPx);
  const lines: string[] = [];
  for (const paragraph of String(text).split('\n')) {
    const paragraphWidth = measure(paragraph);
    if (wrap && paragraphWidth > widthLimit) {
      let start = 0;
      let length = 0;
      let lineWidth = 0;
      for (let i = 0; i < paragraph.length; i += 1) {
        if (lineWidth >= widthLimit) {
          lines.push(paragraph.slice(start, start + length));
          start = i;
          length = 0;
          lineWidth = 0;
        }
        length += 1;
        lineWidth += measure(paragraph[i]!) + 1;
      }
      if (length > 0) lines.push(paragraph.slice(start, start + length));
    } else {
      lines.push(paragraph);
    }
  }
  return Math.max(1, lines.length);
}

/**
 * CSS-pixel row height that fits `lineCount` lines at `fontSizePx`.
 * `fontSizePx` must already include zoom; padding and line gap scale with it via `zoomScale`
 * so wrap metrics stay locked to {@link installTextZoom} paint.
 */
export function heightForWrappedLines(lineCount: number, fontSizePx: number, zoomScale = 1): number {
  const lines = Math.max(1, lineCount);
  const scale = zoomScale > 0 ? zoomScale : 1;
  const lineStep = fontSizePx + LINE_GAP * scale;
  const content = lines * lineStep;
  return CELL_PADDING * 2 * scale + 2 * scale + content;
}

export interface WrapMeasureFont {
  name?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
}

/**
 * CSS-pixel height that fits wrapped text. `cellWidthPx` and the returned height are in the
 * same space as live `getWidth` / `getHeight` (zoom-scaled when the grid zoom hook is on).
 * `zoomScale` multiplies the font so wrap line breaks match `installTextZoom` paint.
 */
export function measureWrappedCellHeightPx(
  text: string,
  cellWidthPx: number,
  font: WrapMeasureFont | undefined,
  textwrap: boolean,
  measure: (fragment: string, fontCss: string) => number,
  zoomScale = 1,
): number {
  const scale = zoomScale > 0 ? zoomScale : 1;
  const fontSizePx = fontSizePxFromPt(font?.size) * scale;
  const fontCss = `${font?.italic ? 'italic' : ''} ${font?.bold ? 'bold' : ''} ${fontSizePx}px ${font?.name || 'Arial'}`.trim();
  const innerWidth = cellWidthPx - CELL_PADDING * 2 * scale - 2 * scale;
  const lines = countWrappedLines(
    text,
    innerWidth,
    (fragment) => measure(fragment, fontCss),
    textwrap,
  );
  return heightForWrappedLines(lines, fontSizePx, scale);
}

interface WrapStyle {
  textwrap?: boolean;
  font?: WrapMeasureFont;
}

interface WrapCell {
  text?: unknown;
  merge?: [number, number];
  style?: number;
}

interface WrapRows {
  height: number;
  getHeight(ri: number): number;
  setHeight(ri: number, height: number): void;
  getCell(ri: number, ci: number): WrapCell | null;
  get?(ri: number): { cells?: Record<number, WrapCell> } | null | undefined;
  _?: Record<number, { cells?: Record<number, WrapCell> }>;
  each?(cb: (ri: string, row: { cells?: Record<number, WrapCell> }) => void): void;
  len?: number;
}

interface WrapCols {
  getWidth(ci: number): number;
  setWidth(ci: number, width: number): void;
  len?: number;
}

interface WrapSelectorRange {
  sri: number;
  sci: number;
  eri: number;
  eci: number;
}

export interface WrapData {
  rows?: WrapRows;
  cols?: WrapCols;
  styles?: WrapStyle[];
  selector?: { range?: WrapSelectorRange };
  settings?: { style?: WrapStyle };
  getCellStyleOrDefault?: (ri: number, ci: number) => WrapStyle;
  cellRect?: (ri: number, ci: number) => { width: number; height: number };
  setSelectedCellAttr?: (property: string, value: unknown) => void;
  [PATCH_FLAG]?: boolean;
  [ZOOM_REF]?: SpreadsheetZoom;
}

function canvasMeasure(): (fragment: string, fontCss: string) => number {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  return (fragment, fontCss) => {
    if (!ctx) return fragment.length * 8;
    ctx.font = fontCss;
    return ctx.measureText(fragment).width;
  };
}

function cellStyle(data: WrapData, ri: number, ci: number): WrapStyle {
  if (typeof data.getCellStyleOrDefault === 'function') return data.getCellStyleOrDefault(ri, ci);
  const cell = data.rows?.getCell(ri, ci);
  const index = cell?.style;
  if (typeof index === 'number' && data.styles?.[index]) return data.styles[index]!;
  return data.settings?.style ?? {};
}

function cellWidth(data: WrapData, ri: number, ci: number): number {
  if (typeof data.cellRect === 'function') return data.cellRect(ri, ci).width;
  return data.cols?.getWidth(ci) ?? 100;
}

function rowCells(data: WrapData, ri: number): Array<[number, WrapCell]> {
  const row = data.rows?.get?.(ri) ?? data.rows?._?.[ri];
  const cells = row?.cells;
  if (!cells) return [];
  return Object.entries(cells).map(([ci, cell]) => [Number(ci), cell]);
}

export type WrapGrowMode = 'all-wrap' | 'soft-breaks-only';

/**
 * Grow row `ri` to fit wrapped / soft-break cells. Never shrinks.
 *
 * `soft-breaks-only` (load): only rows with explicit `\n` grow. Pure Excel `textwrap`
 * keeps the file's row height — auto-fitting every wrapped cell was inflating rows so
 * 10pt text looked microscopic inside huge cells (and stayed that way after zoom).
 * `all-wrap` (toolbar wrap / edit / column resize): fit textwrap as well.
 */
export function growRowHeightForWrap(
  data: WrapData,
  ri: number,
  measure: (fragment: string, fontCss: string) => number = canvasMeasure(),
  mode: WrapGrowMode = 'all-wrap',
): boolean {
  const rows = data.rows;
  const cols = data.cols;
  if (!rows || !cols) return false;

  const zoomScale = spreadsheetZoomScale(data);
  let needed = 0;
  for (const [ci, cell] of rowCells(data, ri)) {
    if (!Number.isFinite(ci)) continue;
    const text = cell.text == null ? '' : String(cell.text);
    const style = cellStyle(data, ri, ci);
    const wrap = Boolean(style.textwrap);
    const softBreaks = text.includes('\n');
    if (!wrap && !softBreaks) continue;
    if (mode === 'soft-breaks-only' && !softBreaks) continue;
    let height = measureWrappedCellHeightPx(
      text,
      cellWidth(data, ri, ci),
      style.font,
      wrap || softBreaks,
      measure,
      zoomScale,
    );
    const mergeRows = cell.merge?.[0] ?? 0;
    if (mergeRows > 0) {
      let other = 0;
      for (let offset = 1; offset <= mergeRows; offset += 1) other += rows.getHeight(ri + offset);
      height = Math.max(rows.height, height - other);
    }
    needed = Math.max(needed, height);
  }
  if (needed <= 0) return false;
  const current = rows.getHeight(ri);
  if (needed <= current + 0.5) return false;
  rows.setHeight(ri, needed);
  return true;
}

/** Grow rows after load: soft breaks only (see {@link WrapGrowMode}). */
export function growAllWrappedRowHeights(
  data: WrapData,
  measure: (fragment: string, fontCss: string) => number = canvasMeasure(),
  mode: WrapGrowMode = 'soft-breaks-only',
): boolean {
  const rows = data.rows;
  if (!rows) return false;
  let changed = false;
  if (typeof rows.each === 'function') {
    rows.each((ri) => {
      if (growRowHeightForWrap(data, Number(ri), measure, mode)) changed = true;
    });
    return changed;
  }
  const len = rows.len ?? 0;
  for (let ri = 0; ri < len; ri += 1) {
    if (growRowHeightForWrap(data, ri, measure, mode)) changed = true;
  }
  return changed;
}

function growSelectorRows(
  data: WrapData,
  measure: (fragment: string, fontCss: string) => number,
  mode: WrapGrowMode = 'all-wrap',
): boolean {
  const range = data.selector?.range;
  if (!range) return false;
  let changed = false;
  for (let ri = range.sri; ri <= range.eri; ri += 1) {
    if (growRowHeightForWrap(data, ri, measure, mode)) changed = true;
  }
  return changed;
}

function reflow(spreadsheet: XsSpreadsheetLike): void {
  const sheet = spreadsheet.sheet as {
    reload?: () => void;
    table?: { render?: () => void };
    selector?: { resetAreaOffset?: () => void };
    verticalScrollbar?: { set?: (view: number, content: number) => void };
    getTableOffset?: () => { height: number };
    data?: {
      rows?: { totalHeight?: () => number };
      exceptRowTotalHeight?: (sri: number, eri: number) => number;
    };
  } | undefined;
  // Prefer a light paint while typing; fall back to reload when scrollbars need a full reset.
  if (sheet?.table?.render && sheet.verticalScrollbar?.set && sheet.getTableOffset && sheet.data?.rows?.totalHeight) {
    sheet.table.render();
    sheet.selector?.resetAreaOffset?.();
    const viewHeight = sheet.getTableOffset().height;
    const hidden = sheet.data.exceptRowTotalHeight?.(0, -1) ?? 0;
    sheet.verticalScrollbar.set(viewHeight, sheet.data.rows.totalHeight() - hidden);
    return;
  }
  if (sheet?.reload) {
    sheet.reload();
    return;
  }
  spreadsheet.reRender?.();
  spreadsheet.sheet?.selector?.resetAreaOffset?.();
}

function patchWrapData(data: WrapData, onGrew: () => void): () => void {
  if (data[PATCH_FLAG] || typeof data.setSelectedCellAttr !== 'function') return () => {};
  data[PATCH_FLAG] = true;
  const measure = canvasMeasure();
  const originalAttr = data.setSelectedCellAttr.bind(data);
  data.setSelectedCellAttr = (property: string, value: unknown) => {
    originalAttr(property, value);
    if (
      property === 'textwrap'
      || property === 'font-size'
      || property === 'font-name'
      || property === 'font-bold'
      || property === 'font-italic'
    ) {
      if (growSelectorRows(data, measure)) onGrew();
    }
  };

  const cols = data.cols;
  let originalSetWidth: ((ci: number, width: number) => void) | null = null;
  if (cols && typeof cols.setWidth === 'function') {
    originalSetWidth = cols.setWidth.bind(cols);
    cols.setWidth = (ci: number, width: number) => {
      originalSetWidth!(ci, width);
      // Column drag reflows textwrap; fit all wrap modes for the active sheet.
      if (growAllWrappedRowHeights(data, measure, 'all-wrap')) onGrew();
    };
  }

  return () => {
    data.setSelectedCellAttr = originalAttr;
    if (cols && originalSetWidth) cols.setWidth = originalSetWidth;
    delete data[PATCH_FLAG];
  };
}

/** Wire wrap → auto row height for the live spreadsheet (toolbar, edit, column resize, load). */
export function attachSpreadsheetTextWrapAutoHeight(spreadsheet: XsSpreadsheetInstance): () => void {
  const measure = canvasMeasure();
  const disposers: Array<() => void> = [];
  const patched = new Set<WrapData>();

  const onGrew = (): void => { reflow(spreadsheet); };

  const patchOne = (data: WrapData | null | undefined): void => {
    if (!data || patched.has(data)) return;
    const dispose = patchWrapData(data, onGrew);
    patched.add(data);
    disposers.push(() => {
      dispose();
      patched.delete(data);
    });
  };

  const patchAll = (): void => {
    if (Array.isArray(spreadsheet.datas)) {
      for (const data of spreadsheet.datas) patchOne(data as WrapData);
    }
    if (spreadsheet.data) patchOne(spreadsheet.data as WrapData);
    patchOne(spreadsheet.sheet?.data as unknown as WrapData | undefined);
  };
  patchAll();

  const onEdited = (...args: unknown[]): void => {
    const ri = args[1];
    if (typeof ri !== 'number') return;
    const data = spreadsheet.sheet?.data as unknown as WrapData | undefined;
    if (!data) return;
    if (growRowHeightForWrap(data, ri, measure, 'all-wrap')) onGrew();
  };
  spreadsheet.on?.('cell-edited', onEdited);

  const originalLoad = spreadsheet.loadData.bind(spreadsheet);
  spreadsheet.loadData = (sheets) => {
    const result = originalLoad(sheets);
    patchAll();
    const data = spreadsheet.sheet?.data as unknown as WrapData | undefined;
    // Load: trust Excel row heights for textwrap; only expand explicit soft breaks.
    if (data && growAllWrappedRowHeights(data, measure, 'soft-breaks-only')) onGrew();
    return result;
  };
  disposers.push(() => { spreadsheet.loadData = originalLoad; });

  const data = spreadsheet.sheet?.data as unknown as WrapData | undefined;
  if (data && growAllWrappedRowHeights(data, measure, 'soft-breaks-only')) onGrew();

  return () => {
    for (const dispose of disposers.splice(0).reverse()) dispose();
  };
}
