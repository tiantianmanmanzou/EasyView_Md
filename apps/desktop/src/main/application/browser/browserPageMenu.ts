/**
 * Chrome-style page menu (⋮) for the built-in browser toolbar.
 */

import { app, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import { failure, getMainWindow, success } from '../host/desktopRuntime';
import type { OperationResult } from '@easyview/contracts';
import { tBrowser } from './browser.i18n';
import { FEEDBACK_REPO_URL } from '../help/feedbackLinks';
import { createNewWindow } from '../window/windowService';
import { getBrowserWebContents, navigateBrowserTab, openBrowserTab, zoomBrowserPage } from './browserWorkflow';
import { suggestBrowserUrls } from './browserUrlHistory';
import {
  bookmarkAllOpenBrowserTabs,
  importBrowserBookmarksInteractive,
  isBrowserBookmarked,
  listBrowserBookmarks,
  setBookmarksBarVisibility,
  toggleBrowserBookmark,
  type BrowserBookmarkNode,
} from './browserBookmarks';
import type { BookmarksBarVisibility } from './browserBookmarkStore';
import { clearBrowserBrowsingData } from './browserBrowsingData';
import { showBrowserExtensionsMenu } from './browserExtensions';

export interface BrowserPageMenuAnchor {
  x: number;
  y: number;
}

export type BrowserPageMenuResult =
  | { action: 'none' }
  | { action: 'bookmark-changed'; bookmarked: boolean }
  | { action: 'import-bookmarks' }
  | { action: 'bookmarks-bar-changed' }
  | { action: 'extensions' }
  | { action: 'find' };

function popupNativeMenu(
  menu: Electron.Menu,
  owner: Electron.BrowserWindow | null | undefined,
  anchor: BrowserPageMenuAnchor | undefined,
  onClosed: () => void,
): void {
  const options: Electron.PopupOptions = { callback: onClosed };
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

function bookmarkSubmenu(
  nodes: BrowserBookmarkNode[],
  tabId: string,
  depth = 0,
): MenuItemConstructorOptions[] {
  if (depth > 6) return [];
  const items: MenuItemConstructorOptions[] = [];
  for (const node of nodes.slice(0, 40)) {
    if (node.kind === 'link') {
      items.push({
        label: node.title || node.url,
        click: () => { void navigateBrowserTab(tabId, node.url); },
      });
      continue;
    }
    items.push({
      label: node.title,
      submenu: node.children.length > 0
        ? bookmarkSubmenu(node.children, tabId, depth + 1)
        : [{ label: tBrowser('bookmarks.emptyFolder'), enabled: false }],
    });
  }
  return items;
}

function buildBookmarksSubmenu(input: {
  tabId: string;
  page: { url: string; title: string };
  isBookmarked: boolean;
  barVisibility: BookmarksBarVisibility;
  bookmarkItems: BrowserBookmarkNode[];
  otherItems: BrowserBookmarkNode[];
  finish: (result: OperationResult<BrowserPageMenuResult>) => void;
  markAction: () => void;
}): MenuItemConstructorOptions[] {
  const { tabId, page, isBookmarked, barVisibility, bookmarkItems, otherItems, finish, markAction } = input;
  const setVisibility = (visibility: BookmarksBarVisibility): void => {
    markAction();
    void setBookmarksBarVisibility(visibility).then((result) => {
      if (!result.ok) {
        finish(result);
        return;
      }
      finish(success({ action: 'bookmarks-bar-changed' }));
    });
  };

  const items: MenuItemConstructorOptions[] = [
    {
      label: isBookmarked ? tBrowser('menu.removeBookmark') : tBrowser('menu.addBookmark'),
      accelerator: 'CmdOrCtrl+D',
      enabled: !!page.url && page.url !== 'about:blank',
      click: () => {
        markAction();
        void toggleBrowserBookmark(page.url, page.title).then((result) => {
          if (!result.ok) {
            finish(result);
            return;
          }
          finish(success({ action: 'bookmark-changed', bookmarked: result.value.bookmarked }));
        });
      },
    },
    {
      label: tBrowser('menu.bookmarkAllTabs'),
      accelerator: 'Shift+CmdOrCtrl+D',
      click: () => {
        markAction();
        void bookmarkAllOpenBrowserTabs().then((result) => {
          if (!result.ok) {
            finish(result);
            return;
          }
          finish(success({ action: 'bookmark-changed', bookmarked: true }));
        });
      },
    },
    { type: 'separator' },
    {
      label: tBrowser('menu.showBookmarksBar'),
      submenu: [
        {
          label: tBrowser('menu.bookmarksBarAlways'),
          type: 'radio',
          checked: barVisibility === 'always',
          click: () => setVisibility('always'),
        },
        {
          label: tBrowser('menu.bookmarksBarNever'),
          type: 'radio',
          checked: barVisibility === 'never',
          click: () => setVisibility('never'),
        },
        {
          label: tBrowser('menu.bookmarksBarNewTab'),
          type: 'radio',
          checked: barVisibility === 'new-tab',
          click: () => setVisibility('new-tab'),
        },
      ],
    },
    {
      label: tBrowser('menu.importBookmarks'),
      click: () => {
        markAction();
        void importBrowserBookmarksInteractive().then((result) => {
          if (!result.ok) {
            finish(result);
            return;
          }
          finish(success({ action: 'import-bookmarks' }));
        });
      },
    },
  ];

  if (bookmarkItems.length > 0 || otherItems.length > 0) {
    items.push({ type: 'separator' });
  }
  if (bookmarkItems.length > 0) {
    items.push(
      { label: tBrowser('menu.bookmarksSection'), enabled: false },
      ...bookmarkSubmenu(bookmarkItems, tabId),
    );
  }
  if (otherItems.length > 0) {
    items.push({
      label: tBrowser('menu.otherBookmarks'),
      submenu: bookmarkSubmenu(otherItems, tabId),
    });
  }
  return items;
}

export async function showBrowserPageMenu(
  tabId: string,
  page: { url: string; title: string; zoomFactor: number },
  anchor?: BrowserPageMenuAnchor,
): Promise<OperationResult<BrowserPageMenuResult>> {
  if (!tabId) return failure('INVALID_ARGUMENT', tBrowser('notFound'));
  const owner = getMainWindow();
  const [history, bookmarks, bookmarked] = await Promise.all([
    suggestBrowserUrls('', 12),
    listBrowserBookmarks(),
    isBrowserBookmarked(page.url),
  ]);
  const historyItems = history.ok ? history.value : [];
  const bookmarkItems = bookmarks.ok ? bookmarks.value.items : [];
  const otherItems = bookmarks.ok ? bookmarks.value.otherItems : [];
  const barVisibility = bookmarks.ok ? bookmarks.value.barVisibility : 'always';
  const isBookmarked = bookmarked.ok && bookmarked.value;
  const zoomPercent = Math.round((page.zoomFactor || 1) * 100);

  return await new Promise((resolve) => {
    let settled = false;
    let actionStarted = false;
    const finish = (result: OperationResult<BrowserPageMenuResult>): void => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const markAction = (): void => { actionStarted = true; };

    const historySubmenu: MenuItemConstructorOptions[] = historyItems.length > 0
      ? historyItems.map((entry) => ({
        label: entry.title || entry.url,
        click: () => {
          markAction();
          void navigateBrowserTab(tabId, entry.url).finally(() => finish(success({ action: 'none' })));
        },
      }))
      : [{ label: tBrowser('menu.historyEmpty'), enabled: false }];

    const template: MenuItemConstructorOptions[] = [
      {
        label: tBrowser('menu.newTab'),
        accelerator: 'CmdOrCtrl+T',
        click: () => {
          markAction();
          void openBrowserTab().finally(() => finish(success({ action: 'none' })));
        },
      },
      {
        label: tBrowser('menu.newWindow'),
        accelerator: 'CmdOrCtrl+N',
        click: () => {
          markAction();
          void createNewWindow().finally(() => finish(success({ action: 'none' })));
        },
      },
      { type: 'separator' },
      {
        label: tBrowser('menu.history'),
        submenu: historySubmenu,
      },
      {
        label: tBrowser('menu.downloads'),
        accelerator: 'Alt+CmdOrCtrl+L',
        click: () => {
          markAction();
          void shell.openPath(app.getPath('downloads')).finally(() => finish(success({ action: 'none' })));
        },
      },
      {
        label: tBrowser('menu.bookmarks'),
        submenu: buildBookmarksSubmenu({
          tabId,
          page,
          isBookmarked,
          barVisibility,
          bookmarkItems,
          otherItems,
          finish,
          markAction,
        }),
      },
      {
        label: tBrowser('menu.extensions'),
        click: () => {
          markAction();
          void showBrowserExtensionsMenu(anchor).then((result) => {
            if (!result.ok) {
              finish(result);
              return;
            }
            finish(success({ action: 'extensions' }));
          });
        },
      },
      {
        label: tBrowser('menu.clearBrowsingData'),
        accelerator: 'CmdOrCtrl+Shift+Backspace',
        click: () => {
          markAction();
          void clearBrowserBrowsingData().finally(() => finish(success({ action: 'none' })));
        },
      },
      { type: 'separator' },
      {
        label: tBrowser('menu.zoom'),
        submenu: [
          {
            label: tBrowser('menu.zoomIn'),
            accelerator: 'CmdOrCtrl+=',
            click: () => {
              markAction();
              zoomBrowserPage(tabId, 1);
              finish(success({ action: 'none' }));
            },
          },
          {
            label: tBrowser('menu.zoomOut'),
            accelerator: 'CmdOrCtrl+-',
            click: () => {
              markAction();
              zoomBrowserPage(tabId, -1);
              finish(success({ action: 'none' }));
            },
          },
          {
            label: tBrowser('menu.zoomReset'),
            accelerator: 'CmdOrCtrl+0',
            click: () => {
              markAction();
              zoomBrowserPage(tabId, 0);
              finish(success({ action: 'none' }));
            },
          },
          { type: 'separator' },
          { label: tBrowser('menu.zoomCurrent', { percent: String(zoomPercent) }), enabled: false },
        ],
      },
      {
        label: tBrowser('menu.print'),
        accelerator: 'CmdOrCtrl+P',
        click: () => {
          markAction();
          const contents = getBrowserWebContents(tabId);
          if (contents && !contents.isDestroyed()) contents.print({});
          finish(success({ action: 'none' }));
        },
      },
      {
        label: tBrowser('menu.find'),
        accelerator: 'CmdOrCtrl+F',
        click: () => {
          markAction();
          void import('./browserFindOverlay').then(({ openBrowserFindOverlay }) => {
            openBrowserFindOverlay(tabId);
            finish(success({ action: 'none' }));
          });
        },
      },
      { type: 'separator' },
      {
        label: tBrowser('menu.help'),
        click: () => {
          markAction();
          void shell.openExternal(FEEDBACK_REPO_URL).finally(() => {
            finish(success({ action: 'none' }));
          });
        },
      },
    ];

    const menu = Menu.buildFromTemplate(template);
    popupNativeMenu(menu, owner, anchor, () => {
      setTimeout(() => {
        if (!actionStarted) finish(success({ action: 'none' }));
      }, 0);
    });
  });
}
