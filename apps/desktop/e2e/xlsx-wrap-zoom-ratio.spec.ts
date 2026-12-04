import { expect, test } from '@playwright/test';
import ExcelJS from 'exceljs';
import { join } from 'node:path';
import { launchPreviewWorkspace } from './support/previewWorkspace';

async function writeWrapWorkbook(target: string) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Data');
  sheet.getCell('A1').value = 'ZoomProbeCell';
  sheet.getCell('A1').font = { name: 'Arial', size: 10 };
  sheet.getCell('A1').alignment = { wrapText: true, vertical: 'bottom' };
  sheet.getColumn(1).width = 28;
  sheet.getColumn(5).width = 36;
  for (let r = 2; r <= 12; r += 1) {
    sheet.getCell(r, 1).value = `row-${r}-ABCDEFG`;
    sheet.getCell(r, 1).font = { name: 'Arial', size: 10 };
    sheet.getCell(r, 5).value = `area line-${r} ${'wrap-content-'.repeat(3)}`;
    sheet.getCell(r, 5).font = { name: 'Arial', size: 10 };
    sheet.getCell(r, 5).alignment = { wrapText: true, vertical: 'bottom' };
  }
  await book.xlsx.writeFile(target);
}

/**
 * Regression for "tall wrap rows + microscopic text": at 200% zoom, Arial fillText
 * must roughly double AND remain a meaningful fraction of the selected row height.
 */
test('desktop wrap cells keep readable text-to-row ratio when zoomed', async ({}, testInfo) => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({}, 1600, (workspace) => writeWrapWorkbook(join(workspace, 'wrap.xlsx')));
  try {
    await ws.open('wrap.xlsx');
    const page = ws.page;
    await expect(page.locator('.preview-zoom-controls select')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1000);

    await page.evaluate(() => {
      const w = window as unknown as { __evFonts?: string[]; __evFillHooked?: boolean };
      w.__evFonts = [];
      if (!w.__evFillHooked) {
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (...args: Parameters<typeof original>) {
          if (typeof this.font === 'string' && /px/.test(this.font)) w.__evFonts!.push(this.font);
          return original.apply(this, args);
        };
        w.__evFillHooked = true;
      }
    });

    const sample = async (zoom: string) => {
      await page.locator('.preview-zoom-controls select').selectOption(zoom);
      await page.waitForTimeout(700);
      await page.evaluate(() => { (window as unknown as { __evFonts?: string[] }).__evFonts = []; });
      // Click into wrapped column E area
      await page.locator('.x-spreadsheet-overlayer').click({ position: { x: 420, y: 90 } });
      await page.waitForTimeout(250);
      return page.evaluate(() => {
        const fonts = [...new Set((window as unknown as { __evFonts?: string[] }).__evFonts ?? [])];
        const arial = fonts.filter((f) => /Arial/i.test(f));
        const sizes = arial.map((f) => Number(/([\d.]+)px/.exec(f)?.[1] ?? NaN)).filter((n) => Number.isFinite(n));
        const maxArial = sizes.length ? Math.max(...sizes) : null;
        const area = document.querySelector('.x-spreadsheet-selector-area') as HTMLElement | null;
        const styleH = area ? Number.parseFloat(area.style.height || '0') : 0;
        const boxH = area ? area.getBoundingClientRect().height : 0;
        const rowH = styleH > 0 ? styleH : boxH;
        const zoomSelect = (document.querySelector('.preview-zoom-controls select') as HTMLSelectElement | null)?.value ?? null;
        return {
          zoomSelect,
          maxArial,
          rowH,
          styleH,
          boxH,
          ratio: maxArial && rowH ? maxArial / rowH : null,
          fonts: arial.slice(0, 8),
        };
      });
    };

    const at100 = await sample('100');
    await page.locator('.preview-spreadsheet-editor').screenshot({ path: testInfo.outputPath('wrap-zoom-100.png') });
    const at200 = await sample('200');
    await page.locator('.preview-spreadsheet-editor').screenshot({ path: testInfo.outputPath('wrap-zoom-200.png') });
    console.log('WRAP_RATIO', JSON.stringify({ at100, at200 }, null, 2));

    expect(at100.maxArial).toBeTruthy();
    expect(at200.maxArial).toBeTruthy();
    expect(at200.maxArial! / at100.maxArial!).toBeGreaterThan(1.6);
    // Load no longer auto-fits every textwrap cell — default rows stay ~25 CSS px (50 at 200%).
    expect(at200.rowH).toBeGreaterThan(0);
    expect(at200.rowH).toBeLessThan(120);
    expect(at200.ratio!).toBeGreaterThan(0.3);
  } finally {
    await ws.dispose();
  }
});
