import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resumeRestoredSession, terminateElectron } from './support/electronApp';

test('shows directory child counts in the tree and on hover', async () => {
  const temporaryDirectory = await realpath(await mkdtemp(join(tmpdir(), 'easyview-count-e2e-')));
  const workspace = join(temporaryDirectory, 'workspace');
  const userData = join(temporaryDirectory, 'user-data');
  const notes = join(workspace, 'notes.md');
  await mkdir(join(workspace, 'docs', 'nested'), { recursive: true });
  await mkdir(userData, { recursive: true });
  await writeFile(notes, 'notes');
  await writeFile(join(workspace, 'docs', 'guide.md'), 'guide');
  await writeFile(join(workspace, 'docs', '.hidden'), 'hidden');
  await writeFile(join(workspace, 'docs', 'nested', 'deep.md'), 'deep');
  await writeFile(join(userData, 'desktop-state.json'), JSON.stringify({ workspace: {
    rootPath: workspace, openTabs: [{ id: 'notes-tab', kind: 'editor', filePath: notes }], activeTabId: 'notes-tab',
    expandedRelativePaths: [], explorerVisible: true, outlineVisible: false, explorerWidth: 400, outlineWidth: 280,
  } }));
  let application: ElectronApplication | undefined;
  try {
    application = await electron.launch({ args: [process.cwd(), `--user-data-dir=${userData}`] });
    const page = await application.firstWindow();
    await resumeRestoredSession(page);
    await page.getByTitle('设置', { exact: true }).click();
    await page.getByText('数量', { exact: true }).click();
    await page.getByText('悬停时显示数量', { exact: true }).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    const folder = page.locator('.workspace-entry[data-relative-path="docs"]');
    const file = page.locator('.workspace-entry[data-relative-path="notes.md"]');
    await expect(folder.locator('.workspace-entry-count')).toHaveText('3 / 4');
    await expect(file.locator('.workspace-entry-count')).toHaveCount(0);
    await folder.hover();
    await expect(page.locator('.workspace-timestamp-tooltip')).toContainText('当前：3');
    await expect(page.locator('.workspace-timestamp-tooltip')).toContainText('全部：4');
    await expect.poll(async () => JSON.parse(await readFile(join(workspace, '.easyview/tree-order.json'), 'utf8')))
      .toMatchObject({ showCount: true, showCountHover: true });
    await page.getByTitle('设置', { exact: true }).click();
    await page.getByText('以点开头的文件和文件夹', { exact: true }).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(folder.locator('.workspace-entry-count')).toHaveText('2 / 3');
    await page.getByTitle('设置', { exact: true }).click();
    await page.getByText('数量', { exact: true }).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(folder.locator('.workspace-entry-count')).toHaveCount(0);
    await expect.poll(async () => JSON.parse(await readFile(join(workspace, '.easyview/tree-order.json'), 'utf8')))
      .toMatchObject({ showCount: false, showCountHover: true });
    // Leave the row first so pointerenter re-runs after the settings-queue / watcher re-render.
    await page.mouse.move(0, 0);
    await folder.hover();
    const tip = page.locator('.workspace-timestamp-tooltip');
    await expect(tip).toBeVisible();
    await expect.poll(async () => (await tip.innerText()).replace(/\s+/g, ' ')).toMatch(/当前：2/);
    await expect.poll(async () => (await tip.innerText()).replace(/\s+/g, ' ')).toMatch(/全部：3/);
  } finally {
    await terminateElectron(application);
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
