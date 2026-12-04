import { expect, type Page } from '@playwright/test';

/** Expand a folder row (deferred single-click toggle) and wait until children render. */
export async function expandWorkspaceFolder(page: Page, relativePath: string): Promise<void> {
  const row = page.locator(`.workspace-entry[data-relative-path="${relativePath}"]`);
  await expect(row).toHaveCount(1);
  if ((await row.getAttribute('aria-expanded')) !== 'true') {
    // Click the name/chevron — a full-row click hovers first, reveals create/focus
    // actions on the right, and the row handler ignores clicks inside those actions.
    await row.locator('.workspace-entry-name').click({ position: { x: 12, y: 8 } });
    await expect(row).toHaveAttribute('aria-expanded', 'true', { timeout: 10_000 });
  }
}

export function visibleAiChatPanels(page: Page) {
  return page.locator('.ai-chat-panel:not(.hidden):not(.suspended)');
}