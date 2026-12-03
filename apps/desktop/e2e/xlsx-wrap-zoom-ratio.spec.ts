import { copyFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';

/**
 * Regression for "tall wrap rows + microscopic text": at 200% zoom, Arial fillText
 * must roughly double AND remain a meaningful fraction of the selected row height.
 */
test('desktop wrap cells keep readable text-to-row ratio when zoomed', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({}, 1600, (workspace) => {
    copyFileSync('/tmp/easyview-wrap-zoom/wrap.xlsx', `${workspace}/wrap.xlsx`);
  });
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
    await page.locator('.preview-spreadsheet-editor').screenshot({ path: '/tmp/wrap-zoom-100.png' });
    const at200 = await sample('200');
    await page.locator('.preview-spreadsheet-editor').screenshot({ path: '/tmp/wrap-zoom-200.png' });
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
