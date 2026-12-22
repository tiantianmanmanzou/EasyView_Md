import { expect, type Page } from '@playwright/test';

/** Expand a folder row via its chevron and wait until children render. */
export async function expandWorkspaceFolder(page: Page, relativePath: string): Promise<void> {
  const row = page.locator(`.workspace-entry[data-relative-path="${relativePath}"]`);
  await expect(row).toHaveCount(1);
  if ((await row.getAttribute('aria-expanded')) !== 'true') {
    await row.locator('.workspace-chevron').click();
    await expect(row).toHaveAttribute('aria-expanded', 'true', { timeout: 10_000 });
  }
}

export function visibleAiChatPanels(page: Page) {
  return page.locator('.ai-chat-panel:not(.hidden):not(.suspended)');
}