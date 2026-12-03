import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const longText = Array.from({ length: 40 }, (_, i) => `<p>第${i + 1}段较长的说明文字用于撑高单元格内容</p>`).join('');
const table = `# cell popup

<table>
<tr><th data-colwidth="140">名称</th><th data-colwidth="260">说明</th></tr>
<tr><td data-colwidth="140">接口</td><td data-colwidth="260">${longText}</td></tr>
</table>
`;

test('cell popup has a close icon and a thin vertical scrollbar', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({ 'cell-popup.md': table });
  try {
    await ws.page.evaluate(async () => { await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('cell-popup.md'); });
    const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
    await expect(prose).toContainText('接口', { timeout: 30_000 });

    const popup = ws.page.locator('.easyview-table-cell-popup');
    await prose.locator('td').nth(1).dblclick();
    await expect(popup).toBeVisible();

    const close = popup.locator('.easyview-table-cell-popup-close');
    await expect(close).toBeVisible();
    await expect(close).toHaveAttribute('aria-label', '关闭');

    // Close icon sits in the top-right corner of the popup.
    const corner = await popup.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const button = el.querySelector('.easyview-table-cell-popup-close')!.getBoundingClientRect();
      return { top: button.top - box.top, right: box.right - button.right };
    });
    expect(corner.top).toBeLessThanOrEqual(8);
    expect(corner.right).toBeLessThanOrEqual(10);

    const widths = await ws.page.evaluate(() => {
      const el = document.querySelector('.easyview-table-cell-popup') as HTMLElement;
      const style = getComputedStyle(el);
      return {
        scrollbar: el.offsetWidth - el.clientWidth - parseFloat(style.borderLeftWidth) - parseFloat(style.borderRightWidth),
        scrollable: el.scrollHeight > el.clientHeight,
      };
    });
    expect(widths.scrollable).toBe(true);
    // 20% of the 15px standard scrollbar.
    expect(widths.scrollbar).toBe(3);

    // The close icon stays pinned to the popup's top-right while the content scrolls.
    const offsetFromPopupTop = () => popup.evaluate((el) => {
      const button = el.querySelector('.easyview-table-cell-popup-close') as HTMLElement;
      return button.getBoundingClientRect().top - el.getBoundingClientRect().top;
    });
    const before = await offsetFromPopupTop();
    await popup.evaluate((el) => { el.scrollTop = 400; });
    expect(await popup.evaluate((el) => el.scrollTop)).toBe(400);
    expect(Math.abs((await offsetFromPopupTop()) - before)).toBeLessThan(1);

    await close.click();
    await expect(popup).toHaveCount(0);
  } finally {
    await ws.dispose();
  }
});
