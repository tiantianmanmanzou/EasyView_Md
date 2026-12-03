import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildXlsxFromTable } from './tableExport';
import { XlsxWorkbook } from './workbook';
import { OpcPackage } from '@easyview/ooxml-core/opc';

describe('buildXlsxFromTable', () => {
  it('emits readable cells, header bold style, merges and column widths', async () => {
    const bytes = await buildXlsxFromTable({
      cells: [
        { row: 0, col: 0, text: 'Name', isHeader: true },
        { row: 0, col: 1, text: 'Qty', isHeader: true },
        { row: 1, col: 0, text: 'Apple' },
        { row: 1, col: 1, text: '3' },
      ],
      merges: [{ top: 0, left: 0, bottom: 0, right: 1 }],
      columnWidths: [100, 80],
      totalRows: 2,
      totalCols: 2,
    });

    const zip = await JSZip.loadAsync(bytes);
    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet).toContain('Apple');
    expect(sheet).toContain('<mergeCell ref="A1:B1"/>');
    expect(sheet).toContain('customWidth="1"');

    const pkg = await OpcPackage.open(bytes);
    const book = await XlsxWorkbook.open(pkg);
    expect(await book.getCell('Sheet1', 'A2')).toBe('Apple');
    expect(await book.getCell('Sheet1', 'B2')).toBe(3);

    const styles = await zip.file('xl/styles.xml')!.async('string');
    expect(styles).toContain('<b/>');
  });

  it('writes numeric text as real numbers so Excel can sum them', async () => {
    const bytes = await buildXlsxFromTable({
      cells: [
        { row: 0, col: 0, text: '数量', isHeader: true },
        { row: 1, col: 0, text: '3' },
        { row: 2, col: 0, text: '1,234.5' },
        { row: 3, col: 0, text: '-12' },
        { row: 4, col: 0, text: '  7\u00a0' },
        { row: 5, col: 0, text: '007' },
        { row: 6, col: 0, text: '13800138000' },
        { row: 7, col: 0, text: '12%' },
        { row: 8, col: 0, text: '苹果' },
        { row: 9, col: 0, text: '' },
      ],
      totalRows: 10,
      totalCols: 1,
    });

    const zip = await JSZip.loadAsync(bytes);
    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet).toContain('<c r="A2" s="0"><v>3</v></c>');
    expect(sheet).toContain('<c r="A3" s="0"><v>1234.5</v></c>');
    expect(sheet).toContain('<c r="A4" s="0"><v>-12</v></c>');
    expect(sheet).toContain('<c r="A5" s="0"><v>7</v></c>');
    // Leading zeros, phone-length identifiers and percentages stay text.
    expect(sheet).toContain('<c r="A6" s="0" t="inlineStr"><is><t>007</t></is></c>');
    expect(sheet).toContain('<c r="A7" s="0" t="inlineStr"><is><t>13800138000</t></is></c>');
    expect(sheet).toContain('<c r="A8" s="0" t="inlineStr"><is><t>12%</t></is></c>');
    expect(sheet).toContain('<c r="A9" s="0" t="inlineStr"><is><t>苹果</t></is></c>');
    // Header text is never converted.
    expect(sheet).toContain('<c r="A1" s="1" t="inlineStr"><is><t>数量</t></is></c>');
  });
});
