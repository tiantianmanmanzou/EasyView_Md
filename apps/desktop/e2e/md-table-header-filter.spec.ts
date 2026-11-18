import { expect, test } from '@playwright/test';
import { copyFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const tinyHtmlTable = `# filter probe

<table>
<tr data-easyview-row-height="47"><th data-colwidth="130">模块名称</th><th data-colwidth="185">章节</th><th data-colwidth="147">分工</th></tr>
<tr><td data-colwidth="130">数据资产</td><td data-colwidth="185">安全指标</td><td data-colwidth="147">数据安全中台</td></tr>
<tr><td data-colwidth="130">数据资产</td><td data-colwidth="185">安全指标2</td><td data-colwidth="147">运营平台</td></tr>
</table>
`;

test('HTML table header shows filter buttons', async () => {
  const src = path.join(os.homedir(), 'GAFile/浙江中台/浙江数安中台5期/组巡_2026/2026数据安全管控平台技术规范v4.0.md');
  const ws = await launchPreviewWorkspace({ 'tiny-filter.html.md': tinyHtmlTable }, 1600, (workspace) => {
    try {
      copyFileSync(src, path.join(workspace, 'tech-spec.md'));
    } catch {
      writeFileSync(path.join(workspace, 'tech-spec.md'), tinyHtmlTable);
    }
  });
  try {
    await ws.page.evaluate(async () => {
      await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('tiny-filter.html.md');
    });
    const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
    await expect(prose).toContainText('模块名称', { timeout: 30_000 });

    await expect
      .poll(async () => prose.locator('.easyview-table-filter-btn').count(), { timeout: 10_000 })
      .toBeGreaterThan(0);

    await prose.locator('.easyview-table-filter-btn').first().click();
    await expect(ws.page.locator('.easyview-table-filter-popup')).toBeVisible();
    await ws.page.locator('.easyview-table-filter-popup .easyview-table-filter-footer button.primary').click();
    await expect(ws.page.locator('.easyview-table-filter-popup')).toHaveCount(0);
    await expect
      .poll(async () => prose.locator('.easyview-table-filter-btn').count())
      .toBeGreaterThan(0);

    await ws.page.evaluate(async () => {
      await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('tech-spec.md');
    });
    await expect(prose).toContainText('模块名称', { timeout: 60_000 });
    await expect
      .poll(async () => prose.locator('.easyview-table-filter-btn').count(), { timeout: 15_000 })
      .toBeGreaterThan(0);
  } finally {
    await ws.dispose();
  }
});
