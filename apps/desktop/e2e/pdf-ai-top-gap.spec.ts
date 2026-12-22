import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';
import { visibleAiChatPanels } from './support/workspaceTree';

async function measureToolbarCanvasGap(page: import('@playwright/test').Page): Promise<{
  gapTabToolbar: number;
  gapToolbarCanvas: number;
  scrollTop: number;
  aiOpen: boolean;
}> {
  return page.evaluate(() => {
    const wrap = document.querySelector('.pdf-wrapper') as HTMLElement | null;
    if (wrap) wrap.scrollTop = 0;
    const tab = document.querySelector('.desktop-tab-bar:not([hidden])');
    const toolbar = document.querySelector('#file-preview-root .file-viewer-web-toolbar');
    const canvas = document.querySelector('.pdfViewer .page canvas');
    const ai = document.querySelector('.ai-chat-panel:not(.hidden):not(.suspended)');
    if (!toolbar || !canvas || !tab) {
      return { gapTabToolbar: 999, gapToolbarCanvas: 999, scrollTop: wrap?.scrollTop ?? -1, aiOpen: Boolean(ai) };
    }
    return {
      gapTabToolbar: Math.round(toolbar.getBoundingClientRect().top - tab.getBoundingClientRect().bottom),
      gapToolbarCanvas: Math.round(canvas.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom),
      scrollTop: wrap?.scrollTop ?? -1,
      aiOpen: Boolean(ai),
    };
  });
}

test('PDF: toolbar sits flush on canvas when AI chat is open', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({}, 1100);
  const { page } = ws;
  try {
    await ws.open('sample.pdf');
    await expect(page.locator('#file-preview-root .file-viewer-web-toolbar')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#file-preview-root .pdfViewer .page canvas')).toBeVisible({ timeout: 60_000 });

    const twoPage = page.locator('#file-preview-root .preview-two-page-toggle');
    if (await twoPage.count()) {
      const pressed = await twoPage.getAttribute('aria-pressed');
      if (pressed !== 'true') await twoPage.click();
      await page.waitForTimeout(500);
    }

    await page.locator('#ai-chat-toggle').click();
    await expect(visibleAiChatPanels(page)).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(600);

    const open = await measureToolbarCanvasGap(page);
    expect(open.aiOpen).toBe(true);
    expect(open.gapTabToolbar).toBeLessThanOrEqual(2);
    // Library default was ~18px padding + 9px page border; must stay flush after override.
    expect(open.gapToolbarCanvas).toBeLessThanOrEqual(2);

    await page.locator('#ai-chat-toggle').click();
    await expect(visibleAiChatPanels(page)).toHaveCount(0);
    await page.waitForTimeout(400);
    const closed = await measureToolbarCanvasGap(page);
    expect(closed.aiOpen).toBe(false);
    expect(closed.gapToolbarCanvas).toBeLessThanOrEqual(2);
  } finally {
    await ws.dispose();
  }
});
