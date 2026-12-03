import { existsSync } from 'node:fs';
import { ipcMain, WebContentsView, type BrowserWindow } from 'electron';
import { getContextWindow, getMainWindow } from '../host/desktopRuntime';
import { resolveOmniboxOverlayAssets } from './browserOmniboxOverlayPaths';
import { scaleBrowserBounds, type BrowserBounds } from './browserPolicy';

const ROW_HEIGHT = 44;
const MAX_HEIGHT = 320;
const LIST_CHROME = 2;

export interface OmniboxSuggestionItem {
  url: string;
  title: string;
  source: string;
}

export interface OmniboxShowRequest {
  tabId: string;
  /** Address-field rect in renderer CSS pixels (window content coords). */
  rect: BrowserBounds;
  items: OmniboxSuggestionItem[];
  selectedIndex: number;
}

let overlay: WebContentsView | undefined;
let activeTabId: string | null = null;
let lastRequest: OmniboxShowRequest | null = null;
let ipcBound = false;

function overlayHtmlPath(): string {
  for (const candidate of resolveOmniboxOverlayAssets(__dirname).htmlCandidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error('browser omnibox-overlay.html is missing from the build output');
}

function ownerWindow(): BrowserWindow | undefined {
  const window = getContextWindow() ?? getMainWindow();
  return window && !window.isDestroyed() ? window : undefined;
}

function pushState(): void {
  if (!overlay || overlay.webContents.isDestroyed() || !lastRequest) return;
  overlay.webContents.send('browser.omnibox.state', {
    items: lastRequest.items,
    selectedIndex: lastRequest.selectedIndex,
  });
}

function ensureIpc(): void {
  if (ipcBound) return;
  ipcBound = true;
  ipcMain.on('browser.omnibox.ready', (event) => {
    if (!overlay || event.sender !== overlay.webContents) return;
    pushState();
  });
  ipcMain.on('browser.omnibox.pick', (event, url: unknown) => {
    if (!overlay || event.sender !== overlay.webContents) return;
    if (typeof url !== 'string' || !url.trim() || !activeTabId) return;
    const tabId = activeTabId;
    const picked = url.trim();
    hideBrowserOmniboxOverlay();
    void import('./browserWorkflow').then(({ navigateBrowserTab }) => {
      void navigateBrowserTab(tabId, picked);
    });
    const window = ownerWindow();
    window?.webContents.send('browser.omnibox.picked', { tabId, url: picked });
  });
}

function ensureOverlay(): WebContentsView {
  ensureIpc();
  if (overlay && !overlay.webContents.isDestroyed()) return overlay;
  const htmlPath = overlayHtmlPath();
  const { preload } = resolveOmniboxOverlayAssets(__dirname);
  if (!existsSync(preload)) {
    throw new Error('browserOmniboxOverlayPreload.js is missing from the build output');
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
  if (!overlay || !lastRequest) return;
  const window = ownerWindow();
  if (!window) {
    overlay.setVisible(false);
    return;
  }
  const zoom = window.webContents.getZoomFactor();
  const scaled = scaleBrowserBounds(lastRequest.rect, Number.isFinite(zoom) && zoom > 0 ? zoom : 1);
  const height = Math.min(
    MAX_HEIGHT,
    Math.max(ROW_HEIGHT, lastRequest.items.length * ROW_HEIGHT + LIST_CHROME),
  );
  overlay.setBounds({
    x: Math.round(scaled.x),
    y: Math.round(scaled.y),
    width: Math.max(120, Math.round(scaled.width)),
    height: Math.round(height),
  });
  overlay.setVisible(true);
}

/** Show (or refresh) the omnibox list above the guest page — does not inset/push the page. */
export function showBrowserOmniboxOverlay(request: OmniboxShowRequest): void {
  const window = ownerWindow();
  if (!window || request.items.length === 0) {
    hideBrowserOmniboxOverlay();
    return;
  }
  activeTabId = request.tabId;
  lastRequest = {
    ...request,
    items: request.items.map((item) => ({
      url: item.url,
      title: item.title,
      source: item.source,
    })),
    selectedIndex: request.selectedIndex,
  };
  const view = ensureOverlay();
  if (!window.contentView.children.includes(view)) {
    window.contentView.addChildView(view);
  }
  positionOverlay();
  pushState();
}

export function hideBrowserOmniboxOverlay(): void {
  activeTabId = null;
  lastRequest = null;
  if (!overlay) return;
  const window = ownerWindow();
  overlay.setVisible(false);
  if (window && !window.isDestroyed()) {
    try { window.contentView.removeChildView(overlay); } catch { /* already detached */ }
  }
}

export function hideBrowserOmniboxOverlayForTabs(tabIds: readonly string[]): void {
  if (activeTabId && tabIds.includes(activeTabId)) hideBrowserOmniboxOverlay();
}

/** Guest layout re-attaches BrowserViews; keep the omnibox above them. */
export function raiseBrowserOmniboxOverlay(): void {
  if (!overlay || !activeTabId || overlay.webContents.isDestroyed() || !lastRequest) return;
  const window = ownerWindow();
  if (!window) return;
  try {
    window.contentView.removeChildView(overlay);
    window.contentView.addChildView(overlay);
  } catch { /* view may already be detached */ }
  positionOverlay();
}

export function disposeBrowserOmniboxOverlay(): void {
  hideBrowserOmniboxOverlay();
  if (overlay && !overlay.webContents.isDestroyed()) {
    try { overlay.webContents.close(); } catch { /* shutting down */ }
  }
  overlay = undefined;
}
