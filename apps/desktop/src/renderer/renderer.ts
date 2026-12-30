import { VersionGuardPanel } from '@easyview/editor-core/version-guard';
import { maxPanelWidth } from '@easyview/editor-core/workspace';
import type { GuardUiState } from '@easyview/contracts';
import './bootLocale';
import { TimelinePanel, RpcTimelineClient, showHistorySettingsDialog } from '@easyview/editor-core/timeline';
import type { TimelineUiState } from '@easyview/contracts';
import type { HostToEditorMessage, EditorToHostMessage } from '@easyview/contracts';
import { isMarkdownFilePath, readLocalProductTheme } from '@easyview/contracts';
import { applyDesktopProductAppearance } from './productThemeControl';
import { applyDocumentFont, readDocumentFont, saveDocumentFont } from './documentFont';
import { AI_CHAT_ICON_HTML, createEasyViewEditor, createLazyAiChatPanel, EditorAppearanceStore, installOverlayScrollbarReveal, setMermaidSandboxRenderer, type AiChatPanel, type EasyViewEditorInstance } from '@easyview/editor-core';
import { createMermaidSandboxRenderer } from './mermaidSandbox';
installOverlayScrollbarReveal();
setMermaidSandboxRenderer(createMermaidSandboxRenderer());
import { defaultDesktopPanelLayout, isDesktopAppearanceCommand, normalizeDesktopPanelLayout } from '../contracts';
import type { DesktopAppearanceMode, DesktopDocumentFont, DesktopEditorTab, DesktopPanelLayout, DesktopTab, DesktopTabSnapshot, DesktopThemeMode } from '../contracts';
import { applyTitleBarToggles, applyWorkbenchPanelLayout, installPanelDock, type PanelDockElements, type TitleBarToggleElements } from './panelDock';
import type { EasyViewDesktopApi } from '../preload/desktopApi';
import type { EasyViewAccentTheme } from '@easyview/editor-core';
import { createDesktopEditorHostTransport } from './desktopHostTransport';
import { DesktopEditorInstanceRegistry } from './DesktopEditorInstanceRegistry';
import { WorkspaceExplorer } from './workspace/WorkspaceExplorer';
import { ActiveViewController } from './ActiveViewController';
import { isAgentEditablePreview } from './officePreview';
import { TabController } from './TabController';
import {
  DOCUMENT_TAB_PANEL_VISIBILITY,
  isDocumentLikeTab,
  resolveTabPanelVisibility,
  sameTabPanelVisibility,
  tabPanelVisibilityKey,
  type TabPanelVisibility,
} from './tabPanelVisibility';
import { WelcomePage } from './WelcomePage';
import { tDesktop } from './desktopRenderer.i18n';
import { readToolbarPinned, subscribeToolbarVisibility } from '@easyview/preview-ui/toolbar';
import { installWindowChrome } from './windowChrome';
import { installAppMenuButton } from './appMenuButton';
import { installTitleBarDoubleClick } from './titleBarDoubleClick';
import { installTitleBarOverlaySync } from './titleBarOverlaySync';
import { installToolbarWheelScroll } from './toolbarWheelScroll';
import { bindBrowserChrome, browserChromeLabels } from './browser/browserChrome';
import { installBrowserBounds } from './browser/browserBounds';
import { installBrowserLinkMenu } from './browser/browserLinkMenu';
import { installCommandPalette, type PaletteCommand } from './browser/commandPalette';
import {
  createDesktopTerminalPanel,
  TERMINAL_ICON_SVG,
  type DesktopTerminalPanel,
  type RightPanelMode,
} from './terminal/DesktopTerminalPanel';
import { resolveRightPanelDisplay } from './terminal/rightPanelDisplay';
import '@easyview/preview-ui/toolbar-styles';

interface WindowWithDesktopApi extends Window {
  easyViewDesktop: EasyViewDesktopApi;
  systemLocale?: string;
  csvDelimiterSetting?: string;
  __easyviewPdfFonts?: {
    normal: string;
    bold: string;
    symbols: string;
  };
}

declare const window: WindowWithDesktopApi;

const api = window.easyViewDesktop;
if (!api?.editor || !api.app || !api.document || !api.browser) {
  document.body.innerHTML = '<main style="padding:24px;font-family:system-ui">EasyView_Md 宿主接口加载失败。Failed to load the EasyView_Md host API.</main>'; // i18n-ignore
  throw new Error('EasyView_Md preload API is unavailable');
}
document.body.classList.toggle('desktop-platform-other', !navigator.platform.toLowerCase().includes('mac'));

const sharedEditorHost = createDesktopEditorHostTransport({
  postMessage: (message: EditorToHostMessage) => api.editor.postMessage(message),
  subscribe: (listener: (message: HostToEditorMessage) => void) =>
    api.editor.subscribe(listener),
});

const productAppearance = new EditorAppearanceStore(
  window.localStorage,
  window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
);
applyDesktopProductAppearance(productAppearance.state, document);
let documentFont = readDocumentFont(window.localStorage);
applyDocumentFont(document.body, documentFont);

function applyOsTheme(theme: DesktopThemeMode): void {
  productAppearance.setMode(readLocalProductTheme(window.localStorage, theme === 'dark' ? 'dark' : 'light'), false);
  desktopTerminalPanel?.setTheme(resolveCurrentTerminalThemeMode());
}

window.systemLocale = navigator.language || 'en-US';
window.csvDelimiterSetting = 'auto';
window.__easyviewPdfFonts = {
  normal: new URL('./fonts/SourceHanSansCN-Normal.otf', window.location.href).toString(),
  bold: new URL('./fonts/SourceHanSansCN-Heavy.otf', window.location.href).toString(),
  symbols: new URL('./fonts/NotoSansSymbols2-Regular.ttf', window.location.href).toString(),
};

const isMacPlatform = navigator.platform.toLowerCase().includes('mac');
const explorerShortcut = isMacPlatform ? '⌘B' : 'Ctrl+B';
const aiChatShortcut = isMacPlatform ? '⌥⌘B' : 'Ctrl+Alt+B';
const terminalShortcut = 'Alt+T';

function localizeShell(): void {
  const explorerToggleButton = document.getElementById('workspace-toggle');
  if (explorerToggleButton) {
    const explorerLabel = `${tDesktop('shell.explorerToggle')} (${explorerShortcut})`;
    explorerToggleButton.setAttribute('title', explorerLabel);
    explorerToggleButton.setAttribute('aria-label', explorerLabel);
  }
  const aiChatToggleButton = document.getElementById('ai-chat-toggle');
  if (aiChatToggleButton) aiChatToggleButton.innerHTML = AI_CHAT_ICON_HTML;
  const aiChatLabel = `${tDesktop('shell.aiChatToggle')} (${aiChatShortcut})`;
  aiChatToggleButton?.setAttribute('title', aiChatLabel);
  aiChatToggleButton?.setAttribute('aria-label', aiChatLabel);
  const terminalToggleButton = document.getElementById('terminal-toggle');
  if (terminalToggleButton) terminalToggleButton.innerHTML = TERMINAL_ICON_SVG;
  const terminalLabel = `${tDesktop('shell.terminalToggle')} (${terminalShortcut})`;
  terminalToggleButton?.setAttribute('title', terminalLabel);
  terminalToggleButton?.setAttribute('aria-label', terminalLabel);
  document.getElementById('desktop-tab-bar')?.setAttribute('aria-label', tDesktop('shell.openTabs'));
  document.getElementById('desktop-welcome')?.setAttribute('aria-label', tDesktop('shell.welcome'));
  document.getElementById('desktop-ai-chat-host')?.setAttribute('aria-label', tDesktop('shell.aiChat'));
  const guardToggle = document.getElementById('version-guard-toggle');
  guardToggle?.setAttribute('title', tDesktop('dock.panel.versionGuard'));
  guardToggle?.setAttribute('aria-label', tDesktop('dock.panel.versionGuard'));
  document.getElementById('version-guard-host')?.setAttribute('aria-label', tDesktop('dock.panel.versionGuard'));
}
localizeShell();

// Native window controls do not zoom; the title row reserves their space in screen pixels.
const syncTitleBarZoom = (): void => {
  document.documentElement.style.setProperty('--desktop-page-zoom', String(api.app.getZoomFactor()));
};
window.addEventListener('resize', syncTitleBarZoom);
syncTitleBarZoom();
const explorerElement = document.getElementById('workspace-explorer')!;
const tabBar = document.getElementById('desktop-tab-bar')!;
const editorMount = document.getElementById('desktop-editor-mount')!;
const previewBody = document.getElementById('file-preview-root')!;
const splitRoot = document.getElementById('desktop-split-root')!;
let currentTab: DesktopTab | null = null;
let panelVisibilityTab: DesktopTab | null = null;
/** Id of the tab we are leaving, captured in before-bind so same-tab URL churn can skip restore. */
let panelVisibilityPreviousId: string | null = null;
let lastDocumentPanelVisibility: TabPanelVisibility = { ...DOCUMENT_TAB_PANEL_VISIBILITY };
/** In-renderer mirror so tab switches can restore AI/sidebars synchronously. */
const panelVisibilityMemory = new Map<string, TabPanelVisibility>();

function capturePanelVisibility(): TabPanelVisibility {
  return {
    explorerVisible: workspaceExplorer.isExplorerVisible(),
    versionGuardVisible: guardVisible,
    aiChatVisible,
  };
}

function rememberPanelVisibility(key: string, visibility: TabPanelVisibility): void {
  panelVisibilityMemory.set(key, { ...visibility });
}

/** Drive the shell-owned AI panel and mirror chrome state onto every editor. */
function applyAiChatVisible(visible: boolean): void {
  updateAiChatVisible(visible);
  for (const instance of editors.all()) instance.setAiChatVisible(visible);
  if (visible) persistRightPanelMode('ai');
  else if (terminalPanelVisible) persistRightPanelMode('terminal');
  syncStandaloneAiChat();
}

function applyPanelVisibility(visibility: TabPanelVisibility): void {
  workspaceExplorer.setExplorerVisible(visibility.explorerVisible);
  setGuardVisible(visibility.versionGuardVisible, true);
  // AI chat visibility is global — never restore it from a per-tab cache.
}

/**
 * Persist the leaving tab's panel layout. Must run before bindVisibleEditors /
 * bindActiveEditor, otherwise those mutate AI toward the next tab and we save the wrong state.
 * Same-tab updates (browser URL change) skip so we do not overwrite with a half-bound shell.
 */
function persistLeavingTabPanelVisibility(previous: DesktopTab | null, next: DesktopTab | null): void {
  if (!previous || (next && previous.id === next.id)) return;
  const visibility = capturePanelVisibility();
  if (isDocumentLikeTab(previous)) lastDocumentPanelVisibility = visibility;
  const key = tabPanelVisibilityKey(previous, workspaceRootPath);
  rememberPanelVisibility(key, visibility);
  if (!workspaceRootPath) return;
  void api.workspace.setTabPanelVisibility(key, visibility);
}

function restoreTabPanelVisibility(next: DesktopTab): void {
  // Same tab identity (e.g. browser in-page navigation): keep the live shell.
  if (panelVisibilityPreviousId === next.id) return;
  const key = tabPanelVisibilityKey(next, workspaceRootPath);
  const memory = panelVisibilityMemory.get(key) ?? null;
  const provisional = resolveTabPanelVisibility(next, memory, lastDocumentPanelVisibility);
  if (!sameTabPanelVisibility(capturePanelVisibility(), provisional)) applyPanelVisibility(provisional);
  // Preserve global AI visibility when seeding the next document-tab layout.
  if (isDocumentLikeTab(next)) lastDocumentPanelVisibility = { ...provisional, aiChatVisible };
  if (!workspaceRootPath || memory) return;
  void api.workspace.getTabPanelVisibility(key).then((result) => {
    if (panelVisibilityTab?.id !== next.id) return;
    const cached = result.ok ? result.value : null;
    if (!cached) return;
    rememberPanelVisibility(key, cached);
    const visibility = resolveTabPanelVisibility(next, cached, lastDocumentPanelVisibility);
    if (!sameTabPanelVisibility(capturePanelVisibility(), visibility)) applyPanelVisibility(visibility);
    if (isDocumentLikeTab(next)) lastDocumentPanelVisibility = { ...visibility, aiChatVisible };
  });
}

function syncTabPanelVisibility(next: DesktopTab | null, phase: 'before-bind' | 'after-bind'): void {
  if (document.body.classList.contains('desktop-editor-only')) {
    if (phase === 'before-bind') {
      panelVisibilityPreviousId = panelVisibilityTab?.id ?? null;
      panelVisibilityTab = next;
    }
    return;
  }
  if (phase === 'before-bind') {
    panelVisibilityPreviousId = panelVisibilityTab?.id ?? null;
    persistLeavingTabPanelVisibility(panelVisibilityTab, next);
    panelVisibilityTab = next;
    return;
  }
  if (!next) return;
  restoreTabPanelVisibility(next);
}
let tabController: TabController;
let lastOutlineVisible = true;
let lastOutlineWidth = 280;
let panelLayout: DesktopPanelLayout = defaultDesktopPanelLayout();
const panelDockElements: PanelDockElements = {
  centerPane: document.getElementById('desktop-center-pane')!,
  panels: { explorer: explorerElement, aiChat: document.getElementById('desktop-ai-chat-host')!, versionGuard: document.getElementById('version-guard-host')! },
};
let editorStateSubscription: { unsubscribe(): void } | undefined;
const previewApi = api;
const editors = new DesktopEditorInstanceRegistry({
  mount: editorMount,
  capabilities: sharedEditorHost.capabilities,
  postMessage: (message) => sharedEditorHost.postMessage(message),
  subscribe: (listener) => sharedEditorHost.subscribe(listener),
  createEditor: ({ root, host, initialMessage }) => createEasyViewEditor({
    host,
    initialMessage,
    uiMode: 'desktop',
    appearance: productAppearance,
    outlinePosition: panelLayout.outline,
    // Shell owns the single AI dialog; editors only expose document accessors.
    aiChatOwnership: 'host',
    root,
    hostActions: {
      openInBuiltinBrowser: (url) => { void api.browser.open(url); },
      toggleAiChat: () => toggleAiChat(),
      toggleTerminal: () => toggleDesktopTerminalPanel(),
      setAiChatVisible: (visible) => {
        applyAiChatVisible(visible);
      },
      addWorkspaceFileRefs: (relativePaths) => attachWorkspaceFilesToAiChat(relativePaths),
    },
  }),
});

function activeEditor(): EasyViewEditorInstance | null {
  return editors.active();
}

const titleBarToggleElements: TitleBarToggleElements = {
  left: document.getElementById('desktop-title-left')!,
  right: document.getElementById('desktop-title-actions')!,
  toggles: {
    explorer: document.getElementById('workspace-toggle')!,
    aiChat: document.getElementById('ai-chat-toggle')!,
    versionGuard: document.getElementById('version-guard-toggle')!,
  },
};

function applyPanelLayout(layout: DesktopPanelLayout): void {
  panelLayout = layout;
  applyWorkbenchPanelLayout(panelDockElements, layout);
  applyTitleBarToggles(layout, titleBarToggleElements);
  placeTerminalToggleBesideAiChat();
  for (const editor of editors.all()) editor.setOutlinePosition(layout.outline);
}
applyPanelLayout(panelLayout);

let aiChatVisible = false;

function updateAiChatVisible(visible: boolean): void {
  if (visible !== aiChatVisible) {
    aiChatVisible = visible;
    workspaceExplorer.setAiChatVisible(visible);
  }
  // Keep the persisted tab-panel seed aligned with the global AI flag (AI itself is not restored per tab).
  lastDocumentPanelVisibility = { ...lastDocumentPanelVisibility, aiChatVisible: visible };
  syncAiChatToggle(visible);
}

/** One shell-level AI dialog for the whole window — not bound to a file or tab. */
let standaloneAiChat: AiChatPanel | undefined;
function getStandaloneAiChat(): AiChatPanel {
  if (standaloneAiChat) return standaloneAiChat;
  const panel = createLazyAiChatPanel({
    postMessage: (message) => sharedEditorHost.postMessage(message),
    container: panelDockElements.panels.aiChat,
    getDocumentContent: () => activeEditor()?.getDocumentContent() ?? '',
    getFilePath: () => {
      const editor = activeEditor();
      if (editor) return editor.getDocumentFilePath();
      // Host resolves workspace-relative paths; do not prefix preview: (labels use setFilePath).
      return activeOfficePreview()?.relativePath ?? '';
    },
    getFileName: () => activeEditor()?.getDocumentFileName() ?? activeOfficePreview()?.fileName ?? '',
    applyDocumentEdit: async (content) => {
      await activeEditor()?.applyDocumentEdit(content);
    },
    copyText: (text, successMessage) => sharedEditorHost.postMessage({ type: 'copyTextToClipboard', text, successMessage }),
    onVisibilityChange: (visible) => {
      updateAiChatVisible(visible);
      for (const instance of editors.all()) instance.setAiChatVisible(visible);
    },
  });
  sharedEditorHost.subscribe((message) => {
    if (!message.type.startsWith('aiChat.')) return;
    panel.handleMessage(message);
    if ((message.type === 'aiChat.officeCommitted' || (message.type === 'aiChat.officeUndone' && !message.error)) && message.filePath) {
      void activeView.reloadPreviewMatching(message.filePath);
    }
  });
  standaloneAiChat = panel;
  syncStandaloneDocumentContext();
  return panel;
}

/** The focused preview tab when Agent mode can edit it (.xlsx / .docx / .pptx). */
function activeOfficePreview(): { relativePath: string; fileName: string } | null {
  const view = activeView.getState();
  if (view.kind !== 'preview' || !isAgentEditablePreview(view.relativePath)) return null;
  return { relativePath: view.relativePath, fileName: view.relativePath.split(/[\\/]/).pop() ?? view.relativePath };
}

function syncStandaloneDocumentContext(): void {
  if (!standaloneAiChat) return;
  const editor = activeEditor();
  const office = activeOfficePreview();
  if (editor) {
    standaloneAiChat.setFilePath(editor.getDocumentFilePath());
    standaloneAiChat.setDocumentContextAvailable(true);
    return;
  }
  if (office) {
    standaloneAiChat.setFilePath(`preview:${office.relativePath}`);
    standaloneAiChat.setDocumentContextAvailable(true);
    return;
  }
  standaloneAiChat.setFilePath('');
  standaloneAiChat.setDocumentContextAvailable(false);
}

function syncStandaloneOfficeContext(): void {
  syncStandaloneDocumentContext();
}

const RIGHT_PANEL_MODE_STORAGE_KEY = 'easyview-desktop-right-panel-mode';
let rightPanelMode: RightPanelMode = (() => {
  try {
    return localStorage.getItem(RIGHT_PANEL_MODE_STORAGE_KEY) === 'terminal' ? 'terminal' : 'ai';
  } catch {
    return 'ai';
  }
})();

let desktopTerminalPanel: DesktopTerminalPanel | null = null;
let terminalPanelVisible = false;

function resolveCurrentTerminalThemeMode(): DesktopThemeMode {
  return document.body.classList.contains('vscode-dark') || document.documentElement.dataset.theme === 'dark'
    ? 'dark'
    : 'light';
}

function getDesktopTerminalPanel(): DesktopTerminalPanel {
  if (desktopTerminalPanel) return desktopTerminalPanel;
  desktopTerminalPanel = createDesktopTerminalPanel({
    container: panelDockElements.panels.aiChat,
    terminalApi: api.terminal,
    openExternalUrl: (url) => { void api.external.open(url); },
    copyText: (text) => { void api.clipboard.writeText(text); },
    hasClipboardImage: async () => {
      const result = await api.clipboard.hasImage();
      return result.ok && result.value;
    },
    getThemeMode: resolveCurrentTerminalThemeMode,
    isMac: isMacPlatform,
    onClose: () => closeDesktopTerminalPanel(),
  });
  return desktopTerminalPanel;
}

function placeTerminalToggleBesideAiChat(): void {
  const terminalToggle = document.getElementById('terminal-toggle');
  const aiChatToggleButton = document.getElementById('ai-chat-toggle');
  if (!terminalToggle || !aiChatToggleButton) return;
  if (terminalToggle.nextElementSibling !== aiChatToggleButton) aiChatToggleButton.before(terminalToggle);
}

function persistRightPanelMode(mode: RightPanelMode): void {
  rightPanelMode = mode;
  try {
    localStorage.setItem(RIGHT_PANEL_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors.
  }
}

function syncRightPanelDisplay(): void {
  const display = resolveRightPanelDisplay({
    aiChatVisible: aiChatVisible && !aiChatSuppressed(),
    terminalVisible: terminalPanelVisible,
    mode: rightPanelMode,
  });
  panelDockElements.panels.aiChat.dataset.panelMode = display.mode;
  document.body.classList.toggle('desktop-terminal-open', display.showTerminal);
  for (const instance of editors.all()) instance.setTerminalVisible?.(display.showTerminal);
  syncRightPanelToggle();
  if (display.showTerminal) {
    const term = getDesktopTerminalPanel();
    term.setTheme(resolveCurrentTerminalThemeMode());
    term.setVisible(true);
  } else {
    desktopTerminalPanel?.setVisible(false);
  }
}

function openDesktopTerminalPanel(): void {
  terminalPanelVisible = true;
  persistRightPanelMode('terminal');
  if (welcomeCoversWorkspace) document.body.classList.add('desktop-terminal-open');
  syncRightPanelDisplay();
}

function closeDesktopTerminalPanel(): void {
  terminalPanelVisible = false;
  document.body.classList.remove('desktop-terminal-open');
  if (aiChatVisible) persistRightPanelMode('ai');
  syncRightPanelDisplay();
}

function currentRightPanelDisplay() {
  return resolveRightPanelDisplay({
    aiChatVisible: aiChatVisible && !aiChatSuppressed(),
    terminalVisible: terminalPanelVisible,
    mode: rightPanelMode,
  });
}

function toggleDesktopTerminalPanel(): void {
  if (currentRightPanelDisplay().showTerminal) closeDesktopTerminalPanel();
  else openDesktopTerminalPanel();
}

function syncStandaloneAiChat(): void {
  if (standaloneAiChat || aiChatVisible) {
    const panel = getStandaloneAiChat();
    panel.setSuspended(false);
    syncStandaloneDocumentContext();
    if (aiChatVisible) panel.open(); else panel.close();
  }
  syncRightPanelDisplay();
}

function attachWorkspaceFilesToAiChat(relativePaths: string[]): void {
  const paths = [...new Set(relativePaths.map((item) => item.trim()).filter(Boolean))];
  if (paths.length === 0) return;
  applyAiChatVisible(true);
  getStandaloneAiChat().addWorkspaceFileRefs(paths);
}

function bindActiveEditor(editor: EasyViewEditorInstance | null): void {
  editorStateSubscription?.unsubscribe();
  // Apply the persisted outline layout before subscribing: subscribeUiState emits
  // the editor's current state immediately, and a freshly created editor starts
  // with its outline closed, which would otherwise overwrite the saved preference.
  if (editor) {
    editor.setOutlineVisible(lastOutlineVisible);
    editor.setOutlineWidth(lastOutlineWidth);
    editor.setAiChatVisible(aiChatVisible);
  }
  syncStandaloneAiChat();
  syncAiChatToggle(aiChatVisible);
  editorStateSubscription = editor?.subscribeUiState((state) => {
    workspaceExplorer.setOutlineVisible(state.outlineVisible);
    publishMenuState();
  });
}

/** The full welcome page hides the AI chat until the user opens it there explicitly. */
let aiChatOnWelcome = false;
function aiChatSuppressed(): boolean {
  return welcomeCoversWorkspace && !aiChatOnWelcome;
}

function toggleAiChat(): void {
  if (currentRightPanelDisplay().showAi) {
    if (welcomeCoversWorkspace) {
      aiChatOnWelcome = false;
      document.body.classList.remove('desktop-ai-chat-on-welcome');
    }
    applyAiChatVisible(false);
    return;
  }
  if (aiChatSuppressed()) {
    aiChatOnWelcome = true;
    document.body.classList.add('desktop-ai-chat-on-welcome');
  }
  applyAiChatVisible(true);
}

function syncRightPanelToggle(): void {
  const display = currentRightPanelDisplay();
  const aiToggle = document.getElementById('ai-chat-toggle');
  aiToggle?.classList.toggle('active', display.showAi);
  aiToggle?.setAttribute('aria-pressed', String(display.showAi));
  const terminalToggle = document.getElementById('terminal-toggle');
  terminalToggle?.classList.toggle('active', display.showTerminal);
  terminalToggle?.setAttribute('aria-pressed', String(display.showTerminal));
}

function syncAiChatToggle(_requested: boolean): void {
  syncRightPanelToggle();
}

const timelineClient = new RpcTimelineClient({
  configureSettings: () => showHistorySettingsDialog(async () => { const result = await api.timeline.getSettings(); if (!result.ok) throw new Error(result.message); return result.value; }, async (settings) => { const result = await api.timeline.setSettings(settings); if (!result.ok) throw new Error(result.message); }),
  post: (message) => api.timeline.post(message as import('@easyview/contracts').TimelineRequestMessage),
  subscribe: (listener) => api.timeline.subscribe(listener),
  loadState: () => { const raw = localStorage.getItem('easyview.timeline.state'); return raw ? JSON.parse(raw) as TimelineUiState : undefined; },
  saveState: (state) => localStorage.setItem('easyview.timeline.state', JSON.stringify(state)),
});
const timelinePanel = new TimelinePanel(timelineClient);
const welcomePage = new WelcomePage({
  api,
  container: document.getElementById('desktop-welcome')!,
  onOpenFolder: () => {
    void workspaceExplorer.openFolder().then((opened) => {
      if (opened) void leaveStartupWelcome(false);
    });
  },
  onOpenRecentFolder: (folderPath) => {
    void workspaceExplorer.openRecentFolder(folderPath).then((opened) => {
      if (opened) void leaveStartupWelcome(false);
    });
  },
  onResume: () => { void leaveStartupWelcome(true); },
  onLeaveWithoutResume: () => { void leaveStartupWelcome(false); },
  onShowWelcome: () => {
    welcomeRequested = true;
    if (lastTabSnapshot) syncWelcome(lastTabSnapshot);
  },
});
/**
 * Primary workbench may cover restored tabs with startup welcome (EasyView).
 * VS Code auxiliary/tear-off windows never show that page — only the editor surface.
 */
const editorOnlyWindow = api.app.editorOnlyWindow;
let startupWelcome = !api.app.openedFileAtLaunch && !editorOnlyWindow;
/** With a folder open and no tab, the pane shows a light hint unless the user asks for the full welcome page. */
let welcomeRequested = false;
let workspaceRootPath: string | null = null;

/** The full welcome page hides the restored folder until the user resumes or picks one. */
let welcomeCoversWorkspace = false;

function setWorkspaceRootPath(rootPath: string | null): void {
  if (workspaceRootPath === rootPath) return;
  workspaceRootPath = rootPath;
  panelVisibilityMemory.clear();
  panelVisibilityTab = null;
  panelVisibilityPreviousId = null;
  lastDocumentPanelVisibility = { ...DOCUMENT_TAB_PANEL_VISIBILITY };
  guardPanel.reset();
  welcomeRequested = false;
  if (lastTabSnapshot) syncWelcome(lastTabSnapshot);
  else applyGuardVisibility();
}
let startupTabsKey: string | null = null;
let lastTabSnapshot: DesktopTabSnapshot | null = null;

function syncWelcome(snapshot: DesktopTabSnapshot): void {
  lastTabSnapshot = snapshot;
  const tabs = snapshot.groups.flatMap((group) => group.tabs);
  const tabCount = Math.max(tabs.length, snapshot.tabs.length);
  // Auxiliary windows: never the get-started / resume sheet — empty editor area only.
  if (editorOnlyWindow) {
    startupWelcome = false;
    welcomeRequested = false;
    splitRoot.hidden = false;
    welcomeCoversWorkspace = false;
    aiChatOnWelcome = false;
    document.body.classList.toggle('desktop-welcome-active', false);
    document.body.classList.toggle('desktop-welcome-full', false);
    document.body.classList.toggle('desktop-ai-chat-on-welcome', false);
    syncAiChatToggle(aiChatVisible);
    welcomePage.setVisible(false);
    applyGuardVisibility();
    return;
  }
  if (startupWelcome) {
    const key = `${snapshot.activeTabId}|${tabs.map((item) => item.id).join(',')}`;
    if (startupTabsKey === null) startupTabsKey = key;
    else if (key !== startupTabsKey) startupWelcome = false;
  }
  const showWelcome = tabCount === 0 || startupWelcome;
  if (tabCount > 0) welcomeRequested = false;
  const fullWelcome = (startupWelcome && tabCount > 0) || !workspaceRootPath || welcomeRequested;
  welcomePage.setMode(fullWelcome ? 'welcome' : 'empty');
  const active = snapshot.tabs.find((item) => item.id === snapshot.activeTabId) ?? tabs.find((item) => item.id === snapshot.activeTabId);
  welcomePage.setResume(startupWelcome && tabCount > 0
    ? { folderPath: workspaceRootPath, tabCount, activeFileName: active?.fileName ?? null }
    : null);
  welcomePage.setCurrentRoot(startupWelcome ? null : workspaceRootPath);
  splitRoot.hidden = showWelcome;
  welcomeCoversWorkspace = showWelcome && fullWelcome;
  if (!welcomeCoversWorkspace) aiChatOnWelcome = false;
  document.body.classList.toggle('desktop-welcome-active', showWelcome);
  document.body.classList.toggle('desktop-welcome-full', welcomeCoversWorkspace);
  document.body.classList.toggle('desktop-ai-chat-on-welcome', aiChatOnWelcome);
  document.body.classList.toggle('desktop-terminal-open', terminalPanelVisible);
  syncAiChatToggle(aiChatVisible);
  welcomePage.setVisible(showWelcome);
  applyGuardVisibility();
}

function dismissStartupWelcomeUi(): void {
  if (!startupWelcome) return;
  startupWelcome = false;
  if (lastTabSnapshot) syncWelcome(lastTabSnapshot);
}

/**
 * @param restoreAuxiliary - true for「继续上次的工作」/ Esc; false when opening another folder/file.
 */
async function leaveStartupWelcome(restoreAuxiliary: boolean): Promise<void> {
  if (!startupWelcome) return;
  dismissStartupWelcomeUi();
  if (restoreAuxiliary) await api.app.restoreSessionWindows();
  else await api.app.discardSessionWindowRestore();
}

api.app.onRevealDocument(() => { void leaveStartupWelcome(false); });

window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !welcomePage.isVisible()) return;
  if (welcomeRequested) {
    event.preventDefault();
    welcomeRequested = false;
    if (lastTabSnapshot) syncWelcome(lastTabSnapshot);
    return;
  }
  if (!startupWelcome) return;
  event.preventDefault();
  void leaveStartupWelcome(true);
});
const workspaceExplorer = new WorkspaceExplorer({
  footer: timelinePanel.element,
  onSelectionChanged: (filePath, visible) => { timelinePanel.setVisible(visible); timelinePanel.setFile(filePath); },
  api,
  container: explorerElement,
  onStateChange: (state) => {
    setWorkspaceRootPath(state.rootPath);
    lastOutlineVisible = state.outlineVisible;
    lastOutlineWidth = state.outlineWidth;
    activeEditor()?.setOutlineVisible(state.outlineVisible);
    document.getElementById('workspace-toggle')?.classList.toggle('active', state.explorerVisible);
    document.body.classList.toggle('desktop-editor-only', state.editorOnly === true);
    publishMenuState();
  },
  onOpenFile: async (relativePath) => {
    const opened = await tabController.openWorkspaceEntry(relativePath);
    if (opened) void leaveStartupWelcome(true);
    return opened;
  },
  onOpenWithDefaultApp: (relativePath) => { void previewApi.system.openWithDefaultApp(relativePath); },
  onRevealInFolder: (relativePath) => { void previewApi.system.revealInFolder(relativePath); },
  onAddToAiChat: (relativePaths) => attachWorkspaceFilesToAiChat(relativePaths),
});

const guardHost = panelDockElements.panels.versionGuard;
let guardVisible = false;
let guardWidth = 360;
const guardPanel = new VersionGuardPanel({
  grip: 'versionGuard',
  client: {
    onDiscovery: listener => api.versionGuard.onDiscovery(listener),
    request: async request => { const result = await api.versionGuard.request(request); if (!result.ok) throw new Error(result.message); return result.value; },
    subscribe: listener => { const metadata = api.versionGuard.subscribe(listener); const files = api.workspace.onChanged(paths => listener(paths?.map(file => `${workspaceRootPath}/${file}`) ?? null)); return { dispose: () => { metadata.dispose(); files.unsubscribe(); } }; },
    loadState: () => { try { return JSON.parse(localStorage.getItem('easyview.versionGuard.ui') ?? 'null') as GuardUiState | undefined; } catch { return undefined; } },
    saveState: state => localStorage.setItem('easyview.versionGuard.ui', JSON.stringify(state)),
  },
});
guardHost.append(guardPanel.element);
const guardResizer = document.createElement('div'); guardResizer.className = 'guard-width-resizer'; guardHost.append(guardResizer);
/**
 * The panel only shows for an open workspace that the full welcome page is not covering, so the
 * welcome page never lists repositories of a previously opened folder.
 */
function applyGuardVisibility(): void {
  const shown = guardVisible && workspaceRootPath !== null && !welcomeCoversWorkspace;
  guardHost.hidden = !shown; guardHost.style.width = `${guardWidth}px`; guardPanel.setVisible(shown);
}
function setGuardVisible(visible: boolean, persist = true): void {
  guardVisible = visible; applyGuardVisibility();
  const toggle = document.getElementById('version-guard-toggle')!; toggle.classList.toggle('active', visible); toggle.setAttribute('aria-pressed', String(visible));
  if (persist) workspaceExplorer.setVersionGuardState(visible, guardWidth);
}
document.getElementById('version-guard-toggle')!.onclick = () => { void leaveStartupWelcome(true); setGuardVisible(!guardVisible); };
guardResizer.onpointerdown = event => {
  event.preventDefault(); guardHost.classList.add('resizing'); const start = event.clientX; const width = guardWidth; const max = maxPanelWidth(guardHost, 280);
  const move = (next: PointerEvent) => { guardWidth = Math.max(280, Math.min(max, width + (next.clientX - start) * (guardHost.dataset.dockSide === 'right' ? -1 : 1))); guardHost.style.width = `${guardWidth}px`; };
  const end = () => { guardHost.classList.remove('resizing'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); workspaceExplorer.setVersionGuardState(guardVisible, guardWidth); };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', end, { once: true });
};

const activeView = new ActiveViewController({
  api, splitRoot, editorBody: editorMount, previewBody, tabBar,
  onViewChanged: () => { publishMenuState(); syncStandaloneOfficeContext(); },
});
api.preview.onFileChanged((relativePaths) => {
  for (const relativePath of relativePaths) void activeView.reloadPreviewMatching(relativePath);
});
api.preview.onSaveRequest(({ requestId, relativePath }) => {
  void import('./preview/previewUnsavedRegistry').then(async ({ savePreviewByPath }) => {
    const ok = await savePreviewByPath(relativePath);
    await api.preview.reportSaveResult(requestId, ok);
  });
});
api.preview.onClearDirty((relativePath) => {
  void import('./preview/previewUnsavedRegistry').then(({ clearPreviewDirtyByPath }) => {
    clearPreviewDirtyByPath(relativePath);
  });
});

function visibleEditorTabs(snapshot: { groups: Array<{ tabs: DesktopTab[]; activeTabId: string | null }> }): DesktopEditorTab[] {
  const visible: DesktopEditorTab[] = [];
  for (const group of snapshot.groups) {
    const tab = group.tabs.find((item) => item.id === group.activeTabId);
    if (tab?.kind === 'editor') visible.push(tab);
  }
  return visible;
}

function bindVisibleEditors(snapshot: { groups: Array<{ id: string; tabs: DesktopTab[]; activeTabId: string | null }> }, focused: DesktopTab | null): void {
  const visible = visibleEditorTabs(snapshot);
  const groupMounts = activeView.editorMounts();
  const mounts = new Map<string, HTMLElement>();
  for (const group of snapshot.groups) {
    const mount = groupMounts.get(group.id);
    const tab = group.tabs.find((item) => item.id === group.activeTabId);
    if (mount && tab?.kind === 'editor') mounts.set(tab.id, mount);
  }
  editors.setVisible(visible, mounts);
  if (focused?.kind === 'editor') {
    editors.focus(focused.id);
    const active = editors.active();
    active?.setDirty?.(focused.dirty);
    bindActiveEditor(active);
  } else {
    editors.clearActive();
    bindActiveEditor(null);
  }
  editors.syncOpenTabs(snapshot.groups.flatMap((group) => group.tabs).filter((item) => item.kind === 'editor').map((item) => item.id));
}

tabController = new TabController({
  api,
  onActiveTabChanged: (tab, snapshot) => {
    currentTab = tab;
    // Save the leaving tab before bindActiveEditor mutates AI / mounts.
    syncTabPanelVisibility(tab, 'before-bind');
    syncWelcome(snapshot);
    const hasVisibleEditor = visibleEditorTabs(snapshot).length > 0;
    document.body.classList.toggle('desktop-history-only', tab?.kind === 'history' && !hasVisibleEditor);
    document.body.classList.toggle('desktop-no-visible-editor', !hasVisibleEditor);
    void activeView.showSnapshot(snapshot);
    bindVisibleEditors(snapshot, tab);
    if (!tab) workspaceExplorer.setActiveRelativePath(null);
    else if (tab.kind === 'editor') workspaceExplorer.setActiveDocument(tab.filePath);
    else if (tab.kind === 'browser') workspaceExplorer.setActiveRelativePath(tab.relativePath ?? null);
    else if (tab.kind !== 'history') workspaceExplorer.setActiveRelativePath(tab.relativePath);
    syncTabPanelVisibility(tab, 'after-bind');
    publishMenuState();
  },
});

function publishMenuState(): void {
  const state = activeEditor()?.getUiState() ?? {
    sourceMode: false,
    outlineVisible: lastOutlineVisible,
    fullWidth: true,
    tableWrap: false,
    viewChanges: false,
  };
  const appearance = productAppearance.state;
  api.menu.publishState({
    ...state,
    hasActiveDocument: currentTab?.kind === 'editor',
    isMarkdownDocument: currentTab?.kind === 'editor' && (!currentTab.filePath || isMarkdownFilePath(currentTab.filePath)),
    themeMode: appearance.mode,
    themeDepth: Math.round(appearance.depth * 100),
    accent: appearance.accent,
    documentFont,
  });
}

document.getElementById('workspace-toggle')?.addEventListener('click', () => workspaceExplorer.toggle());
function syncToolbarVisibility(): void {
  const visible = readToolbarPinned();
  document.body.classList.toggle('desktop-toolbar-hidden', !visible);
}
const unsubscribeToolbarVisibility = subscribeToolbarVisibility(syncToolbarVisibility);
syncToolbarVisibility();
const disposeAppMenuButton = document.body.classList.contains('desktop-platform-other')
  ? installAppMenuButton({ container: titleBarToggleElements.left, label: tDesktop('shell.appMenu'), popup: api.window.popupAppMenu })
  : () => undefined;
const disposeTitleBarOverlaySync = document.body.classList.contains('desktop-platform-other')
  ? installTitleBarOverlaySync({
    source: titleBarToggleElements.right,
    apply: api.window.setTitleBarOverlay,
    subscribe: (listener) => {
      const subscription = productAppearance.subscribe(listener);
      // The title-control background switches with the welcome page; repaint the native caption buttons too.
      const welcomeObserver = new MutationObserver(listener);
      welcomeObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      return () => { subscription.unsubscribe(); welcomeObserver.disconnect(); };
    },
  })
  : () => undefined;
const disposeTitleBarDoubleClick = document.body.classList.contains('desktop-platform-other')
  ? () => undefined
  : installTitleBarDoubleClick({
    root: document.getElementById('desktop-root')!,
    chromeHeight: () => 29,
    onDoubleClick: () => { void api.window.titleBarDoubleClick(); },
  });
const disposeToolbarWheelScroll = installToolbarWheelScroll(document);
const disposeWindowChrome = installWindowChrome({
  workbench: document.getElementById('desktop-workbench')!,
  leading: titleBarToggleElements.left,
  trailing: titleBarToggleElements.right,
});
const aiChatToggle = document.getElementById('ai-chat-toggle');
aiChatToggle?.addEventListener('click', toggleAiChat);
document.getElementById('terminal-toggle')?.addEventListener('click', toggleDesktopTerminalPanel);
api.document.onChanged((documentState) => {
  if (currentTab?.kind !== 'editor') return;
  workspaceExplorer.setActiveDocument(documentState.filePath);
  publishMenuState();
});

window.addEventListener('easyview-toc-width-change', (event) => {
  const width = (event as CustomEvent<number>).detail;
  if (!Number.isFinite(width)) return;
  void api.workspace.getState().then((result) => {
    if (result.ok) void api.workspace.setState({ ...result.value, outlineWidth: width });
  });
});

api.menu.onRevealInIndexArea((relativePath) => {
  void workspaceExplorer.revealRelativePath(relativePath);
});

const browserShortcut = isMacPlatform ? '⇧⌘B' : 'Ctrl+Shift+B';
const browserButton = document.getElementById('browser-toggle');
if (browserButton) {
  const browserLabel = `${tDesktop('shell.openBrowser')} (${browserShortcut})`;
  browserButton.title = browserLabel;
  browserButton.setAttribute('aria-label', browserLabel);
  browserButton.addEventListener('click', () => { void api.browser.open(); });
}
const commandPalette = installCommandPalette({
  placeholder: tDesktop('commandPalette.placeholder'),
  emptyLabel: tDesktop('commandPalette.empty'),
  commands: (): PaletteCommand[] => [
    { id: 'openBrowser', title: tDesktop('shell.openBrowser'), shortcut: browserShortcut, keywords: 'browser url html', run: () => { void api.browser.open(); } },
    {
      id: 'loadBrowserExtension',
      title: tDesktop('browser.loadExtension'),
      keywords: 'browser extension plugin chrome easyclick',
      run: () => {
        void api.browser.addExtension().then((result) => {
          if (!result) return;
          if (!result.ok) {
            if (result.code !== 'CANCELLED') window.alert(result.message);
            return;
          }
          window.alert(tDesktop('browser.extensionAdded'));
        });
      },
    },
    {
      id: 'removeBrowserExtension',
      title: tDesktop('browser.removeExtension'),
      keywords: 'browser extension plugin remove uninstall',
      run: () => {
        void api.browser.removeExtension().then((result) => {
          if (result && !result.ok && result.code !== 'CANCELLED') window.alert(result.message);
        });
      },
    },
    { id: 'openTerminal', title: tDesktop('palette.terminal'), keywords: 'terminal', run: () => { openDesktopTerminalPanel(); } },
    { id: 'toggleAiChat', title: tDesktop('palette.aiChat'), shortcut: aiChatShortcut, keywords: 'ai chat', run: () => { toggleAiChat(); } },
    { id: 'toggleExplorer', title: tDesktop('palette.explorer'), shortcut: explorerShortcut, keywords: 'index explorer', run: () => { workspaceExplorer.toggle(); } },
  ],
});
const disposeBrowserChrome = bindBrowserChrome(api.browser, browserChromeLabels());
const disposeBrowserBounds = installBrowserBounds({
  browser: api.browser,
  onZoomChanged: (listener) => api.app.onZoomChanged(() => listener()),
});
const disposeBrowserLinkMenu = installBrowserLinkMenu({
  label: tDesktop('browser.openInBrowser'),
  open: (url) => { void api.browser.open(url); },
});

api.menu.onCommand((command) => {
  if (command === 'openBrowser') {
    void api.browser.open();
    return;
  }
  if (command === 'openCommandPalette') {
    commandPalette.open();
    return;
  }
  if (command === 'toggleTheme') {
    productAppearance.cycleMode();
    return;
  }
  if (isDesktopAppearanceCommand(command)) {
    const [kind, value] = command.split(':');
    if (kind === 'setThemeMode') productAppearance.setMode(value as DesktopAppearanceMode);
    else if (kind === 'setThemeDepth') productAppearance.setDepth(Number(value) / 100);
    else if (kind === 'setAccent') productAppearance.setAccent(value as EasyViewAccentTheme);
    else {
      documentFont = value as DesktopDocumentFont;
      saveDocumentFont(window.localStorage, documentFont);
      applyDocumentFont(document.body, documentFont);
      publishMenuState();
    }
    return;
  }
  if (command === 'toggleExplorer') {
    workspaceExplorer.toggle();
    return;
  }
  if (command === 'rename') {
    const currentName = currentTab?.fileName ?? '';
    const nextName = window.prompt(tDesktop('rename.prompt'), currentName);
    if (nextName?.trim() && currentTab?.kind === 'editor') {
      void api.document.rename(nextName.trim(), currentTab.id);
    }
    return;
  }
  if (command === 'toggleAiChat') {
    toggleAiChat();
    return;
  }
  if (command === 'openTerminal') {
    openDesktopTerminalPanel();
    return;
  }
  activeEditor()?.executeCommand(command);
});

const appearanceSubscription = productAppearance.subscribe((state) => {
  applyDesktopProductAppearance(state, document);
  publishMenuState();
});

const disposePanelDock = installPanelDock({
  ...panelDockElements,
  getLayout: () => panelLayout,
  onLayoutChange: (layout) => {
    applyPanelLayout(layout);
    workspaceExplorer.setPanelLayout(layout);
  },
});

void workspaceExplorer.initialize().then(async (state) => {
  applyPanelLayout(normalizeDesktopPanelLayout(state.panelLayout));
  guardWidth = state.versionGuardWidth ?? 360;
  setGuardVisible(state.versionGuardVisible === true, false);
  setWorkspaceRootPath(state.rootPath);
  lastOutlineVisible = state.outlineVisible;
  lastOutlineWidth = state.outlineWidth;
  document.getElementById('workspace-toggle')?.classList.toggle('active', state.explorerVisible);
  document.body.classList.toggle('desktop-editor-only', state.editorOnly === true);
  activeEditor()?.setOutlineVisible(state.outlineVisible);
  activeEditor()?.setOutlineWidth(state.outlineWidth);
  aiChatVisible = state.aiChatVisible === true;
  if (rightPanelMode === 'terminal' && aiChatVisible) terminalPanelVisible = true;
  activeEditor()?.setAiChatVisible(aiChatVisible);
  syncStandaloneAiChat();
  syncAiChatToggle(aiChatVisible);
  lastDocumentPanelVisibility = {
    explorerVisible: state.explorerVisible === true,
    versionGuardVisible: state.versionGuardVisible === true,
    aiChatVisible: state.aiChatVisible === true,
  };
  await tabController.initialize();
  publishMenuState();
});

const themeSubscription = api.app.onThemeChanged(applyOsTheme);
void api.app.getTheme().then((result) => {
  if (result.ok) applyOsTheme(result.value);
});

window.addEventListener('unload', () => {
  themeSubscription.unsubscribe();
  appearanceSubscription.unsubscribe();
  editorStateSubscription?.unsubscribe();
  disposePanelDock();
  disposeWindowChrome();
  disposeAppMenuButton();
  disposeTitleBarOverlaySync();
  disposeTitleBarDoubleClick();
  disposeToolbarWheelScroll();
  unsubscribeToolbarVisibility();
  disposeBrowserChrome();
  disposeBrowserBounds();
  disposeBrowserLinkMenu();
  commandPalette.dispose();
  guardPanel.dispose();
  tabController.dispose();
  workspaceExplorer.dispose();
  activeView.dispose();
  editors.dispose();
}, { once: true });

window.addEventListener('pagehide', () => { timelinePanel.dispose(); timelineClient.dispose(); });
