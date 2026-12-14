import type { Page } from '@playwright/test';

/** Expand the collapsed preview toolbar strip when present. */
export async function ensurePreviewToolbarExpanded(page: Page): Promise<void> {
  const expand = page.getByRole('button', { name: '展开预览工具栏' });
  if (await expand.isVisible()) await expand.click();
}

/**
 * Click an EasyView spreadsheet chrome control. At narrow widths the chrome
 * lives in our RTL ··· menu (`.preview-spreadsheet-toolbar-more`), not the strip.
 */
export async function clickSpreadsheetChromeButton(
  page: Page,
  name: string,
): Promise<void> {
  await ensurePreviewToolbarExpanded(page);
  const visible = page.getByRole('button', { name, exact: true });
  if (await visible.first().isVisible()) {
    await visible.first().click();
    return;
  }
  await page.locator('.preview-spreadsheet-toolbar-more-btn').click();
  await page.locator('.preview-spreadsheet-toolbar-more-menu')
    .getByRole('button', { name, exact: true })
    .click();
}
