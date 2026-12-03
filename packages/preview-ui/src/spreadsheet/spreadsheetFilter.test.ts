import { describe, expect, it, vi } from 'vitest';
import {
  attachSpreadsheetFilter,
  expandAutoFilterRefWithGetCell,
  expandLiveAutoFilter,
  parseFilterA1Range,
  patchExceptRowTotalHeight,
} from './spreadsheetFilter';

describe('expandAutoFilterRefWithGetCell', () => {
  it('expands a header-only ref down to the last non-empty data row', () => {
    const cells: Record<string, string> = {
      '0:5': '识别结果',
      '1:5': '正确',
      '2:5': '错误',
      '5:5': '正确',
    };
    const expanded = expandAutoFilterRefWithGetCell(
      'F1:F1',
      (ri, ci) => {
        const text = cells[`${ri}:${ci}`];
        return text === undefined ? null : { text };
      },
      10,
    );
    expect(expanded).toBe('F1:F6');
    expect(parseFilterA1Range(expanded)).toEqual({ sri: 0, sci: 5, eri: 5, eci: 5 });
  });

  it('leaves a full-height ref unchanged', () => {
    expect(expandAutoFilterRefWithGetCell('A1:B4', () => ({ text: 'x' }), 4)).toBe('A1:B4');
  });
});

describe('expandLiveAutoFilter', () => {
  it('rewrites a header-only engine ref before the filter menu reads items', () => {
    const rows = {
      len: 4,
      getCell: (ri: number, ci: number) => {
        if (ri === 0 && ci === 0) return { text: '识别结果' };
        if (ri > 0 && ci === 0) return { text: ri === 1 ? '正确' : '错误' };
        return null;
      },
    };
    const data = {
      rows,
      autoFilter: {
        ref: 'A1:A1',
        active: () => true,
      },
    };
    expandLiveAutoFilter(data);
    expect(data.autoFilter.ref).toBe('A1:A4');
  });
});

describe('attachSpreadsheetFilter', () => {
  it('applies the filter without sort and scrolls the sheet back to the top', () => {
    const setAutoFilter = vi.fn();
    const move = vi.fn();
    const reload = vi.fn();
    const previousOk = vi.fn();
    const scroll = { ri: 40, y: 800 };
    const sortFilter = { ok: previousOk };
    const spreadsheet = {
      sheet: {
        sortFilter,
        data: {
          setAutoFilter,
          scroll,
          exceptRowSet: new Set<number>(),
          rows: { getHeight: () => 25 },
        },
        verticalScrollbar: { move },
        reload,
      },
    };

    const dispose = attachSpreadsheetFilter(spreadsheet as never);
    sortFilter.ok?.(3, 'asc', 'in', ['数据安全中台']);

    expect(setAutoFilter).toHaveBeenCalledWith(3, null, 'in', ['数据安全中台']);
    expect(scroll).toEqual({ ri: 0, y: 0 });
    expect(move).toHaveBeenCalledWith({ top: 0 });
    expect(reload).toHaveBeenCalled();
    expect(previousOk).not.toHaveBeenCalled();

    dispose();
    expect(sortFilter.ok).toBe(previousOk);
  });

  it('expands the filter range when the menu asks for column items', () => {
    const items = vi.fn(() => ({ 正确: 2, 错误: 1 }));
    const data = {
      setAutoFilter: vi.fn(),
      rows: {
        len: 4,
        getCell: (ri: number) => (ri === 0 ? { text: '识别结果' } : { text: '正确' }),
        getHeight: () => 25,
      },
      autoFilter: {
        ref: 'F1:F1',
        active: () => true,
        items,
      },
      exceptRowSet: new Set<number>(),
    };
    const sortFilter = { ok: vi.fn() };
    attachSpreadsheetFilter({
      sheet: { sortFilter, data, reload: vi.fn() },
    } as never);

    const itemsFn = data.autoFilter.items as (
      ci: number,
      getCell: (ri: number, ci: number) => { text?: string } | null,
    ) => Record<string, number>;
    itemsFn(5, (ri) => data.rows.getCell(ri) ?? null);
    expect(data.autoFilter.ref).toBe('F1:F4');
    expect(items).toHaveBeenCalled();
  });

  it('is a no-op when the sheet has no filter menu', () => {
    expect(attachSpreadsheetFilter({ sheet: {} } as never)).toEqual(expect.any(Function));
  });
});

describe('patchExceptRowTotalHeight', () => {
  it('ignores hidden rows below the view when painting, but keeps them for the scrollbar sentinel', () => {
    const data: {
      exceptRowSet: Set<number>;
      rows: { getHeight: () => number };
      exceptRowTotalHeight?: (sri: number, eri: number) => number;
    } = {
      exceptRowSet: new Set([2, 5, 40, 50]),
      rows: { getHeight: () => 25 },
    };
    patchExceptRowTotalHeight(data as never);
    // View starting at row 3: only row 2 (above) counts — not 40/50 below.
    expect(data.exceptRowTotalHeight?.(3, 20)).toBe(25);
    // Scrollbar sentinel (0, -1): every hidden row.
    expect(data.exceptRowTotalHeight?.(0, -1)).toBe(100);
  });
});
