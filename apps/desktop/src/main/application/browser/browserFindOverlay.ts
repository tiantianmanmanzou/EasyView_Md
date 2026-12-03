import { existsSync } from 'node:fs';
import { ipcMain, WebContentsView, type BrowserWindow } from 'electron';
import { getContextWindow, getMainWindow } from '../host/desktopRuntime';
import { tBrowser } from './browser.i18n';
import { resolveFindOverlayAssets } from './browserFindOverlayPaths';
import { scaleBrowserBounds, type BrowserBounds } from './browserPolicy';

const OVERLAY_WIDTH = 320;
const OVERLAY_HEIGHT = 44;

interface FindOverlayState {
  query: string;
  placeholder: string;
  count: string;
  empty: boolean;
  previous: string;
  next: string;
  close: string;
}

let overlay: WebContentsView | undefined;
let activeTabId: string | null = null;
let lastQuery = '';
let ipcBound = false;
const lastBoundsByTab = new Map<string, BrowserBounds>();

function overlayHtmlPath(): string {
  for (const candidate of resolveFindOverlayAssets(__dirname).htmlCandidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error('browser find-overlay.html is missing from the build output');
}

function labels(): Pick<FindOverlayState, 'placeholder' | 'previous' | 'next' | 'close'> {
  return {
    placeholder: tBrowser('find.placeholder'),
    previous: tBrowser('find.previous'),
    next: tBrowser('find.next'),
    close: tBrowser('find.close'),
  };
}

function formatCount(current: number, total: number): { count: string; empty: boolean } {
  if (total <= 0) return { count: tBrowser('find.noMatch'), empty: true };
  return {
    count: tBrowser('find.count', { current: String(current), total: String(total) }),
    empty: false,
  };
}

function pushState(partial?: Partial<FindOverlayState>): void {
  if (!overlay || overlay.webContents.isDestroyed()) return;
  const base = labels();
  const state: FindOverlayState = {
    query: lastQuery,
    count: '',
    empty: false,
    ...base,
    ...partial,
  };
  overlay.webContents.send('browser.findOverlay.state', state);
}

function ownerWindow(): BrowserWindow | undefined {
  // Find overlay belongs to the browser tab's window context, not whichever frame is focused.
  const window = getContextWindow() ?? getMainWindow();
  return window && !window.isDestroyed() ? window : undefined;
}

function ensureIpc(): void {
  if (ipcBound) return;
  ipcBound = true;
  ipcMain.on('browser.findOverlay.ready', (event) => {
    if (!overlay || event.sender !== overlay.webContents) return;
    pushState({
      query: lastQuery,
      ...(lastQuery.trim() ? formatCount(0, 0) : { count: '', empty: false }),
    });
  });
  ipcMain.on('browser.findOverlay.action', (event, payload: unknown) => {
    if (!overlay || event.sender !== overlay.webContents) return;
    if (!payload || typeof payload !== 'object') return;
    const action = payload as { type?: unknown; query?: unknown; findNext?: unknown; forward?: unknown };
    if (action.type === 'close') {
      closeBrowserFindOverlay();
      return;
    }
    if (action.type !== 'query' || typeof action.query !== 'string' || !activeTabId) return;
    lastQuery = action.query;
    const tabId = activeTabId;
    void import('./browserWorkflow').then(({ findInBrowserPage }) => {
      if (activeTabId !== tabId) return;
      const result = findInBrowserPage(tabId, action.query as string, {
        findNext: action.findNext === true,
        forward: action.forward !== false,
      });
      if (!result.ok) return;
      if (!(action.query as string).trim()) pushState({ query: lastQuery, count: '', empty: false });
    });
  });
}

function ensureOverlay(): WebContentsView {
  ensureIpc();
  if (overlay && !overlay.webContents.isDestroyed()) return overlay;
  const htmlPath = overlayHtmlPath();
  const { preload } = resolveFindOverlayAssets(__dirname);
  if (!existsSync(preload)) {
    throw new Error('browserFindOverlayPreload.js is missing from the build output');
  }
  const view = new WebContentsView({
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload,
    },
  });
  view.setBackgroundColor('#00000000');
  void view.webContents.loadFile(htmlPath);
  overlay = view;
  return view;
}

function positionOverlay(): void {
  if (!overlay || !activeTabId) return;
  const window = ownerWindow();
  const bounds = lastBoundsByTab.get(activeTabId);
  if (!window || !bounds) {
    overlay.setVisible(false);
    return;
  }
  const zoom = window.webContents.getZoomFactor();
  const scaled = scaleBrowserBounds(bounds, Number.isFinite(zoom) && zoom > 0 ? zoom : 1);
  const width = Math.min(OVERLAY_WIDTH, Math.max(200, scaled.width - 16));
  const x = Math.round(scaled.x + scaled.width - width - 8);
  const y = Math.round(scaled.y + 4);
  overlay.setBounds({ x, y, width, height: OVERLAY_HEIGHT });
  overlay.setVisible(true);
}

/** Keep the floating chip aligned when the guest BrowserView moves/resizes. */
export function rememberBrowserFindBounds(tabId: string, bounds: BrowserBounds | null): void {
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) lastBoundsByTab.delete(tabId);
  else lastBoundsByTab.set(tabId, { ...bounds });
  if (activeTabId === tabId) positionOverlay();
}

export function openBrowserFindOverlay(tabId: string): void {
  const window = ownerWindow();
  if (!window) return;
  activeTabId = tabId;
  const view = ensureOverlay();
  if (!window.contentView.children.includes(view)) {
    window.contentView.addChildView(view);
  }
  positionOverlay();
  pushState({ query: lastQuery, count: '', empty: false });
  if (!view.webContents.isDestroyed()) {
    view.webContents.focus();
    void view.webContents.executeJavaScript(
      `(() => { const input = document.getElementById('query'); if (!input) return; input.focus(); input.select(); })()`,
      true,
    ).catch(() => undefined);
  }
  if (lastQuery.trim()) {
    void import('./browserWorkflow').then(({ findInBrowserPage }) => {
      if (activeTabId === tabId) findInBrowserPage(tabId, lastQuery, { findNext: false, forward: true });
    });
  }
}

export function closeBrowserFindOverlay(): void {
  const tabId = activeTabId;
  activeTabId = null;
  if (tabId) {
    void import('./browserWorkflow').then(({ findInBrowserPage }) => {
      findInBrowserPage(tabId, '');
    });
  }
  if (!overlay) return;
  const window = ownerWindow();
  overlay.setVisible(false);
  if (window && !window.isDestroyed()) {
    try { window.contentView.removeChildView(overlay); } catch { /* already detached */ }
  }
}

export function closeBrowserFindOverlayForTabs(tabIds: readonly string[]): void {
  if (activeTabId && tabIds.includes(activeTabId)) closeBrowserFindOverlay();
}

/** Guest layout re-attaches BrowserViews; keep the find chip above them. */
export function raiseBrowserFindOverlay(): void {
  if (!overlay || !activeTabId || overlay.webContents.isDestroyed()) return;
  const window = ownerWindow();
  if (!window) return;
  try {
    window.contentView.removeChildView(overlay);
    window.contentView.addChildView(overlay);
  } catch { /* view may already be detached */ }
  positionOverlay();
}

export function syncBrowserFindOverlayMatch(result: {
  tabId: string;
  activeMatchOrdinal: number;
  matches: number;
  finalUpdate: boolean;
}): void {
  if (!result.finalUpdate || result.tabId !== activeTabId) return;
  const formatted = lastQuery.trim()
    ? formatCount(result.activeMatchOrdinal, result.matches)
    : { count: '', empty: false };
  pushState({ query: lastQuery, ...formatted });
}

export function disposeBrowserFindOverlay(): void {
  closeBrowserFindOverlay();
  if (overlay && !overlay.webContents.isDestroyed()) {
    try { overlay.webContents.close(); } catch { /* shutting down */ }
  }
  overlay = undefined;
  lastBoundsByTab.clear();
  lastQuery = '';
}

