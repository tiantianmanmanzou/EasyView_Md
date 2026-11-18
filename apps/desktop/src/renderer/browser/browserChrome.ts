import type {
  DesktopBookmarksBarVisibility,
  DesktopBrowserApi,
  DesktopBrowserBookmarkNode,
  DesktopBrowserExtensionInfo,
  DesktopBrowserHistorySuggestion,
  DesktopBrowserState,
} from '../../contracts';
import { tDesktop } from '../desktopRenderer.i18n';

export interface BrowserChromeLabels {
  back: string;
  forward: string;
  reload: string;
  address: string;
  placeholder: string;
  loading: string;
  extensions: string;
  loadExtension: string;
  removeExtension: string;
  extensionAdded: string;
  zoomOut: string;
  zoomIn: string;
  zoomReset: string;
  bookmarkAdd: string;
  bookmarkRemove: string;
  bookmarksBar: string;
  importBookmarks: string;
  editBookmarkTitle: string;
  editBookmarkUrl: string;
  editFolderTitle: string;
  pageMenu: string;
  findPrompt: string;
}

let labels: BrowserChromeLabels = {
  back: 'Back',
  forward: 'Forward',
  reload: 'Reload',
  address: 'Address',
  placeholder: '',
  loading: 'Loading',
  extensions: 'Extensions',
  loadExtension: 'Load local browser extension…',
  removeExtension: 'Remove browser extension…',
  extensionAdded: 'Extension loaded.',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  zoomReset: 'Reset zoom',
  bookmarkAdd: 'Add bookmark',
  bookmarkRemove: 'Remove bookmark',
  bookmarksBar: 'Bookmarks bar',
  importBookmarks: 'Import Chrome bookmarks…',
  editBookmarkTitle: 'Bookmark name',
  editBookmarkUrl: 'Bookmark URL',
  editFolderTitle: 'Folder name',
  pageMenu: 'Page menu',
  findPrompt: 'Find in page',
};

let browserApi: DesktopBrowserApi | null = null;

function refreshExtensionTray(host: HTMLElement): void {
  const tray = host.querySelector<HTMLElement>('.desktop-browser-extension-tray');
  if (!tray || !browserApi) return;
  const tabId = host.dataset.tabId ?? '';
  void browserApi.listExtensions(tabId || undefined).then((result) => {
    if (!result?.ok) {
      tray.replaceChildren();
      return;
    }
    renderExtensionTray(tray, result.value, () => host.dataset.tabId ?? '', () => refreshExtensionTray(host));
  });
}

function refreshAllExtensionTrays(): void {
  for (const host of document.querySelectorAll<HTMLElement>('.desktop-browser-host')) {
    refreshExtensionTray(host);
  }
}

function shouldShowBookmarksBar(
  visibility: DesktopBookmarksBarVisibility,
  itemCount: number,
  importNeeded: boolean,
  pageUrl: string,
): boolean {
  if (visibility === 'never') return false;
  if (itemCount === 0 && !importNeeded) return false;
  if (visibility === 'new-tab') return !pageUrl || pageUrl === 'about:blank';
  return true;
}

function refreshBookmarksBar(host: HTMLElement): void {
  const bar = host.querySelector<HTMLElement>('.desktop-browser-bookmarks');
  if (!bar || !browserApi) return;
  void browserApi.listBookmarks().then((result) => {
    if (!result?.ok) {
      bar.replaceChildren();
      bar.hidden = true;
      return;
    }
    const pageUrl = currentBrowserUrl(host) || host.dataset.lastUrl || 'about:blank';
    const visible = shouldShowBookmarksBar(
      result.value.barVisibility,
      result.value.items.length,
      result.value.importNeeded,
      pageUrl,
    );
    if (!visible) {
      bar.replaceChildren();
      bar.hidden = true;
      refreshBookmarkStar(host);
      return;
    }
    renderBookmarksBar(
      bar,
      result.value.items,
      result.value.importNeeded,
      () => host.dataset.tabId ?? '',
      () => refreshBookmarksBar(host),
    );
    refreshBookmarkStar(host);
  });
}

function applyBookmarkStarState(star: HTMLButtonElement, on: boolean): void {
  star.dataset.on = on ? '1' : '0';
  star.disabled = false;
  star.title = on ? labels.bookmarkRemove : labels.bookmarkAdd;
  star.setAttribute('aria-label', on ? labels.bookmarkRemove : labels.bookmarkAdd);
  star.setAttribute('aria-pressed', on ? 'true' : 'false');
}

function currentBrowserUrl(host: HTMLElement): string {
  const address = host.querySelector<HTMLInputElement>('.desktop-browser-address');
  const typed = address?.value.trim() ?? '';
  if (typed && typed !== 'about:blank') return typed;
  const last = host.dataset.lastUrl ?? '';
  return last === 'about:blank' ? '' : last;
}

function refreshBookmarkStar(host: HTMLElement): void {
  const star = host.querySelector<HTMLButtonElement>('.desktop-browser-bookmark');
  if (!star) return;
  const url = currentBrowserUrl(host);
  if (!url) {
    applyBookmarkStarState(star, false);
    star.disabled = true;
    return;
  }
  if (!browserApi) {
    star.disabled = false;
    return;
  }
  void browserApi.isBookmarked(url).then((result) => {
    if (!result?.ok) return;
    applyBookmarkStarState(star, result.value);
  }).catch(() => {
    star.disabled = false;
  });
}

function refreshAllBookmarksUi(): void {
  for (const host of document.querySelectorAll<HTMLElement>('.desktop-browser-host')) {
    refreshBookmarksBar(host);
    refreshBookmarkStar(host);
  }
}

export function bindBrowserChrome(api: DesktopBrowserApi, nextLabels: BrowserChromeLabels): () => void {
  browserApi = api;
  labels = nextLabels;
  // Hosts may mount before bind (ActiveViewController); paint trays once API is ready.
  refreshAllExtensionTrays();
  void api.refreshLocalBookmarks().finally(() => refreshAllBookmarksUi());
  const subscription = api.onState((state) => {
    for (const host of document.querySelectorAll<HTMLElement>('.desktop-browser-host')) {
      if (host.dataset.tabId !== state.tabId) continue;
      const urlChanged = host.dataset.lastUrl !== state.url;
      const finished = host.dataset.loading === 'true' && !state.loading;
      applyBrowserState(host, state);
      // Re-check lit icons after navigation / load — Electron cannot observe chrome.action.setIcon.
      if (urlChanged || finished) refreshExtensionTray(host);
      if (urlChanged || finished) {
        refreshBookmarkStar(host);
        refreshBookmarksBar(host);
      }
    }
  });
  const chromeCommands = api.onChromeCommand((payload) => {
    const host = [...document.querySelectorAll<HTMLElement>('.desktop-browser-host')]
      .find((entry) => entry.dataset.tabId === payload.tabId);
    if (!host) return;
    if (payload.command === 'focusAddress') {
      const address = host.querySelector<HTMLInputElement>('.desktop-browser-address');
      if (!address) return;
      address.focus();
      address.select();
      return;
    }
    if (payload.command === 'find') {
      const query = window.prompt(labels.findPrompt, '');
      if (query === null) return;
      void api.findInPage(payload.tabId, query).then((result) => {
        if (result && !result.ok) window.alert(result.message);
      });
      return;
    }
    if (payload.command === 'refreshBookmarks') {
      refreshBookmarksBar(host);
      refreshBookmarkStar(host);
    }
  });
  return () => {
    subscription.unsubscribe();
    chromeCommands.unsubscribe();
    browserApi = null;
  };
}

export function mountBrowserChrome(host: HTMLElement): void {
  if (host.dataset.chrome === 'ready') return;
  host.dataset.chrome = 'ready';
  host.classList.add('desktop-browser-host');
  const bar = document.createElement('div');
  bar.className = 'desktop-browser-chrome';
  const back = chromeButton('back', labels.back, 'M14 8H4M7 4 3 8l4 4');
  const forward = chromeButton('forward', labels.forward, 'M2 8h10M9 4l4 4-4 4');
  const reload = chromeButton('reload', labels.reload, 'M14.5 8a6.5 6.5 0 1 1-1.5-4.1M14.5 2.5v3h-3');
  const pageMenu = document.createElement('button');
  pageMenu.type = 'button';
  pageMenu.className = 'desktop-browser-button desktop-browser-page-menu';
  pageMenu.dataset.action = 'page-menu';
  pageMenu.title = labels.pageMenu;
  pageMenu.setAttribute('aria-label', labels.pageMenu);
  pageMenu.setAttribute('aria-haspopup', 'menu');
  pageMenu.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="3.5" r="1.35"></circle><circle cx="8" cy="8" r="1.35"></circle><circle cx="8" cy="12.5" r="1.35"></circle></svg>';
  const extensionTray = document.createElement('div');
  extensionTray.className = 'desktop-browser-extension-tray';
  extensionTray.setAttribute('role', 'toolbar');
  extensionTray.setAttribute('aria-label', labels.extensions);
  const addressWrap = document.createElement('div');
  addressWrap.className = 'desktop-browser-address-wrap';
  const address = document.createElement('input');
  address.className = 'desktop-browser-address';
  address.type = 'text';
  address.spellcheck = false;
  address.autocomplete = 'off';
  address.placeholder = labels.placeholder;
  address.setAttribute('aria-label', labels.address);
  const bookmark = document.createElement('button');
  bookmark.type = 'button';
  bookmark.className = 'desktop-browser-bookmark';
  bookmark.dataset.on = '0';
  bookmark.title = labels.bookmarkAdd;
  bookmark.setAttribute('aria-label', labels.bookmarkAdd);
  bookmark.setAttribute('aria-pressed', 'false');
  bookmark.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2 9.7 5.7l3.8.6-2.75 2.68.65 3.8L8 11.1l-3.4 1.68.65-3.8L2.5 6.3l3.8-.6L8 2.2z"></path></svg>';
  const zoom = document.createElement('div');
  zoom.className = 'desktop-browser-zoom';
  zoom.setAttribute('role', 'group');
  const zoomOut = zoomButton('zoom-out', labels.zoomOut, 'out');
  const zoomLabel = document.createElement('button');
  zoomLabel.type = 'button';
  zoomLabel.className = 'desktop-browser-zoom-label';
  zoomLabel.title = labels.zoomReset;
  zoomLabel.setAttribute('aria-label', labels.zoomReset);
  zoomLabel.dataset.default = '1';
  zoomLabel.textContent = '100%';
  const zoomIn = zoomButton('zoom-in', labels.zoomIn, 'in');
  zoom.append(zoomOut, zoomLabel, zoomIn);
  addressWrap.append(address, bookmark, zoom);
  const loading = document.createElement('span');
  loading.className = 'desktop-browser-loading';
  loading.hidden = true;
  loading.textContent = labels.loading;
  const bookmarksBar = document.createElement('div');
  bookmarksBar.className = 'desktop-browser-bookmarks';
  bookmarksBar.setAttribute('role', 'toolbar');
  bookmarksBar.setAttribute('aria-label', labels.bookmarksBar);
  bookmarksBar.hidden = true;
  const slot = document.createElement('div');
  slot.className = 'desktop-browser-slot';
  // Extensions plug button is omitted; manage via ⋮ → 扩展程序. Tray still shows loaded icons.
  bar.append(back, forward, reload, addressWrap, loading, extensionTray, pageMenu);
  host.append(bar, bookmarksBar, slot);

  const tabId = (): string => host.dataset.tabId ?? '';
  refreshExtensionTray(host);
  refreshBookmarksBar(host);
  refreshBookmarkStar(host);
  back.addEventListener('click', () => { const id = tabId(); if (id) void browserApi?.back(id); });
  forward.addEventListener('click', () => { const id = tabId(); if (id) void browserApi?.forward(id); });
  reload.addEventListener('click', () => { const id = tabId(); if (id) void browserApi?.reload(id); });
  zoomOut.addEventListener('click', () => { const id = tabId(); if (id) void browserApi?.zoom(id, -1); });
  zoomIn.addEventListener('click', () => { const id = tabId(); if (id) void browserApi?.zoom(id, 1); });
  zoomLabel.addEventListener('click', () => { const id = tabId(); if (id) void browserApi?.zoom(id, 0); });
  bookmark.addEventListener('click', () => {
    const url = currentBrowserUrl(host);
    if (!url) return;
    if (!browserApi) {
      window.alert(tDesktop('browser.extensionNeedsTab'));
      return;
    }
    const title = host.dataset.lastTitle?.trim()
      || host.querySelector<HTMLInputElement>('.desktop-browser-address')?.value.trim()
      || url;
    bookmark.disabled = true;
    void browserApi.toggleBookmark(url, title).then((result) => {
      bookmark.disabled = false;
      if (!result) return;
      if (!result.ok) {
        window.alert(result.message);
        refreshBookmarkStar(host);
        return;
      }
      applyBookmarkStarState(bookmark, result.value.bookmarked);
      refreshBookmarksBar(host);
    }).catch((error: unknown) => {
      bookmark.disabled = false;
      window.alert(error instanceof Error ? error.message : String(error));
      refreshBookmarkStar(host);
    });
  });
  pageMenu.addEventListener('click', (event) => {
    event.preventDefault();
    const id = tabId();
    const api = browserApi;
    if (!id || !api) {
      window.alert(tDesktop('browser.extensionNeedsTab'));
      return;
    }
    const rect = pageMenu.getBoundingClientRect();
    const address = host.querySelector<HTMLInputElement>('.desktop-browser-address');
    const zoomLabelEl = host.querySelector<HTMLButtonElement>('.desktop-browser-zoom-label');
    const zoomText = zoomLabelEl?.textContent?.replace('%', '') ?? '100';
    const zoomFactor = Number(zoomText) / 100;
    void api.showPageMenu(id, {
      url: currentBrowserUrl(host) || address?.value.trim() || 'about:blank',
      title: host.dataset.lastTitle?.trim() || '',
      zoomFactor: Number.isFinite(zoomFactor) && zoomFactor > 0 ? zoomFactor : 1,
    }, {
      x: Math.round(rect.left),
      y: Math.round(rect.bottom + 2),
    }).then((result) => {
      if (!result) return;
      if (!result.ok) {
        window.alert(result.message);
        return;
      }
      if (result.value.action === 'bookmark-changed') {
        const star = host.querySelector<HTMLButtonElement>('.desktop-browser-bookmark');
        if (star) applyBookmarkStarState(star, result.value.bookmarked);
        refreshBookmarksBar(host);
        return;
      }
      if (result.value.action === 'import-bookmarks' || result.value.action === 'bookmarks-bar-changed') {
        refreshBookmarksBar(host);
        refreshBookmarkStar(host);
        return;
      }
      if (result.value.action === 'extensions') {
        refreshExtensionTray(host);
        return;
      }
      if (result.value.action === 'find') {
        const query = window.prompt(labels.findPrompt, '');
        if (query === null) return;
        void api.findInPage(id, query).then((findResult) => {
          if (findResult && !findResult.ok) window.alert(findResult.message);
        });
      }
    });
  });
  let suggestIndex = -1;
  let suggestItems: DesktopBrowserHistorySuggestion[] = [];
  let suggestTimer: number | undefined;
  const suggestions = document.createElement('div');
  suggestions.className = 'desktop-browser-suggestions';
  suggestions.hidden = true;
  suggestions.setAttribute('role', 'listbox');
  host.append(suggestions);

  const hideSuggestions = (): void => {
    suggestions.hidden = true;
    suggestions.replaceChildren();
    suggestIndex = -1;
    suggestItems = [];
  };

  const renderSuggestions = (): void => {
    suggestions.replaceChildren();
    if (suggestItems.length === 0) {
      hideSuggestions();
      return;
    }
    suggestItems.forEach((item, index) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'desktop-browser-suggestion';
      row.setAttribute('role', 'option');
      row.classList.toggle('is-selected', index === suggestIndex);
      const title = document.createElement('span');
      title.className = 'desktop-browser-suggestion-title';
      title.textContent = item.title || item.url;
      const url = document.createElement('span');
      url.className = 'desktop-browser-suggestion-url';
      url.textContent = item.url;
      const source = document.createElement('span');
      source.className = 'desktop-browser-suggestion-source';
      source.textContent = item.source;
      row.append(title, url, source);
      row.addEventListener('mousedown', (event) => {
        event.preventDefault();
        address.value = item.url;
        hideSuggestions();
        const id = tabId();
        if (!id) return;
        delete address.dataset.editing;
        address.dataset.pending = '1';
        void browserApi?.navigate(id, item.url).then((result) => {
          if (!result?.ok) delete address.dataset.pending;
          if (result && !result.ok) window.alert(result.message);
        });
      });
      suggestions.append(row);
    });
    const rect = addressWrap.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    suggestions.style.left = `${Math.round(rect.left - hostRect.left)}px`;
    suggestions.style.width = `${Math.round(rect.width)}px`;
    // Open upward so the list stays in the HTML chrome layer (above WebContentsView).
    suggestions.style.bottom = `${Math.round(hostRect.bottom - rect.top + 4)}px`;
    suggestions.style.top = 'auto';
    suggestions.hidden = false;
  };

  const refreshSuggestions = (query: string): void => {
    window.clearTimeout(suggestTimer);
    suggestTimer = window.setTimeout(() => {
      void browserApi?.suggestHistory(query).then((result) => {
        if (!result?.ok) {
          hideSuggestions();
          return;
        }
        suggestItems = result.value;
        suggestIndex = suggestItems.length > 0 ? 0 : -1;
        renderSuggestions();
      });
    }, 80);
  };

  address.addEventListener('input', () => {
    address.dataset.editing = '1';
    refreshSuggestions(address.value);
  });
  address.addEventListener('focus', () => {
    address.dataset.editing = '1';
    void browserApi?.refreshLocalHistory();
    refreshSuggestions(address.value);
  });
  address.addEventListener('blur', () => {
    window.setTimeout(() => {
      hideSuggestions();
      delete address.dataset.editing;
      const last = host.dataset.lastUrl;
      if (last !== undefined && document.activeElement !== address) {
        address.value = last === 'about:blank' ? '' : last;
      }
    }, 120);
  });
  address.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' && !suggestions.hidden && suggestItems.length > 0) {
      event.preventDefault();
      suggestIndex = (suggestIndex + 1) % suggestItems.length;
      renderSuggestions();
      return;
    }
    if (event.key === 'ArrowUp' && !suggestions.hidden && suggestItems.length > 0) {
      event.preventDefault();
      suggestIndex = (suggestIndex - 1 + suggestItems.length) % suggestItems.length;
      renderSuggestions();
      return;
    }
    if (event.key === 'Escape') {
      hideSuggestions();
      return;
    }
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const id = tabId();
    const selected = suggestIndex >= 0 && !suggestions.hidden ? suggestItems[suggestIndex] : undefined;
    const value = (selected?.url ?? address.value).trim();
    if (!id || !value) return;
    hideSuggestions();
    delete address.dataset.editing;
    address.dataset.pending = '1';
    void browserApi?.navigate(id, value).then((result) => {
      if (!result?.ok) delete address.dataset.pending;
      if (result && !result.ok) window.alert(result.message);
    });
  });
}

export function showBrowserTab(host: HTMLElement, tab: { id: string; url: string; loading: boolean; canGoBack: boolean; canGoForward: boolean; zoomFactor?: number }): void {
  mountBrowserChrome(host);
  host.dataset.tabId = tab.id;
  refreshExtensionTray(host);
  refreshBookmarksBar(host);
  applyBrowserState(host, {
    tabId: tab.id,
    url: tab.url,
    title: '',
    loading: tab.loading,
    canGoBack: tab.canGoBack,
    canGoForward: tab.canGoForward,
    zoomFactor: tab.zoomFactor ?? 1,
  });
}

function applyBrowserState(host: HTMLElement, state: DesktopBrowserState): void {
  host.dataset.loading = String(state.loading);
  const address = host.querySelector<HTMLInputElement>('.desktop-browser-address');
  const loading = host.querySelector<HTMLElement>('.desktop-browser-loading');
  const back = host.querySelector<HTMLButtonElement>('[data-action="back"]');
  const forward = host.querySelector<HTMLButtonElement>('[data-action="forward"]');
  const zoomLabel = host.querySelector<HTMLButtonElement>('.desktop-browser-zoom-label');
  host.dataset.lastUrl = state.url;
  host.dataset.lastTitle = state.title || '';
  if (address && address.dataset.editing !== '1') {
    address.value = state.url === 'about:blank' ? '' : state.url;
    delete address.dataset.pending;
  }
  if (loading) loading.hidden = !state.loading;
  if (back) back.disabled = !state.canGoBack;
  if (forward) forward.disabled = !state.canGoForward;
  if (zoomLabel) {
    const percent = Math.round((state.zoomFactor || 1) * 100);
    zoomLabel.textContent = `${percent}%`;
    zoomLabel.dataset.default = percent === 100 ? '1' : '0';
  }
  refreshBookmarkStar(host);
}

function chromeButton(action: string, label: string, path: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'desktop-browser-button';
  button.dataset.action = action;
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"></path></svg>`;
  return button;
}

function zoomButton(action: string, label: string, kind: 'in' | 'out'): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'desktop-browser-zoom-button';
  button.dataset.action = action;
  button.title = label;
  button.setAttribute('aria-label', label);
  const mark = kind === 'in'
    ? '<path d="M5.2 7h3.6M7 5.2v3.6"></path>'
    : '<path d="M5.2 7h3.6"></path>';
  button.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="3.25"></circle><path d="M9.6 9.6 13 13"></path>${mark}</svg>`;
  return button;
}

function extensionToolbarIcon(extension: DesktopBrowserExtensionInfo, active = !!extension.active): string | undefined {
  if (active && extension.activeIconDataUrl) return extension.activeIconDataUrl;
  return extension.iconDataUrl ?? extension.activeIconDataUrl;
}

function applyExtensionIconState(
  button: HTMLButtonElement,
  extension: DesktopBrowserExtensionInfo,
  active: boolean,
): void {
  button.dataset.active = active ? '1' : '0';
  button.setAttribute('aria-pressed', active ? 'true' : 'false');
  const icon = extensionToolbarIcon(extension, active);
  const img = button.querySelector('img');
  if (icon) {
    if (img) {
      img.src = icon;
    } else {
      button.textContent = '';
      const next = document.createElement('img');
      next.src = icon;
      next.alt = '';
      next.draggable = false;
      button.append(next);
    }
  }
}

function afterBookmarkChange(bar: HTMLElement, onChanged?: () => void): void {
  onChanged?.();
  const host = bar.closest<HTMLElement>('.desktop-browser-host');
  if (host) refreshBookmarkStar(host);
}

function handleBookmarkContextMenu(
  event: MouseEvent,
  item: DesktopBrowserBookmarkNode,
  tabId: () => string,
  bar: HTMLElement,
  onChanged?: () => void,
): void {
  event.preventDefault();
  event.stopPropagation();
  const id = tabId();
  const api = browserApi;
  if (!id || !api) return;
  void api.showBookmarkItemMenu(id, item, {
    x: Math.round(event.clientX),
    y: Math.round(event.clientY),
  }).then(async (result) => {
    if (!result) return;
    if (!result.ok) {
      window.alert(result.message);
      return;
    }
    if (result.value.action === 'edit') {
      if (item.kind === 'link') {
        const title = window.prompt(labels.editBookmarkTitle, item.title || item.url);
        if (title === null) return;
        const url = window.prompt(labels.editBookmarkUrl, item.url);
        if (url === null) return;
        const nextTitle = title.trim() || item.title || item.url;
        const nextUrl = url.trim();
        if (!nextUrl) return;
        const updated = await api.updateBookmark(item.url, { url: nextUrl, title: nextTitle });
        if (updated && !updated.ok) {
          window.alert(updated.message);
          return;
        }
      } else {
        const title = window.prompt(labels.editFolderTitle, item.title);
        if (title === null) return;
        const nextTitle = title.trim();
        if (!nextTitle) return;
        const renamed = await api.renameBookmarkFolder(item.id, nextTitle);
        if (renamed && !renamed.ok) {
          window.alert(renamed.message);
          return;
        }
      }
      afterBookmarkChange(bar, onChanged);
      return;
    }
    if (result.value.action === 'delete' || result.value.action === 'open-all') {
      afterBookmarkChange(bar, onChanged);
    }
  });
}

function renderBookmarksBar(
  bar: HTMLElement,
  items: DesktopBrowserBookmarkNode[],
  importNeeded: boolean,
  tabId: () => string,
  onChanged?: () => void,
): void {
  bar.replaceChildren();
  if (items.length === 0 && !importNeeded) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  for (const item of items) {
    if (item.kind === 'folder') {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'desktop-browser-bookmark-item is-folder';
      button.title = item.title;
      button.innerHTML = `<span class="desktop-browser-bookmark-folder-icon" aria-hidden="true"></span><span class="desktop-browser-bookmark-label"></span>`;
      const label = button.querySelector('.desktop-browser-bookmark-label');
      if (label) label.textContent = item.title;
      button.addEventListener('click', () => {
        const id = tabId();
        if (!id) return;
        const rect = button.getBoundingClientRect();
        void browserApi?.showBookmarkFolderMenu(id, item.children, {
          x: Math.round(rect.left),
          y: Math.round(rect.bottom + 2),
        }).then((result) => {
          if (result && !result.ok) window.alert(result.message);
        });
      });
      button.addEventListener('contextmenu', (event) => {
        handleBookmarkContextMenu(event, item, tabId, bar, onChanged);
      });
      bar.append(button);
      continue;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'desktop-browser-bookmark-item';
    button.title = item.url;
    button.textContent = item.title || item.url;
    button.addEventListener('click', () => {
      const id = tabId();
      if (!id) return;
      void browserApi?.navigate(id, item.url).then((result) => {
        if (result && !result.ok) window.alert(result.message);
      });
    });
    button.addEventListener('contextmenu', (event) => {
      handleBookmarkContextMenu(event, item, tabId, bar, onChanged);
    });
    bar.append(button);
  }
  if (importNeeded) {
    const importButton = document.createElement('button');
    importButton.type = 'button';
    importButton.className = 'desktop-browser-bookmark-import';
    importButton.textContent = labels.importBookmarks;
    importButton.title = labels.importBookmarks;
    importButton.addEventListener('click', () => {
      void browserApi?.importLocalBookmarks().then((result) => {
        if (!result) return;
        if (!result.ok) {
          window.alert(result.message);
          return;
        }
        onChanged?.();
      });
    });
    bar.append(importButton);
  }
}

function renderExtensionTray(
  tray: HTMLElement,
  extensions: DesktopBrowserExtensionInfo[],
  tabId: () => string,
  onChanged?: () => void,
): void {
  tray.replaceChildren();
  for (const extension of extensions) {
    if (!extension.loaded || !extension.id) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'desktop-browser-extension-icon';
    button.title = `${extension.name} v${extension.version}`;
    button.setAttribute('aria-label', extension.name);
    button.dataset.extensionId = extension.id;
    applyExtensionIconState(button, extension, !!extension.active);
    if (!button.querySelector('img')) {
      button.textContent = extension.name.slice(0, 1).toUpperCase();
    }
    button.addEventListener('click', () => {
      const id = tabId();
      const extensionId = extension.id;
      if (!extensionId) return;
      if (!id) {
        window.alert(tDesktop('browser.extensionNeedsTab'));
        return;
      }
      void browserApi?.activateExtension(id, extensionId).then((result) => {
        if (result && !result.ok) {
          window.alert(result.message);
          return;
        }
        if (result?.ok) applyExtensionIconState(button, extension, result.value.active);
        onChanged?.();
      });
    });
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const id = tabId();
      const extensionId = extension.id;
      if (!extensionId) return;
      if (!id) {
        window.alert(tDesktop('browser.extensionNeedsTab'));
        return;
      }
      const rect = button.getBoundingClientRect();
      void browserApi?.showExtensionIconMenu(id, extensionId, {
        x: Math.round(rect.right + 2),
        y: Math.round(rect.top),
      }).then((result) => {
        if (!result) return;
        if (!result.ok) {
          window.alert(result.message);
          return;
        }
        if (result.value.action === 'activate' && typeof result.value.active === 'boolean') {
          applyExtensionIconState(button, extension, result.value.active);
        }
        if (result.value.action === 'activate' || result.value.action === 'remove') onChanged?.();
      });
    });
    tray.append(button);
  }
}

export function browserChromeLabels(): BrowserChromeLabels {
  return {
    back: tDesktop('browser.back'),
    forward: tDesktop('browser.forward'),
    reload: tDesktop('browser.reload'),
    address: tDesktop('browser.address'),
    placeholder: tDesktop('browser.placeholder'),
    loading: tDesktop('browser.loading'),
    extensions: tDesktop('browser.extensions'),
    loadExtension: tDesktop('browser.loadExtension'),
    removeExtension: tDesktop('browser.removeExtension'),
    extensionAdded: tDesktop('browser.extensionAdded'),
    zoomOut: tDesktop('browser.zoomOut'),
    zoomIn: tDesktop('browser.zoomIn'),
    zoomReset: tDesktop('browser.zoomReset'),
    bookmarkAdd: tDesktop('browser.bookmarkAdd'),
    bookmarkRemove: tDesktop('browser.bookmarkRemove'),
    bookmarksBar: tDesktop('browser.bookmarksBar'),
    importBookmarks: tDesktop('browser.importBookmarks'),
    editBookmarkTitle: tDesktop('browser.editBookmarkTitle'),
    editBookmarkUrl: tDesktop('browser.editBookmarkUrl'),
    editFolderTitle: tDesktop('browser.editFolderTitle'),
    pageMenu: tDesktop('browser.pageMenu'),
    findPrompt: tDesktop('browser.findPrompt'),
  };
}
