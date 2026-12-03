/**
 * Cursor-host zoom probe: same assertions as xlsx-zoom-fonts.spec.ts but dumps
 * frame diagnostics when EasyView preview fails to mount (common on Cursor).
 */
import { _electron as electron, expect, test, type Frame, type Page } from '@playwright/test';
import { mkdtemp, mkdir, rm, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ExcelJS from 'exceljs';
import { keepElectronInBackground, terminateElectron } from '../../desktop/e2e/support/electronApp';

async function findFrame(page: Page, selector: string, timeoutMs = 120_000): Promise<Frame> {
  let found: Frame | undefined;
  await expect.poll(async () => {
    const frames = page.frames();
    for (const frame of frames) {
      if (await frame.locator(selector).count().catch(() => 0)) {
        found = frame;
        return true;
      }
    }
    return false;
  }, { timeout: timeoutMs }).toBe(true);
  return found!;
}

test('Cursor webview: xlsx cell canvas fonts scale with spreadsheet zoom', async () => {
  test.setTimeout(180_000);
  const executablePath = process.env.CURSOR_EXECUTABLE_PATH
    ?? process.env.VSCODE_EXECUTABLE_PATH
    ?? '/Applications/Cursor.app/Contents/MacOS/Cursor';

  const temporary = await mkdtemp(join(tmpdir(), 'easyview-cursor-xlsx-zoom-'));
  const workspace = join(temporary, 'workspace');
  const shotDir = join(temporary, 'shots');
  const extensionsDir = join(temporary, 'extensions');
  await mkdir(workspace);
  await mkdir(shotDir);
  await mkdir(extensionsDir);
  await mkdir(join(temporary, 'data', 'User'), { recursive: true });
  await writeFile(
    join(temporary, 'data', 'User', 'settings.json'),
    JSON.stringify({
      'security.workspace.trust.enabled': false,
      'workbench.startupEditor': 'none',
      'window.dialogStyle': 'custom',
      'workbench.editorAssociations': { '*.xlsx': 'easyviewMd.filePreview' },
      'extensions.autoUpdate': false,
      'extensions.autoCheckUpdates': false,
    }),
  );

  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Data');
  sheet.getCell('A1').value = 'ZoomProbeCell';
  sheet.getCell('A1').font = { name: 'Arial', size: 10 };
  sheet.getCell('A1').alignment = { wrapText: true, vertical: 'bottom' };
  sheet.getRow(1).height = 48;
  sheet.getColumn(1).width = 28;
  sheet.getColumn(5).width = 36;
  for (let r = 2; r <= 12; r += 1) {
    sheet.getCell(r, 1).value = `row-${r}-ABCDEFG`;
    sheet.getCell(r, 1).font = { name: 'Arial', size: 10 };
    sheet.getCell(r, 5).value = `area line-${r} ${'wrap-content-'.repeat(6)}`;
    sheet.getCell(r, 5).font = { name: 'Arial', size: 10 };
    sheet.getCell(r, 5).alignment = { wrapText: true, vertical: 'bottom' };
  }
  const xlsxPath = join(workspace, 'book.xlsx');
  await book.xlsx.writeFile(xlsxPath);

  const application = await electron.launch({
    executablePath,
    args: [
      `--user-data-dir=${join(temporary, 'data')}`,
      `--extensions-dir=${extensionsDir}`,
      `--extensionDevelopmentPath=${resolve(__dirname, '..')}`,
      '--disable-workspace-trust',
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-updates',
      workspace,
      xlsxPath,
    ],
    timeout: 90_000,
  });
  await keepElectronInBackground(application);
  const page = await application.firstWindow();
  await application.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.setBounds({ x: 0, y: 0, width: 1400, height: 900 });
  });

  try {
    // Force EasyView custom editor if associations are ignored.
    await page.waitForTimeout(2500);
    await page.keyboard.press('Meta+Shift+P').catch(() => undefined);
    await page.waitForTimeout(400);
    // Best-effort: if palette opens, type open with — ignore failures and fall through to poll.
    try {
      await page.keyboard.type('EasyView: Open', { delay: 20 });
      await page.keyboard.press('Escape');
    } catch {
      /* palette may not exist yet */
    }

    let frame: Frame;
    try {
      frame = await findFrame(page, '.preview-zoom-controls', 100_000);
    } catch (error) {
      const dump = await page.evaluate(() => ({
        title: document.title,
        urls: [...(window as unknown as { frames?: unknown }).frames ? [] : []],
        body: document.body?.innerText?.slice(0, 500) ?? '',
      }));
      const frameDump = page.frames().map((f) => ({
        url: f.url(),
        name: f.name(),
      }));
      console.log('CURSOR_FRAME_DUMP', JSON.stringify({ dump, frameDump }, null, 2));
      throw error;
    }

    await expect(frame.locator('.x-spreadsheet-overlayer')).toBeVisible();
    await page.waitForTimeout(1000);

    const sample = async (label: string) => {
      await frame.evaluate(() => {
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
      });
      await frame.locator('.x-spreadsheet-overlayer').click({ position: { x: 90, y: 50 } });
      await page.waitForTimeout(250);
      const info = await frame.evaluate(() => {
        const w = window as unknown as { __evFonts?: string[] };
        const fonts = [...new Set(w.__evFonts ?? [])];
        const arial = fonts.filter((f) => /Arial/i.test(f));
        const sizes = arial
          .map((f) => Number(/([\d.]+)px/.exec(f)?.[1] ?? NaN))
          .filter((n) => Number.isFinite(n));
        const draw = (document.querySelector('canvas') as (HTMLCanvasElement & {
          __easyviewTextZoom?: boolean;
          __easyviewCtxFontZoom?: boolean;
        }) | null);
        // draw flags live on the Draw instance, not the canvas — expose via dataset.
        return {
          label,
          zoomSelect: (document.querySelector('.preview-zoom-controls select') as HTMLSelectElement | null)?.value ?? null,
          fonts,
          arial,
          sizes,
          maxArial: sizes.length ? Math.max(...sizes) : null,
          dpr: window.devicePixelRatio,
          canvasZoom: document.querySelector('canvas')?.dataset.easyviewZoom ?? null,
        };
      });
      return info;
    };

    const at100 = await sample('100');
    console.log('CURSOR_AT_100', JSON.stringify(at100, null, 2));
    await frame.locator('.preview-spreadsheet-editor').screenshot({ path: join(shotDir, 'zoom-100.png') });

    await frame.locator('.preview-zoom-controls select').selectOption('200');
    await page.waitForTimeout(800);
    const at200 = await sample('200');
    console.log('CURSOR_AT_200', JSON.stringify(at200, null, 2));
    await frame.locator('.preview-spreadsheet-editor').screenshot({ path: join(shotDir, 'zoom-200.png') });

    await copyFile(join(shotDir, 'zoom-100.png'), join(tmpdir(), 'easyview-cursor-xlsx-zoom-100.png')).catch(() => undefined);
    await copyFile(join(shotDir, 'zoom-200.png'), join(tmpdir(), 'easyview-cursor-xlsx-zoom-200.png')).catch(() => undefined);
    console.log('CURSOR_SHOTS', join(tmpdir(), 'easyview-cursor-xlsx-zoom-100.png'), join(tmpdir(), 'easyview-cursor-xlsx-zoom-200.png'));

    expect(at100.zoomSelect).toBe('100');
    expect(at200.zoomSelect).toBe('200');
    expect(at100.maxArial).toBeTruthy();
    expect(at200.maxArial).toBeTruthy();
    expect(at200.maxArial! / at100.maxArial!).toBeGreaterThan(1.6);
    expect(at100.canvasZoom).toBe('1');
    expect(at200.canvasZoom).toBe('1');
  } finally {
    await terminateElectron(application);
    await rm(temporary, { recursive: true, force: true });
  }
});
