import { BrowserWindow, ipcMain, nativeTheme, shell } from 'electron';
import { existsSync } from 'node:fs';
import { log } from '../help/appLogger';
import { MIRROR_DOWNLOADS_URL } from './updateCore';
import { tUpdate } from './updateService.i18n';
import { resolveUpdateDialogPreload } from './updateProgressDialogPaths';

export type UpdateDialogPhase = 'downloading' | 'preparing' | 'ready' | 'failed';
export type UpdateDialogAction = 'cancel' | 'restart' | 'install' | 'later' | 'website' | 'close';

export interface UpdateDialogState {
  phase: UpdateDialogPhase;
  title: string;
  message: string;
  detail?: string;
  percent?: number;
  /** Primary action when ready: Mac in-place restart, or open the installer. */
  readyAction?: 'restart' | 'install';
}

type ActionHandler = (action: UpdateDialogAction) => void;

let window: BrowserWindow | undefined;
let onAction: ActionHandler | undefined;
let onCancel: (() => void) | undefined;
let lastState: UpdateDialogState | undefined;
let ipcBound = false;

const PRELOAD = resolveUpdateDialogPreload(__dirname);

function dialogHtml(): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title></title>
<style>
  :root {
    color-scheme: light dark;
    --bg: #f5f5f7;
    --fg: #1d1d1f;
    --muted: rgba(29, 29, 31, 0.65);
    --track: rgba(29, 29, 31, 0.12);
    --fill: #0a84ff;
    --btn-border: rgba(29, 29, 31, 0.18);
    --btn-bg: #ffffff;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #1e1e1e;
      --fg: #f2f2f2;
      --muted: rgba(242, 242, 242, 0.65);
      --track: rgba(255, 255, 255, 0.14);
      --fill: #0a84ff;
      --btn-border: rgba(255, 255, 255, 0.18);
      --btn-bg: #2a2a2a;
    }
  }
  html, body { margin: 0; height: 100%; font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    background: var(--bg); color: var(--fg); user-select: none; }
  body { display: flex; flex-direction: column; padding: 18px 20px 16px; box-sizing: border-box; }
  h1 { margin: 0 0 6px; font-size: 14px; font-weight: 600; }
  #message { margin: 0; font-size: 13px; }
  #detail { margin: 8px 0 0; font-size: 12px; color: var(--muted); white-space: pre-wrap; word-break: break-word; max-height: 72px; overflow: auto; }
  #progressWrap { margin-top: 16px; }
  #track {
    width: 100%; height: 10px; border-radius: 999px; background: var(--track); overflow: hidden;
    position: relative;
  }
  #fill {
    height: 100%; width: 0%; border-radius: inherit; background: var(--fill);
    transition: width 120ms linear;
  }
  #fill.indeterminate {
    width: 36% !important;
    animation: slide 1.1s ease-in-out infinite;
  }
  @keyframes slide {
    0% { transform: translateX(-120%); }
    100% { transform: translateX(320%); }
  }
  #percent { margin-top: 8px; font-size: 12px; color: var(--muted); text-align: right; min-height: 1.2em; }
  #manual {
    margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--track);
    font-size: 12px; color: var(--muted); line-height: 1.5;
  }
  #manual a {
    color: var(--fill); text-decoration: none; cursor: pointer; word-break: break-all;
  }
  #manual a:hover { text-decoration: underline; }
  #manual .url { display: block; margin-top: 4px; opacity: 0.9; user-select: text; }
  #actions { margin-top: auto; display: flex; justify-content: flex-end; gap: 8px; padding-top: 14px; }
  button { min-width: 72px; padding: 5px 12px; font: inherit; border-radius: 6px; border: 1px solid var(--btn-border);
    background: var(--btn-bg); color: var(--fg); cursor: pointer; }
  button.primary { background: var(--fill); border-color: var(--fill); color: #fff; }
  button:active { filter: brightness(0.95); }
  button:focus-visible { outline: 2px solid var(--fill); outline-offset: 1px; }
  .hidden { display: none !important; }
  #bootError { margin: 0; color: #ff453a; font-size: 12px; }
</style></head>
<body>
  <h1 id="title"></h1>
  <p id="message"></p>
  <p id="detail" class="hidden"></p>
  <div id="progressWrap" class="hidden">
    <div id="track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <div id="fill"></div>
    </div>
    <div id="percent"></div>
  </div>
  <div id="manual" class="hidden">
    <span id="manualHint"></span>
    <a id="manualLink" href="#"></a>
    <span id="manualUrl" class="url"></span>
  </div>
  <div id="actions"></div>
  <p id="bootError" class="hidden"></p>
  <script>
    const api = window.easyviewUpdateDialog;
    const title = document.getElementById('title');
    const message = document.getElementById('message');
    const detail = document.getElementById('detail');
    const progressWrap = document.getElementById('progressWrap');
    const track = document.getElementById('track');
    const fill = document.getElementById('fill');
    const percent = document.getElementById('percent');
    const manual = document.getElementById('manual');
    const manualHint = document.getElementById('manualHint');
    const manualLink = document.getElementById('manualLink');
    const manualUrl = document.getElementById('manualUrl');
    const actions = document.getElementById('actions');
    const bootError = document.getElementById('bootError');
    if (!api) {
      bootError.textContent = 'Update dialog failed to load (preload missing).';
      bootError.classList.remove('hidden');
    }
    function button(label, action, primary) {
      const el = document.createElement('button');
      el.textContent = label;
      if (primary) el.className = 'primary';
      el.addEventListener('click', () => api.action(action));
      return el;
    }
    function openDownloads(event) {
      if (event) event.preventDefault();
      if (api) api.action('website');
    }
    manualLink.addEventListener('click', openDownloads);
    function render(state) {
      if (!state) return;
      title.textContent = state.title || '';
      message.textContent = state.message || '';
      if (state.detail) { detail.textContent = state.detail; detail.classList.remove('hidden'); }
      else { detail.textContent = ''; detail.classList.add('hidden'); }
      const showProgress = state.phase === 'downloading' || state.phase === 'preparing';
      progressWrap.classList.toggle('hidden', !showProgress);
      if (showProgress) {
        const indeterminate = state.phase === 'preparing' && !(Number(state.percent) > 0);
        fill.classList.toggle('indeterminate', indeterminate);
        if (indeterminate) {
          fill.style.width = '';
          track.removeAttribute('aria-valuenow');
          percent.textContent = '';
        } else {
          const value = Math.max(0, Math.min(100, Math.round(Number(state.percent) || 0)));
          fill.style.width = value + '%';
          track.setAttribute('aria-valuenow', String(value));
          percent.textContent = value + '%';
        }
      }
      const downloadsUrl = state.downloadsUrl || '';
      if (downloadsUrl) {
        manual.classList.remove('hidden');
        manualHint.textContent = (state.manualDownloadHint || '') + ' ';
        manualLink.textContent = state.manualDownloadLink || downloadsUrl;
        manualLink.href = downloadsUrl;
        manualUrl.textContent = downloadsUrl;
      } else {
        manual.classList.add('hidden');
      }
      actions.replaceChildren();
      if (state.phase === 'downloading' || state.phase === 'preparing') {
        actions.append(button(state.cancelLabel || 'Cancel', 'cancel', false));
      } else if (state.phase === 'ready') {
        actions.append(button(state.laterLabel || 'Later', 'later', false));
        const primary = state.readyAction === 'install' ? 'install' : 'restart';
        actions.append(button(state.actionLabel || 'OK', primary, true));
      } else if (state.phase === 'failed') {
        actions.append(button(state.closeLabel || 'Close', 'close', false));
        actions.append(button(state.websiteLabel || 'Website', 'website', true));
      }
    }
    if (api) {
      api.onState(render);
      api.getState().then(render).catch(() => undefined);
    }
  </script>
</body></html>`;
}

function ensureIpc(): void {
  if (ipcBound) return;
  ipcBound = true;
  ipcMain.on('easyview-update-dialog-action', (_event, action: UpdateDialogAction) => {
    if (action === 'website') {
      void shell.openExternal(MIRROR_DOWNLOADS_URL);
    }
    if (action === 'cancel') onCancel?.();
    onAction?.(action);
  });
  ipcMain.handle('easyview-update-dialog-get-state', () => {
    if (!lastState) return null;
    return { ...lastState, ...labelsFor(lastState) };
  });
}

function labelsFor(state: UpdateDialogState): Record<string, string> {
  return {
    cancelLabel: tUpdate('download.cancel'),
    laterLabel: tUpdate('ready.later'),
    actionLabel: state.readyAction === 'install' ? tUpdate('ready.install') : tUpdate('ready.restart'),
    closeLabel: tUpdate('download.close'),
    websiteLabel: tUpdate('prompt.website'),
    manualDownloadHint: tUpdate('progress.manualDownload'),
    manualDownloadLink: tUpdate('progress.manualDownloadLink'),
    downloadsUrl: MIRROR_DOWNLOADS_URL,
  };
}

function pushState(state: UpdateDialogState): void {
  lastState = state;
  if (!window || window.isDestroyed()) return;
  window.webContents.send('easyview-update-dialog-state', { ...state, ...labelsFor(state) });
}

export function isUpdateProgressDialogOpen(): boolean {
  return Boolean(window && !window.isDestroyed());
}

export async function openUpdateProgressDialog(parent?: BrowserWindow): Promise<void> {
  ensureIpc();
  if (window && !window.isDestroyed()) {
    window.focus();
    return;
  }
  if (!existsSync(PRELOAD)) {
    log('error', 'update', `update dialog preload missing: ${PRELOAD}`);
  }
  const dark = nativeTheme.shouldUseDarkColors;
  window = new BrowserWindow({
    width: 440,
    height: 280,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    autoHideMenuBar: true,
    title: tUpdate('prompt.title'),
    backgroundColor: dark ? '#1e1e1e' : '#f5f5f7',
    parent: parent && !parent.isDestroyed() ? parent : undefined,
    modal: Boolean(parent && !parent.isDestroyed()),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.setMenuBarVisibility(false);
  const current = window;
  current.on('closed', () => {
    if (window === current) window = undefined;
  });
  current.on('close', (event) => {
    if (lastState?.phase === 'downloading' || lastState?.phase === 'preparing') {
      event.preventDefault();
      onCancel?.();
      onAction?.('cancel');
    }
  });
  await current.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(dialogHtml())}`);
  if (lastState) pushState(lastState);
  if (!current.isDestroyed()) current.show();
}

export function setUpdateProgressState(state: UpdateDialogState): void {
  pushState(state);
  if (window && !window.isDestroyed() && state.title) window.setTitle(state.title);
}

export function setUpdateProgressPercent(percent: number): void {
  if (!lastState || (lastState.phase !== 'downloading' && lastState.phase !== 'preparing')) return;
  setUpdateProgressState({ ...lastState, percent: Math.max(0, Math.min(100, percent)) });
}

export function closeUpdateProgressDialog(): void {
  const current = window;
  window = undefined;
  lastState = undefined;
  onAction = undefined;
  onCancel = undefined;
  if (current && !current.isDestroyed()) {
    current.removeAllListeners('close');
    current.destroy();
  }
}

/** Invoked when the user cancels during download/prepare (button or window close). */
export function setUpdateDialogCancelHandler(handler: (() => void) | undefined): void {
  onCancel = handler;
}

/** Resolves when the user picks an action in the ready/failed states. */
export function waitForUpdateDialogAction(): Promise<UpdateDialogAction> {
  return new Promise((resolve) => {
    onAction = (action) => {
      if (action === 'cancel') return;
      onAction = undefined;
      resolve(action);
    };
  });
}

export function updateDialogParent(): BrowserWindow | undefined {
  return BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
}
