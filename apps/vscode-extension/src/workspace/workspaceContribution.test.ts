import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const manifest = JSON.parse(fs.readFileSync(path.join(extensionRoot, 'package.json'), 'utf8')) as {
  activationEvents?: string[];
  contributes: {
    commands?: Array<{ command: string; icon?: string | { light: string; dark: string } }>;
    configuration?: {
      properties?: Record<string, { type?: string; default?: unknown }>;
    };
    customEditors?: Array<{ viewType: string }>;
    keybindings?: Array<{ command: string; when?: string; key?: string }>;
    menus?: Record<string, Array<{ command: string; when?: string; group?: string }>>;
    views?: Record<string, Array<{ id: string; type?: string }>>;
    viewsContainers?: { activitybar?: Array<{ id: string }> };
  };
};

describe('workspace explorer contribution', () => {
  it('registers the Activity Bar container, WebviewView, commands, and scoped delete keys', () => {
    expect(manifest.activationEvents).toContain('*');
    expect(manifest.activationEvents).toContain('onView:easyviewMd.workspaceFiles');
    expect(manifest.contributes.viewsContainers?.activitybar).toContainEqual(
      expect.objectContaining({ id: 'easyviewMd-workspacePanel' }),
    );
    expect(manifest.contributes.views?.['easyviewMd-workspacePanel']).toContainEqual(
      expect.objectContaining({ id: 'easyviewMd.workspaceFiles', type: 'webview' }),
    );
    expect(manifest.contributes.configuration?.properties?.['easyviewMd.workspace.focusFilesOnStartup']).toEqual(
      expect.objectContaining({ type: 'boolean', default: true }),
    );

    const commandIds = new Set(manifest.contributes.commands?.map(({ command }) => command));
    for (const command of [
      'easyviewMd.workspace.openPreview',
      'easyviewMd.workspace.openExternal',
      'easyviewMd.workspace.newFile',
      'easyviewMd.workspace.newFolder',
      'easyviewMd.workspace.refresh',
      'easyviewMd.workspace.configureSort',
      'easyviewMd.workspace.search',
      'easyviewMd.workspace.copyResourceUri',
      'easyviewMd.workspace.paste',
      'easyviewMd.workspace.copyPath',
      'easyviewMd.workspace.copyRelativePath',
      'easyviewMd.workspace.rename',
      'easyviewMd.workspace.delete',
      'easyviewMd.workspace.deleteDirect',
      'easyviewMd.workspace.expandAll',
      'easyviewMd.workspace.collapseAll',
    ]) {
      expect(commandIds.has(command)).toBe(true);
    }
    expect(commandIds.has('easyviewMd.workspace.openWith')).toBe(false);

    const allTitleMenus = manifest.contributes.menus?.['view/title'] ?? [];
    expect(allTitleMenus.filter(({ when }) => when?.includes('view == easyviewMd.versionGuard')).map(({ command }) => command)).toEqual([
      'easyviewMd.versionGuard.refresh',
      'easyviewMd.versionGuard.expandAll',
      'easyviewMd.versionGuard.collapseAll',
      'easyviewMd.versionGuard.soloOn',
      'easyviewMd.versionGuard.soloOff',
    ]);
    const titleMenus = allTitleMenus.filter(({ command }) => command.startsWith('easyviewMd.workspace.'));
    const order = (group?: string) => Number(group?.split('@')[1] ?? 0);
    expect([...titleMenus].sort((a, b) => order(a.group) - order(b.group)).map(({ command }) => command)).toEqual([
      'easyviewMd.workspace.search',
      'easyviewMd.workspace.newFile',
      'easyviewMd.workspace.newFolder',
      'easyviewMd.workspace.refresh',
      'easyviewMd.workspace.expandAll',
      'easyviewMd.workspace.collapseAll',
      'easyviewMd.workspace.configureSort',
    ]);
    expect(titleMenus.every(({ when }) => when?.includes('view == easyviewMd.workspaceFiles'))).toBe(true);
    expect(titleMenus.find(({ command }) => command === 'easyviewMd.workspace.expandAll')?.when)
      .toContain('!easyviewMd.workspace.hasExpanded');
    expect(titleMenus.find(({ command }) => command === 'easyviewMd.workspace.collapseAll')?.when)
      .toContain('easyviewMd.workspace.hasExpanded');

    const deleteDirectBindings = manifest.contributes.keybindings?.filter(
      ({ command }) => command === 'easyviewMd.workspace.deleteDirect',
    ) ?? [];
    expect(deleteDirectBindings.map(({ key }) => key).sort()).toEqual(['cmd+backspace', 'delete', 'delete']);
    expect(deleteDirectBindings.every(({ when }) => when?.includes('focusedView == easyviewMd.workspaceFiles'))).toBe(true);
    expect(deleteDirectBindings.every(({ when }) => when?.includes('easyviewMd.workspaceFiles.entrySelected'))).toBe(true);
    expect(deleteDirectBindings.every(({ when }) => when?.includes('!easyviewMd.workspaceFiles.inputFocus'))).toBe(true);

    const deleteBindings = manifest.contributes.keybindings?.filter(
      ({ command }) => command === 'easyviewMd.workspace.delete',
    ) ?? [];
    expect(deleteBindings.map(({ key }) => key).sort()).toEqual(['shift+cmd+backspace', 'shift+delete', 'shift+delete']);
    expect(deleteBindings.every(({ when }) => when?.includes('focusedView == easyviewMd.workspaceFiles'))).toBe(true);
    expect(deleteBindings.every(({ when }) => when?.includes('easyviewMd.workspaceFiles.entrySelected'))).toBe(true);
    expect(deleteBindings.every(({ when }) => when?.includes('!easyviewMd.workspaceFiles.inputFocus'))).toBe(true);

    const renameBindings = manifest.contributes.keybindings?.filter(
      ({ command }) => command === 'easyviewMd.workspace.rename',
    ) ?? [];
    expect(renameBindings.map(({ key }) => key).sort()).toEqual(['enter', 'f2']);
    expect(renameBindings.every(({ when }) => when?.includes('focusedView == easyviewMd.workspaceFiles'))).toBe(true);
    expect(renameBindings.every(({ when }) => when?.includes('easyviewMd.workspaceFiles.entrySelected'))).toBe(true);
    expect(renameBindings.every(({ when }) => when?.includes('!inputFocus'))).toBe(true);
    expect(renameBindings.every(({ when }) => when?.includes('!easyviewMd.workspaceFiles.inputFocus'))).toBe(true);
  });

  it('gives expand, collapse and settings buttons custom icons whose light and dark files exist', () => {
    const expected = {
      'easyviewMd.workspace.expandAll': 'workspace-expand-all',
      'easyviewMd.workspace.collapseAll': 'workspace-collapse-all',
      'easyviewMd.workspace.configureSort': 'workspace-settings',
    } as const;
    for (const [command, name] of Object.entries(expected)) {
      const icon = manifest.contributes.commands?.find((item) => item.command === command)?.icon;
      expect(icon).toEqual({
        light: `resources/icons/${name}-light.svg`,
        dark: `resources/icons/${name}-dark.svg`,
      });
      if (typeof icon === 'string' || !icon) continue;
      expect(fs.existsSync(path.join(extensionRoot, icon.light))).toBe(true);
      expect(fs.existsSync(path.join(extensionRoot, icon.dark))).toBe(true);
    }
  });

  it('drops TreeView item context menus; file actions live in the webview context menu', () => {
    const fileMenus = manifest.contributes.menus?.['view/item/context'] ?? [];
    expect(fileMenus).toEqual([]);
    expect(manifest.contributes.customEditors?.some(({ viewType }) => viewType === 'easyviewMd.filePreview')).toBe(true);
    // Only Reveal in IndexArea is contributed to the editor tab context menu.
    expect(manifest.contributes.menus?.['editor/title/context']?.map(({ command }) => command)).toEqual([
      'easyviewMd.workspace.revealInIndexArea',
    ]);
  });

  it('retains multiple editor support for the EasyView custom editor', () => {
    const providerSource = fs.readFileSync(
      path.join(extensionRoot, 'src/adapters/vscode/provider.ts'),
      'utf8',
    );
    expect(providerSource).toContain('supportsMultipleEditorsPerDocument: false');
  });
});
