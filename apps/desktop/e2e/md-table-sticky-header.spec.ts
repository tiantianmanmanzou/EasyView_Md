import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const rows = Array.from({ length: 80 }, (_, i) => `<tr data-easyview-row-height="60"><td data-colwidth="130">第${i + 1}行</td><td data-colwidth="200">内容 ${i + 1}</td></tr>`).join('\n');
const stickyTable = `# sticky probe

<table>
<tr data-easyview-sticky="true" data-easyview-row-height="56"><th data-colwidth="130">一级模块</th><th data-colwidth="200">二级模块</th></tr>
${rows}
</table>
`;

test('sticky table header clone keeps its text fully visible, also with several tabs open', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({ 'sticky.md': stickyTable });
  try {
    // notes.md stays open in the background, so the page holds two editor sessions.
    await ws.page.evaluate(async () => { await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('sticky.md'); });
    const session = ws.page.locator('.desktop-editor-session:not([hidden])');
    await expect(session.locator('.ProseMirror')).toContainText('一级模块', { timeout: 30_000 });
    await ws.page.waitForTimeout(1_000);

    await ws.page.mouse.move(700, 400);
    for (let i = 0; i < 4; i++) {
      await ws.page.mouse.wheel(0, 400);
      await ws.page.waitForTimeout(250);
    }

    const overlay = ws.page.locator('.easyview-sticky-table-header');
    await expect(overlay).toBeVisible();
    const sizes = await ws.page.evaluate(() => {
      const root = document.querySelector('.easyview-sticky-table-header') as HTMLElement;
      const cell = root.querySelector('th, td') as HTMLElement;
      const text = cell.querySelector('p') as HTMLElement;
      const rootRect = root.getBoundingClientRect();
      const textRect = text.getBoundingClientRect();
      return { overlayHeight: rootRect.height, cellHeight: cell.getBoundingClientRect().height, textTop: textRect.top - rootRect.top, textBottom: textRect.bottom - rootRect.top };
    });
    expect(sizes.cellHeight).toBeLessThanOrEqual(sizes.overlayHeight + 1);
    expect(sizes.textTop).toBeGreaterThanOrEqual(0);
    expect(sizes.textBottom).toBeLessThanOrEqual(sizes.overlayHeight);

    // Switching to another file must hide the sticky header of the background tab.
    await ws.page.evaluate(async () => { await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('notes.md'); });
    await expect(overlay).toBeHidden();

    // Switching back restores the sticky header.
    await ws.page.evaluate(async () => { await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('sticky.md'); });
    await expect(overlay).toBeVisible();
  } finally {
    await ws.dispose();
  }
});
