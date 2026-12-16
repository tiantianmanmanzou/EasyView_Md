import { expect, test } from '@playwright/test';
import { isMarkdownFilePath } from '@easyview/contracts';
import { listSampleFiles } from '../../../tests/fixtures/sampleFiles';
import { launchPreviewWorkspace, SAMPLE_WORKSPACE_FOLDER, type PreviewWorkspace } from './support/previewWorkspace';

/** Smoke test over every file in the repo's `samples/`: each one opens and renders without an error. */
test.describe.serial('samples', () => {
  let ws: PreviewWorkspace;
  test.beforeAll(async () => { ws = await launchPreviewWorkspace(); });
  test.afterAll(async () => { await ws?.dispose(); });

  for (const file of listSampleFiles()) {
    test(file, async () => {
      const { page } = ws;
      // Whatever the previous preview rendered must not count for this one.
      // Do not stamp .ProseMirror: editor sessions are reused across Markdown samples, and the
      // stale flag would make :not([data-e2e-stale]) hang after Excalidraw/keep-alive previews.
      await page.evaluate(() => document.querySelectorAll('#file-preview-root *').forEach((node) => { (node as HTMLElement).dataset.e2eStale = '1'; }));
      await ws.open(`${SAMPLE_WORKSPACE_FOLDER}/${file}`);
      if (isMarkdownFilePath(file)) {
        const prose = page.locator('.desktop-editor-session:not([hidden]) .ProseMirror').filter({ visible: true });
        await expect(prose).toBeVisible({ timeout: 30_000 });
        await expect.poll(async () => (await prose.innerText()).trim(), { timeout: 30_000 }).not.toBe('');
        return;
      }
      if (/\.html?$/i.test(file)) {
        await expect(page.locator('.desktop-browser-chrome')).toBeVisible({ timeout: 30_000 });
        await expect.poll(() => ws.application.evaluate(({ BrowserWindow }) => {
          const win = BrowserWindow.getAllWindows().find((item) => !item.isDestroyed());
          return win?.contentView.children.some((view) => {
            const guest = view as { webContents?: { isDestroyed(): boolean; getURL(): string } };
            const contents = guest.webContents;
            return !!contents && !contents.isDestroyed() && view.getVisible() && /\.html?$/i.test(contents.getURL());
          }) ?? false;
        }), { timeout: 30_000 }).toBe(true);
        return;
      }
      const root = page.locator('#file-preview-root');
      await expect(root).toBeVisible({ timeout: 30_000 });
      if (/\.(mp4|m4v|mp3|m4a|wav|ogg|oga|flac)$/i.test(file)) {
        const media = root.locator('video:not([data-e2e-stale]), audio:not([data-e2e-stale])');
        await expect.poll(() => media.evaluate((element: HTMLMediaElement) => element.duration).catch(() => 0), { timeout: 30_000 }).toBeGreaterThan(0);
        return;
      }
      // Keep-alive Excalidraw reuses the webview; prior samples may have stamped data-e2e-stale
      // on those nodes, so the generic painted-box heuristic never flips to rendered.
      if (/\.excalidraw(\.json)?$/i.test(file)) {
        await expect.poll(() => root.evaluate((element) => {
          if (element.querySelector('.preview-viewer-error, [role="alert"]')) return 'error';
          const canvas = element.querySelector('canvas');
          const box = canvas?.getBoundingClientRect();
          return box && box.width > 40 && box.height > 40 ? 'rendered' : 'pending';
        }), { timeout: 45_000 }).toBe('rendered');
        return;
      }
      await expect.poll(() => root.evaluate((element) => {
        if (element.querySelector('.preview-viewer-error:not([data-e2e-stale]), [role="alert"]:not([data-e2e-stale])')) return 'error';
        if (/不支持|not supported/i.test((element as HTMLElement).innerText)) return 'unsupported';
        // Prefer painted content over a leftover .preview-viewer-message (Excalidraw may keep one).
        const painted = [...element.querySelectorAll('*:not([data-e2e-stale])')].filter((node) => {
          const box = node.getBoundingClientRect();
          return box.width > 40 && box.height > 40;
        });
        if (painted.length >= 5) return 'rendered';
        if (element.querySelector('.preview-viewer-message:not([data-e2e-stale])')) return 'pending';
        return 'pending';
      }), { timeout: 45_000 }).toBe('rendered');
    });
  }
});
