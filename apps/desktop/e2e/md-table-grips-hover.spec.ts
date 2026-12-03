import { expect, test } from '@playwright/test';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const doc = `# grips

<table>
<tr><th data-colwidth="140">名称</th><th data-colwidth="260">说明</th></tr>
<tr><td data-colwidth="140">接口</td><td data-colwidth="260">内容</td></tr>
</table>

结尾段落
`;

test('table row/column grips stay hidden until the pointer enters the table', async () => {
  test.setTimeout(120_000);
  const ws = await launchPreviewWorkspace({ 'grips.md': doc });
  try {
    await ws.page.evaluate(async () => { await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('grips.md'); });
    const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
    await expect(prose).toContainText('接口', { timeout: 30_000 });

    const opacities = () => ws.page.evaluate(() => {
      const read = (selector: string) => {
        const el = document.querySelector(`.desktop-editor-session:not([hidden]) ${selector}`) as HTMLElement;
        return Number(getComputedStyle(el).opacity);
      };
      return { column: read('.table-grip-column'), row: read('.table-grip-row'), table: read('.table-grip') };
    });

    // Caret inside the table, pointer parked on a paragraph outside it.
    await prose.locator('td').first().click();
    await prose.getByText('结尾段落').hover();
    await expect.poll(opacities).toEqual({ column: 0, row: 0, table: 0 });

    await prose.locator('td').first().hover();
    await expect.poll(opacities).toEqual({ column: 1, row: 1, table: 1 });

    await prose.getByText('结尾段落').hover();
    await expect.poll(opacities).toEqual({ column: 0, row: 0, table: 0 });
  } finally {
    await ws.dispose();
  }
});
