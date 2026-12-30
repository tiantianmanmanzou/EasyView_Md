import { Terminal, type ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import type { DesktopTerminalApi, DesktopThemeMode } from '../../contracts';
import { DOCK_GRIP_ICON_SVG } from '../panelDock';
import { tDesktopTerminal } from './desktopTerminal.i18n';
import { resolveTerminalKeyAction } from './terminalKeymap';
import { TerminalImeOrderGuard } from './terminalImeOrderGuard';
import { TerminalWheelCoalescer } from './terminalWheelCoalescer';
import { attachTerminalInlineImages, type TerminalInlineImagesController } from './terminalInlineImages';
import {
  clipboardDataHasImage,
  resolveTerminalPaste,
  TERMINAL_IMAGE_PASTE_CONTROL_CHAR,
} from './terminalClipboardPaste';
import {
  clampTerminalPanelWidth,
  loadTerminalPanelWidth,
  saveTerminalPanelWidth,
  TERMINAL_PANEL_DEFAULT_WIDTH,
} from './terminalPanelWidth';
import {
  isTerminalFont,
  loadTerminalFont,
  saveTerminalFont,
  terminalFontFamily,
  TERMINAL_FONTS,
  type TerminalFont,
} from './terminalFont';
import { canMeasureTerminalBox, planTerminalTabFits } from './terminalTabFit';
import { TerminalWriteBackpressure } from './terminalWriteBackpressure';

export type RightPanelMode = 'ai' | 'terminal';

export { TERMINAL_FONT_FAMILIES, terminalFontFamily } from './terminalFont';
export const TERMINAL_FONT_FAMILY = terminalFontFamily('sarasa');

const TERMINAL_FONT_SIZE_STORAGE_KEY = 'easyview-desktop-terminal-font-size';
const TERMINAL_TABBAR_VISIBLE_STORAGE_KEY = 'easyview-desktop-terminal-tabbar-visible';
const FONT_SIZE_MIN = 10;
const FONT_SIZE_MAX = 24;
const FONT_SIZE_DEFAULT = 13;
const SCROLLBACK_LINES = 10_000;
const PTY_RESIZE_DEBOUNCE_MS = 120;
const TERMINAL_CLEAR_CONTROL_CHAR = '\x0c';
const TERMINAL_CLEAR_SCROLLBACK_SEQ = '\x1b[3J';

export const TERMINAL_ICON_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>';

const DARK_TERMINAL_THEME: ITheme = {
  background: '#181a1f',
  foreground: '#e5e7eb',
  cursor: '#60a5fa',
  cursorAccent: '#181a1f',
  selectionBackground: 'rgba(96, 165, 250, 0.32)',
  black: '#1e222a',
  red: '#f87171',
  green: '#4ade80',
  yellow: '#facc15',
  blue: '#60a5fa',
  magenta: '#c084fc',
  cyan: '#22d3ee',
  white: '#e5e7eb',
  brightBlack: '#6b7280',
  brightRed: '#fca5a5',
  brightGreen: '#86efac',
  brightYellow: '#fde047',
  brightBlue: '#93c5fd',
  brightMagenta: '#d8b4fe',
  brightCyan: '#67e8f9',
  brightWhite: '#f9fafb',
};

const LIGHT_TERMINAL_THEME: ITheme = {
  background: '#fafafa',
  foreground: '#1f2937',
  cursor: '#2563eb',
  cursorAccent: '#fafafa',
  selectionBackground: 'rgba(37, 99, 235, 0.22)',
  black: '#1f2937',
  red: '#dc2626',
  green: '#16a34a',
  yellow: '#ca8a04',
  blue: '#2563eb',
  magenta: '#9333ea',
  cyan: '#0891b2',
  white: '#d1d5db',
  brightBlack: '#6b7280',
  brightRed: '#ef4444',
  brightGreen: '#22c55e',
  brightYellow: '#eab308',
  brightBlue: '#3b82f6',
  brightMagenta: '#a855f7',
  brightCyan: '#06b6d4',
  brightWhite: '#111827',
};

function resolveXtermTheme(mode: DesktopThemeMode, hostEl?: HTMLElement): ITheme {
  const base = mode === 'dark' ? DARK_TERMINAL_THEME : LIGHT_TERMINAL_THEME;
  const computed = hostEl ? getComputedStyle(hostEl) : null;
  const bg = computed?.backgroundColor && computed.backgroundColor !== 'rgba(0, 0, 0, 0)' && computed.backgroundColor !== 'transparent'
    ? computed.backgroundColor
    : (base.background ?? '#181a1f');
  const fg = computed?.color || (base.foreground ?? '#e5e7eb');
  return {
    ...base,
    background: bg,
    foreground: fg,
    cursorAccent: bg,
  };
}

interface TerminalTabInstance {
  id: string;
  index: number;
  title: string;
  sessionId: string | null;
  cwd: string | null;
  exited: boolean;
  exitCode: number | null;
  container: HTMLDivElement;
  terminal: Terminal;
  fitAddon: FitAddon;
  searchAddon: SearchAddon;
  inlineImages: TerminalInlineImagesController;
  dataDisposable: { dispose(): void };
  backpressure: TerminalWriteBackpressure;
  pendingFit: boolean;
  pendingFontSync: boolean;
  ptyResizeTimer: ReturnType<typeof setTimeout> | null;
  fontFitRaf: number | null;
}

export interface DesktopTerminalPanelDeps {
  container: HTMLElement;
  terminalApi: DesktopTerminalApi;
  openExternalUrl: (url: string) => void;
  copyText: (text: string) => void;
  hasClipboardImage?: () => Promise<boolean>;
  getThemeMode: () => DesktopThemeMode;
  isMac: boolean;
  onClose?: () => void;
}

export interface DesktopTerminalPanel {
  element: HTMLElement;
  setVisible(visible: boolean): void;
  setWidth(width: number): void;
  setTheme(mode: DesktopThemeMode): void;
  focusActive(): void;
  destroy(): void;
}

function loadStoredNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed)) return Math.max(min, Math.min(max, Math.round(parsed)));
  } catch {
    // Ignore storage read errors.
  }
  return fallback;
}

function saveStoredNumber(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage write errors.
  }
}

function loadStoredBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // Ignore storage read errors.
  }
  return fallback;
}

function saveStoredBoolean(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? 'true' : 'false');
  } catch {
    // Ignore storage write errors.
  }
}

function shortShellName(shellPath: string): string {
  const base = shellPath.split(/[\\/]/).pop() ?? shellPath;
  return base.replace(/\.exe$/i, '');
}

export function createDesktopTerminalPanel(deps: DesktopTerminalPanelDeps): DesktopTerminalPanel {
  const root = document.createElement('div');
  root.className = 'desktop-terminal-panel hidden';
  root.style.width = `${loadTerminalPanelWidth(localStorage, window.innerWidth)}px`;

  let fontSize = loadStoredNumber(TERMINAL_FONT_SIZE_STORAGE_KEY, FONT_SIZE_DEFAULT, FONT_SIZE_MIN, FONT_SIZE_MAX);
  let fontId: TerminalFont = loadTerminalFont(localStorage);
  let tabBarVisible = loadStoredBoolean(TERMINAL_TABBAR_VISIBLE_STORAGE_KEY, false);
  let themeMode: DesktopThemeMode = deps.getThemeMode();
  let visible = false;
  let tabCounter = 0;
  let activeTabId: string | null = null;
  let searchCaseSensitive = false;
  let searchRegex = false;
  let disposed = false;

  const tabs = new Map<string, TerminalTabInstance>();
  const sessionToTab = new Map<string, string>();

  // Resizer
  const resizer = document.createElement('div');
  resizer.className = 'desktop-terminal-resizer';
  resizer.title = tDesktopTerminal('action.resize');

  // Header
  const header = document.createElement('div');
  header.className = 'desktop-terminal-header';

  const grip = document.createElement('span');
  grip.className = 'ai-chat-dock-grip';
  grip.dataset.dockGrip = 'aiChat';
  grip.title = tDesktopTerminal('action.dragToDock');
  grip.innerHTML = DOCK_GRIP_ICON_SVG;

  const actions = document.createElement('div');
  actions.className = 'desktop-terminal-header-actions';
  actions.innerHTML = `
    <button class="desktop-terminal-icon-btn" data-action="toggle-tabbar" type="button" title="${tDesktopTerminal(tabBarVisible ? 'action.hideTabBar' : 'action.showTabBar')}" aria-pressed="${tabBarVisible ? 'true' : 'false'}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="4" x2="9" y2="9"/></svg>
    </button>
    <button class="desktop-terminal-icon-btn" data-action="search" type="button" title="${tDesktopTerminal('action.search')}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    </button>
    <select class="desktop-terminal-font-select" data-action="font-family" title="${tDesktopTerminal('font.label')}" aria-label="${tDesktopTerminal('font.label')}">
      ${TERMINAL_FONTS.map((font) => `<option value="${font}"${font === fontId ? ' selected' : ''}>${tDesktopTerminal(`font.${font}`)}</option>`).join('')}
    </select>
    <button class="desktop-terminal-icon-btn desktop-terminal-text-btn" data-action="font-dec" type="button" title="${tDesktopTerminal('action.fontDecrease')}">A-</button>
    <button class="desktop-terminal-icon-btn desktop-terminal-text-btn" data-action="font-inc" type="button" title="${tDesktopTerminal('action.fontIncrease')}">A+</button>
    <button class="desktop-terminal-icon-btn" data-action="clear" type="button" title="${tDesktopTerminal('action.clear')}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="8" y1="8" x2="16" y2="16"/></svg>
    </button>
    <button class="desktop-terminal-icon-btn" data-action="open-external" type="button" title="${tDesktopTerminal('action.openExternal')}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
    </button>
    <button class="desktop-terminal-icon-btn" data-action="close-panel" type="button" title="${tDesktopTerminal('action.closePanel')}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
    </button>
  `;
  header.append(grip, actions);

  // Tab bar
  const tabBar = document.createElement('div');
  tabBar.className = tabBarVisible ? 'desktop-terminal-tabbar' : 'desktop-terminal-tabbar hidden';
  tabBar.setAttribute('role', 'tablist');
  const toggleTabBarBtn = actions.querySelector<HTMLButtonElement>('[data-action="toggle-tabbar"]');
  toggleTabBarBtn?.classList.toggle('active', tabBarVisible);

  // Search overlay
  const searchBar = document.createElement('div');
  searchBar.className = 'desktop-terminal-search hidden';
  searchBar.innerHTML = `
    <input class="desktop-terminal-search-input" type="text" placeholder="${tDesktopTerminal('search.placeholder')}" />
    <button class="desktop-terminal-search-btn" data-search="case" type="button" title="${tDesktopTerminal('search.caseSensitive')}">Aa</button>
    <button class="desktop-terminal-search-btn" data-search="regex" type="button" title="${tDesktopTerminal('search.regex')}">.*</button>
    <button class="desktop-terminal-search-btn" data-search="prev" type="button" title="${tDesktopTerminal('search.prev')}">↑</button>
    <button class="desktop-terminal-search-btn" data-search="next" type="button" title="${tDesktopTerminal('search.next')}">↓</button>
    <button class="desktop-terminal-search-btn" data-search="close" type="button" title="${tDesktopTerminal('search.close')}">×</button>
  `;
  const searchInput = searchBar.querySelector('.desktop-terminal-search-input') as HTMLInputElement;

  // Viewport body
  const body = document.createElement('div');
  body.className = 'desktop-terminal-body';

  // Context menu
  const contextMenu = document.createElement('div');
  contextMenu.className = 'desktop-terminal-context-menu hidden';
  contextMenu.innerHTML = `
    <button type="button" data-ctx="copy">${tDesktopTerminal('context.copy')}</button>
    <button type="button" data-ctx="paste">${tDesktopTerminal('context.paste')}</button>
    <button type="button" data-ctx="clear">${tDesktopTerminal('context.clear')}</button>
    <button type="button" data-ctx="new-tab">${tDesktopTerminal('context.newTab')}</button>
  `;

  root.append(resizer, header, tabBar, searchBar, body, contextMenu);
  deps.container.appendChild(root);

  function getActiveTab(): TerminalTabInstance | null {
    return activeTabId ? tabs.get(activeTabId) ?? null : null;
  }

  function currentXtermTheme(): ITheme {
    return resolveXtermTheme(themeMode, root);
  }

  function hideContextMenu(): void {
    contextMenu.classList.add('hidden');
  }

  function renderTabs(): void {
    tabBar.innerHTML = '';
    for (const tab of tabs.values()) {
      const item = document.createElement('div');
      item.className = 'desktop-terminal-tab';
      item.setAttribute('role', 'tab');
      item.setAttribute('aria-selected', String(tab.id === activeTabId));
      if (tab.id === activeTabId) item.classList.add('active');
      if (tab.exited) item.classList.add('exited');

      const label = document.createElement('span');
      label.className = 'desktop-terminal-tab-label';
      label.textContent = tab.title;
      label.title = tab.cwd ?? tab.title;

      item.appendChild(label);

      if (tab.exited) {
        const restartBtn = document.createElement('button');
        restartBtn.type = 'button';
        restartBtn.className = 'desktop-terminal-tab-action';
        restartBtn.title = tDesktopTerminal('action.restart');
        restartBtn.textContent = '↻';
        restartBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          void restartTab(tab.id);
        });
        item.appendChild(restartBtn);
      }

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'desktop-terminal-tab-close';
      closeBtn.title = tDesktopTerminal('action.closeTab');
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        void closeTab(tab.id);
      });
      item.appendChild(closeBtn);

      item.addEventListener('click', () => activateTab(tab.id));
      tabBar.appendChild(item);
    }

    const addTabBtn = document.createElement('button');
    addTabBtn.type = 'button';
    addTabBtn.className = 'desktop-terminal-tab-add';
    addTabBtn.title = tDesktopTerminal('action.newTab');
    addTabBtn.setAttribute('aria-label', tDesktopTerminal('action.newTab'));
    addTabBtn.textContent = '+';
    addTabBtn.addEventListener('click', () => {
      void createTab(getActiveTab()?.cwd ?? undefined);
    });
    tabBar.appendChild(addTabBtn);
  }

  function measureTabBox(tab: TerminalTabInstance): { width: number; height: number } {
    const rect = tab.container.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }

  function clearTabTimers(tab: TerminalTabInstance): void {
    if (tab.ptyResizeTimer !== null) {
      clearTimeout(tab.ptyResizeTimer);
      tab.ptyResizeTimer = null;
    }
    if (tab.fontFitRaf !== null) {
      cancelAnimationFrame(tab.fontFitRaf);
      tab.fontFitRaf = null;
    }
  }

  function flushPtyResize(tab: TerminalTabInstance): void {
    if (tab.ptyResizeTimer !== null) {
      clearTimeout(tab.ptyResizeTimer);
      tab.ptyResizeTimer = null;
    }
    if (tab.sessionId && !tab.exited) {
      deps.terminalApi.resize(tab.sessionId, tab.terminal.cols, tab.terminal.rows);
    }
  }

  function schedulePtyResize(tab: TerminalTabInstance): void {
    if (tab.ptyResizeTimer !== null) {
      clearTimeout(tab.ptyResizeTimer);
    }
    tab.ptyResizeTimer = setTimeout(() => {
      tab.ptyResizeTimer = null;
      if (disposed || !tabs.has(tab.id)) return;
      flushPtyResize(tab);
    }, PTY_RESIZE_DEBOUNCE_MS);
  }

  function syncTabFont(tab: TerminalTabInstance): void {
    const family = terminalFontFamily(fontId);
    if (tab.terminal.options.fontSize !== fontSize) {
      tab.terminal.options.fontSize = fontSize;
    }
    if (tab.terminal.options.fontFamily !== family) {
      tab.terminal.options.fontFamily = family;
    }
    tab.pendingFontSync = false;
  }

  function fitTab(tab: TerminalTabInstance, opts?: { debouncePtyResize?: boolean }): boolean {
    const box = measureTabBox(tab);
    if (!visible || !canMeasureTerminalBox(body.clientWidth, body.clientHeight) || !canMeasureTerminalBox(box.width, box.height)) {
      tab.pendingFit = true;
      return false;
    }
    try {
      tab.fitAddon.fit();
      tab.pendingFit = false;
      tab.inlineImages.relayout();
      if (tab.sessionId && !tab.exited) {
        if (opts?.debouncePtyResize) {
          schedulePtyResize(tab);
        } else {
          flushPtyResize(tab);
        }
      }
      return true;
    } catch {
      tab.pendingFit = true;
      return false;
    }
  }

  function scheduleActiveFontFit(tab: TerminalTabInstance): void {
    if (tab.fontFitRaf !== null) {
      cancelAnimationFrame(tab.fontFitRaf);
    }
    tab.fontFitRaf = requestAnimationFrame(() => {
      tab.fontFitRaf = null;
      if (disposed || !tabs.has(tab.id) || activeTabId !== tab.id) return;
      fitTab(tab, { debouncePtyResize: true });
    });
  }

  function fitAllTabs(opts?: { debouncePtyResize?: boolean }): void {
    const plan = planTerminalTabFits(
      visible,
      [...tabs.values()].map((tab) => {
        const box = measureTabBox(tab);
        return { id: tab.id, width: box.width, height: box.height };
      }),
    );
    for (const tabId of plan.deferred) {
      const tab = tabs.get(tabId);
      if (tab) tab.pendingFit = true;
    }
    for (const tabId of plan.fitNow) {
      const tab = tabs.get(tabId);
      if (tab) fitTab(tab, opts);
    }
  }

  function activateTab(tabId: string): void {
    if (!tabs.has(tabId)) return;
    activeTabId = tabId;
    for (const tab of tabs.values()) {
      tab.container.classList.toggle('active', tab.id === tabId);
    }
    renderTabs();
    const active = getActiveTab();
    if (active) {
      requestAnimationFrame(() => {
        if (disposed || activeTabId !== active.id) return;
        if (active.pendingFontSync) syncTabFont(active);
        fitTab(active);
        active.inlineImages.relayout();
        active.terminal.focus();
      });
    }
  }

  async function checkClipboardHasImage(): Promise<boolean> {
    if (deps.hasClipboardImage) {
      try {
        return await deps.hasClipboardImage();
      } catch {
        // Fallback to web Clipboard API below.
      }
    }
    try {
      if (typeof navigator.clipboard?.read === 'function') {
        const items = await navigator.clipboard.read();
        return items.some((item) => item.types.some((type) => type.startsWith('image/')));
      }
    } catch {
      // Clipboard read may be unavailable if unfocused.
    }
    return false;
  }

  async function pasteIntoTab(tab: TerminalTabInstance): Promise<void> {
    const outcome = await resolveTerminalPaste({
      readText: () => navigator.clipboard.readText(),
      hasImage: checkClipboardHasImage,
    });
    if (outcome.kind === 'text') {
      tab.terminal.paste(outcome.text);
    } else if (outcome.kind === 'imageControl') {
      if (tab.sessionId && !tab.exited) {
        deps.terminalApi.write(tab.sessionId, outcome.data);
      }
    }
  }

  function openSearch(): void {
    searchBar.classList.remove('hidden');
    searchInput.focus();
    searchInput.select();
  }

  function closeSearch(): void {
    searchBar.classList.add('hidden');
    getActiveTab()?.terminal.focus();
  }

  function runSearch(direction: 'next' | 'prev'): void {
    const tab = getActiveTab();
    const query = searchInput.value;
    if (!tab || !query) return;
    const opts = { caseSensitive: searchCaseSensitive, regex: searchRegex };
    if (direction === 'next') tab.searchAddon.findNext(query, opts);
    else tab.searchAddon.findPrevious(query, opts);
  }

  function clearTab(tab: TerminalTabInstance | null): void {
    if (!tab) return;
    if (tab.sessionId && !tab.exited) {
      if (tab.terminal.buffer.active.type !== 'alternate') {
        tab.terminal.write(TERMINAL_CLEAR_SCROLLBACK_SEQ);
      }
      deps.terminalApi.write(tab.sessionId, TERMINAL_CLEAR_CONTROL_CHAR);
      tab.terminal.focus();
      return;
    }
    tab.terminal.clear();
  }

  function applyFontChangeToTabs(): void {
    const active = getActiveTab();
    for (const tab of tabs.values()) {
      if (tab === active && visible) {
        syncTabFont(tab);
        scheduleActiveFontFit(tab);
      } else {
        tab.pendingFontSync = true;
        tab.pendingFit = true;
      }
    }
  }

  function applyFontSize(nextSize: number): void {
    const clamped = Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, nextSize));
    if (clamped === fontSize) return;
    fontSize = clamped;
    saveStoredNumber(TERMINAL_FONT_SIZE_STORAGE_KEY, fontSize);
    applyFontChangeToTabs();
  }

  function applyFontFamily(next: string): void {
    if (!isTerminalFont(next) || next === fontId) return;
    fontId = next;
    saveTerminalFont(localStorage, fontId);
    applyFontChangeToTabs();
  }

  async function spawnSessionForTab(tab: TerminalTabInstance, cwd?: string): Promise<void> {
    tab.exited = false;
    tab.exitCode = null;
    const result = await deps.terminalApi.open({
      cwd,
      cols: Math.max(20, tab.terminal.cols),
      rows: Math.max(8, tab.terminal.rows),
    });
    if (disposed || !tabs.has(tab.id)) {
      if (result.ok) void deps.terminalApi.close(result.value.sessionId);
      return;
    }
    if (!result.ok) {
      tab.exited = true;
      tab.terminal.writeln(`\r\n\x1b[31m${tDesktopTerminal('status.startFailed', { message: result.message })}\x1b[0m`);
      renderTabs();
      return;
    }
    tab.sessionId = result.value.sessionId;
    tab.cwd = result.value.cwd;
    tab.title = `${shortShellName(result.value.shell)} #${tab.index}`;
    sessionToTab.set(result.value.sessionId, tab.id);
    renderTabs();
    fitAllTabs();
  }

  async function createTab(cwd?: string): Promise<void> {
    tabCounter += 1;
    const index = tabCounter;
    const id = `tab-${index}-${Date.now()}`;

    const container = document.createElement('div');
    container.className = 'desktop-terminal-instance';
    body.appendChild(container);

    const terminal = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontFamily: terminalFontFamily(fontId),
      fontSize,
      lineHeight: 1.25,
      scrollback: SCROLLBACK_LINES,
      smoothScrollDuration: 0,
      scrollSensitivity: 1,
      fastScrollSensitivity: 5,
      allowProposedApi: true,
      windowOptions: {
        getWinSizePixels: true,
        getCellSizePixels: true,
        getWinSizeChars: true,
      },
      theme: currentXtermTheme(),
    });

    const fitAddon = new FitAddon();
    const searchAddon = new SearchAddon();
    const unicode11Addon = new Unicode11Addon();
    const webLinksAddon = new WebLinksAddon((_event, uri) => {
      deps.openExternalUrl(uri);
    });

    terminal.loadAddon(fitAddon);
    terminal.loadAddon(searchAddon);
    terminal.loadAddon(unicode11Addon);
    terminal.loadAddon(webLinksAddon);
    terminal.unicode.activeVersion = '11';
    terminal.open(container);

    const wheelCoalescer = new TerminalWheelCoalescer(16, 120, 6);
    const syntheticWheelEvents = new WeakSet<WheelEvent>();
    container.addEventListener('wheel', (event) => {
      if (syntheticWheelEvents.has(event)) return;
      if (terminal.modes.mouseTrackingMode === 'none') return;
      if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || event.ctrlKey || event.metaKey || event.altKey) return;
      if (Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const steps = wheelCoalescer.accumulateSteps(event.deltaY, event.timeStamp);
      if (steps === 0) return;
      // Use |deltaY| = 60 (>= 50) so xterm.js CoreMouseService emits exactly one wheel
      // report per synthetic event without applying its extra 0.3x trackpad attenuation.
      const stepDeltaY = Math.sign(steps) * 60;
      const count = Math.abs(steps);
      for (let i = 0; i < count; i++) {
        const synthetic = new WheelEvent('wheel', {
          bubbles: true,
          cancelable: true,
          deltaX: 0,
          deltaY: stepDeltaY,
          deltaMode: WheelEvent.DOM_DELTA_PIXEL,
          clientX: event.clientX,
          clientY: event.clientY,
          shiftKey: event.shiftKey,
        });
        syntheticWheelEvents.add(synthetic);
        event.target?.dispatchEvent(synthetic);
      }
    }, { capture: true, passive: false });

    const imeOrderGuard = new TerminalImeOrderGuard((seq) => {
      if (tab.sessionId && !tab.exited) {
        deps.terminalApi.write(tab.sessionId, seq);
      }
    });

    const inlineImages = attachTerminalInlineImages({
      terminal,
      writeToPty: (data) => {
        if (tab.sessionId && !tab.exited) {
          deps.terminalApi.write(tab.sessionId, data);
        }
      },
    });

    const dataDisposable = terminal.onData((data) => {
      if (tab.sessionId && !tab.exited) {
        deps.terminalApi.write(tab.sessionId, data);
      }
      imeOrderGuard.onDataWritten();
    });

    const tab: TerminalTabInstance = {
      id,
      index,
      title: tDesktopTerminal('tab.defaultTitle', { index }),
      sessionId: null,
      cwd: cwd ?? null,
      exited: false,
      exitCode: null,
      container,
      terminal,
      fitAddon,
      searchAddon,
      inlineImages,
      dataDisposable,
      backpressure: new TerminalWriteBackpressure(
        () => {
          if (tab.sessionId && !tab.exited) deps.terminalApi.pause(tab.sessionId);
        },
        () => {
          if (tab.sessionId) deps.terminalApi.resume(tab.sessionId);
        },
      ),
      pendingFit: true,
      pendingFontSync: false,
      ptyResizeTimer: null,
      fontFitRaf: null,
    };

    // Intercept native DOM paste (triggered on macOS by Electron Edit > Paste / Cmd+V)
    // when the clipboard contains an image without text so Claude Code / TUI apps receive Ctrl+V.
    container.addEventListener('paste', (event) => {
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (text) return;
      if (clipboardDataHasImage(event.clipboardData)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (tab.sessionId && !tab.exited) {
          deps.terminalApi.write(tab.sessionId, TERMINAL_IMAGE_PASTE_CONTROL_CHAR);
        }
        return;
      }
      // Fallback for macOS TIFF-only clipboard images that Chromium does not expose in clipboardData.
      if (deps.hasClipboardImage) {
        void checkClipboardHasImage().then((hasImage) => {
          if (hasImage && tab.sessionId && !tab.exited) {
            deps.terminalApi.write(tab.sessionId, TERMINAL_IMAGE_PASTE_CONTROL_CHAR);
          }
        });
      }
    }, { capture: true });

    terminal.attachCustomKeyEventHandler((event) => {
      if (imeOrderGuard.handleKeyDown(event, terminal.modes.applicationCursorKeysMode)) {
        event.preventDefault();
        return false;
      }
      const action = resolveTerminalKeyAction(event, {
        isMac: deps.isMac,
        hasSelection: terminal.hasSelection(),
      });
      if (action.kind === 'passthrough') return true;
      event.preventDefault();
      if (action.kind === 'send') {
        if (tab.sessionId && !tab.exited) deps.terminalApi.write(tab.sessionId, action.data);
      } else if (action.kind === 'copy') {
        const selected = terminal.getSelection();
        if (selected) deps.copyText(selected);
      } else if (action.kind === 'paste') {
        void pasteIntoTab(tab);
      } else if (action.kind === 'clear') {
        clearTab(tab);
      } else if (action.kind === 'search') {
        openSearch();
      } else if (action.kind === 'newTab') {
        void createTab(tab.cwd ?? undefined);
      } else if (action.kind === 'fontIncrease') {
        applyFontSize(fontSize + 1);
      } else if (action.kind === 'fontDecrease') {
        applyFontSize(fontSize - 1);
      }
      return false;
    });

    tabs.set(id, tab);
    activateTab(id);
    await spawnSessionForTab(tab, cwd);
  }

  async function restartTab(tabId: string): Promise<void> {
    const tab = tabs.get(tabId);
    if (!tab) return;
    clearTabTimers(tab);
    if (tab.sessionId) {
      sessionToTab.delete(tab.sessionId);
      tab.backpressure.reset();
      void deps.terminalApi.close(tab.sessionId);
      tab.sessionId = null;
    }
    tab.terminal.reset();
    await spawnSessionForTab(tab, tab.cwd ?? undefined);
    tab.terminal.focus();
  }

  async function closeTab(tabId: string): Promise<void> {
    const tab = tabs.get(tabId);
    if (!tab) return;
    clearTabTimers(tab);
    tabs.delete(tabId);
    if (tab.sessionId) {
      sessionToTab.delete(tab.sessionId);
      tab.backpressure.reset();
      void deps.terminalApi.close(tab.sessionId);
    }
    tab.dataDisposable.dispose();
    tab.inlineImages.dispose();
    tab.terminal.dispose();
    tab.container.remove();

    if (tabs.size === 0) {
      activeTabId = null;
      renderTabs();
      if (visible) void createTab();
      return;
    }
    if (activeTabId === tabId) {
      const next = tabs.keys().next().value as string | undefined;
      if (next) activateTab(next);
    } else {
      renderTabs();
    }
  }

  // Subscribe to PTY events
  const dataSub = deps.terminalApi.onData(({ sessionId, data }) => {
    const tabId = sessionToTab.get(sessionId);
    if (!tabId) return;
    const tab = tabs.get(tabId);
    if (!tab) return;
    const filtered = tab.inlineImages.processPtyData(data);
    if (!filtered) return;
    tab.backpressure.beginWrite(filtered.length);
    tab.terminal.write(filtered, () => {
      tab.backpressure.endWrite(filtered.length);
    });
  });

  const exitSub = deps.terminalApi.onExit(({ sessionId, exitCode }) => {
    const tabId = sessionToTab.get(sessionId);
    if (!tabId) return;
    const tab = tabs.get(tabId);
    if (!tab) return;
    sessionToTab.delete(sessionId);
    tab.backpressure.reset();
    tab.exited = true;
    tab.exitCode = exitCode;
    tab.terminal.writeln(`\r\n\x1b[90m[${tDesktopTerminal('status.exited', { code: exitCode })}]\x1b[0m`);
    renderTabs();
  });

  // Header actions
  function applyTabBarVisible(next: boolean): void {
    tabBarVisible = next;
    tabBar.classList.toggle('hidden', !tabBarVisible);
    if (toggleTabBarBtn) {
      toggleTabBarBtn.classList.toggle('active', tabBarVisible);
      toggleTabBarBtn.setAttribute('aria-pressed', tabBarVisible ? 'true' : 'false');
      toggleTabBarBtn.title = tDesktopTerminal(tabBarVisible ? 'action.hideTabBar' : 'action.showTabBar');
    }
    saveStoredBoolean(TERMINAL_TABBAR_VISIBLE_STORAGE_KEY, tabBarVisible);
    fitAllTabs();
  }

  const fontSelect = actions.querySelector<HTMLSelectElement>('.desktop-terminal-font-select');
  fontSelect?.addEventListener('change', () => applyFontFamily(fontSelect.value));
  fontSelect?.addEventListener('mousedown', (event) => event.stopPropagation());

  actions.addEventListener('click', (event) => {
    const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'toggle-tabbar') {
      applyTabBarVisible(!tabBarVisible);
    } else if (action === 'new-tab') {
      void createTab(getActiveTab()?.cwd ?? undefined);
    } else if (action === 'search') {
      if (searchBar.classList.contains('hidden')) openSearch();
      else closeSearch();
    } else if (action === 'clear') {
      clearTab(getActiveTab());
    } else if (action === 'font-dec') {
      applyFontSize(fontSize - 1);
    } else if (action === 'font-inc') {
      applyFontSize(fontSize + 1);
    } else if (action === 'open-external') {
      void deps.terminalApi.openExternal(getActiveTab()?.cwd ?? undefined);
    } else if (action === 'close-panel') {
      deps.onClose?.();
    }
  });

  // Search bar interactions
  searchInput.addEventListener('input', () => runSearch('next'));
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      runSearch(event.shiftKey ? 'prev' : 'next');
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeSearch();
    }
  });
  searchBar.addEventListener('click', (event) => {
    const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-search]');
    if (!btn) return;
    const kind = btn.dataset.search;
    if (kind === 'case') {
      searchCaseSensitive = !searchCaseSensitive;
      btn.classList.toggle('active', searchCaseSensitive);
      runSearch('next');
    } else if (kind === 'regex') {
      searchRegex = !searchRegex;
      btn.classList.toggle('active', searchRegex);
      runSearch('next');
    } else if (kind === 'prev') {
      runSearch('prev');
    } else if (kind === 'next') {
      runSearch('next');
    } else if (kind === 'close') {
      closeSearch();
    }
  });

  // Context menu
  body.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    const rect = root.getBoundingClientRect();
    const left = Math.min(Math.max(4, event.clientX - rect.left), Math.max(4, rect.width - 140));
    const top = Math.min(Math.max(4, event.clientY - rect.top), Math.max(4, rect.height - 140));
    contextMenu.style.left = `${left}px`;
    contextMenu.style.top = `${top}px`;
    contextMenu.classList.remove('hidden');
  });
  contextMenu.addEventListener('click', (event) => {
    const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-ctx]');
    if (!btn) return;
    hideContextMenu();
    const tab = getActiveTab();
    const action = btn.dataset.ctx;
    if (action === 'copy' && tab) {
      const selected = tab.terminal.getSelection();
      if (selected) deps.copyText(selected);
    } else if (action === 'paste' && tab) {
      void pasteIntoTab(tab);
    } else if (action === 'clear' && tab) {
      clearTab(tab);
    } else if (action === 'new-tab') {
      void createTab(tab?.cwd ?? undefined);
    }
  });
  const onDocumentPointerDown = (event: PointerEvent): void => {
    if (!contextMenu.classList.contains('hidden') && !contextMenu.contains(event.target as Node)) {
      hideContextMenu();
    }
  };
  document.addEventListener('pointerdown', onDocumentPointerDown, true);

  let resizeStartX = 0;
  let resizeStartWidth = TERMINAL_PANEL_DEFAULT_WIDTH;
  const onResizeMove = (event: PointerEvent): void => {
    const dockSide = deps.container.dataset.dockSide === 'left' ? 'left' : 'right';
    const delta = dockSide === 'left' ? event.clientX - resizeStartX : resizeStartX - event.clientX;
    const nextWidth = clampTerminalPanelWidth(resizeStartWidth + delta, window.innerWidth);
    root.style.width = `${nextWidth}px`;
    saveTerminalPanelWidth(localStorage, nextWidth);
    fitAllTabs({ debouncePtyResize: true });
  };
  const onResizeUp = (): void => {
    root.classList.remove('resizing');
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeUp);
    for (const tab of tabs.values()) {
      if (tab.ptyResizeTimer !== null) flushPtyResize(tab);
    }
  };
  resizer.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    resizeStartX = event.clientX;
    resizeStartWidth = root.getBoundingClientRect().width || TERMINAL_PANEL_DEFAULT_WIDTH;
    root.classList.add('resizing');
    window.addEventListener('pointermove', onResizeMove);
    window.addEventListener('pointerup', onResizeUp);
  });

  // Auto-fit when container resizes
  const resizeObserver = new ResizeObserver(() => {
    fitAllTabs();
  });
  resizeObserver.observe(body);
  const onWindowResize = (): void => {
    const storedWidth = loadTerminalPanelWidth(localStorage, window.innerWidth);
    root.style.width = `${storedWidth}px`;
    fitAllTabs();
  };
  window.addEventListener('resize', onWindowResize);

  // Keep xterm canvas background/foreground synced with app theme & depth CSS variables
  const syncThemeFromCss = (): void => {
    themeMode = deps.getThemeMode();
    const nextTheme = currentXtermTheme();
    for (const tab of tabs.values()) {
      tab.terminal.options.theme = nextTheme;
    }
  };
  const onProductThemeChanged = (): void => {
    requestAnimationFrame(syncThemeFromCss);
  };
  window.addEventListener('easyview:productThemeChanged', onProductThemeChanged);
  const themeObserver = new MutationObserver(() => {
    syncThemeFromCss();
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-theme'] });
  themeObserver.observe(document.body, { attributes: true, attributeFilter: ['style', 'class'] });

  return {
    element: root,
    setVisible(nextVisible: boolean): void {
      const wasVisible = visible;
      visible = nextVisible;
      root.classList.toggle('hidden', !visible);
      if (visible && !wasVisible) {
        const storedWidth = loadTerminalPanelWidth(localStorage, window.innerWidth);
        root.style.width = `${storedWidth}px`;
        syncThemeFromCss();
        if (tabs.size === 0) {
          void createTab();
        } else {
          requestAnimationFrame(() => {
            syncThemeFromCss();
            const active = getActiveTab();
            if (active?.pendingFontSync) syncTabFont(active);
            fitAllTabs();
            active?.terminal.focus();
          });
        }
      }
    },
    setWidth(width: number): void {
      root.style.width = `${clampTerminalPanelWidth(width, window.innerWidth)}px`;
      fitAllTabs();
    },
    setTheme(mode: DesktopThemeMode): void {
      themeMode = mode;
      const nextTheme = currentXtermTheme();
      for (const tab of tabs.values()) {
        tab.terminal.options.theme = nextTheme;
      }
    },
    focusActive(): void {
      getActiveTab()?.terminal.focus();
    },
    destroy(): void {
      disposed = true;
      dataSub.unsubscribe();
      exitSub.unsubscribe();
      resizeObserver.disconnect();
      themeObserver.disconnect();
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('easyview:productThemeChanged', onProductThemeChanged);
      document.removeEventListener('pointerdown', onDocumentPointerDown, true);
      for (const tab of tabs.values()) {
        clearTabTimers(tab);
        tab.backpressure.reset();
        if (tab.sessionId) void deps.terminalApi.close(tab.sessionId);
        tab.dataDisposable.dispose();
        tab.inlineImages.dispose();
        tab.terminal.dispose();
      }
      tabs.clear();
      sessionToTab.clear();
      root.remove();
    },
  };
}
