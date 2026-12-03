/**
 * Filter-menu tweaks for x-data-spreadsheet:
 * - After OK, jump the grid back to the top so collapsed rows are not scrolled out of view.
 * - Ignore Sort A→Z / Z→A (the menu items are also hidden in CSS).
 * - Fix exceptRowTotalHeight so filtered rows below the viewport do not push cell text off-canvas.
 * - Expand a header-only / short autoFilter ref down to the last data row so the menu lists values
 *   (toolbar Autofilter uses the current selection; a single header row yields "0 / 0" otherwise).
 */

import type { XsSpreadsheetLike } from './xSpreadsheetTypes';

type SortFilterOk = (ci: number, order: string | null, operator: string, value: unknown) => void;

interface SortFilterLike {
  ok?: SortFilterOk;
}

interface FilterCell {
  text?: string | null;
}

interface FilterRows {
  len?: number;
  getCell?(ri: number, ci: number): FilterCell | null | undefined;
  getHeight?(index: number): number;
}

interface AutoFilterLike {
  ref?: string | null;
  active?: () => boolean;
  items?: (ci: number, getCell: (ri: number, ci: number) => FilterCell | null) => Record<string, number>;
}

interface FilterData {
  exceptRowSet?: Set<number>;
  rows?: FilterRows;
  exceptRowTotalHeight?: (sri: number, eri: number) => number;
  setAutoFilter?: (ci: number, order: string | null, operator: string, value: unknown) => void;
  autofilter?: () => void;
  autoFilter?: AutoFilterLike;
  scroll?: { ri: number; y: number };
}

interface SheetFilterHost {
  sortFilter?: SortFilterLike;
  data?: FilterData;
  verticalScrollbar?: { move?: (offset: { top: number }) => void };
  reload?: () => void;
}

const EXCEPT_HEIGHT_FLAG = '__easyviewExceptRowHeight';
const FILTER_EXPAND_FLAG = '__easyviewFilterExpand';

/**
 * x-data-spreadsheet sums every hidden row outside the current view into the paint
 * offset, including rows *below* the viewport. That shifts cell text above the clip
 * while row headers (which walk visible rows only) still look correct — a blank grid.
 * Scrollbar setup calls this with (0, -1) and still needs the full hidden height.
 */
export function patchExceptRowTotalHeight(data: FilterData | null | undefined): void {
  if (!data?.rows || !data.exceptRowSet) return;
  const tagged = data as FilterData & { [EXCEPT_HEIGHT_FLAG]?: boolean };
  if (tagged[EXCEPT_HEIGHT_FLAG]) return;
  data.exceptRowTotalHeight = function exceptRowTotalHeight(sri: number, eri: number) {
    let height = 0;
    const rows = this.rows;
    if (!rows?.getHeight) return 0;
    this.exceptRowSet?.forEach((ri) => {
      // (0, -1) from verticalScrollbarSet: eri < sri means "all hidden rows".
      if (eri < sri || ri < sri) height += rows.getHeight!(ri);
    });
    return height;
  };
  tagged[EXCEPT_HEIGHT_FLAG] = true;
}

/** Patch every sheet data proxy the workbook currently holds. */
export function patchSpreadsheetFilterRender(spreadsheet: XsSpreadsheetLike | null | undefined): void {
  if (!spreadsheet) return;
  if (Array.isArray(spreadsheet.datas)) {
    for (const data of spreadsheet.datas) patchExceptRowTotalHeight(data as unknown as FilterData);
  }
  if (spreadsheet.data) patchExceptRowTotalHeight(spreadsheet.data as unknown as FilterData);
  const sheetData = spreadsheet.sheet?.data;
  if (sheetData) patchExceptRowTotalHeight(sheetData as unknown as FilterData);
}

function colLettersToIndex(letters: string): number {
  let value = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    value = value * 26 + (upper.charCodeAt(i) - 64);
  }
  return value - 1;
}

function columnLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Parse A1 / A1:C10 into 0-based inclusive indices. */
export function parseFilterA1Range(ref: string): { sri: number; sci: number; eri: number; eci: number } | null {
  const match = /^([A-Za-z]+)(\d+)(?::([A-Za-z]+)(\d+))?$/.exec(ref.trim());
  if (!match) return null;
  const sci = colLettersToIndex(match[1]);
  const sri = Number(match[2]) - 1;
  const eci = match[3] ? colLettersToIndex(match[3]) : sci;
  const eri = match[4] ? Number(match[4]) - 1 : sri;
  if (![sci, sri, eci, eri].every(Number.isFinite) || sri < 0 || sci < 0 || eri < sri || eci < sci) return null;
  return { sri, sci, eri, eci };
}

/**
 * Grow a short / header-only autoFilter ref down to the last non-empty cell in its
 * columns so `AutoFilter.items` can list the column's values.
 */
export function expandAutoFilterRefWithGetCell(
  ref: string,
  getCell: (ri: number, ci: number) => FilterCell | null | undefined,
  rowCount: number,
): string {
  const parsed = parseFilterA1Range(ref);
  if (!parsed || rowCount <= 0) return ref;
  const { sri, sci, eri, eci } = parsed;
  const lastIndex = rowCount - 1;
  let last = eri;
  for (let ri = sri + 1; ri <= lastIndex; ri += 1) {
    for (let ci = sci; ci <= eci; ci += 1) {
      const text = getCell(ri, ci)?.text;
      if (typeof text === 'string' && text.trim() !== '') {
        last = Math.max(last, ri);
        break;
      }
    }
  }
  if (last === eri) return ref;
  return `${columnLetters(sci)}${sri + 1}:${columnLetters(eci)}${last + 1}`;
}

/** Expand the live engine autoFilter.ref when it does not yet cover data rows. */
export function expandLiveAutoFilter(data: FilterData | null | undefined): void {
  const autoFilter = data?.autoFilter;
  const rows = data?.rows;
  if (!autoFilter?.ref || !rows?.getCell) return;
  if (autoFilter.active && !autoFilter.active()) return;
  const rowCount = typeof rows.len === 'number' && rows.len > 0 ? rows.len : 0;
  if (rowCount <= 0) return;
  const parsed = parseFilterA1Range(autoFilter.ref);
  // Already spans more than the header — leave alone (avoids a full scan every menu open).
  if (parsed && parsed.eri > parsed.sri) return;
  const expanded = expandAutoFilterRefWithGetCell(
    autoFilter.ref,
    (ri, ci) => rows.getCell?.(ri, ci) ?? null,
    rowCount,
  );
  if (expanded !== autoFilter.ref) autoFilter.ref = expanded;
}

function patchAutoFilterExpand(data: FilterData | null | undefined): void {
  if (!data) return;
  const tagged = data as FilterData & { [FILTER_EXPAND_FLAG]?: boolean };
  if (tagged[FILTER_EXPAND_FLAG]) return;
  tagged[FILTER_EXPAND_FLAG] = true;

  if (typeof data.autofilter === 'function') {
    const previous = data.autofilter.bind(data);
    data.autofilter = () => {
      previous();
      expandLiveAutoFilter(data);
    };
  }

  const autoFilter = data.autoFilter;
  if (autoFilter && typeof autoFilter.items === 'function') {
    const previousItems = autoFilter.items.bind(autoFilter);
    autoFilter.items = (ci, getCell) => {
      expandLiveAutoFilter(data);
      return previousItems(ci, getCell);
    };
  }
}

/** Wire filter OK to drop sort and scroll to the first visible row; expand short filter ranges. */
export function attachSpreadsheetFilter(spreadsheet: XsSpreadsheetLike): () => void {
  patchSpreadsheetFilterRender(spreadsheet);
  const sheet = spreadsheet.sheet as SheetFilterHost | undefined;
  const sortFilter = sheet?.sortFilter;
  if (!sheet || !sortFilter || typeof sheet.data?.setAutoFilter !== 'function') return () => {};

  patchAutoFilterExpand(sheet.data);
  if (Array.isArray(spreadsheet.datas)) {
    for (const data of spreadsheet.datas) patchAutoFilterExpand(data as unknown as FilterData);
  }
  if (spreadsheet.data) patchAutoFilterExpand(spreadsheet.data as unknown as FilterData);

  const previousOk = sortFilter.ok;
  sortFilter.ok = (ci, _order, operator, value) => {
    patchExceptRowTotalHeight(sheet.data);
    sheet.data?.setAutoFilter?.(ci, null, operator, value);
    if (sheet.data?.scroll) {
      sheet.data.scroll.ri = 0;
      sheet.data.scroll.y = 0;
    }
    sheet.verticalScrollbar?.move?.({ top: 0 });
    sheet.reload?.();
  };

  return () => {
    sortFilter.ok = previousOk;
  };
}
