import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { access, mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resumeRestoredSession, terminateElectron } from './support/electronApp';

const appDir = process.cwd();

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

test('context menu delete removes every selected entry after one confirmation', async () => {
  test.setTimeout(120_000);
  const temporaryDirectory = await realpath(await mkdtemp(join(tmpdir(), 'easyview-desktop-multi-delete-')));
  const workspace = join(temporaryDirectory, 'workspace');
  const userData = join(temporaryDirectory, 'user-data');
  const notes = join(workspace, 'notes.md');
  const part0 = join(workspace, 'image.zip.part-00');
  const part1 = join(workspace, 'image.zip.part-01');
  const part2 = join(workspace, 'image.zip.part-02');
  await mkdir(workspace, { recursive: true });
  await mkdir(userData, { recursive: true });
  await writeFile(notes, '# Notes\n', 'utf8');
  await writeFile(part0, '0', 'utf8');
  await writeFile(part1, '1', 'utf8');
  await writeFile(part2, '2', 'utf8');
  await writeFile(join(userData, 'desktop-state.json'), JSON.stringify({
    recentFiles: [notes],
    workspace: {
      rootPath: workspace,
      openTabs: [{ id: 'notes-tab', kind: 'editor', filePath: notes }],
      activeTabId: 'notes-tab',
      expandedRelativePaths: [], explorerVisible: true, outlineVisible: false, explorerWidth: 260, outlineWidth: 280,
    },
  }), 'utf8');

  let application: ElectronApplication | undefined;
  try {
    application = await electron.launch({
      args: [appDir, `--user-data-dir=${userData}`],
      env: { ...process.env, EASYVIEW_DISABLE_UPDATE_CHECK: '1' },
    });
    const page = await application.firstWindow();
    page.on('dialog', (dialog) => { void dialog.dismiss().catch(() => undefined); });
    await resumeRestoredSession(page);
    await application.evaluate(({ Menu, dialog }) => {
      const state = globalThis as {
        lastMenu?: Electron.Menu;
        deleteConfirmMessages?: string[];
      };
      state.deleteConfirmMessages = [];
      Menu.prototype.popup = function capture(this: Electron.Menu) {
        state.lastMenu = this;
      };
      dialog.showMessageBox = (async (...args: unknown[]) => {
        const options = (args.length >= 2 ? args[1] : args[0]) as Electron.MessageBoxOptions;
        if (typeof options?.message === 'string') state.deleteConfirmMessages!.push(options.message);
        return { response: 0, checkboxChecked: false };
      }) as typeof dialog.showMessageBox;
    });

    const entry = (relativePath: string) => page.locator(`.workspace-entry[data-relative-path="${relativePath}"]`);
    // Modifier clicks select without opening; a plain click on .part would try to preview it.
    // notes.md starts selected with the active tab — toggle it off after selecting the parts.
    const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
    await entry('image.zip.part-00').click({ modifiers: [modifier] });
    await entry('image.zip.part-01').click({ modifiers: [modifier] });
    await entry('image.zip.part-02').click({ modifiers: [modifier] });
    if (await entry('notes.md').evaluate((node) => node.classList.contains('selected'))) {
      await entry('notes.md').click({ modifiers: [modifier] });
    }
    await expect(page.locator('.workspace-entry.selected')).toHaveCount(3);

    await entry('image.zip.part-01').click({ button: 'right' });
    await expect.poll(() => application!.evaluate(() => Boolean((globalThis as { lastMenu?: Electron.Menu }).lastMenu))).toBe(true);
    await application.evaluate(() => {
      const state = globalThis as { lastMenu?: Electron.Menu };
      const item = state.lastMenu!.items.find((candidate) => candidate.label === '删除' || candidate.label === 'Delete');
      state.lastMenu = undefined;
      if (!item) throw new Error('delete menu item missing');
      item.click();
    });

    await expect.poll(async () => {
      const messages = await application!.evaluate(() => (globalThis as { deleteConfirmMessages?: string[] }).deleteConfirmMessages ?? []);
      return messages.some((message) => /所选的 3 项|3 selected/.test(message));
    }).toBe(true);
    await expect.poll(() => exists(part0), { timeout: 15_000 }).toBe(false);
    await expect.poll(() => exists(part1)).toBe(false);
    await expect.poll(() => exists(part2)).toBe(false);
    await expect(entry('image.zip.part-00')).toHaveCount(0);
    await expect(entry('image.zip.part-01')).toHaveCount(0);
    await expect(entry('image.zip.part-02')).toHaveCount(0);
    await expect(entry('notes.md')).toHaveCount(1);
  } finally {
    await terminateElectron(application);
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});
