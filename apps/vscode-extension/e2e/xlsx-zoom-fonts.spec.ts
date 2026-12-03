import { _electron as electron, expect, test, type Frame, type Page } from '@playwright/test';
import { mkdtemp, mkdir, rm, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ExcelJS from 'exceljs';
import { keepElectronInBackground, terminateElectron } from '../../desktop/e2e/support/electronApp';

async function findFrame(page: Page, selector: string): Promise<Frame> {
  let found: Frame | undefined;
  await expect.poll(async () => {
    for (const frame of page.frames()) {
      if (await frame.locator(selector).count().catch(() => 0)) {
        found = frame;
        return true;
      }
    }
    return false;
  }, { timeout: 90_000 }).toBe(true);
  return found!;
}

test('xlsx cell canvas fonts scale with spreadsheet zoom in VS Code webview', async () => {
  test.setTimeout(120_000);
  const executablePath = process.env.VSCODE_EXECUTABLE_PATH;
  if (!executablePath) throw new Error('Set VSCODE_EXECUTABLE_PATH');

  const temporary = await mkdtemp(join(tmpdir(), 'easyview-xlsx-zoom-'));
  const workspace = join(temporary, 'workspace');
  const shotDir = join(temporary, 'shots');
  await mkdir(workspace);
  await mkdir(shotDir);
  await mkdir(join(temporary, 'data', 'User'), { recursive: true });
  await writeFile(
    join(temporary, 'data', 'User', 'settings.json'),
    JSON.stringify({
      'security.workspace.trust.enabled': false,
      'workbench.startupEditor': 'none',
      'window.dialogStyle': 'custom',
      'workbench.editorAssociations': { '*.xlsx': 'easyviewMd.filePreview' },
    }),
  );

  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Data');
  sheet.getCell('A1').value = 'ZoomProbeCell';
  sheet.getCell('A1').font = { name: 'Arial', size: 10 };
  sheet.getCell('A1').alignment = { wrapText: true, vertical: 'bottom' };
  sheet.getRow(1).height = 48;
  sheet.getColumn(1).width = 28;
  for (let r = 2; r <= 12; r += 1) {
    sheet.getCell(r, 1).value = `row-${r}-ABCDEFG`;
    sheet.getCell(r, 1).font = { name: 'Arial', size: 10 };
  }
  await book.xlsx.writeFile(join(workspace, 'book.xlsx'));

  const application = await electron.launch({
    executablePath,
    args: [
      `--user-data-dir=${join(temporary, 'data')}`,
      `--extensions-dir=${join(temporary, 'extensions')}`,
      `--extensionDevelopmentPath=${resolve(__dirname, '..')}`,
      '--disable-workspace-trust',
      '--skip-welcome',
      '--skip-release-notes',
      workspace,
      join(workspace, 'book.xlsx'),
    ],
    timeout: 60_000,
  });
  await keepElectronInBackground(application);
  const page = await application.firstWindow();
  await application.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setBounds({ x: 0, y: 0, width: 1400, height: 900 });
  });

  try {
    const frame = await findFrame(page, '.preview-zoom-controls');
    await expect(frame.locator('.x-spreadsheet-overlayer')).toBeVisible();
    await page.waitForTimeout(1200);

    const hook = async () => frame.evaluate(() => {
      const w = window as unknown as { __evFonts?: string[]; __evFillHooked?: boolean };
      if (!w.__evFillHooked) {
        w.__evFonts = [];
        const proto = CanvasRenderingContext2D.prototype;
        const original = proto.fillText;
        proto.fillText = function fillText(this: CanvasRenderingContext2D, ...args: Parameters<typeof original>) {
          const font = this.font;
          if (typeof font === 'string' && /px/.test(font)) w.__evFonts!.push(font);
          return original.apply(this, args);
        };
        w.__evFillHooked = true;
      }
      w.__evFonts = [];
      return {
        dpr: window.devicePixelRatio,
        zoomSelect: (document.querySelector('.preview-zoom-controls select') as HTMLSelectElement | null)?.value ?? null,
      };
    });

    const at = async (label: string) => {
      const info = await hook();
      // Force paint: click a cell
      const overlay = frame.locator('.x-spreadsheet-overlayer');
      await overlay.click({ position: { x: 90, y: 50 } });
      await page.waitForTimeout(200);
      const fonts = await frame.evaluate(() => {
        const w = window as unknown as { __evFonts?: string[] };
        return [...new Set(w.__evFonts ?? [])];
      });
      const arial = fonts.filter((f) => /Arial/i.test(f));
      const sizes = arial
        .map((f) => Number(/([\d.]+)px/.exec(f)?.[1] ?? NaN))
        .filter((n) => Number.isFinite(n));
      const rowH = await frame.evaluate(() => {
        // Approximate painted row height from first grid line spacing is hard; use selector area height if present
        const area = document.querySelector('.x-spreadsheet-selector-area') as HTMLElement | null;
        return area ? area.getBoundingClientRect().height : null;
      });
      return { label, zoomSelect: info.zoomSelect, fonts, arial, sizes, maxArial: sizes.length ? Math.max(...sizes) : null, rowH, dpr: info.dpr };
    };

    const at100 = await at('100');
    console.log('AT_100', JSON.stringify(at100, null, 2));
    await frame.locator('.preview-spreadsheet-editor').screenshot({ path: join(shotDir, 'zoom-100.png') });

    await frame.locator('.preview-zoom-controls select').selectOption('200');
    await page.waitForTimeout(600);
    const at200 = await at('200');
    console.log('AT_200', JSON.stringify(at200, null, 2));
    await frame.locator('.preview-spreadsheet-editor').screenshot({ path: join(shotDir, 'zoom-200.png') });

    await copyFile(join(shotDir, 'zoom-100.png'), join(tmpdir(), 'easyview-xlsx-zoom-100.png')).catch(() => undefined);
    await copyFile(join(shotDir, 'zoom-200.png'), join(tmpdir(), 'easyview-xlsx-zoom-200.png')).catch(() => undefined);
    console.log('SHOTS', join(tmpdir(), 'easyview-xlsx-zoom-100.png'), join(tmpdir(), 'easyview-xlsx-zoom-200.png'));

    expect(at100.zoomSelect).toBe('100');
    expect(at200.zoomSelect).toBe('200');
    expect(at100.maxArial).toBeTruthy();
    expect(at200.maxArial).toBeTruthy();
    // Cell font must roughly double with 100% → 200% zoom (allow DPR/rounding slack).
    expect(at200.maxArial! / at100.maxArial!).toBeGreaterThan(1.6);
  } finally {
    await terminateElectron(application);
    await rm(temporary, { recursive: true, force: true });
  }
});
