import type { XsSpreadsheetLike } from './xSpreadsheetTypes';

export interface SpreadsheetFindMatch {
  ri: number;
  ci: number;
  text: string;
}

export interface SpreadsheetFindRowsData {
  each?(callback: (ri: string, row: SpreadsheetFindRow) => void): void;
  [ri: string]: SpreadsheetFindRow | number | ((...args: never[]) => void) | undefined;
}

export interface SpreadsheetFindRow {
  cells?: Record<string, { text?: string | number | boolean | null } | undefined>;
}

export interface SpreadsheetFindOptions {
  caseSensitive?: boolean;
  wholeWord?: boolean;
}

function cellMatchesQuery(text: string, needle: string, options?: SpreadsheetFindOptions): boolean {
  const caseSensitive = options?.caseSensitive === true;
  const haystack = caseSensitive ? text : text.toLocaleLowerCase();
  const target = caseSensitive ? needle : needle.toLocaleLowerCase();
  if (!options?.wholeWord) return haystack.includes(target);
  // Word-boundary whole-word: match a cell whose trimmed text equals the query,
  // or contains the query as a standalone token (letters/digits/_).
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flags = caseSensitive ? 'u' : 'iu';
  try {
    return new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escaped}(?:$|[^\\p{L}\\p{N}_])`, flags).test(text);
  } catch {
    return haystack === target;
  }
}

/** Collect cells whose text contains `query` (sparse row walk). */
export function collectSpreadsheetFindMatches(
  rows: SpreadsheetFindRowsData | null | undefined,
  query: string,
  options?: SpreadsheetFindOptions,
): SpreadsheetFindMatch[] {
  const needle = query.trim();
  if (!needle || !rows) return [];
  const matches: SpreadsheetFindMatch[] = [];

  const visit = (ri: string, row: SpreadsheetFindRow): void => {
    if (ri === 'len' || !row?.cells) return;
    const rowIndex = Number(ri);
    if (!Number.isFinite(rowIndex) || rowIndex < 0) return;
    for (const [ci, cell] of Object.entries(row.cells)) {
      if (cell == null || cell.text == null) continue;
      const text = String(cell.text);
      if (!text) continue;
      if (!cellMatchesQuery(text, needle, options)) continue;
      const colIndex = Number(ci);
      if (!Number.isFinite(colIndex) || colIndex < 0) continue;
      matches.push({ ri: rowIndex, ci: colIndex, text });
    }
  };

  if (typeof rows.each === 'function') {
    rows.each((ri, row) => visit(String(ri), row));
  } else {
    for (const [ri, row] of Object.entries(rows)) {
      if (ri === 'len' || !row || typeof row === 'number' || typeof row === 'function') continue;
      visit(ri, row);
    }
  }

  matches.sort((a, b) => (a.ri - b.ri) || (a.ci - b.ci));
  return matches;
}

type FindSheetHost = {
  focusing?: boolean;
  selector?: { set?(ri: number, ci: number, indexesUpdated?: boolean): void; resetAreaOffset?(): void };
  data?: {
    cellRect?(ri: number, ci: number): { left: number; top: number; width: number; height: number };
    getCell?(ri: number, ci: number): unknown;
    viewWidth?(): number;
    viewHeight?(): number;
    cols?: { indexWidth: number };
    rows?: { height: number };
    scroll?: { x: number; y: number };
  };
  verticalScrollbar?: { move?(offset: { top: number }): void };
  horizontalScrollbar?: { move?(offset: { left: number }): void };
  table?: { render?(): void };
  trigger?(eventName: string, ...args: unknown[]): void;
};

export interface SelectSpreadsheetCellOptions {
  /**
   * When true (find mode), highlight/scroll the cell but do not claim sheet keyboard
   * focus — typing stays in the find input instead of editing the cell.
   */
  preserveExternalFocus?: boolean;
}

/** Select a cell and scroll it into the visible sheet area. */
export function selectAndRevealSpreadsheetCell(
  spreadsheet: XsSpreadsheetLike | null | undefined,
  ri: number,
  ci: number,
  options?: SelectSpreadsheetCellOptions,
): void {
  const sheet = spreadsheet?.sheet as FindSheetHost | undefined;
  const data = sheet?.data;
  if (!sheet?.selector?.set || !data?.cellRect) return;

  // Find mode: keep sheet.key handlers off so keystrokes are not cell edits.
  sheet.focusing = options?.preserveExternalFocus ? false : true;
  sheet.selector.set(ri, ci, true);

  const rect = data.cellRect(ri, ci);
  const viewWidth = Math.max(0, (data.viewWidth?.() ?? 0) - (data.cols?.indexWidth ?? 0));
  const viewHeight = Math.max(0, (data.viewHeight?.() ?? 0) - (data.rows?.height ?? 0));
  let x = data.scroll?.x ?? 0;
  let y = data.scroll?.y ?? 0;
  if (rect.left < x) x = rect.left;
  else if (rect.left + rect.width > x + viewWidth) x = Math.max(0, rect.left + rect.width - viewWidth);
  if (rect.top < y) y = rect.top;
  else if (rect.top + rect.height > y + viewHeight) y = Math.max(0, rect.top + rect.height - viewHeight);

  sheet.horizontalScrollbar?.move?.({ left: Math.max(0, x) });
  sheet.verticalScrollbar?.move?.({ top: Math.max(0, y) });
  sheet.selector.resetAreaOffset?.();
  sheet.table?.render?.();
  sheet.trigger?.('cell-selected', data.getCell?.(ri, ci), ri, ci);
  // selector.set focuses the hidden IME input; drop sheet focus again after paint.
  if (options?.preserveExternalFocus) sheet.focusing = false;
}

/** Active sheet rows from a live spreadsheet instance. */
export function spreadsheetActiveRows(
  spreadsheet: XsSpreadsheetLike | null | undefined,
): SpreadsheetFindRowsData | null {
  const data = spreadsheet?.sheet?.data ?? spreadsheet?.data;
  const rows = (data as { rows?: SpreadsheetFindRowsData } | undefined)?.rows;
  return rows ?? null;
}
