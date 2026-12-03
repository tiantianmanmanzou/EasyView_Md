/**
 * x-data-spreadsheet's scrollx/scrolly snap the viewport to whole column/row edges.
 * Trackpad pixel deltas then feel sticky until a full column (~100px) jumps — especially
 * bad horizontally. Keep scroll.x/y as the real offset and only derive the first
 * visible row/column index for viewRange.
 *
 * Headers and the grid paint from the first visible index at relative 0. With continuous
 * scroll.x that leaves a within-column remainder; subtract it from freezeTotalWidth/Height
 * for those paints so A/B/C labels stay locked to the cells below.
 */
import type { XsSpreadsheetLike } from './xSpreadsheetTypes';

const PATCH_FLAG = '__easyviewPixelScroll';
const TABLE_PATCH_FLAG = '__easyviewPixelScrollTable';

interface ScrollState {
  x: number;
  y: number;
  ri: number;
  ci: number;
}

interface PixelScrollRows {
  len: number;
  getHeight(index: number): number;
  sumHeight?(min: number, max: number): number;
}

interface PixelScrollCols {
  len: number;
  getWidth(index: number): number;
  sumWidth?(min: number, max: number): number;
}

export interface PixelScrollData {
  scroll?: ScrollState;
  freeze?: [number, number];
  rows?: PixelScrollRows;
  cols?: PixelScrollCols;
  scrollx?(x: number, cb: () => void): void;
  scrolly?(y: number, cb: () => void): void;
  freezeTotalWidth?(): number;
  freezeTotalHeight?(): number;
  [PATCH_FLAG]?: boolean;
}

interface PixelScrollTable {
  render?: () => void;
  data?: PixelScrollData;
  [TABLE_PATCH_FLAG]?: boolean;
}

/** First index whose trailing edge is past `offset` (partially visible cell). */
export function firstVisibleIndex(
  start: number,
  len: number,
  offset: number,
  sizeAt: (index: number) => number,
): number {
  const target = Math.max(0, offset);
  if (target <= 0) return start;
  let sum = 0;
  let index = start;
  for (let i = start; i < len; i += 1) {
    const size = sizeAt(i);
    if (size <= 0) continue;
    if (sum + size > target) return i;
    sum += size;
    index = i;
  }
  return index;
}

/** Pixel offset from the start of `index` back to `scrollOffset` (0 when snapped). */
export function scrollRemainder(
  start: number,
  index: number,
  scrollOffset: number,
  sizeAt: (i: number) => number,
): number {
  let base = 0;
  for (let i = start; i < index; i += 1) {
    const size = sizeAt(i);
    if (size > 0) base += size;
  }
  return Math.max(0, scrollOffset - base);
}

export function patchPixelScrollData(data: PixelScrollData | null | undefined): void {
  if (!data?.scroll || !data.rows || !data.cols || data[PATCH_FLAG]) return;
  data[PATCH_FLAG] = true;

  data.scrollx = function scrollx(x: number, cb: () => void): void {
    const scroll = this.scroll;
    const cols = this.cols;
    if (!scroll || !cols) return;
    const fci = this.freeze?.[1] ?? 0;
    const target = Math.max(0, x);
    const ci = firstVisibleIndex(fci, cols.len, target, (i) => cols.getWidth(i));
    if (scroll.x === target && scroll.ci === ci) return;
    scroll.x = target;
    scroll.ci = target > 0 ? ci : fci;
    cb();
  };

  data.scrolly = function scrolly(y: number, cb: () => void): void {
    const scroll = this.scroll;
    const rows = this.rows;
    if (!scroll || !rows) return;
    const fri = this.freeze?.[0] ?? 0;
    const target = Math.max(0, y);
    const ri = firstVisibleIndex(fri, rows.len, target, (i) => rows.getHeight(i));
    if (scroll.y === target && scroll.ri === ri) return;
    scroll.y = target;
    scroll.ri = target > 0 ? ri : fri;
    cb();
  };
}

/**
 * Table.render paints headers/grid from viewRange.sci at relative 0 using
 * freezeTotalWidth as the origin. Shift that origin by the within-column remainder
 * so headers track continuous scroll.x/y with the cell layer.
 */
export function patchPixelScrollTable(table: PixelScrollTable | null | undefined): void {
  if (!table || typeof table.render !== 'function' || table[TABLE_PATCH_FLAG]) return;
  table[TABLE_PATCH_FLAG] = true;
  const original = table.render.bind(table);
  table.render = function renderWithHeaderScroll(): void {
    const data = this.data;
    const scroll = data?.scroll;
    const cols = data?.cols;
    const rows = data?.rows;
    if (!data || !scroll || !cols || !rows
      || typeof data.freezeTotalWidth !== 'function'
      || typeof data.freezeTotalHeight !== 'function') {
      original();
      return;
    }
    const fci = data.freeze?.[1] ?? 0;
    const fri = data.freeze?.[0] ?? 0;
    const fracX = scrollRemainder(fci, scroll.ci, scroll.x, (i) => cols.getWidth(i));
    const fracY = scrollRemainder(fri, scroll.ri, scroll.y, (i) => rows.getHeight(i));
    if (fracX === 0 && fracY === 0) {
      original();
      return;
    }
    const freezeWidth = data.freezeTotalWidth.bind(data);
    const freezeHeight = data.freezeTotalHeight.bind(data);
    data.freezeTotalWidth = () => freezeWidth() - fracX;
    data.freezeTotalHeight = () => freezeHeight() - fracY;
    try {
      original();
    } finally {
      data.freezeTotalWidth = freezeWidth;
      data.freezeTotalHeight = freezeHeight;
    }
  };
}

/** Patch every data proxy the workbook currently exposes, plus the active table paint. */
export function patchSpreadsheetPixelScroll(spreadsheet: XsSpreadsheetLike | null | undefined): void {
  if (!spreadsheet) return;
  if (Array.isArray(spreadsheet.datas)) {
    for (const data of spreadsheet.datas) patchPixelScrollData(data as unknown as PixelScrollData);
  }
  if (spreadsheet.data) patchPixelScrollData(spreadsheet.data as unknown as PixelScrollData);
  patchPixelScrollData(spreadsheet.sheet?.data as unknown as PixelScrollData | undefined);
  patchPixelScrollTable(spreadsheet.sheet?.table as PixelScrollTable | undefined);
}
