import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const cell = `<p>【功能要求】</p><ul><li>支持以 Restful 风格 API 提供服务，数据格式为 JSON，需完成 API 认证后方可调用。</li><li>支持记录完整的导入日志信息，包括操作人、时间、数据变更情况等并可查询。</li><li>第三条</li><li>第四条</li></ul>`;
const doc = `# border click

<table>
<tr><th>名称</th><th>说明</th></tr>
<tr data-easyview-row-height="90"><td>接口</td><td>${cell}</td></tr>
<tr data-easyview-row-height="90"><td>日志</td><td>${cell}</td></tr>
</table>
`;

test('clicking a column border does not show horizontal scrollbars in that column', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({ 'border.md': doc });
  try {
    await ws.page.evaluate(async () => { await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('border.md'); });
    const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
    await expect(prose).toContainText('接口', { timeout: 30_000 });

    const descCell = prose.locator('tr[data-easyview-row-height] > td').nth(1);
    await expect(descCell).toBeVisible();
    const overflow = () => descCell.locator('.easyview-table-cell-content').evaluate((el) => ({
      scroll: el.scrollWidth, client: el.clientWidth, overflowX: getComputedStyle(el).overflowX,
      resized: el.parentElement!.hasAttribute('data-easyview-column-resized'),
    }));

    const box = (await descCell.boundingBox())!;
    await ws.page.mouse.move(box.x + box.width - 1, box.y + box.height / 2);
    await ws.page.mouse.down();
    await ws.page.mouse.up();
    const after = await overflow();
    expect(after.resized).toBe(true);
    expect(after.scroll).toBeLessThanOrEqual(after.client);
  } finally {
    await ws.dispose();
  }
});
