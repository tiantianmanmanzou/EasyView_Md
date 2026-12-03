import { describe, expect, it } from 'vitest';
import {
  computeSpreadsheetSelectionStats,
  countSpreadsheetDataRows,
  formatSpreadsheetStatNumber,
  parseSpreadsheetNumber,
} from './spreadsheetSelectionStats';

describe('parseSpreadsheetNumber', () => {
  it('parses plain, comma, and percent values', () => {
    expect(parseSpreadsheetNumber('12')).toBe(12);
    expect(parseSpreadsheetNumber('1,234.5')).toBe(1234.5);
    expect(parseSpreadsheetNumber('50%')).toBe(0.5);
    expect(parseSpreadsheetNumber('abc')).toBeNull();
    expect(parseSpreadsheetNumber('')).toBeNull();
  });
});

describe('computeSpreadsheetSelectionStats', () => {
  it('matches Excel-style count / sum / average over a range', () => {
    const cells: Record<string, string> = {
      '0,0': '10',
      '0,1': '20',
      '1,0': 'text',
      '1,1': '',
    };
    const stats = computeSpreadsheetSelectionStats(
      (row, column) => cells[`${row},${column}`] ?? null,
      { sri: 0, sci: 0, eri: 1, eci: 1 },
    );
    expect(stats).toEqual({
      count: 3,
      numericCount: 2,
      sum: 30,
      average: 15,
    });
  });
});

describe('countSpreadsheetDataRows', () => {
  it('uses the last sparse row that has cells', () => {
    expect(countSpreadsheetDataRows({ len: 100 })).toBe(0);
    expect(countSpreadsheetDataRows({
      len: 100,
      0: { cells: { 0: { text: 'a' } } },
      4: { cells: { 1: { text: 'b' } } },
      9: { cells: {} },
    })).toBe(5);
  });
});

describe('formatSpreadsheetStatNumber', () => {
  it('renders compact status-bar values', () => {
    expect(formatSpreadsheetStatNumber(0)).toBe('0');
    expect(formatSpreadsheetStatNumber(15)).toBe('15');
    expect(formatSpreadsheetStatNumber(1.23456789)).toBe('1.234568');
  });
});
