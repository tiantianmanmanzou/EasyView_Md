import { Menu, type MenuItemConstructorOptions } from 'electron';
import { failure, success, getMainWindow } from '../host/desktopRuntime';
import type { OperationResult } from '@easyview/contracts';
import { tBrowser } from './browser.i18n';
import {
  browserBookmarkStore,
  type BookmarksBarVisibility,
  type BrowserBookmark,
} from './browserBookmarkStore';
import {
  importLocalBrowserBookmarkBar,
  importLocalBrowserBookmarkTrees,
  importLocalBrowserBookmarksWithPrompt,
  importedBookmarkUrls,
  localBrowserBookmarksBlocked,
  type ImportedBookmarkNode,
} from './localBrowserBookmarks';
import { normalizeHistoryUrl } from './browserUrlHistoryPolicy';
import { navigateBrowserTab, openBrowserTab } from './browserWorkflow';
import { tabRegistry } from '../host/desktopRuntime';
import type { DesktopBrowserTab } from '../../../contracts/workspace';

export type BrowserBookmarkNode =
  | {
    kind: 'link';
    id: string;
    url: string;
    title: string;
    source: BrowserBookmark['source'];
    addedAt?: number;
  }
  | {
    kind: 'folder';
    id: string;
    title: string;
    source: BrowserBookmark['source'];
    children: BrowserBookmarkNode[];
  };

export interface BrowserBookmarkList {
  items: BrowserBookmarkNode[];
  /** Chromium "Other bookmarks" folder children. */
  otherItems: BrowserBookmarkNode[];
  barVisibility: BookmarksBarVisibility;
  /** macOS blocked Chrome/Edge dirs; show import affordance. */
  importNeeded: boolean;
}

export type BrowserBookmarkMenuAction =
  | { action: 'open' }
  | { action: 'open-all' }
  | { action: 'edit' }
  | { action: 'delete' }
  | { action: 'none' };

function folderId(source: string, pathParts: string[]): string {
  return `${source}\u001f${pathParts.join('\u001f')}`;
}

function collectLinkUrls(nodes: BrowserBookmarkNode[], into: string[] = []): string[] {
  for (const node of nodes) {
    if (node.kind === 'link') into.push(node.url);
    else collectLinkUrls(node.children, into);
  }
  return into;
}

async function mapImportedNode(
  node: ImportedBookmarkNode,
  pathParts: string[],
): Promise<BrowserBookmarkNode | null> {
  const store = browserBookmarkStore();
  if (node.kind === 'link') {
    if (await store.isUrlHidden(node.url)) return null;
    const title = (await store.titleOverride(node.url)) || node.title;
    return {
      kind: 'link',
      id: node.url,
      url: node.url,
      title,
      source: node.source,
      addedAt: 0,
    };
  }
  const id = folderId(node.source, [...pathParts, node.title]);
  if (await store.isFolderHidden(id)) return null;
  const children: BrowserBookmarkNode[] = [];
  for (const child of node.children) {
    const mapped = await mapImportedNode(child, [...pathParts, node.title]);
    if (mapped) children.push(mapped);
  }
  const title = (await store.folderTitleOverride(id)) || node.title;
  return {
    kind: 'folder',
    id,
    title,
    source: node.source,
    children,
  };
}

/** Bookmarks bar: Chromium bookmark_bar tree + EasyView-owned links not already present. */
export async function listBrowserBookmarks(): Promise<OperationResult<BrowserBookmarkList>> {
  try {
    const store = browserBookmarkStore();
    const [local, trees, blocked, barVisibility] = await Promise.all([
      store.list(),
      importLocalBrowserBookmarkTrees(false).catch((error) => {
        console.warn('[EasyView_Md] importLocalBrowserBookmarkTrees failed:', error);
        return { bar: [] as ImportedBookmarkNode[], other: [] as ImportedBookmarkNode[] };
      }),
      localBrowserBookmarksBlocked().catch(() => false),
      store.getBarVisibility(),
    ]);
    const items: BrowserBookmarkNode[] = [];
    for (const node of trees.bar) {
      const mapped = await mapImportedNode(node, []);
      if (mapped) items.push(mapped);
    }
    const otherItems: BrowserBookmarkNode[] = [];
    for (const node of trees.other) {
      const mapped = await mapImportedNode(node, ['other']);
      if (mapped) otherItems.push(mapped);
    }
    const present = new Set([
      ...collectLinkUrls(items),
      ...collectLinkUrls(otherItems),
    ]);
    for (const entry of local) {
      if (present.has(entry.url) || await store.isUrlHidden(entry.url)) continue;
      present.add(entry.url);
      const title = (await store.titleOverride(entry.url)) || entry.title;
      items.push({
        kind: 'link',
        id: entry.url,
        url: entry.url,
        title,
        source: entry.source,
        addedAt: entry.addedAt,
      });
    }
    return success({
      items,
      otherItems,
      barVisibility,
      importNeeded: blocked && trees.bar.length === 0 && trees.other.length === 0,
    });
  } catch (error) {
    console.warn('[EasyView_Md] Failed to list browser bookmarks:', error);
    return success({ items: [], otherItems: [], barVisibility: 'always', importNeeded: false });
  }
}

export async function getBookmarksBarVisibility(): Promise<OperationResult<BookmarksBarVisibility>> {
  return success(await browserBookmarkStore().getBarVisibility());
}

export async function setBookmarksBarVisibility(
  visibility: BookmarksBarVisibility,
): Promise<OperationResult<BookmarksBarVisibility>> {
  if (visibility !== 'always' && visibility !== 'never' && visibility !== 'new-tab') {
    return failure('INVALID_ARGUMENT', tBrowser('invalidAddress'));
  }
  return success(await browserBookmarkStore().setBarVisibility(visibility));
}

/** Bookmark every open browser tab that has a real URL (skip blanks / duplicates). */
export async function bookmarkAllOpenBrowserTabs(): Promise<OperationResult<number>> {
  const tabs = tabRegistry.snapshot().groups
    .flatMap((group) => group.tabs)
    .filter((tab): tab is DesktopBrowserTab => tab.kind === 'browser');
  const store = browserBookmarkStore();
  const imported = await importedBookmarkUrls().catch(() => new Set<string>());
  let added = 0;
  const seen = new Set<string>();
  for (const tab of tabs) {
    const url = normalizeHistoryUrl(tab.url);
    if (!url || url === 'about:blank' || seen.has(url)) continue;
    seen.add(url);
    if (await store.has(url) || await store.isUrlHidden(url) || imported.has(url)) continue;
    await store.add(url, tab.title || tab.fileName || url);
    added += 1;
  }
  return success(added);
}

export async function isBrowserBookmarked(url: string): Promise<OperationResult<boolean>> {
  const normalized = normalizeHistoryUrl(url);
  if (!normalized) return success(false);
  const store = browserBookmarkStore();
  if (await store.isUrlHidden(normalized)) return success(false);
  if (await store.has(normalized)) return success(true);
  const urls = await importedBookmarkUrls().catch(() => new Set<string>());
  return success(urls.has(normalized));
}

export async function toggleBrowserBookmark(
  url: string,
  title = '',
): Promise<OperationResult<{ bookmarked: boolean; bookmark?: BrowserBookmark }>> {
  const normalized = normalizeHistoryUrl(url);
  if (!normalized) return failure('INVALID_ARGUMENT', tBrowser('invalidAddress'));
  const store = browserBookmarkStore();
  const imported = await importedBookmarkUrls().catch(() => new Set<string>());
  const bookmarked = !(await store.isUrlHidden(normalized))
    && ((await store.has(normalized)) || imported.has(normalized));
  if (bookmarked) {
    await store.remove(normalized);
    return success({ bookmarked: false });
  }
  const bookmark = await store.add(normalized, title.trim() || normalized, 'easyview');
  if (!bookmark) return failure('INVALID_ARGUMENT', tBrowser('invalidAddress'));
  return success({ bookmarked: true, bookmark });
}

export async function updateBrowserBookmark(
  oldUrl: string,
  next: { url: string; title: string },
): Promise<OperationResult<BrowserBookmark>> {
  const bookmark = await browserBookmarkStore().update(oldUrl, next);
  if (!bookmark) return failure('INVALID_ARGUMENT', tBrowser('invalidAddress'));
  return success(bookmark);
}

export async function deleteBrowserBookmark(url: string): Promise<OperationResult<boolean>> {
  const removed = await browserBookmarkStore().remove(url);
  return removed ? success(true) : failure('NOT_FOUND', tBrowser('bookmarkNotFound'));
}

export async function renameBrowserBookmarkFolder(
  folderId: string,
  title: string,
): Promise<OperationResult<boolean>> {
  const ok = await browserBookmarkStore().renameFolder(folderId, title);
  return ok ? success(true) : failure('INVALID_ARGUMENT', tBrowser('invalidAddress'));
}

export async function deleteBrowserBookmarkFolder(folderId: string): Promise<OperationResult<boolean>> {
  const ok = await browserBookmarkStore().hideFolder(folderId);
  return ok ? success(true) : failure('NOT_FOUND', tBrowser('bookmarkNotFound'));
}

export async function clearBrowserBookmarks(): Promise<OperationResult<boolean>> {
  await browserBookmarkStore().clearAll();
  return success(true);
}

/** Warm the local Chromium bookmark cache (no permission prompt). */
export async function refreshLocalBrowserBookmarks(): Promise<OperationResult<number>> {
  try {
    const imported = await importLocalBrowserBookmarkBar(true);
    return success(imported.length);
  } catch (error) {
    console.warn('[EasyView_Md] Failed to refresh local browser bookmarks:', error);
    return success(0);
  }
}

/** Prompt for macOS access, then import Chromium bookmarks. */
export async function importBrowserBookmarksInteractive(): Promise<OperationResult<number>> {
  try {
    const imported = await importLocalBrowserBookmarksWithPrompt();
    return success(imported.length);
  } catch (error) {
    console.warn('[EasyView_Md] Failed to import browser bookmarks:', error);
    return failure('UNKNOWN', error instanceof Error ? error.message : tBrowser('bookmarkNotFound'));
  }
}

function menuFromNodes(
  nodes: BrowserBookmarkNode[],
  tabId: string,
): MenuItemConstructorOptions[] {
  const template: MenuItemConstructorOptions[] = [];
  for (const node of nodes) {
    if (node.kind === 'link') {
      template.push({
        label: node.title || node.url,
        click: () => { void navigateBrowserTab(tabId, node.url); },
      });
      continue;
    }
    template.push({
      label: node.title,
      submenu: node.children.length > 0
        ? menuFromNodes(node.children, tabId)
        : [{ label: tBrowser('bookmarks.emptyFolder'), enabled: false }],
    });
  }
  return template;
}

function popupMenu(
  menu: Menu,
  anchor?: { x: number; y: number },
  onClose?: () => void,
): void {
  const owner = getMainWindow();
  const options: Electron.PopupOptions = { callback: onClose };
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

/** Open a folder's children as a native menu (supports nested folders). */
export async function showBrowserBookmarkFolderMenu(
  tabId: string,
  children: BrowserBookmarkNode[],
  anchor?: { x: number; y: number },
): Promise<OperationResult<{ action: 'none' }>> {
  if (!tabId) return failure('INVALID_ARGUMENT', tBrowser('notFound'));
  const menu = Menu.buildFromTemplate(
    children.length > 0
      ? menuFromNodes(children, tabId)
      : [{ label: tBrowser('bookmarks.emptyFolder'), enabled: false }],
  );
  popupMenu(menu, anchor);
  return success({ action: 'none' });
}

/** Native context menu for a bookmarks-bar item (Chrome-like). */
export async function showBrowserBookmarkItemMenu(
  tabId: string,
  item: BrowserBookmarkNode,
  anchor?: { x: number; y: number },
): Promise<OperationResult<BrowserBookmarkMenuAction>> {
  if (!tabId) return failure('INVALID_ARGUMENT', tBrowser('notFound'));

  return await new Promise((resolve) => {
    let settled = false;
    let actionStarted = false;
    const finish = (result: OperationResult<BrowserBookmarkMenuAction>): void => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const template: MenuItemConstructorOptions[] = [];
    if (item.kind === 'link') {
      template.push(
        {
          label: tBrowser('bookmarks.open'),
          click: () => {
            actionStarted = true;
            void navigateBrowserTab(tabId, item.url).finally(() => finish(success({ action: 'open' })));
          },
        },
        {
          label: tBrowser('bookmarks.edit'),
          click: () => {
            actionStarted = true;
            finish(success({ action: 'edit' }));
          },
        },
        { type: 'separator' },
        {
          label: tBrowser('bookmarks.delete'),
          click: () => {
            actionStarted = true;
            void deleteBrowserBookmark(item.url).then((result) => {
              if (!result.ok) {
                finish(result);
                return;
              }
              finish(success({ action: 'delete' }));
            });
          },
        },
      );
    } else {
      const urls = collectLinkUrls(item.children);
      template.push(
        {
          label: tBrowser('bookmarks.openAll'),
          enabled: urls.length > 0,
          click: () => {
            actionStarted = true;
            void (async () => {
              const limit = urls.slice(0, 15);
              for (const url of limit) await openBrowserTab({ url, notify: false });
              finish(success({ action: 'open-all' }));
            })();
          },
        },
        {
          label: tBrowser('bookmarks.edit'),
          click: () => {
            actionStarted = true;
            finish(success({ action: 'edit' }));
          },
        },
        { type: 'separator' },
        {
          label: tBrowser('bookmarks.delete'),
          click: () => {
            actionStarted = true;
            void deleteBrowserBookmarkFolder(item.id).then((result) => {
              if (!result.ok) {
                finish(result);
                return;
              }
              finish(success({ action: 'delete' }));
            });
          },
        },
      );
    }

    const menu = Menu.buildFromTemplate(template);
    popupMenu(menu, anchor, () => {
      setTimeout(() => {
        if (!actionStarted) finish(success({ action: 'none' }));
      }, 0);
    });
  });
}
