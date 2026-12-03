import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';

/** Desktop parity: cell canvas fonts must scale with spreadsheet zoom. */
test('desktop xlsx cell fonts scale with spreadsheet zoom', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace();
  try {
    await ws.open('sample.xlsx');
    const page = ws.page;
    await expect(page.locator('.preview-zoom-controls select')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(800);

    await page.evaluate(() => {
      const w = window as unknown as { __evFonts?: string[]; __evFillHooked?: boolean };
      w.__evFonts = [];
      if (!w.__evFillHooked) {
        const proto = CanvasRenderingContext2D.prototype;
        const original = proto.fillText;
        proto.fillText = function (...args: Parameters<typeof original>) {
          if (typeof this.font === 'string' && /px/.test(this.font)) w.__evFonts!.push(this.font);
          return original.apply(this, args);
        };
        w.__evFillHooked = true;
      }
    });

    const measure = async (label: string) => {
      await page.evaluate(() => { (window as unknown as { __evFonts?: string[] }).__evFonts = []; });
      await page.locator('.x-spreadsheet-overlayer').click({ position: { x: 90, y: 50 } });
      await page.waitForTimeout(250);
      const fonts = await page.evaluate(() => [...new Set((window as unknown as { __evFonts?: string[] }).__evFonts ?? [])]);
      const zoom = await page.locator('.preview-zoom-controls select').inputValue();
      const sizes = fonts
        .filter((f) => /Arial|Sans|px/i.test(f))
        .map((f) => Number(/([\d.]+)px/.exec(f)?.[1] ?? NaN))
        .filter((n) => Number.isFinite(n) && n >= 8);
      const max = sizes.length ? Math.max(...sizes) : null;
      console.log('DESKTOP', JSON.stringify({ label, zoom, fonts: fonts.slice(0, 12), max }));
      return { zoom, max, fonts };
    };

    const at100 = await measure('100');
    await page.locator('.preview-zoom-controls select').selectOption('200');
    await page.waitForTimeout(500);
    const at200 = await measure('200');

    expect(at100.zoom).toBe('100');
    expect(at200.zoom).toBe('200');
    expect(at100.max).toBeTruthy();
    expect(at200.max).toBeTruthy();
    expect(at200.max! / at100.max!).toBeGreaterThan(1.6);
  } finally {
    await ws.dispose();
  }
});
