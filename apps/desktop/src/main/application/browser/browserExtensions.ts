import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  nativeImage,
  session,
  type Extension,
  type WebContents,
} from 'electron';
import { failure, getMainWindow, success } from '../host/desktopRuntime';
import type { OperationResult } from '@easyview/contracts';
import { tBrowser } from './browser.i18n';
import {
  activateChromeBrowserAction,
  ensureChromeExtensions,
} from './browserChromeExtensions';
import { BROWSER_PARTITION } from './browserPolicy';
import { adoptLocalExtensionSettings } from './adoptLocalExtensionSettings';
import {
  browserExtensionActiveStore,
  installIdFromExtensionPath,
} from './browserExtensionActiveStore';
import { readExtensionManifest, resolveExtensionRoot } from './browserExtensionPolicy';
import { browserExtensionStore } from './browserExtensionStore';
import {
  readExtensionStorageFlag,
  writeExtensionStorageFlag,
} from './extensionChromeStorage';
import { buildToolbarVisibilityScript } from './toolbarInjectVisibility';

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

function isDarkReaderExtension(name: string, extensionPath: string): boolean {
  return /dark\s*reader/i.test(name) || /darkreader/i.test(extensionPath);
}

async function isExtensionActiveInPage(
  contents: WebContents,
  extensionId: string,
  options?: { darkReader?: boolean },
): Promise<boolean> {
  if (contents.isDestroyed()) return false;
  try {
    // Only match this extension's marker — a bare `vis-bug` would make every icon
    // look active whenever EasyClick is on, so clicking Dark Reader ejects EasyClick.
    const marker = `document.querySelector('[data-easyview-extension=${JSON.stringify(extensionId)}]')`;
    const darkReader = options?.darkReader
      ? `|| document.documentElement.getAttribute('data-darkreader-mode')
         || document.documentElement.getAttribute('data-darkreader-scheme')
         || document.querySelector('style.darkreader, link.darkreader, meta[name="darkreader"]')`
      : '';
    return !!(await contents.executeJavaScript(`!!(${marker}${darkReader})`, true));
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
/** Open action popups keyed by extension id. */
const popupByExtensionId = new Map<string, BrowserWindow>();
let ensurePromise: Promise<void> | undefined;

function closeExtensionPopup(extensionId: string): void {
  const existing = popupByExtensionId.get(extensionId);
  if (!existing) return;
  popupByExtensionId.delete(extensionId);
  if (!existing.isDestroyed()) existing.close();
}

/**
 * Chrome-style extension popup window. No theme sync / Loading rewrite —
 * messaging goes through electron-chrome-extensions + the real background SW.
 */
async function openExtensionPopup(
  extensionId: string,
  popupRelative: string,
  anchor?: BrowserExtensionsMenuAnchor,
): Promise<void> {
  closeExtensionPopup(extensionId);
  const owner = getMainWindow();
  const width = 380;
  const height = 520;
  const popup = new BrowserWindow({
    width,
    height,
    show: false,
    frame: true,
    resizable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    webPreferences: {
      session: browserSession(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  popupByExtensionId.set(extensionId, popup);
  popup.on('closed', () => {
    if (popupByExtensionId.get(extensionId) === popup) popupByExtensionId.delete(extensionId);
  });
  if (owner && !owner.isDestroyed() && anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y)) {
    const zoom = owner.webContents.getZoomFactor();
    const scale = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
    const [ownerX, ownerY] = owner.getPosition();
    const x = Math.round(ownerX + anchor.x * scale - width + 26);
    const y = Math.round(ownerY + anchor.y * scale + 8);
    popup.setPosition(Math.max(0, x), Math.max(0, y));
  }
  const url = `chrome-extension://${extensionId}/${popupRelative.replace(/^\//, '')}`;
  try {
    await popup.loadURL(url);
    if (popup.isDestroyed()) return;
    popup.show();
  } catch (error) {
    console.warn('[EasyView_Md] Failed to open extension popup:', url, error);
    closeExtensionPopup(extensionId);
    throw error;
  }
}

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
    ensureChromeExtensions();
    const store = browserExtensionStore();
    const entries = await store.listEntries();
    const userDataPath = app.getPath('userData');
    for (const entry of entries) {
      // Path change ⇒ new Chromium id ⇒ empty chrome.storage (Dark Reader "on" looks forgotten).
      // Copy the source-path store onto the stable install-path id before loadExtension opens it.
      await adoptLocalExtensionSettings({
        userDataPath,
        fromExtensionPath: entry.sourcePath,
        toExtensionPath: entry.installPath,
      }).catch((error) => {
        console.warn('[EasyView_Md] Failed to adopt extension settings:', entry.sourcePath, error);
      });
      const loaded = await loadOne(entry.installPath).catch((error) => {
        console.warn('[EasyView_Md] Failed to load browser extension:', entry.installPath, error);
        return null;
      });
      if (loaded) {
        await restorePreferredStorageState(entry.installPath, loaded).catch((error) => {
          console.warn('[EasyView_Md] Failed to restore extension active preference:', entry.installPath, error);
        });
      }
    }
  })();
  await ensurePromise;
}

async function rememberPreferredActive(extensionPath: string, active: boolean): Promise<void> {
  const installId = installIdFromExtensionPath(extensionPath);
  if (!installId) return;
  await browserExtensionActiveStore().set(installId, active);
}

/** Re-apply EasyView-remembered on/off into chrome.storage after loadExtension. */
async function restorePreferredStorageState(extensionPath: string, loaded: Extension): Promise<void> {
  const installId = installIdFromExtensionPath(extensionPath);
  if (!installId) return;
  const preferred = await browserExtensionActiveStore().get(installId);
  if (preferred === undefined) return;
  const info = readExtensionManifest(extensionPath);
  if (!info?.actionPopup) return;
  if (!isDarkReaderExtension(info.name, extensionPath)) return;
  await writeExtensionStorageFlag(loaded.id, info.actionPopup, 'enabled', preferred);
}

/**
 * After a guest navigation, re-inject toolbar extensions the user left on
 * (chrome.storage-backed ones like Dark Reader re-apply via their content scripts).
 */
export async function restoreExtensionActiveForContents(contents: WebContents): Promise<void> {
  if (contents.isDestroyed()) return;
  await ensureBrowserExtensionsLoaded();
  for (const [extensionPath, loaded] of loadedByPath) {
    const installId = installIdFromExtensionPath(extensionPath);
    if (!installId) continue;
    const preferred = await browserExtensionActiveStore().get(installId);
    if (!preferred) continue;
    const info = readExtensionManifest(extensionPath);
    if (!info) continue;
    if (isDarkReaderExtension(info.name, extensionPath)) {
      setExtensionActive(contents, loaded.id, true);
      continue;
    }
    const injectRelative = info.actionInjectScripts[0];
    if (!injectRelative) continue;
    const present = isTrackedActive(contents, loaded.id)
      || await isExtensionActiveInPage(contents, loaded.id);
    if (present) {
      setExtensionActive(contents, loaded.id, true);
      continue;
    }
    try {
      // Restore on/off only — do not force the floating toolbar open; Chrome keeps
      // the user's collapsed/hidden chip via localStorage across same-origin navigations.
      await toggleToolbarInject(contents, loaded, loaded.id, injectRelative, { revealToolbar: false });
    } catch (error) {
      console.warn('[EasyView_Md] Failed to restore inject extension:', extensionPath, error);
    }
  }
}

async function loadOne(extensionPath: string): Promise<Extension | null> {
  const info = readExtensionManifest(extensionPath);
  if (!info) return null;
  const existing = loadedByPath.get(info.root);
  if (existing) return existing;
  ensureChromeExtensions();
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
    const darkReader = isDarkReaderExtension(info.name, info.root);
    const installId = installIdFromExtensionPath(info.root);
    const preferred = installId ? await browserExtensionActiveStore().get(installId) : undefined;
    const pageActive = id && contents
      ? (isTrackedActive(contents, id) || await isExtensionActiveInPage(contents, id, { darkReader }))
      : false;
    items.push({
      path: info.root,
      name: info.name,
      version: info.version,
      manifestVersion: info.manifestVersion,
      id,
      loaded: !!loaded,
      iconDataUrl: iconDataUrl(info.iconPath),
      activeIconDataUrl: iconDataUrl(info.activeIconPath),
      active: pageActive || preferred === true,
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
 * Chrome toolbar-icon click: default_popup opens a normal extension page window;
 * otherwise fire chrome.action.onClicked through electron-chrome-extensions.
 */
export async function activateBrowserExtension(
  contents: WebContents | null | undefined,
  extensionId: string,
  anchor?: BrowserExtensionsMenuAnchor,
): Promise<OperationResult<{ active: boolean }>> {
  await ensureBrowserExtensionsLoaded();
  const loaded = [...loadedByPath.values()].find((item) => item.id === extensionId);
  if (!loaded) return failure('NOT_FOUND', tBrowser('extensions.empty'));
  const info = readExtensionManifest(loaded.path);

  if (info?.actionPopup) {
    const darkReader = isDarkReaderExtension(info.name, loaded.path);
    // Dark Reader: left-click toggles enabled in chrome.storage (popup UI alone often
    // does not persist under Electron). Preference is also saved for the next launch.
    if (darkReader) {
      const installId = installIdFromExtensionPath(loaded.path);
      const remembered = installId ? await browserExtensionActiveStore().get(installId) : undefined;
      const stored = await readExtensionStorageFlag(extensionId, info.actionPopup, 'enabled');
      const onPage = contents && !contents.isDestroyed()
        ? await isExtensionActiveInPage(contents, extensionId, { darkReader: true })
        : false;
      const currentlyOn = remembered ?? stored ?? onPage;
      const next = !currentlyOn;
      await writeExtensionStorageFlag(extensionId, info.actionPopup, 'enabled', next);
      await rememberPreferredActive(loaded.path, next);
      if (contents && !contents.isDestroyed()) setExtensionActive(contents, extensionId, next);
      return success({ active: next });
    }

    const open = popupByExtensionId.get(extensionId);
    if (open && !open.isDestroyed()) {
      closeExtensionPopup(extensionId);
    } else {
      if (contents && !contents.isDestroyed()) {
        const owner = getMainWindow();
        const extensions = ensureChromeExtensions();
        if (owner && !owner.isDestroyed()) {
          try { extensions.addTab(contents, owner); } catch { /* already tracked */ }
          extensions.selectTab(contents);
        }
      }
      try {
        await openExtensionPopup(extensionId, info.actionPopup, anchor);
      } catch (error) {
        return failure('UNKNOWN', error instanceof Error ? error.message : tBrowser('extensions.loadFailed'));
      }
    }
    const active = contents && !contents.isDestroyed()
      ? (isTrackedActive(contents, extensionId) || await isExtensionActiveInPage(contents, extensionId))
      : false;
    return success({ active });
  }

  if (!contents || contents.isDestroyed()) return failure('NOT_FOUND', tBrowser('notFound'));
  const pageUrl = contents.getURL();
  if (!pageUrl || pageUrl === 'about:blank' || !/^(https?:|file:)/i.test(pageUrl)) {
    return failure('INVALID_ARGUMENT', tBrowser('extensions.needPage'));
  }

  const owner = getMainWindow();
  const extensions = ensureChromeExtensions();
  if (owner && !owner.isDestroyed()) {
    try { extensions.addTab(contents, owner); } catch { /* already tracked */ }
    extensions.selectTab(contents);
  }

  // ECE fires action.onClicked, but not chrome.scripting (EasyClick injects via scripting).
  // For extensions that ship toolbar/inject.js, toggle that script from main — minimal getURL only.
  const injectRelative = info?.actionInjectScripts[0];
  if (injectRelative) {
    try {
      // Explicit toolbar click: turning on should reveal the floating bar (Chrome-like).
      const active = await toggleToolbarInject(contents, loaded, extensionId, injectRelative, { revealToolbar: true });
      await rememberPreferredActive(loaded.path, active);
      return success({ active });
    } catch (error) {
      return failure('UNKNOWN', error instanceof Error ? error.message : tBrowser('extensions.loadFailed'));
    }
  }

  const zoom = owner && !owner.isDestroyed() ? owner.webContents.getZoomFactor() : 1;
  const scale = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const scaledAnchor = anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y)
    ? { x: Math.round(anchor.x * scale), y: Math.round(anchor.y * scale) }
    : undefined;

  try {
    activateChromeBrowserAction(extensionId, contents, scaledAnchor);
  } catch (error) {
    return failure('UNKNOWN', error instanceof Error ? error.message : tBrowser('extensions.loadFailed'));
  }

  const darkReader = isDarkReaderExtension(info?.name ?? '', loaded.path);
  const wasActive = isTrackedActive(contents, extensionId)
    || await isExtensionActiveInPage(contents, extensionId, { darkReader });
  const next = !wasActive;
  setExtensionActive(contents, extensionId, next);
  await rememberPreferredActive(loaded.path, next);
  return success({ active: next });
}

/**
 * Toggle an extension's own toolbar/inject.js in the guest page.
 * Needed because electron-chrome-extensions does not implement chrome.scripting.
 */
async function toggleToolbarInject(
  contents: WebContents,
  loaded: Extension,
  extensionId: string,
  injectRelative: string,
  options?: { revealToolbar?: boolean },
): Promise<boolean> {
  const revealToolbar = options?.revealToolbar !== false;
  const present = isTrackedActive(contents, extensionId) || await isExtensionActiveInPage(contents, extensionId);
  if (present) {
    const ejectPath = path.join(loaded.path, 'toolbar', 'eject.js');
    if (existsSync(ejectPath)) {
      await contents.executeJavaScript(readFileSync(ejectPath, 'utf8'), true);
    }
    await contents.executeJavaScript(
      `document.querySelectorAll('vis-bug, [data-easyview-extension=${JSON.stringify(extensionId)}]').forEach((node) => node.remove());
       document.querySelectorAll('link[data-easyview-extension-css=${JSON.stringify(extensionId)}]').forEach((node) => node.remove());
       document.getElementById('visbug-extension-bundle')?.remove();
       true`,
      true,
    );
    setExtensionActive(contents, extensionId, false);
    return false;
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

  const injectCode = readFileSync(path.join(loaded.path, injectRelative), 'utf8');
  const base = `chrome-extension://${extensionId}/`;
  // Only the APIs inject.js needs to load its own bundle from the extension package.
  const wrapped = [
    '(() => {',
    '  const chrome = {',
    '    runtime: {',
    `      getURL: (p) => ${JSON.stringify(base)} + String(p).replace(/^\\//, ''),`,
    '      sendMessage: () => Promise.resolve({}),',
    '      onMessage: { addListener() {} },',
    '    },',
    '  };',
    '  const browser = undefined;',
    injectCode,
    '  const node = document.querySelector("vis-bug");',
    `  if (node) node.dataset.easyviewExtension = ${JSON.stringify(extensionId)};`,
    `  ${buildToolbarVisibilityScript(revealToolbar)}`,
    '  return true;',
    '})()',
  ].join('\n');
  await contents.executeJavaScript(wrapped, true);
  setExtensionActive(contents, extensionId, true);
  return true;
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
          void activateBrowserExtension(contents, extensionId, anchor).then((result) => {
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
  const installId = installIdFromExtensionPath(loaded?.path ?? root);
  if (loaded) {
    try { browserSession().removeExtension(loaded.id); } catch { /* already gone */ }
    loadedByPath.delete(root);
  }
  await browserExtensionStore().forget(root);
  if (installId) await browserExtensionActiveStore().clear(installId).catch(() => undefined);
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
