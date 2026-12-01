import { describe, expect, it } from 'vitest';
import type { XsSheetData } from './xSpreadsheetTypes';
import { findSpreadsheetCells, spreadsheetCellLabel, stepFindHit } from './spreadsheetFind';

function sheet(): XsSheetData {
  return {
    rows: {
      len: 3,
      0: { cells: { 0: { text: 'Apple' }, 1: { text: 'pear' } } },
      1: { cells: { 0: { text: '' }, 2: { text: 'pineapple' } } },
      2: { cells: { 0: { text: 'APPLE pie' } } },
    },
  };
}

describe('spreadsheet find', () => {
  it('returns hits in row-major order and ignores empty cells', () => {
    expect(findSpreadsheetCells(sheet(), 'apple')).toEqual([
      { row: 0, col: 0 },
      { row: 1, col: 2 },
      { row: 2, col: 0 },
    ]);
  });

  it('returns nothing for a blank query', () => {
    expect(findSpreadsheetCells(sheet(), '  ')).toEqual([]);
    expect(findSpreadsheetCells(sheet(), '')).toEqual([]);
  });

  it('can match case', () => {
    expect(findSpreadsheetCells(sheet(), 'Apple', true)).toEqual([
      { row: 0, col: 0 },
    ]);
  });

  it('wraps the hit index', () => {
    expect(stepFindHit(3, 2, 1)).toBe(0);
    expect(stepFindHit(3, 0, -1)).toBe(2);
    expect(stepFindHit(0, 4, 1)).toBe(0);
  });

  it('labels columns past Z', () => {
    expect(spreadsheetCellLabel(0, 0)).toBe('A1');
    expect(spreadsheetCellLabel(1, 2)).toBe('C2');
    expect(spreadsheetCellLabel(9, 26)).toBe('AA10');
  });
});
