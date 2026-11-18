import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { dialog, Menu, nativeImage, session, type Extension, type WebContents } from 'electron';
import { failure, getMainWindow, success } from '../host/desktopRuntime';
import type { OperationResult } from '@easyview/contracts';
import { tBrowser } from './browser.i18n';
import { BROWSER_PARTITION } from './browserPolicy';
import { readExtensionManifest, resolveExtensionRoot } from './browserExtensionPolicy';
import { browserExtensionStore } from './browserExtensionStore';

export interface BrowserExtensionInfo {
  path: string;
  name: string;
  version: string;
  manifestVersion: number;
  id?: string;
  loaded: boolean;
  iconDataUrl?: string;
  /** Lit toolbar icon used while the extension is active on the page. */
  activeIconDataUrl?: string;
  /** Whether the extension UI is currently present in the given tab (when listed with tabId). */
  active?: boolean;
  hasAction: boolean;
}

async function isExtensionActiveInPage(contents: WebContents, extensionId: string): Promise<boolean> {
  if (contents.isDestroyed()) return false;
  try {
    return !!(await contents.executeJavaScript(
      `!!(document.querySelector('vis-bug') || document.querySelector('[data-easyview-extension=${JSON.stringify(extensionId)}]'))`,
      true,
    ));
  } catch {
    return false;
  }
}

function iconDataUrl(iconPath: string | undefined): string | undefined {
  if (!iconPath || !existsSync(iconPath)) return undefined;
  try {
    const image = nativeImage.createFromPath(iconPath);
    if (!image.isEmpty()) {
      return image.resize({ width: 32, height: 32, quality: 'best' }).toDataURL();
    }
  } catch { /* fall through to raw file bytes */ }
  try {
    const buffer = readFileSync(iconPath);
    const ext = path.extname(iconPath).slice(1).toLowerCase() || 'png';
    const mime = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    return `data:${mime};base64,${buffer.toString('base64')}`;
  } catch {
    return undefined;
  }
}

const loadedByPath = new Map<string, Extension>();
/** Guest webContents.id → extension ids currently enabled on that page. */
const activeByContents = new Map<number, Set<string>>();
let ensurePromise: Promise<void> | undefined;

function setExtensionActive(contents: WebContents, extensionId: string, active: boolean): void {
  if (contents.isDestroyed()) return;
  const key = contents.id;
  let set = activeByContents.get(key);
  if (active) {
    if (!set) {
      set = new Set();
      activeByContents.set(key, set);
    }
    set.add(extensionId);
    return;
  }
  if (!set) return;
  set.delete(extensionId);
  if (set.size === 0) activeByContents.delete(key);
}

function isTrackedActive(contents: WebContents | null | undefined, extensionId: string): boolean {
  if (!contents || contents.isDestroyed()) return false;
  return activeByContents.get(contents.id)?.has(extensionId) === true;
}

/** Drop lit-state tracking when the guest navigates or is destroyed. */
export function clearExtensionActiveForContents(contentsId: number): void {
  activeByContents.delete(contentsId);
}

function browserSession(): Electron.Session {
  return session.fromPartition(BROWSER_PARTITION);
}

export async function ensureBrowserExtensionsLoaded(): Promise<void> {
  ensurePromise ??= (async () => {
    const store = browserExtensionStore();
    const paths = await store.list();
    for (const extensionPath of paths) {
      await loadOne(extensionPath).catch((error) => {
        console.warn('[EasyView_Md] Failed to load browser extension:', extensionPath, error);
      });
    }
  })();
  await ensurePromise;
}

async function loadOne(extensionPath: string): Promise<Extension | null> {
  const info = readExtensionManifest(extensionPath);
  if (!info) return null;
  const existing = loadedByPath.get(info.root);
  if (existing) return existing;
  const loaded = await browserSession().loadExtension(info.root, { allowFileAccess: true });
  loadedByPath.set(info.root, loaded);
  return loaded;
}

export async function listBrowserExtensions(
  contents?: WebContents | null,
): Promise<OperationResult<BrowserExtensionInfo[]>> {
  await ensureBrowserExtensionsLoaded();
  const paths = await browserExtensionStore().list();
  const items: BrowserExtensionInfo[] = [];
  for (const extensionPath of paths) {
    const info = readExtensionManifest(extensionPath);
    if (!info) {
      items.push({
        path: extensionPath,
        name: extensionPath,
        version: '',
        manifestVersion: 0,
        loaded: false,
        hasAction: false,
        active: false,
      });
      continue;
    }
    const loaded = loadedByPath.get(info.root);
    const id = loaded?.id;
    items.push({
      path: info.root,
      name: info.name,
      version: info.version,
      manifestVersion: info.manifestVersion,
      id,
      loaded: !!loaded,
      iconDataUrl: iconDataUrl(info.iconPath),
      activeIconDataUrl: iconDataUrl(info.activeIconPath),
      active: id && contents
        ? (isTrackedActive(contents, id) || await isExtensionActiveInPage(contents, id))
        : false,
      hasAction: info.hasAction,
    });
  }
  return success(items);
}

export async function addBrowserExtensionFromDialog(): Promise<OperationResult<BrowserExtensionInfo>> {
  await ensureBrowserExtensionsLoaded();
  const owner = getMainWindow();
  const options = { title: tBrowser('extensions.pickFolder'), properties: ['openDirectory'] as Array<'openDirectory'> };
  const chosen = owner && !owner.isDestroyed()
    ? await dialog.showOpenDialog(owner, options)
    : await dialog.showOpenDialog(options);
  if (chosen.canceled || chosen.filePaths.length === 0) {
    return failure('CANCELLED', tBrowser('extensions.cancelled'));
  }
  return addBrowserExtension(chosen.filePaths[0]!);
}

/** Menu: pick one loaded extension to remove, or cancel. */
export async function removeBrowserExtensionFromDialog(): Promise<OperationResult<boolean>> {
  const listed = await listBrowserExtensions();
  if (!listed.ok) return listed;
  if (listed.value.length === 0) return failure('NOT_FOUND', tBrowser('extensions.empty'));
  const owner = getMainWindow();
  const labels = listed.value.map((item) => `${item.name} (${item.version || '?'})`);
  const buttons = [...labels, tBrowser('extensions.cancelled')];
  const cancelId = buttons.length - 1;
  const response = owner && !owner.isDestroyed()
    ? await dialog.showMessageBox(owner, {
      type: 'question',
      title: tBrowser('extensions.manageTitle'),
      message: tBrowser('extensions.manageTitle'),
      detail: listed.value.map((item) => item.path).join('\n'),
      buttons,
      cancelId,
      defaultId: cancelId,
    })
    : await dialog.showMessageBox({
      type: 'question',
      title: tBrowser('extensions.manageTitle'),
      message: tBrowser('extensions.manageTitle'),
      detail: listed.value.map((item) => item.path).join('\n'),
      buttons,
      cancelId,
      defaultId: cancelId,
    });
  if (response.response === cancelId) return failure('CANCELLED', tBrowser('extensions.cancelled'));
  const target = listed.value[response.response];
  if (!target) return failure('CANCELLED', tBrowser('extensions.cancelled'));
  return removeBrowserExtension(target.path);
}

export async function addBrowserExtension(candidatePath: string): Promise<OperationResult<BrowserExtensionInfo>> {
  await ensureBrowserExtensionsLoaded();
  const info = readExtensionManifest(candidatePath);
  if (!info) return failure('INVALID_ARGUMENT', tBrowser('extensions.invalidManifest'));
  try {
    const loaded = await loadOne(info.root);
    if (!loaded) return failure('INVALID_ARGUMENT', tBrowser('extensions.invalidManifest'));
    await browserExtensionStore().remember(info.root);
    return success({
      path: info.root,
      name: info.name,
      version: info.version,
      manifestVersion: info.manifestVersion,
      id: loaded.id,
      loaded: true,
      iconDataUrl: iconDataUrl(info.iconPath),
      activeIconDataUrl: iconDataUrl(info.activeIconPath),
      active: false,
      hasAction: info.hasAction,
    });
  } catch (error) {
    return failure('UNKNOWN', error instanceof Error ? error.message : tBrowser('extensions.loadFailed'));
  }
}

/**
 * Simulate a toolbar-icon click. Electron does not fire chrome.action.onClicked,
 * so we inject the extension's action script in the guest page with a minimal
 * chrome.runtime.getURL polyfill, and toggle off if already present.
 * Returns whether the extension is active afterward (for toolbar icon lighting).
 */
export async function activateBrowserExtension(
  contents: WebContents | null | undefined,
  extensionId: string,
): Promise<OperationResult<{ active: boolean }>> {
  await ensureBrowserExtensionsLoaded();
  if (!contents || contents.isDestroyed()) return failure('NOT_FOUND', tBrowser('notFound'));
  const pageUrl = contents.getURL();
  if (!pageUrl || pageUrl === 'about:blank' || !/^(https?:|file:)/i.test(pageUrl)) {
    return failure('INVALID_ARGUMENT', tBrowser('extensions.needPage'));
  }
  const loaded = [...loadedByPath.values()].find((item) => item.id === extensionId);
  if (!loaded) return failure('NOT_FOUND', tBrowser('extensions.empty'));
  const info = readExtensionManifest(loaded.path);
  const relative = info?.actionInjectScripts[0];
  if (!relative) return failure('INVALID_ARGUMENT', tBrowser('extensions.noAction'));
  try {
    const present = isTrackedActive(contents, extensionId) || await isExtensionActiveInPage(contents, extensionId);
    if (present) {
      const ejectPath = path.join(loaded.path, 'toolbar', 'eject.js');
      if (existsSync(ejectPath)) {
        await contents.executeJavaScript(readFileSync(ejectPath, 'utf8'), true);
      }
      await contents.executeJavaScript(
        `document.querySelectorAll('vis-bug, [data-easyview-extension=${JSON.stringify(extensionId)}]').forEach((node) => node.remove());
         document.querySelectorAll('link[data-easyview-extension-css=${JSON.stringify(extensionId)}]').forEach((node) => node.remove());
         true`,
        true,
      );
      setExtensionActive(contents, extensionId, false);
      return success({ active: false });
    }

    for (const css of ['toolbar/bundle.css', 'bundle.css']) {
      if (!existsSync(path.join(loaded.path, css))) continue;
      const href = `chrome-extension://${extensionId}/${css}`;
      await contents.executeJavaScript(
        `(() => {
          if (document.querySelector('link[data-easyview-extension-css=${JSON.stringify(extensionId)}]')) return;
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = ${JSON.stringify(href)};
          link.dataset.easyviewExtensionCss = ${JSON.stringify(extensionId)};
          (document.head || document.documentElement).appendChild(link);
        })()`,
        true,
      );
      break;
    }

    const injectCode = readFileSync(path.join(loaded.path, relative), 'utf8');
    const wrapped = [
      '(() => {',
      '  const chrome = {',
      '    runtime: {',
      `      getURL: (p) => ${JSON.stringify(`chrome-extension://${extensionId}/`)} + String(p).replace(/^\\//, ''),`,
      '      sendMessage: () => Promise.resolve({}),',
      '      onMessage: { addListener() {} },',
      '    },',
      '  };',
      '  const browser = undefined;',
      injectCode,
      '  try { localStorage.setItem("visbug_visible", "true"); } catch (e) {}',
      '  let node = document.querySelector("vis-bug");',
      '  if (!node) {',
      '    node = document.createElement("vis-bug");',
      '    (document.body || document.documentElement).prepend(node);',
      '  }',
      `  node.dataset.easyviewExtension = ${JSON.stringify(extensionId)};`,
      '  node.style.setProperty("display", "block", "important");',
      '  return true;',
      '})()',
    ].join('\n');
    await contents.executeJavaScript(wrapped, true);
    setExtensionActive(contents, extensionId, true);
    return success({ active: true });
  } catch (error) {
    return failure('UNKNOWN', error instanceof Error ? error.message : tBrowser('extensions.loadFailed'));
  }
}

/** Native context menu for a loaded extension toolbar icon. */
export async function showBrowserExtensionIconMenu(
  contents: WebContents | null | undefined,
  extensionId: string,
  anchor?: BrowserExtensionsMenuAnchor,
): Promise<OperationResult<{ action: 'activate' | 'remove' | 'none'; active?: boolean }>> {
  await ensureBrowserExtensionsLoaded();
  const loaded = [...loadedByPath.values()].find((item) => item.id === extensionId);
  if (!loaded) return failure('NOT_FOUND', tBrowser('extensions.empty'));
  const info = readExtensionManifest(loaded.path);
  const owner = getMainWindow();

  return await new Promise((resolve) => {
    let settled = false;
    let actionStarted = false;
    const finish = (result: OperationResult<{ action: 'activate' | 'remove' | 'none'; active?: boolean }>): void => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const menu = Menu.buildFromTemplate([
      {
        label: tBrowser('extensions.activateItem', { name: info?.name ?? extensionId }),
        click: () => {
          actionStarted = true;
          void activateBrowserExtension(contents, extensionId).then((result) => {
            if (!result.ok) {
              finish(result);
              return;
            }
            finish(success({ action: 'activate', active: result.value.active }));
          });
        },
      },
      {
        label: tBrowser('extensions.unloadItem', { name: `${info?.name ?? extensionId} ${info?.version ?? ''}`.trim() }),
        click: () => {
          actionStarted = true;
          void removeBrowserExtension(loaded.path).then((result) => {
            if (!result.ok) {
              finish(result);
              return;
            }
            finish(success({ action: 'remove' }));
          });
        },
      },
    ]);
    popupNativeMenu(menu, owner, anchor, () => {
      setTimeout(() => {
        if (!actionStarted) finish(success({ action: 'none' }));
      }, 0);
    });
  });
}

export async function removeBrowserExtension(extensionPath: string): Promise<OperationResult<boolean>> {
  await ensureBrowserExtensionsLoaded();
  const root = resolveExtensionRoot(extensionPath) ?? extensionPath;
  const loaded = loadedByPath.get(root);
  if (loaded) {
    try { browserSession().removeExtension(loaded.id); } catch { /* already gone */ }
    loadedByPath.delete(root);
  }
  await browserExtensionStore().forget(root);
  return success(true);
}

export interface BrowserExtensionsMenuAnchor {
  x: number;
  y: number;
}

/**
 * Renderer anchors are CSS pixels; Menu.popup expects window DIPs, so scale by page zoom
 * or the menu drifts toward the origin (often looking like “center of the window”).
 */
function popupNativeMenu(
  menu: Electron.Menu,
  owner: Electron.BrowserWindow | null | undefined,
  anchor: BrowserExtensionsMenuAnchor | undefined,
  onClosed: () => void,
): void {
  const options: Electron.PopupOptions = {
    callback: onClosed,
  };
  if (owner && !owner.isDestroyed()) {
    options.window = owner;
    if (anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y)) {
      const zoom = owner.webContents.getZoomFactor();
      const scale = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
      options.x = Math.round(anchor.x * scale);
      options.y = Math.round(anchor.y * scale);
    }
  } else if (anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y)) {
    options.x = Math.round(anchor.x);
    options.y = Math.round(anchor.y);
  }
  menu.popup(options);
}

/**
 * Native menu — HTML popovers under the guest WebContentsView are invisible/unclickable.
 * Returns the action outcome so the renderer can reload the tab / show feedback.
 */
export async function showBrowserExtensionsMenu(
  anchor?: BrowserExtensionsMenuAnchor,
): Promise<OperationResult<{ action: 'add'; extension: BrowserExtensionInfo } | { action: 'remove' } | { action: 'none' }>> {
  await ensureBrowserExtensionsLoaded();
  const listed = await listBrowserExtensions();
  const loaded = listed.ok ? listed.value : [];
  const owner = getMainWindow();

  return await new Promise((resolve) => {
    let settled = false;
    let actionStarted = false;
    const finish = (
      result: OperationResult<{ action: 'add'; extension: BrowserExtensionInfo } | { action: 'remove' } | { action: 'none' }>,
    ): void => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const template: Electron.MenuItemConstructorOptions[] = [
      {
        label: tBrowser('extensions.loadItem'),
        click: () => {
          actionStarted = true;
          void addBrowserExtensionFromDialog().then((result) => {
            if (!result.ok) {
              finish(result.code === 'CANCELLED'
                ? success({ action: 'none' })
                : result);
              return;
            }
            finish(success({ action: 'add', extension: result.value }));
          });
        },
      },
    ];

    if (loaded.length > 0) {
      template.push({ type: 'separator' });
      for (const item of loaded) {
        template.push({
          label: tBrowser('extensions.unloadItem', { name: `${item.name} ${item.version || ''}`.trim() }),
          click: () => {
            actionStarted = true;
            void removeBrowserExtension(item.path).then((result) => {
              if (!result.ok) {
                finish(result);
                return;
              }
              finish(success({ action: 'remove' }));
            });
          },
        });
      }
    } else {
      template.push({ label: tBrowser('extensions.empty'), enabled: false });
    }

    const menu = Menu.buildFromTemplate(template);
    // popup callback can run before click handlers; only treat as dismiss when no item ran.
    popupNativeMenu(menu, owner, anchor, () => {
      setTimeout(() => {
        if (!actionStarted) finish(success({ action: 'none' }));
      }, 0);
    });
  });
}
