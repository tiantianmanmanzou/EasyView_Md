import { _electron as electron, expect, test, type ElectronApplication, type Frame, type Page } from '@playwright/test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import JSZip from 'jszip';
import { nestedFieldsDocx } from '../../../tests/fixtures/docx/nestedFields';
import { keepElectronInBackground, terminateElectron } from '../../desktop/e2e/support/electronApp';

async function findDocxFrame(page: Page): Promise<Frame> {
  let found: Frame | undefined;
  await expect.poll(async () => {
    for (const frame of page.frames()) {
      // Webview reloads detach frames mid-poll; treat that as “not ready yet”.
      const pages = await frame.locator('.paged-editor__pages .layout-page').count().catch(() => 0);
      const pm = await frame.locator('.paged-editor__hidden-pm .ProseMirror').count().catch(() => 0);
      if (pages && pm) { found = frame; return true; }
    }
    return false;
  }, { timeout: 90_000 }).toBe(true);
  return found!;
}

test('nested table of contents renders on a new page and survives save in VS Code', async () => {
  test.setTimeout(180_000);
  const temporary = await mkdtemp(join(tmpdir(), 'easyview-vscode-fields-'));
  const workspace = join(temporary, 'workspace');
  await mkdir(workspace); await mkdir(join(temporary, 'data', 'User'), { recursive: true });
  await writeFile(join(temporary, 'data', 'User', 'settings.json'), JSON.stringify({
    'security.workspace.trust.enabled': false, 'workbench.startupEditor': 'none',
    'workbench.editorAssociations': { '*.docx': 'easyviewMd.filePreview' },
  }));
  const file = join(workspace, 'nested.docx');
  await writeFile(file, await nestedFieldsDocx(resolve(__dirname, '../../..')));
  let app: ElectronApplication | undefined;
  try {
    app = await electron.launch({ executablePath: process.env.VSCODE_EXECUTABLE_PATH, args: [
      `--user-data-dir=${join(temporary, 'data')}`, `--extensions-dir=${join(temporary, 'extensions')}`,
      `--extensionDevelopmentPath=${resolve(__dirname, '..')}`, '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes', workspace, file,
    ], timeout: 60_000 });
    await keepElectronInBackground(app);
    const page = await app.firstWindow();
    let frame = await findDocxFrame(page);
    const pages = frame.locator('.paged-editor__pages .layout-page');
    await expect(pages.first()).toContainText('Fixture cover');
    await expect(pages.nth(1)).toContainText('First heading');
    await expect(pages.nth(1)).toContainText('Second heading');
    await expect(pages.nth(1)).toContainText('1');
    await expect(pages.nth(1)).toContainText('2');
    await expect(pages.nth(1).locator('.layout-run-tab')).toHaveCount(2);
    await expect(pages.nth(1).locator('.layout-run-tab').first()).toContainText('.');
    await pages.first().locator('.layout-paragraph', { hasText: 'Fixture cover' }).click();
    await page.keyboard.press('End');
    await page.keyboard.type(' UPDATED');
    // Typing can remount the preview webview; re-bind before Save.
    frame = await findDocxFrame(page);
    const save = frame.locator('button.preview-document-route-save, button[aria-label="保存"], button[aria-label="Save"]').first();
    await expect(save).toBeEnabled({ timeout: 30_000 });
    await save.click();
    const xml = async () => (await JSZip.loadAsync(await readFile(file))).file('word/document.xml')!.async('string');
    await expect.poll(async () => (await xml()).includes('UPDATED'), { timeout: 30_000 }).toBe(true);
    const saved = await xml();
    for (const [pattern, count] of [[/w:fldCharType="begin"/g, 5], [/w:fldCharType="end"/g, 5], [/HYPERLINK/g, 2], [/PAGEREF/g, 2]] as const) {
      expect((saved.match(pattern) ?? []).length).toBe(count);
    }
  } finally { if (app) await terminateElectron(app); await rm(temporary, { recursive: true, force: true }); }
});
