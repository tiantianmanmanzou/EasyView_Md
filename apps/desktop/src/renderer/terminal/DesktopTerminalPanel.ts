import { Terminal, type ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { WebglAddon } from '@xterm/addon-webgl';
import { AI_CHAT_ICON_HTML } from '@easyview/editor-core';
import type { DesktopTerminalApi, DesktopThemeMode } from '../../contracts';
import { DOCK_GRIP_ICON_SVG } from '../panelDock';
import { tDesktopTerminal } from './desktopTerminal.i18n';
import { resolveTerminalKeyAction } from './terminalKeymap';

export type RightPanelMode = 'ai' | 'terminal';

const PANEL_WIDTH_STORAGE_KEY = 'easyview-ai-chat-width';
const TERMINAL_FONT_SIZE_STORAGE_KEY = 'easyview-desktop-terminal-font-size';
const PANEL_MIN_WIDTH = 280;
const PANEL_DEFAULT_WIDTH = 360;
const FONT_SIZE_MIN = 10;
const FONT_SIZE_MAX = 24;
const FONT_SIZE_DEFAULT = 13;
const SCROLLBACK_LINES = 10_000;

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

export function createRightPanelModeSwitcher(
  activeMode: RightPanelMode,
  onSelect: (mode: RightPanelMode) => void,
): HTMLElement {
  const group = document.createElement('div');
  group.className = 'desktop-panel-mode-switcher';
  group.setAttribute('role', 'tablist');

  const aiBtn = document.createElement('button');
  aiBtn.type = 'button';
  aiBtn.className = 'desktop-panel-mode-btn';
  aiBtn.dataset.panelMode = 'ai';
  aiBtn.setAttribute('role', 'tab');
  aiBtn.setAttribute('aria-selected', String(activeMode === 'ai'));
  aiBtn.title = tDesktopTerminal('mode.ai');
  aiBtn.setAttribute('aria-label', tDesktopTerminal('mode.ai'));
  aiBtn.innerHTML = AI_CHAT_ICON_HTML;
  aiBtn.classList.toggle('active', activeMode === 'ai');
  aiBtn.addEventListener('click', () => onSelect('ai'));

  const termBtn = document.createElement('button');
  termBtn.type = 'button';
  termBtn.className = 'desktop-panel-mode-btn';
  termBtn.dataset.panelMode = 'terminal';
  termBtn.setAttribute('role', 'tab');
  termBtn.setAttribute('aria-selected', String(activeMode === 'terminal'));
  termBtn.title = tDesktopTerminal('mode.terminal');
  termBtn.setAttribute('aria-label', tDesktopTerminal('mode.terminal'));
  termBtn.innerHTML = TERMINAL_ICON_SVG;
  termBtn.classList.toggle('active', activeMode === 'terminal');
  termBtn.addEventListener('click', () => onSelect('terminal'));

  group.append(aiBtn, termBtn);
  return group;
}

export function updateRightPanelModeSwitcher(switcher: HTMLElement, mode: RightPanelMode): void {
  for (const button of switcher.querySelectorAll<HTMLButtonElement>('.desktop-panel-mode-btn')) {
    const active = button.dataset.panelMode === mode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  }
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
  webglAddon: WebglAddon | null;
  dataDisposable: { dispose(): void };
}

export interface DesktopTerminalPanelDeps {
  container: HTMLElement;
  terminalApi: DesktopTerminalApi;
  openExternalUrl: (url: string) => void;
  copyText: (text: string) => void;
  getThemeMode: () => DesktopThemeMode;
  isMac: boolean;
  onSwitchMode: (mode: RightPanelMode) => void;
  onWidthChange?: (width: number) => void;
}

export interface DesktopTerminalPanel {
  element: HTMLElement;
  setVisible(visible: boolean): void;
  setWidth(width: number): void;
  setTheme(mode: DesktopThemeMode): void;
  setModeIndicator(mode: RightPanelMode): void;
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

function shortShellName(shellPath: string): string {
  const base = shellPath.split(/[\\/]/).pop() ?? shellPath;
  return base.replace(/\.exe$/i, '');
}

export function createDesktopTerminalPanel(deps: DesktopTerminalPanelDeps): DesktopTerminalPanel {
  const root = document.createElement('div');
  root.className = 'desktop-terminal-panel hidden';
  root.style.width = `${loadStoredNumber(PANEL_WIDTH_STORAGE_KEY, PANEL_DEFAULT_WIDTH, PANEL_MIN_WIDTH, 1200)}px`;

  let fontSize = loadStoredNumber(TERMINAL_FONT_SIZE_STORAGE_KEY, FONT_SIZE_DEFAULT, FONT_SIZE_MIN, FONT_SIZE_MAX);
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

  const modeSwitcher = createRightPanelModeSwitcher('terminal', deps.onSwitchMode);

  const actions = document.createElement('div');
  actions.className = 'desktop-terminal-header-actions';
  actions.innerHTML = `
    <button class="desktop-terminal-icon-btn" data-action="search" type="button" title="${tDesktopTerminal('action.search')}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    </button>
    <button class="desktop-terminal-icon-btn desktop-terminal-text-btn" data-action="font-dec" type="button" title="${tDesktopTerminal('action.fontDecrease')}">A-</button>
    <button class="desktop-terminal-icon-btn desktop-terminal-text-btn" data-action="font-inc" type="button" title="${tDesktopTerminal('action.fontIncrease')}">A+</button>
    <button class="desktop-terminal-icon-btn" data-action="clear" type="button" title="${tDesktopTerminal('action.clear')}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="8" y1="8" x2="16" y2="16"/></svg>
    </button>
    <button class="desktop-terminal-icon-btn" data-action="open-external" type="button" title="${tDesktopTerminal('action.openExternal')}">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
    </button>
  `;
  header.append(grip, modeSwitcher, actions);

  // Tab bar
  const tabBar = document.createElement('div');
  tabBar.className = 'desktop-terminal-tabbar';
  tabBar.setAttribute('role', 'tablist');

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

  function fitTab(tab: TerminalTabInstance): void {
    if (!visible || tab.id !== activeTabId) return;
    if (body.clientWidth < 40 || body.clientHeight < 40) return;
    try {
      tab.fitAddon.fit();
      if (tab.sessionId && !tab.exited) {
        deps.terminalApi.resize(tab.sessionId, tab.terminal.cols, tab.terminal.rows);
      }
    } catch {
      // Ignore transient fit errors while layout settles.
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
        fitTab(active);
        active.terminal.focus();
      });
    }
  }

  async function pasteIntoTab(tab: TerminalTabInstance): Promise<void> {
    try {
      const text = await navigator.clipboard.readText();
      if (text) tab.terminal.paste(text);
    } catch {
      // Clipboard read may be unavailable if unfocused.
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

  function applyFontSize(nextSize: number): void {
    const clamped = Math.max(FONT_SIZE_MIN, Math.min(FONT_SIZE_MAX, nextSize));
    if (clamped === fontSize) return;
    fontSize = clamped;
    saveStoredNumber(TERMINAL_FONT_SIZE_STORAGE_KEY, fontSize);
    for (const tab of tabs.values()) {
      tab.terminal.options.fontSize = fontSize;
      fitTab(tab);
    }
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
    fitTab(tab);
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
      fontFamily: '"JetBrains Mono", "SF Mono", Menlo, Consolas, "Cascadia Mono", monospace',
      fontSize,
      lineHeight: 1.25,
      scrollback: SCROLLBACK_LINES,
      allowProposedApi: true,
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

    let webglAddon: WebglAddon | null = null;
    try {
      const addon = new WebglAddon();
      addon.onContextLoss(() => {
        addon.dispose();
        if (tab.webglAddon === addon) tab.webglAddon = null;
      });
      terminal.loadAddon(addon);
      webglAddon = addon;
    } catch {
      // Fallback gracefully to default renderer when WebGL is unavailable.
      webglAddon = null;
    }

    const dataDisposable = terminal.onData((data) => {
      if (tab.sessionId && !tab.exited) {
        deps.terminalApi.write(tab.sessionId, data);
      }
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
      webglAddon,
      dataDisposable,
    };

    terminal.attachCustomKeyEventHandler((event) => {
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
        terminal.clear();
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
    if (tab.sessionId) {
      sessionToTab.delete(tab.sessionId);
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
    tabs.delete(tabId);
    if (tab.sessionId) {
      sessionToTab.delete(tab.sessionId);
      void deps.terminalApi.close(tab.sessionId);
    }
    tab.dataDisposable.dispose();
    tab.webglAddon?.dispose();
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
    tabs.get(tabId)?.terminal.write(data);
  });

  const exitSub = deps.terminalApi.onExit(({ sessionId, exitCode }) => {
    const tabId = sessionToTab.get(sessionId);
    if (!tabId) return;
    const tab = tabs.get(tabId);
    if (!tab) return;
    sessionToTab.delete(sessionId);
    tab.exited = true;
    tab.exitCode = exitCode;
    tab.terminal.writeln(`\r\n\x1b[90m[${tDesktopTerminal('status.exited', { code: exitCode })}]\x1b[0m`);
    renderTabs();
  });

  // Header actions
  actions.addEventListener('click', (event) => {
    const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'new-tab') {
      void createTab(getActiveTab()?.cwd ?? undefined);
    } else if (action === 'search') {
      if (searchBar.classList.contains('hidden')) openSearch();
      else closeSearch();
    } else if (action === 'clear') {
      getActiveTab()?.terminal.clear();
    } else if (action === 'font-dec') {
      applyFontSize(fontSize - 1);
    } else if (action === 'font-inc') {
      applyFontSize(fontSize + 1);
    } else if (action === 'open-external') {
      void deps.terminalApi.openExternal(getActiveTab()?.cwd ?? undefined);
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
      tab.terminal.clear();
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

  // Panel width resizer (shared with AI panel)
  let resizeStartX = 0;
  let resizeStartWidth = PANEL_DEFAULT_WIDTH;
  const onResizeMove = (event: PointerEvent): void => {
    const dockSide = deps.container.dataset.dockSide === 'left' ? 'left' : 'right';
    const delta = dockSide === 'left' ? event.clientX - resizeStartX : resizeStartX - event.clientX;
    const maxWidth = Math.max(PANEL_MIN_WIDTH, Math.floor(window.innerWidth * 0.7));
    const nextWidth = Math.max(PANEL_MIN_WIDTH, Math.min(maxWidth, Math.round(resizeStartWidth + delta)));
    root.style.width = `${nextWidth}px`;
    saveStoredNumber(PANEL_WIDTH_STORAGE_KEY, nextWidth);
    deps.onWidthChange?.(nextWidth);
    const active = getActiveTab();
    if (active) fitTab(active);
  };
  const onResizeUp = (): void => {
    root.classList.remove('resizing');
    window.removeEventListener('pointermove', onResizeMove);
    window.removeEventListener('pointerup', onResizeUp);
  };
  resizer.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    resizeStartX = event.clientX;
    resizeStartWidth = root.getBoundingClientRect().width || PANEL_DEFAULT_WIDTH;
    root.classList.add('resizing');
    window.addEventListener('pointermove', onResizeMove);
    window.addEventListener('pointerup', onResizeUp);
  });

  // Auto-fit when container resizes
  const resizeObserver = new ResizeObserver(() => {
    const active = getActiveTab();
    if (active) fitTab(active);
  });
  resizeObserver.observe(body);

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
      visible = nextVisible;
      root.classList.toggle('hidden', !visible);
      if (visible) {
        const storedWidth = loadStoredNumber(PANEL_WIDTH_STORAGE_KEY, PANEL_DEFAULT_WIDTH, PANEL_MIN_WIDTH, 1200);
        root.style.width = `${storedWidth}px`;
        syncThemeFromCss();
        if (tabs.size === 0) {
          void createTab();
        } else {
          const active = getActiveTab();
          if (active) {
            requestAnimationFrame(() => {
              syncThemeFromCss();
              fitTab(active);
              active.terminal.focus();
            });
          }
        }
      }
    },
    setWidth(width: number): void {
      root.style.width = `${width}px`;
      const active = getActiveTab();
      if (active) fitTab(active);
    },
    setTheme(mode: DesktopThemeMode): void {
      themeMode = mode;
      const nextTheme = currentXtermTheme();
      for (const tab of tabs.values()) {
        tab.terminal.options.theme = nextTheme;
      }
    },
    setModeIndicator(mode: RightPanelMode): void {
      updateRightPanelModeSwitcher(modeSwitcher, mode);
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
      window.removeEventListener('easyview:productThemeChanged', onProductThemeChanged);
      document.removeEventListener('pointerdown', onDocumentPointerDown, true);
      for (const tab of tabs.values()) {
        if (tab.sessionId) void deps.terminalApi.close(tab.sessionId);
        tab.dataDisposable.dispose();
        tab.webglAddon?.dispose();
        tab.terminal.dispose();
      }
      tabs.clear();
      sessionToTab.clear();
      root.remove();
    },
  };
}
