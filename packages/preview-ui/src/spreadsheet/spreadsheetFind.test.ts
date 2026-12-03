import { describe, expect, it, vi } from 'vitest';
import type { XsSpreadsheetLike } from './xSpreadsheetTypes';
import {
  collectSpreadsheetFindMatches,
  selectAndRevealSpreadsheetCell,
  type SpreadsheetFindRowsData,
} from './spreadsheetFind';

describe('collectSpreadsheetFindMatches', () => {
  const rows: SpreadsheetFindRowsData = {
    len: 10,
    0: { cells: { 0: { text: 'Hello' }, 1: { text: 'World' } } },
    2: { cells: { 0: { text: 'hello again' }, 3: { text: 'AGE_VALUE' } } },
    5: { cells: { 1: { text: '' }, 2: { text: '  ' } } },
  };

  it('finds case-insensitive matches in row-major order', () => {
    expect(collectSpreadsheetFindMatches(rows, 'hello')).toEqual([
      { ri: 0, ci: 0, text: 'Hello' },
      { ri: 2, ci: 0, text: 'hello again' },
    ]);
  });

  it('supports case-sensitive search and ignores blank cells', () => {
    expect(collectSpreadsheetFindMatches(rows, 'Hello', { caseSensitive: true })).toEqual([
      { ri: 0, ci: 0, text: 'Hello' },
    ]);
    expect(collectSpreadsheetFindMatches(rows, '  ')).toEqual([]);
    expect(collectSpreadsheetFindMatches(rows, '')).toEqual([]);
  });

  it('supports whole-word search', () => {
    // "hello again" still matches whole-word "hello" (token boundary before "again").
    expect(collectSpreadsheetFindMatches(rows, 'hello', { wholeWord: true })).toEqual([
      { ri: 0, ci: 0, text: 'Hello' },
      { ri: 2, ci: 0, text: 'hello again' },
    ]);
    expect(collectSpreadsheetFindMatches(rows, 'AGE', { wholeWord: true })).toEqual([]);
    expect(collectSpreadsheetFindMatches(rows, 'AGE_VALUE', { wholeWord: true })).toEqual([
      { ri: 2, ci: 3, text: 'AGE_VALUE' },
    ]);
  });
});

describe('selectAndRevealSpreadsheetCell', () => {
  it('selects the cell, scrolls into view, and re-renders', () => {
    const set = vi.fn();
    const resetAreaOffset = vi.fn();
    const render = vi.fn();
    const trigger = vi.fn();
    const moveV = vi.fn();
    const moveH = vi.fn();
    const spreadsheet = {
      sheet: {
        focusing: false,
        selector: { set, resetAreaOffset },
        data: {
          cellRect: () => ({ left: 400, top: 800, width: 80, height: 24 }),
          getCell: () => ({ text: 'x' }),
          viewWidth: () => 300,
          viewHeight: () => 200,
          cols: { indexWidth: 60 },
          rows: { height: 25 },
          scroll: { x: 0, y: 0 },
        },
        verticalScrollbar: { move: moveV },
        horizontalScrollbar: { move: moveH },
        table: { render },
        trigger,
      },
    };

    selectAndRevealSpreadsheetCell(spreadsheet as unknown as XsSpreadsheetLike, 12, 4);
    expect(set).toHaveBeenCalledWith(12, 4, true);
    expect(spreadsheet.sheet.focusing).toBe(true);
    expect(moveH).toHaveBeenCalled();
    expect(moveV).toHaveBeenCalled();
    expect(resetAreaOffset).toHaveBeenCalled();
    expect(render).toHaveBeenCalled();
    expect(trigger).toHaveBeenCalledWith('cell-selected', { text: 'x' }, 12, 4);

    selectAndRevealSpreadsheetCell(spreadsheet as unknown as XsSpreadsheetLike, 1, 2, { preserveExternalFocus: true });
    expect(spreadsheet.sheet.focusing).toBe(false);
  });
});
