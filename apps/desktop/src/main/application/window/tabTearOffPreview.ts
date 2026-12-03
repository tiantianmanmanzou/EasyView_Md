import { BrowserWindow, screen } from 'electron';

/**
 * Frameless always-on-top ghost that follows the cursor while a tab is torn
 * outside its BrowserWindow (VS Code-style). Not registered in windowSessions.
 */

const PREVIEW_HEIGHT = 28;
const FOLLOW_MS = 16;
const CURSOR_OFFSET_Y = 14;

let preview: BrowserWindow | null = null;
let followTimer: ReturnType<typeof setInterval> | null = null;
let ready: Promise<void> = Promise.resolve();
let currentLabel = '';

function shellHtml(): string {
  const doc = `<!DOCTYPE html><html><head><meta charset="utf-8">
<style>
  html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
  #pill {
    display: inline-flex; align-items: center; gap: 6px;
    max-width: 280px; height: ${PREVIEW_HEIGHT}px; box-sizing: border-box;
    padding: 0 12px; border-radius: 999px;
    background: rgba(55, 148, 255, 0.88); color: #fff;
    font: 600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    -webkit-user-select: none; user-select: none;
  }
</style></head><body><div id="pill"></div>
<script>
  window.__setTearOffLabel = (label) => {
    const pill = document.getElementById('pill');
    if (!pill) return { width: 120, height: ${PREVIEW_HEIGHT} };
    pill.textContent = String(label ?? '');
    const width = Math.ceil(pill.getBoundingClientRect().width);
    return { width: Math.max(72, width), height: ${PREVIEW_HEIGHT} };
  };
</script></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(doc)}`;
}

function ensurePreview(): BrowserWindow {
  if (preview && !preview.isDestroyed()) return preview;
  preview = new BrowserWindow({
    width: 160,
    height: PREVIEW_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  preview.setIgnoreMouseEvents(true);
  preview.setAlwaysOnTop(true, 'screen-saver');
  ready = preview.loadURL(shellHtml()).then(() => undefined).catch(() => undefined);
  preview.on('closed', () => {
    if (preview?.isDestroyed()) preview = null;
  });
  return preview;
}

function positionAtCursor(win: BrowserWindow): void {
  if (win.isDestroyed() || !win.isVisible()) return;
  const point = screen.getCursorScreenPoint();
  const [width] = win.getSize();
  win.setPosition(Math.round(point.x - width / 2), Math.round(point.y + CURSOR_OFFSET_Y));
}

function startFollow(): void {
  if (followTimer) return;
  followTimer = setInterval(() => {
    if (!preview || preview.isDestroyed()) {
      stopFollow();
      return;
    }
    positionAtCursor(preview);
  }, FOLLOW_MS);
}

function stopFollow(): void {
  if (!followTimer) return;
  clearInterval(followTimer);
  followTimer = null;
}

async function applyLabel(win: BrowserWindow, label: string): Promise<void> {
  await ready;
  if (win.isDestroyed()) return;
  const size = await win.webContents.executeJavaScript(
    `window.__setTearOffLabel(${JSON.stringify(label)})`,
  ) as { width?: number; height?: number } | null;
  if (win.isDestroyed()) return;
  const width = Math.max(72, Math.round(size?.width ?? 160));
  const height = Math.max(PREVIEW_HEIGHT, Math.round(size?.height ?? PREVIEW_HEIGHT));
  win.setSize(width, height);
}

/** Show (or refresh) the floating tab pill and follow the cursor. */
export function showTabTearOffPreview(label: string): void {
  const win = ensurePreview();
  currentLabel = label;
  void applyLabel(win, label).then(() => {
    if (win.isDestroyed()) return;
    positionAtCursor(win);
    if (!win.isVisible()) win.showInactive();
    startFollow();
  });
}

/** Hide the floating pill without destroying it (keeps shell warm). */
export function hideTabTearOffPreview(): void {
  stopFollow();
  currentLabel = '';
  if (preview && !preview.isDestroyed() && preview.isVisible()) preview.hide();
}

/** Tear down so window-all-closed can fire after a drag session. */
export function disposeTabTearOffPreview(): void {
  stopFollow();
  currentLabel = '';
  if (preview && !preview.isDestroyed()) {
    preview.destroy();
  }
  preview = null;
}

export function isTabTearOffPreviewVisible(): boolean {
  return !!preview && !preview.isDestroyed() && preview.isVisible();
}

export function tabTearOffPreviewLabel(): string {
  return currentLabel;
}
