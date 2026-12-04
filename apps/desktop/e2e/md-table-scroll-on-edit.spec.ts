import { expect, test } from '@playwright/test';
import { copyFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { launchPreviewWorkspace } from './support/previewWorkspace';

/** Tall HTML table so a jump-to-bottom is unambiguous in scrollTop. */
function tallTableMarkdown(rows = 80): string {
  const body = Array.from({ length: rows }, (_, i) =>
    `<tr><td data-colwidth="160">R${i + 1}-A</td><td data-colwidth="220">R${i + 1}-B content</td><td data-colwidth="140">R${i + 1}-C</td></tr>`,
  ).join('\n');
  return `# scroll probe

<table>
<tr data-easyview-row-height="40"><th data-colwidth="160">ColA</th><th data-colwidth="220">ColB</th><th data-colwidth="140">ColC</th></tr>
${body}
</table>
`;
}

async function disableExternalFollow(page: import('@playwright/test').Page): Promise<void> {
  const follow = page.locator('.desktop-editor-session:not([hidden]) [data-action="toggleExternalFollow"]');
  if (!(await follow.count())) return;
  if ((await follow.first().getAttribute('aria-pressed')) === 'true') await follow.first().click();
  await expect(follow.first()).toHaveAttribute('aria-pressed', 'false');
}

async function readScroll(page: import('@playwright/test').Page) {
  return page.locator('.desktop-editor-session:not([hidden]) #editor-scroll-area').evaluate((el) => {
    const node = el as HTMLElement;
    const max = node.scrollHeight - node.clientHeight;
    return {
      top: node.scrollTop,
      max,
      nearBottom: max > 0 && node.scrollTop > max * 0.7,
    };
  });
}

async function pinScroll(page: import('@playwright/test').Page, top = 40): Promise<void> {
  const scroll = page.locator('.desktop-editor-session:not([hidden]) #editor-scroll-area');
  await scroll.evaluate((el, value) => {
    (el as HTMLElement).scrollTop = value;
  }, top);
  await expect.poll(async () => readScroll(page).then((s) => s.top)).toBeLessThan(top + 80);
}

async function installScrollProbe(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => {
    const area = document.querySelector('.desktop-editor-session:not([hidden]) #editor-scroll-area') as HTMLElement | null;
    if (!area) return;
    const state = (window as any).__easyviewScrollProbe ?? { events: [] as Array<Record<string, unknown>> };
    (window as any).__easyviewScrollProbe = state;
    state.events = [];
    area.removeEventListener('scroll', (area as any).__easyviewScrollProbeHandler);
    const handler = () => {
      const max = area.scrollHeight - area.clientHeight;
      state.events.push({
        t: Date.now(),
        top: area.scrollTop,
        max,
        nearBottom: max > 0 && area.scrollTop > max * 0.7,
        stack: new Error().stack?.split('\n').slice(0, 12).join('\n'),
      });
    };
    (area as any).__easyviewScrollProbeHandler = handler;
    area.addEventListener('scroll', handler);
  });
}

test.describe('Markdown table scroll stability', () => {
  test('typing while scrolled mid-document does not jump to the last row', async () => {
    const ws = await launchPreviewWorkspace({ 'tall-table.md': tallTableMarkdown(80) }, 1200);
    try {
      await ws.page.evaluate(async () => {
        await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('tall-table.md');
      });
      await disableExternalFollow(ws.page);
      const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
      await expect(prose).toContainText('R40-A', { timeout: 30_000 });

      const scroll = ws.page.locator('.desktop-editor-session:not([hidden]) #editor-scroll-area');
      // Jump to a mid row, then edit that visible cell.
      await prose.locator('table tr', { hasText: 'R40-A' }).locator('td').first().scrollIntoViewIfNeeded();
      await ws.page.waitForTimeout(100);
      const before = await readScroll(ws.page);
      expect(before.top).toBeGreaterThan(500);
      expect(before.nearBottom).toBe(false);
      await installScrollProbe(ws.page);

      await prose.locator('table tr', { hasText: 'R40-A' }).locator('td').first().click();
      await ws.page.keyboard.type('MID');
      await expect(prose).toContainText('MID');
      await ws.page.waitForTimeout(500);

      const after = await readScroll(ws.page);
      const probe = await ws.page.evaluate(() => (window as any).__easyviewScrollProbe?.events ?? []);
      console.log('mid-edit', JSON.stringify({ before, after, probeCount: probe.length, probe }));
      expect(after.nearBottom, JSON.stringify({ before, after, probe })).toBe(false);
      expect(Math.abs(after.top - before.top), JSON.stringify({ before, after, probe })).toBeLessThan(300);
    } finally {
      await ws.dispose();
    }
  });

  test('external table rewrite with follow OFF does not jump to bottom', async () => {
    const ws = await launchPreviewWorkspace({ 'tall-table.md': tallTableMarkdown(80) }, 1200);
    try {
      await ws.page.evaluate(async () => {
        await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('tall-table.md');
      });
      await disableExternalFollow(ws.page);
      const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
      await expect(prose).toContainText('R1-A', { timeout: 30_000 });
      await pinScroll(ws.page, 600);
      await installScrollProbe(ws.page);
      const before = await readScroll(ws.page);

      // Rewrite file on disk and notify desktop like an external editor would.
      const filePath = path.join(ws.workspace, 'tall-table.md');
      writeFileSync(filePath, tallTableMarkdown(80).replace('R1-A', 'R1-A-EXTERNAL'));
      await ws.page.evaluate(async () => {
        // Prefer host reload API if present; otherwise reopen the tab.
        const api = (window as any).easyViewDesktop;
        if (api?.workspace?.reloadActiveFile) await api.workspace.reloadActiveFile();
        else await api.tabs.openWorkspaceEntry('tall-table.md');
      });
      await expect(prose).toContainText('R1-A-EXTERNAL', { timeout: 30_000 });
      await ws.page.waitForTimeout(500);

      const after = await readScroll(ws.page);
      const probe = await ws.page.evaluate(() => (window as any).__easyviewScrollProbe?.events ?? []);
      console.log('external', JSON.stringify({ before, after, probeCount: probe.length, probe: probe.slice(-10) }));
      expect(after.nearBottom, JSON.stringify({ before, after, probe })).toBe(false);
    } finally {
      await ws.dispose();
    }
  });

  test('typing near the top of a tall HTML table does not jump to bottom', async () => {
    const ws = await launchPreviewWorkspace({ 'tall-table.md': tallTableMarkdown(80) }, 1200);
    try {
      await ws.page.evaluate(async () => {
        await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('tall-table.md');
      });
      await disableExternalFollow(ws.page);
      const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
      await expect(prose).toContainText('R1-A', { timeout: 30_000 });
      await expect.poll(async () => prose.locator('.easyview-table-filter-btn').count(), { timeout: 10_000 }).toBeGreaterThan(0);

      await pinScroll(ws.page, 40);
      await installScrollProbe(ws.page);
      const before = await readScroll(ws.page);
      expect(before.max).toBeGreaterThan(800);

      await prose.locator('table tr').nth(1).locator('td').first().click();
      await ws.page.keyboard.type('EDIT');
      await expect(prose).toContainText('EDIT');
      await ws.page.waitForTimeout(500);

      const after = await readScroll(ws.page);
      const probe = await ws.page.evaluate(() => (window as any).__easyviewScrollProbe?.events ?? []);
      console.log('typing', JSON.stringify({ before, after, probeCount: probe.length, probe: probe.slice(-5) }));
      expect(after.nearBottom, JSON.stringify({ before, after, probe })).toBe(false);
      expect(Math.abs(after.top - before.top)).toBeLessThan(150);
    } finally {
      await ws.dispose();
    }
  });

  test('applying a column filter does not jump to bottom', async () => {
    const ws = await launchPreviewWorkspace({ 'tall-table.md': tallTableMarkdown(80) }, 1200);
    try {
      await ws.page.evaluate(async () => {
        await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('tall-table.md');
      });
      await disableExternalFollow(ws.page);
      const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
      await expect(prose).toContainText('R1-A', { timeout: 30_000 });
      await expect.poll(async () => prose.locator('.easyview-table-filter-btn').count(), { timeout: 10_000 }).toBeGreaterThan(0);

      await pinScroll(ws.page, 40);
      await installScrollProbe(ws.page);
      const before = await readScroll(ws.page);

      await prose.locator('.easyview-table-filter-btn').first().click();
      const popup = ws.page.locator('.easyview-table-filter-popup');
      await expect(popup).toBeVisible();
      const optionLabels = await popup.locator('.easyview-table-filter-option').allTextContents();
      console.log('filter-options', optionLabels.slice(0, 8));
      // Keep only R1-A so most rows hide and document height collapses.
      await popup.locator('.easyview-table-filter-actions button').nth(1).click(); // 清空
      await popup.locator('.easyview-table-filter-option', { hasText: /^R1-A$/ }).click();
      await popup.locator('.easyview-table-filter-footer button.primary').click();
      await expect(popup).toHaveCount(0);
      await ws.page.waitForTimeout(500);

      const dump = await ws.page.evaluate(() => {
        const root = document.querySelector('.desktop-editor-session:not([hidden]) .ProseMirror');
        const rows = [...(root?.querySelectorAll('table tr') ?? [])];
        return {
          rowCount: rows.length,
          displayNone: rows.filter((row) => getComputedStyle(row).display === 'none').length,
          visibleTextSample: rows
            .filter((row) => getComputedStyle(row).display !== 'none')
            .slice(0, 5)
            .map((row) => row.textContent?.slice(0, 40)),
        };
      });
      const after = await readScroll(ws.page);
      const probe = await ws.page.evaluate(() => (window as any).__easyviewScrollProbe?.events ?? []);
      console.log('filter', JSON.stringify({ before, after, dump, probe }));
      expect(dump.displayNone, JSON.stringify(dump)).toBeGreaterThan(0);
      // Lasting filter keeps the doc short; a remount wipe would restore max>~800.
      expect(after.max, JSON.stringify({ before, after, dump, probe })).toBeLessThan(400);
      expect(after.top, JSON.stringify({ before, after, dump, probe })).toBeLessThan(120);
    } finally {
      await ws.dispose();
    }
  });

  test('editing the real tech-spec HTML table near the top does not jump to bottom', async () => {
    const src = path.join(os.homedir(), 'GAFile/浙江中台/浙江数安中台5期/组巡_2026/2026数据安全管控平台技术规范v4.0.md');
    const ws = await launchPreviewWorkspace({}, 1400, (workspace) => {
      try {
        copyFileSync(src, path.join(workspace, 'tech-spec.md'));
      } catch {
        writeFileSync(path.join(workspace, 'tech-spec.md'), tallTableMarkdown(100));
      }
    });
    try {
      await ws.page.evaluate(async () => {
        await (window as any).easyViewDesktop.tabs.openWorkspaceEntry('tech-spec.md');
      });
      await disableExternalFollow(ws.page);
      const prose = ws.page.locator('.desktop-editor-session:not([hidden]) .ProseMirror');
      await expect(prose).toContainText(/模块名称|R1-A/, { timeout: 60_000 });
      await expect.poll(async () => prose.locator('.easyview-table-filter-btn').count(), { timeout: 15_000 }).toBeGreaterThan(0);

      await pinScroll(ws.page, 80);
      await installScrollProbe(ws.page);
      const before = await readScroll(ws.page);
      expect(before.max).toBeGreaterThan(800);

      // Click a visible data cell in the first viewport, not a merged giant cell if possible.
      const cell = prose.locator('table td').nth(2);
      await cell.click();
      await ws.page.keyboard.type('EDIT');
      await expect(prose).toContainText('EDIT');
      await ws.page.waitForTimeout(600);

      const after = await readScroll(ws.page);
      const probe = await ws.page.evaluate(() => (window as any).__easyviewScrollProbe?.events ?? []);
      console.log('tech-spec', JSON.stringify({ before, after, probeCount: probe.length, probe: probe.slice(-8) }));
      expect(after.nearBottom, JSON.stringify({ before, after, probe })).toBe(false);
      expect(Math.abs(after.top - before.top)).toBeLessThan(250);
    } finally {
      await ws.dispose();
    }
  });
});
