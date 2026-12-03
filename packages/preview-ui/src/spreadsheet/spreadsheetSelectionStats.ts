export interface SpreadsheetCellRange {
  sri: number;
  sci: number;
  eri: number;
  eci: number;
}

export interface SpreadsheetSelectionStats {
  /** Non-empty cells in the selection (Excel 计数). */
  count: number;
  /** Numeric cells contributing to sum / average. */
  numericCount: number;
  sum: number;
  /** Null when there is no numeric cell. */
  average: number | null;
}

/** Parse a cell display string the way Excel status-bar aggregates roughly do. */
export function parseSpreadsheetNumber(text: string): number | null {
  let value = text.trim().replace(/,/g, '');
  if (!value) return null;
  let percent = false;
  if (value.endsWith('%')) {
    percent = true;
    value = value.slice(0, -1).trim();
  }
  if (!value || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return percent ? number / 100 : number;
}

export function computeSpreadsheetSelectionStats(
  getCellText: (row: number, column: number) => string | null | undefined,
  range: SpreadsheetCellRange,
): SpreadsheetSelectionStats {
  let count = 0;
  let numericCount = 0;
  let sum = 0;
  const rowStart = Math.min(range.sri, range.eri);
  const rowEnd = Math.max(range.sri, range.eri);
  const colStart = Math.min(range.sci, range.eci);
  const colEnd = Math.max(range.sci, range.eci);

  for (let row = rowStart; row <= rowEnd; row += 1) {
    for (let column = colStart; column <= colEnd; column += 1) {
      const raw = getCellText(row, column);
      if (raw == null) continue;
      const text = String(raw);
      if (!text.trim()) continue;
      count += 1;
      const number = parseSpreadsheetNumber(text);
      if (number === null) continue;
      numericCount += 1;
      sum += number;
    }
  }

  return {
    count,
    numericCount,
    sum,
    average: numericCount > 0 ? sum / numericCount : null,
  };
}

/** Compact Excel-like number for the status strip (平均值=0 / 求和=123.45). */
export function formatSpreadsheetStatNumber(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (Object.is(value, -0) || value === 0) return '0';
  const abs = Math.abs(value);
  if (abs >= 1e10 || (abs > 0 && abs < 1e-6)) {
    return value.toExponential(2).replace(/\.?0+e/, 'e');
  }
  const rounded = Math.round(value * 1e6) / 1e6;
  return String(rounded);
}

export interface SpreadsheetRowsLike {
  len?: number;
  each?(callback: (ri: string | number, row: { cells?: Record<string, unknown> }) => void): void;
  [ri: string]: unknown;
}

/**
 * Used-row count for the active sheet: last sparse row that has cells, else 0.
 * Prefer this over `rows.len` (library default is often 100 even for tiny sheets).
 */
export function countSpreadsheetDataRows(rows: SpreadsheetRowsLike | null | undefined): number {
  if (!rows) return 0;
  let max = -1;
  const visit = (ri: string | number, row: { cells?: Record<string, unknown> } | unknown): void => {
    if (String(ri) === 'len' || !row || typeof row !== 'object') return;
    const cells = (row as { cells?: Record<string, unknown> }).cells;
    if (!cells || Object.keys(cells).length === 0) return;
    const index = Number(ri);
    if (!Number.isFinite(index) || index < 0) return;
    if (index > max) max = index;
  };
  if (typeof rows.each === 'function') {
    rows.each((ri, row) => visit(ri, row));
  } else {
    for (const [ri, row] of Object.entries(rows)) visit(ri, row);
  }
  return max >= 0 ? max + 1 : 0;
}
