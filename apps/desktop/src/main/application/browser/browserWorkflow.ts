import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, shell } from 'electron';
import type { OperationResult } from '@easyview/contracts';
import type { DesktopTabSnapshot } from '../../../contracts';
import {
  failure,
  getContextWindow,
  getMainWindow,
  getWindowContext,
  publishMenuCommand,
  runInWindowContext,
  sendToWindow,
  success,
  syncTabState,
  tabRegistry,
  tabSnapshot,
} from '../host/desktopRuntime';
import type { DesktopWindowContext } from '../host/windowContext';
import { tBrowser } from './browser.i18n';
import {
  browserTabFileName,
  isBrowserDocumentUrl,
  parseBrowserAddress,
  type BrowserBounds,
  type BrowserGuestShortcut,
} from './browserPolicy';
import {
  closeBrowserFindOverlayForTabs,
  openBrowserFindOverlay,
  raiseBrowserFindOverlay,
  rememberBrowserFindBounds,
  syncBrowserFindOverlayMatch,
} from './browserFindOverlay';
import {
  hideBrowserOmniboxOverlayForTabs,
  raiseBrowserOmniboxOverlay,
} from './browserOmniboxOverlay';
import {
  browserDownloadsDirectory,
  BrowserViewService,
  findBrowserViewService,
  type BrowserLayoutRequest,
  type BrowserViewState,
} from './BrowserViewService';
import { clearBrowserBrowsingData } from './browserBrowsingData';
import { bookmarkAllOpenBrowserTabs, toggleBrowserBookmark } from './browserBookmarks';
import { setChromeExtensionsTabHooks } from './browserChromeExtensions';
import { ensureBrowserExtensionsLoaded } from './browserExtensions';
import { recordBrowserUrlVisit } from './browserUrlHistory';

const services = new WeakMap<DesktopWindowContext, BrowserViewService>();

setChromeExtensionsTabHooks({
  async createTab(details) {
    const url = details.url && isBrowserDocumentUrl(details.url) ? details.url : 'about:blank';
    const result = await openBrowserTab({ url });
    if (!result.ok) throw new Error(result.message);
    const tab = tabRegistry.active();
    const window = getContextWindow() ?? getMainWindow();
    if (!tab || tab.kind !== 'browser' || !window || window.isDestroyed()) {
      throw new Error('Failed to create browser tab for extension');
    }
    const contents = getBrowserWebContents(tab.id);
    if (!contents || contents.isDestroyed()) {
      throw new Error('Failed to resolve browser tab contents for extension');
    }
    return [contents, window];
  },
  selectTab(tab) {
    const views = findBrowserViewService(tab);
    const tabId = views?.findTabIdByWebContents(tab);
    if (!tabId) return;
    tabRegistry.activate(tabId);
    syncTabState();
  },
  removeTab(tab) {
    const views = findBrowserViewService(tab);
    const tabId = views?.findTabIdByWebContents(tab);
    if (!tabId) return;
    void import('../document/documentWorkflow').then(({ closeTab }) => {
      void closeTab(tabId);
    });
  },
});

export interface OpenBrowserRequest {
  url?: string;
  relativePath?: string;
  id?: string;
  groupId?: string;
  /** Load the address in the current browser tab instead of opening another one. */
  reuse?: boolean;
  notify?: boolean;
}

function browserViews(): BrowserViewService {
  const context = getWindowContext();
  const existing = services.get(context);
  if (existing) return existing;
  void ensureBrowserExtensionsLoaded();
  const inOwner = <T>(operation: () => T): T => runInWindowContext(context, operation);
  const created = new BrowserViewService({
    getWindow: () => context.window,
    zoomFactor: () => {
      const window = context.window;
      if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return 1;
      return window.webContents.getZoomFactor();
    },
    sendState: (state) => inOwner(() => publishBrowserState(state)),
    onPopup: (openerTabId, decision) => inOwner(() => {
      if (decision.action === 'new-tab') void openBrowserTab({ url: decision.url });
      else if (decision.action === 'reuse') void navigateBrowserTab(openerTabId, decision.url);
      else browserViews().download(openerTabId, decision.url);
    }),
    onShortcut: (tabId, command) => inOwner(() => { void handleBrowserGuestShortcut(tabId, command); }),
    onFoundInPage: (result) => inOwner(() => {
      syncBrowserFindOverlayMatch(result);
      sendToWindow('browser.foundInPage', result);
    }),
    downloadsDirectory: browserDownloadsDirectory,
    preferSaveDialog: () => process.env.EASYVIEW_E2E_BACKGROUND !== '1',
  });
  services.set(context, created);
  return created;
}

function publishBrowserChromeCommand(
  tabId: string,
  command: 'focusAddress' | 'find' | 'refreshBookmarks',
): void {
  sendToWindow('browser.chromeCommand', { tabId, command });
}

export async function handleBrowserGuestShortcut(tabId: string, command: BrowserGuestShortcut): Promise<void> {
  switch (command) {
    case 'openBrowser':
      publishMenuCommand('openBrowser');
      return;
    case 'openCommandPalette':
      publishMenuCommand('openCommandPalette');
      return;
    case 'newTab':
      await openBrowserTab();
      return;
    case 'closeTab': {
      const tab = tabRegistry.get(tabId) ?? tabRegistry.active();
      if (!tab) return;
      const { closeTab } = await import('../document/documentWorkflow');
      await closeTab(tab.id);
      return;
    }
    case 'newWindow': {
      const { createNewWindow } = await import('../window/windowService');
      await createNewWindow();
      return;
    }
    case 'reload':
      goBrowser(tabId, 'reload');
      return;
    case 'hardReload':
      goBrowser(tabId, 'hardReload');
      return;
    case 'focusAddress':
      publishBrowserChromeCommand(tabId, 'focusAddress');
      return;
    case 'back':
      goBrowser(tabId, 'back');
      return;
    case 'forward':
      goBrowser(tabId, 'forward');
      return;
    case 'zoomIn':
      zoomBrowserPage(tabId, 1);
      return;
    case 'zoomOut':
      zoomBrowserPage(tabId, -1);
      return;
    case 'zoomReset':
      zoomBrowserPage(tabId, 0);
      return;
    case 'find':
      openBrowserFindOverlay(tabId);
      return;
    case 'print': {
      const contents = getBrowserWebContents(tabId);
      if (contents && !contents.isDestroyed()) contents.print({});
      return;
    }
    case 'downloads':
      await shell.openPath(app.getPath('downloads'));
      return;
    case 'clearBrowsingData':
      await clearBrowserBrowsingData();
      return;
    case 'bookmarkTab': {
      const tab = tabRegistry.get(tabId);
      if (!tab || tab.kind !== 'browser') return;
      const url = tab.url;
      if (!url || url === 'about:blank') return;
      await toggleBrowserBookmark(url, tab.title || tab.fileName || url);
      publishBrowserChromeCommand(tabId, 'refreshBookmarks');
      return;
    }
    case 'bookmarkAllTabs':
      await bookmarkAllOpenBrowserTabs();
      publishBrowserChromeCommand(tabId, 'refreshBookmarks');
      return;
    default:
      return;
  }
}

function publishBrowserState(state: BrowserViewState): void {
  sendToWindow('browser.state', state);
  const updated = tabRegistry.updateBrowser(state.tabId, {
    url: state.url || 'about:blank',
    title: state.title,
    fileName: browserTabFileName(state.url || 'about:blank', state.title, tBrowser('newTab')),
    loading: state.loading,
    canGoBack: state.canGoBack,
    canGoForward: state.canGoForward,
  });
  if (updated?.labelChanged) syncTabState();
  if (!state.loading && state.url && state.url !== 'about:blank') {
    void recordBrowserUrlVisit(state.url, state.title);
  }
}

export async function resolveBrowserAddress(input: string): Promise<string | null> {
  const parsed = parseBrowserAddress(input);
  if (!parsed) return null;
  if (parsed.kind === 'url') return parsed.url;
  let filePath = parsed.path;
  if (filePath.startsWith('~/')) filePath = path.join(os.homedir(), filePath.slice(2));
  return pathToFileURL(path.resolve(filePath)).href;
}

export async function openBrowserTab(request: OpenBrowserRequest = {}): Promise<OperationResult<DesktopTabSnapshot>> {
  const notify = request.notify !== false;
  const url = request.url ?? 'about:blank';
  if (!isBrowserDocumentUrl(url)) return failure('INVALID_ARGUMENT', tBrowser('invalidAddress'));
  const views = browserViews();
  if (request.reuse) {
    const active = tabRegistry.active();
    if (active?.kind === 'browser') return navigateBrowserTab(active.id, url);
  }
  if (url !== 'about:blank') {
    const groupId = request.groupId;
    const existing = tabRegistry.findBrowser(url, request.relativePath, groupId);
    if (existing) {
      tabRegistry.activate(existing.id);
      views.ensure(existing.id, existing.url);
      return success(notify ? syncTabState() : tabSnapshot());
    }
  }
  const fileName = browserTabFileName(url, undefined, tBrowser('newTab'));
  const tab = tabRegistry.openBrowser({
    id: request.id,
    url,
    fileName,
    title: fileName,
    relativePath: request.relativePath,
    groupId: request.groupId,
  });
  views.ensure(tab.id, url);
  return success(notify ? syncTabState() : tabSnapshot());
}

export async function navigateBrowserTab(tabId: string, address: string): Promise<OperationResult<DesktopTabSnapshot>> {
  const tab = tabRegistry.get(tabId);
  if (tab?.kind !== 'browser') return failure('NOT_FOUND', tBrowser('notFound'));
  const url = await resolveBrowserAddress(address);
  if (!url) return failure('INVALID_ARGUMENT', tBrowser('invalidAddress'));
  browserViews().navigate(tabId, url);
  tabRegistry.updateBrowser(tabId, {
    url,
    loading: true,
    fileName: browserTabFileName(url, undefined, tBrowser('newTab')),
    title: '',
  });
  return success(syncTabState());
}

export function getBrowserWebContents(tabId: string): Electron.WebContents | null {
  return browserViews().getWebContents(tabId);
}

export function goBrowser(tabId: string, direction: 'back' | 'forward' | 'reload' | 'hardReload'): OperationResult<boolean> {
  const tab = tabRegistry.get(tabId);
  if (tab?.kind !== 'browser') return failure('NOT_FOUND', tBrowser('notFound'));
  browserViews().go(tabId, direction);
  return success(true);
}

/** Zoom the guest page only (not the EasyView window chrome). `delta` 0 resets to 100%; otherwise sign selects in/out by 5%. */
export function zoomBrowserPage(tabId: string, delta: number): OperationResult<number> {
  const tab = tabRegistry.get(tabId);
  if (tab?.kind !== 'browser') return failure('NOT_FOUND', tBrowser('notFound'));
  if (!Number.isFinite(delta)) return failure('INVALID_ARGUMENT', tBrowser('invalidAddress'));
  const factor = browserViews().zoomPage(tabId, delta);
  if (factor === null) return failure('NOT_FOUND', tBrowser('notFound'));
  return success(factor);
}

export interface FindInBrowserPageOptions {
  forward?: boolean;
  findNext?: boolean;
}

/** Find text in the guest page. Empty query clears the current find session. */
export function findInBrowserPage(
  tabId: string,
  query: string,
  options?: FindInBrowserPageOptions,
): OperationResult<boolean> {
  const tab = tabRegistry.get(tabId);
  if (tab?.kind !== 'browser') return failure('NOT_FOUND', tBrowser('notFound'));
  const contents = getBrowserWebContents(tabId);
  if (!contents || contents.isDestroyed()) return failure('NOT_FOUND', tBrowser('notFound'));
  const text = query.trim();
  if (!text) {
    contents.stopFindInPage('clearSelection');
    return success(false);
  }
  contents.findInPage(text, {
    forward: options?.forward !== false,
    findNext: options?.findNext === true,
  });
  return success(true);
}

export function applyBrowserLayout(request: BrowserLayoutRequest): void {
  const views = services.get(getWindowContext());
  if (!views) return;
  for (const entry of request.views) {
    const tab = tabRegistry.get(entry.tabId);
    if (tab?.kind === 'browser') views.ensure(tab.id, tab.url);
    rememberBrowserFindBounds(entry.tabId, entry.bounds);
  }
  views.applyLayout(request);
  raiseBrowserFindOverlay();
  raiseBrowserOmniboxOverlay();
}

export function releaseBrowserTabs(tabIds: readonly string[]): void {
  services.get(getWindowContext())?.closeTabs(tabIds);
  closeBrowserFindOverlayForTabs(tabIds);
  hideBrowserOmniboxOverlayForTabs(tabIds);
}

export function retargetBrowserFile(oldRelativePath: string, nextRelativePath: string, fileName: string, filePath: string): void {
  const url = pathToFileURL(filePath).href;
  const ids = tabRegistry.renameBrowser(oldRelativePath, nextRelativePath, fileName, url);
  const views = services.get(getWindowContext());
  for (const id of ids) views?.navigate(id, url);
}

export function disposeBrowserViews(): void {
  const context = getWindowContext();
  services.get(context)?.dispose();
  services.delete(context);
  void import('./browserOmniboxOverlay').then(({ disposeBrowserOmniboxOverlay }) => {
    disposeBrowserOmniboxOverlay();
  });
}

export function isBrowserLayout(value: unknown): value is BrowserLayoutRequest {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as { obscured?: unknown; views?: unknown };
  if (typeof record.obscured !== 'boolean' || !Array.isArray(record.views)) return false;
  return record.views.every((entry) => {
    if (typeof entry !== 'object' || entry === null) return false;
    const view = entry as { tabId?: unknown; bounds?: unknown };
    return typeof view.tabId === 'string' && (view.bounds === null || isBounds(view.bounds));
  });
}

function isBounds(value: unknown): value is BrowserBounds {
  if (typeof value !== 'object' || value === null) return false;
  const bounds = value as Record<string, unknown>;
  return (['x', 'y', 'width', 'height'] as const).every((key) => typeof bounds[key] === 'number' && Number.isFinite(bounds[key]));
}
