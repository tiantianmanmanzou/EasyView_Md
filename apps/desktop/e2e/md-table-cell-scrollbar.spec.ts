import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const lines = Array.from({ length: 30 }, (_, i) => `<p>第${i + 1}行内容</p>`).join('');
const doc = `# cell scrollbar

<table>
<tr><th data-colwidth="200">名称</th><th data-colwidth="260">说明</th></tr>
<tr data-easyview-row-height="90"><td data-colwidth="200">接口</td><td data-colwidth="260">${lines}</td></tr>
<tr><td data-colwidth="200">下一行</td><td data-colwidth="260">下一行内容</td></tr>
</table>
`;

test('scrollable table cell shows a very thin vertical scrollbar only on hover', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({ 'cell-scrollbar.md': doc });
  try {
    await ws.page.evaluate(async () => { await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('cell-scrollbar.md'); });
    const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
    await expect(prose).toContainText('接口', { timeout: 30_000 });

    const cell = prose.locator('tr[data-easyview-row-height] > td').nth(1);
    const scroller = cell.locator('.easyview-table-cell-content');
    await expect(scroller).toBeVisible();

    const measure = () => scroller.evaluate((el) => ({
      scrollable: el.scrollHeight > el.clientHeight,
      width: el.offsetWidth - el.clientWidth,
      thumb: getComputedStyle(el, '::-webkit-scrollbar-thumb').backgroundColor,
    }));

    await prose.getByText('下一行内容').hover();
    const resting = await measure();
    expect(resting.scrollable).toBe(true);
    expect(resting.width).toBe(4);
    expect(resting.thumb).toBe('rgba(0, 0, 0, 0)');

    const flushRight = await scroller.evaluate((el) => el.getBoundingClientRect().right - el.parentElement!.getBoundingClientRect().right);
    expect(Math.abs(flushRight)).toBeLessThanOrEqual(1);

    await cell.hover();
    const hovering = await measure();
    expect(hovering.width).toBe(4);
    expect(hovering.thumb).not.toBe('rgba(0, 0, 0, 0)');
  } finally {
    await ws.dispose();
  }
});
