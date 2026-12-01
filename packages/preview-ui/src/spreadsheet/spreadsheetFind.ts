import * as React from 'react';
import type { XsSheetData, XsSpreadsheetInstance } from './xSpreadsheetTypes';
import { tPreview } from '../preview.i18n';

export interface SpreadsheetFindHit {
  row: number;
  col: number;
}

/** Search the current sheet's cell text. Formulas are matched as stored text, not recalculated. */
export function findSpreadsheetCells(sheet: XsSheetData, query: string, matchCase = false): SpreadsheetFindHit[] {
  const needle = (matchCase ? query : query.toLocaleLowerCase()).trim();
  if (!needle) return [];
  const rows = sheet.rows;
  if (!rows) return [];
  const hits: SpreadsheetFindHit[] = [];
  const len = typeof rows.len === 'number' ? rows.len : 0;
  for (let row = 0; row < len; row += 1) {
    const cells = rows[row]?.cells;
    if (!cells) continue;
    const cols = Object.keys(cells)
      .map((key) => Number(key))
      .filter((col) => Number.isInteger(col) && col >= 0)
      .sort((a, b) => a - b);
    for (const col of cols) {
      const text = cells[col]?.text ?? '';
      if (!text) continue;
      const haystack = matchCase ? text : text.toLocaleLowerCase();
      if (haystack.includes(needle)) hits.push({ row, col });
    }
  }
  return hits;
}

export function stepFindHit(count: number, index: number, direction: 1 | -1): number {
  if (count <= 0) return 0;
  return (index + direction + count) % count;
}

export function spreadsheetCellLabel(row: number, col: number): string {
  let n = col + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return `${name}${row + 1}`;
}

const VERTICAL_SCROLLBAR = '.x-spreadsheet-scrollbar.vertical';
const HORIZONTAL_SCROLLBAR = '.x-spreadsheet-scrollbar.horizontal';

/** Move the x-spreadsheet selection onto a hit and scroll that cell toward the viewport. */
export function focusSpreadsheetCell(
  spreadsheet: XsSpreadsheetInstance,
  mount: HTMLElement | null,
  hit: SpreadsheetFindHit,
): void {
  const sheet = spreadsheet.sheet as {
    selector?: { set?: (row: number, col: number) => void };
    data?: {
      rows?: { getHeight?: (index: number) => number };
      cols?: { getWidth?: (index: number) => number };
    };
  } | undefined;
  const findInput = mount?.closest('.preview-spreadsheet-editor')
    ?.querySelector('.preview-spreadsheet-find-input') as HTMLInputElement | null;
  try {
    sheet?.selector?.set?.(hit.row, hit.col);
  } catch {
    findInput?.focus();
    return;
  }
  // The grid selector focuses its hidden input. Keep the find field focused so typing is not interrupted.
  findInput?.focus();
  if (!mount || !sheet?.data) return;
  const vertical = mount.querySelector(VERTICAL_SCROLLBAR) as HTMLElement | null;
  const horizontal = mount.querySelector(HORIZONTAL_SCROLLBAR) as HTMLElement | null;
  if (vertical && sheet.data.rows?.getHeight) {
    let top = 0;
    for (let row = 0; row < hit.row; row += 1) top += sheet.data.rows.getHeight(row) || 0;
    vertical.scrollTop = Math.max(0, top - 48);
  }
  if (horizontal && sheet.data.cols?.getWidth) {
    let left = 0;
    for (let col = 0; col < hit.col; col += 1) left += sheet.data.cols.getWidth(col) || 0;
    horizontal.scrollLeft = Math.max(0, left - 48);
  }
}

export function SpreadsheetFindBar(props: {
  query: string;
  count: number;
  index: number;
  onQuery: (value: string) => void;
  onStep: (direction: 1 | -1) => void;
  onClose: () => void;
}): React.ReactElement {
  const label = props.query && props.count === 0
    ? tPreview('spreadsheet.findEmpty')
    : props.count > 0
      ? tPreview('spreadsheet.findCount', {
          current: props.index + 1,
          total: props.count,
        })
      : '';
  return React.createElement('form', {
    className: 'preview-spreadsheet-find',
    role: 'search',
    onSubmit: (event: React.FormEvent) => {
      event.preventDefault();
      props.onStep(1);
    },
  },
    React.createElement('input', {
      className: 'preview-spreadsheet-find-input',
      type: 'search',
      autoFocus: true,
      placeholder: tPreview('spreadsheet.findPlaceholder'),
      'aria-label': tPreview('spreadsheet.find'),
      value: props.query,
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => props.onQuery(event.target.value),
      onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          props.onClose();
        } else if (event.key === 'Enter' && event.shiftKey) {
          event.preventDefault();
          props.onStep(-1);
        }
      },
    }),
    React.createElement('span', { className: 'preview-spreadsheet-find-count' }, label),
    React.createElement('button', { type: 'button', onClick: () => props.onStep(-1) }, tPreview('spreadsheet.findPrevious')),
    React.createElement('button', { type: 'submit' }, tPreview('spreadsheet.findNext')),
    React.createElement('button', { type: 'button', onClick: props.onClose }, tPreview('spreadsheet.findClose')),
  );
}
