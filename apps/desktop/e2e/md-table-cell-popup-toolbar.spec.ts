import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const doc = `# popup toolbar

正文段落文字

<table>
<tr><th>名称</th><th>说明</th></tr>
<tr><td>接口</td><td><p>第一行文字内容</p><p>第二行文字内容</p></td></tr>
</table>
`;

test('main floating toolbar stays hidden while the cell popup is open', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({ 'popup-toolbar.md': doc });
  try {
    await ws.page.evaluate(async () => { await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('popup-toolbar.md'); });
    const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
    await expect(prose).toContainText('接口', { timeout: 30_000 });
    const visibleToolbars = ws.page.locator('.floating-toolbar.visible');

    await prose.locator('td').nth(1).dblclick();
    const popup = ws.page.locator('.easyview-table-cell-popup');
    await expect(popup).toBeVisible();
    await expect(visibleToolbars).toHaveCount(0);

    // Selecting text inside the popup must not bring the main toolbar back.
    await popup.getByText('第一行文字内容').dblclick();
    await expect(visibleToolbars).toHaveCount(0);

    // After the popup closes, the toolbar works again for a normal selection.
    await popup.locator('.easyview-table-cell-popup-close').click();
    await expect(popup).toHaveCount(0);
    const paragraph = prose.getByText('正文段落文字');
    await paragraph.click();
    await expect.poll(async () => prose.evaluate((el) => {
      const selection = el.ownerDocument.getSelection();
      return Boolean(selection && !selection.isCollapsed && el.contains(selection.anchorNode));
    })).toBe(false);
    await ws.page.keyboard.press('Home');
    await ws.page.keyboard.press('Shift+End');
    await expect.poll(async () => prose.evaluate((el) => {
      const selection = el.ownerDocument.getSelection();
      return Boolean(selection && !selection.isCollapsed && el.contains(selection.anchorNode));
    })).toBe(true);
    await expect(visibleToolbars).toHaveCount(1, { timeout: 20_000 });
  } finally {
    await ws.dispose();
  }
});
