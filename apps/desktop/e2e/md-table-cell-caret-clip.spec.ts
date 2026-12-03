import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const lines = Array.from({ length: 30 }, (_, i) => `<p>第${i + 1}行内容</p>`).join('');
const doc = `# caret clip

<table>
<tr><th data-colwidth="200">名称</th><th data-colwidth="260">说明</th></tr>
<tr data-easyview-row-height="90"><td data-colwidth="200">接口</td><td data-colwidth="260">${lines}</td></tr>
<tr><td data-colwidth="200">下一行</td><td data-colwidth="260">下一行内容</td></tr>
</table>
`;

test('caret overlay is hidden while its line is scrolled out of the cell', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({ 'caret-clip.md': doc });
  try {
    await ws.page.evaluate(async () => { await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('caret-clip.md'); });
    const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
    await expect(prose).toContainText('接口', { timeout: 30_000 });

    const cell = prose.locator('tr[data-easyview-row-height] > td').nth(1);
    await cell.click();
    await cell.locator('p').last().click();
    await ws.page.keyboard.press('End');
    const caret = ws.page.locator('.desktop-editor-session:not([hidden]) .editor-caret');
    const scroller = cell.locator('.easyview-table-cell-content');
    await expect(caret).toHaveCount(1);

    await scroller.evaluate((el) => { el.scrollTop = 0; });
    await expect(caret).toHaveCount(0);

    await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect(caret).toHaveCount(1);
  } finally {
    await ws.dispose();
  }
});
