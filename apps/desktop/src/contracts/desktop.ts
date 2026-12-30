import { EASYVIEW_MONOSPACE_FONT_FAMILY } from '@easyview/contracts';
import type { DocumentSnapshotPayload, XlsxTablePayload } from '@easyview/contracts';
import type {
  DesktopTabContextCommand,
  DesktopTabSnapshot,
  DesktopWorkspaceState,
  WorkspaceContextCommand,
  WorkspaceCreateRequest,
  WorkspaceDeleteRequest,
  WorkspaceEntry,
  WorkspaceImportExternalRequest,
  WorkspacePasteRequest,
  WorkspaceRenameRequest,
  WorkspaceResourcePaths,
} from './workspace';

export type DesktopThemeMode = 'light' | 'dark';

export const DESKTOP_TAB_CLOSE_SHORTCUT = {
  accelerator: 'CmdOrCtrl+W',
  macLabel: '⌘W',
  otherLabel: 'Ctrl+W',
  windowsSecondary: 'Ctrl+F4',
} as const;

export interface DesktopTheme {
  mode: DesktopThemeMode;
  editorBackground: string;
  editorForeground: string;
  panelBackground: string;
  panelForeground: string;
  inputBackground: string;
  buttonBackground: string;
  buttonForeground: string;
  border: string;
  focusBorder: string;
  hoverBackground: string;
  selectionBackground: string;
  codeBackground: string;
}

export interface DesktopDocument {
  filePath: string | null;
  fileName: string;
  content: string;
  lineEnding: '\n' | '\r\n';
  mtimeMs: number | null;
}

export interface DocumentOpenResult extends DesktopDocument {
  filePath: string;
  mtimeMs: number;
}

export interface SaveDocumentRequest {
  filePath: string;
  content: string;
  expectedMtimeMs: number | null;
}

export interface SaveAsDocumentRequest {
  suggestedFileName: string;
  content: string;
  lineEnding: '\n' | '\r\n';
}

export interface RenameDocumentRequest {
  fileName: string;
}

export interface SaveDocumentResult {
  filePath: string;
  fileName: string;
  mtimeMs: number;
}

export interface DocumentChangedEvent {
  filePath: string;
  content: string;
  mtimeMs: number;
  reason: 'external-change' | 'replaced';
}

export interface ImagePickResult {
  sourcePath: string;
  relativePath: string;
  dataUrl: string;
}

export interface ReadImageRequest {
  documentPath: string;
  originalSrc: string;
}

export interface ReadImageResult {
  base64: string | null;
  mimeType: string | null;
}

export interface SavePastedImageRequest {
  documentPath: string;
  dataUrl: string;
  mimeType?: string;
  preferredName?: string;
}

export interface ImageSaveResult {
  filePath: string;
  relativePath: string;
  src: string;
}

export interface ExportHtmlRequest {
  suggestedFileName: string;
  html: string;
  images: Array<{ originalSrc: string; exportFilename: string; isExternal: boolean }>;
}

export interface ExportPdfRequest {
  suggestedFileName: string;
  data: string;
}

export interface ExportDocxRequest {
  title: string;
  markdown: string;
  mermaidImages: Array<{ source: string; pngBase64: string; width: number; height: number }>;
  asciiImages: Array<{ source: string; pngBase64: string; width: number; height: number }>;
}

export interface ExportXlsxRequest {
  payload: XlsxTablePayload;
  suggestedFileName: string;
}

export interface EditorBootstrapData extends DocumentSnapshotPayload {
  filePath: string;
  fileName: string;
}

export type DesktopAppearanceMode = 'light' | 'gray' | 'dark';
export type DesktopAccent = 'default' | 'blue' | 'orangeRed' | 'green' | 'purple' | 'cherryRed';
/** Renderer process argument carrying the UI locale chosen by the main process. */
export const DESKTOP_LOCALE_ARGUMENT_PREFIX = '--easyview-locale=';
/** Renderer process argument set when the launch itself opened a document (argv / open-file). */
export const DESKTOP_OPENED_FILE_AT_LAUNCH_ARGUMENT = '--easyview-opened-file-at-launch';
/** Renderer argument for VS Code-style auxiliary/tear-off windows (editor surface only, no startup welcome). */
export const DESKTOP_EDITOR_ONLY_WINDOW_ARGUMENT = '--easyview-editor-only-window';
export const DESKTOP_APPEARANCE_MODES: readonly DesktopAppearanceMode[] = ['light', 'gray', 'dark'];
export const DESKTOP_ACCENTS: readonly DesktopAccent[] = ['default', 'blue', 'orangeRed', 'green', 'purple', 'cherryRed'];
/** Background depth presets offered by the menu, in percent. */
export const DESKTOP_THEME_DEPTH_STEPS = [0, 25, 50, 75, 100] as const;
export type DesktopThemeDepthStep = (typeof DESKTOP_THEME_DEPTH_STEPS)[number];
export type DesktopDocumentFont = 'sarasa' | 'sfMono' | 'menlo' | 'pingFang' | 'system';
export const DESKTOP_DOCUMENT_FONTS: readonly DesktopDocumentFont[] = ['sarasa', 'sfMono', 'menlo', 'pingFang', 'system'];
export const DESKTOP_DEFAULT_DOCUMENT_FONT: DesktopDocumentFont = 'sarasa';
/** CSS font-family chains for the source and rich-text editing areas. */
export const DESKTOP_DOCUMENT_FONT_FAMILIES: Readonly<Record<DesktopDocumentFont, string>> = {
  sarasa: EASYVIEW_MONOSPACE_FONT_FAMILY,
  sfMono: '"SF Mono", Menlo, "PingFang SC", monospace',
  menlo: 'Menlo, "PingFang SC", monospace',
  pingFang: '"PingFang SC", -apple-system, BlinkMacSystemFont, sans-serif',
  system: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, sans-serif',
};

export type DesktopAppearanceCommand =
  | `setThemeMode:${DesktopAppearanceMode}`
  | `setThemeDepth:${DesktopThemeDepthStep}`
  | `setAccent:${DesktopAccent}`
  | `setDocumentFont:${DesktopDocumentFont}`;

export function isDesktopAppearanceCommand(command: string): command is DesktopAppearanceCommand {
  return /^(setThemeMode|setThemeDepth|setAccent|setDocumentFont):/.test(command);
}

export type DesktopMenuCommand =
  | DesktopAppearanceCommand
  | 'toggleExplorer'
  | 'rename'
  | 'toggleTheme'
  | 'toggleOutline'
  | 'toggleSourceMode'
  | 'toggleFullWidth'
  | 'toggleTableWrap'
  | 'toggleViewChanges'
  | 'zoomIn'
  | 'zoomOut'
  | 'resetZoom'
  | 'scrollTop'
  | 'scrollBottom'
  | 'toggleHeadingCollapse'
  | 'toggleHistory'
  | 'toggleStickyNote'
  | 'toggleAiChat'
  | 'openTerminal'
  | 'openBrowser'
  | 'openCommandPalette'
  | 'stageFile'
  | 'openCommit'
  | 'syncGit'
  | 'exportHtmlLight'
  | 'exportHtmlDark'
  | 'exportPdfLight'
  | 'exportPdfDark'
  | 'exportDocx'
  | 'findReplace';

export interface DesktopMenuState {
  sourceMode: boolean;
  outlineVisible: boolean;
  fullWidth: boolean;
  tableWrap: boolean;
  viewChanges: boolean;
  hasActiveDocument: boolean;
  /** True when the active tab is a Markdown document; gates the Markdown menu. */
  isMarkdownDocument: boolean;
  themeMode: DesktopAppearanceMode;
  /** 0–100; the menu checks the nearest depth preset. */
  themeDepth: number;
  accent: DesktopAccent;
  documentFont: DesktopDocumentFont;
}

export interface WorkspaceApi {
  openFolder(): Promise<import('@easyview/contracts').OperationResult<DesktopWorkspaceState | null>>;
  openRecentFolder(folderPath: string): Promise<import('@easyview/contracts').OperationResult<DesktopWorkspaceState | null>>;
  getRecentFolders(): Promise<import('@easyview/contracts').OperationResult<import('./workspace').RecentFolder[]>>;
  removeRecentFolder(folderPath: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  onRootChanged(listener: (state: DesktopWorkspaceState) => void): { unsubscribe(): void };
  getState(): Promise<import('@easyview/contracts').OperationResult<DesktopWorkspaceState>>;
  setState(state: DesktopWorkspaceState): Promise<import('@easyview/contracts').OperationResult<DesktopWorkspaceState>>;
  readDirectory(relativePath: string): Promise<import('@easyview/contracts').OperationResult<WorkspaceEntry[]>>;
  search(query: string): Promise<import('@easyview/contracts').OperationResult<import('@easyview/contracts').WorkspaceSearchResult>>;
  getSortMode(): Promise<import('@easyview/contracts').OperationResult<import('./workspace').WorkspaceTreeSortMode>>;
  setSortMode(sortMode: import('./workspace').WorkspaceTreeSortMode): Promise<import('@easyview/contracts').OperationResult<import('./workspace').WorkspaceTreeSortMode>>;
  getEntrySize(relativePath: string): Promise<import('@easyview/contracts').OperationResult<number>>;
  getEntryChildCount(relativePath: string): Promise<import('@easyview/contracts').OperationResult<import('@easyview/contracts').WorkspaceEntryChildCounts>>;
  getShowSizeHover(): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  setShowSizeHover(showSizeHover: boolean): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  getShowSize(): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  setShowSize(showSize: boolean): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  getShowCountHover(): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  setShowCountHover(showCountHover: boolean): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  getShowCount(): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  setShowCount(showCount: boolean): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  getShowCreatedAt(): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  setShowCreatedAt(showCreatedAt: boolean): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  getShowUpdatedAt(): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  setShowUpdatedAt(showUpdatedAt: boolean): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  getShowDotEntries(): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  setShowDotEntries(showDotEntries: boolean): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  getShowTimestampHover(): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  setShowTimestampHover(showTimestampHover: boolean): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  getTabPanelVisibility(key: string): Promise<import('@easyview/contracts').OperationResult<import('./workspace').TabPanelVisibility | null>>;
  setTabPanelVisibility(key: string, visibility: import('./workspace').TabPanelVisibility): Promise<import('@easyview/contracts').OperationResult<import('./workspace').TabPanelVisibility>>;
  create(request: WorkspaceCreateRequest): Promise<import('@easyview/contracts').OperationResult<WorkspaceEntry>>;
  rename(request: WorkspaceRenameRequest): Promise<import('@easyview/contracts').OperationResult<WorkspaceEntry>>;
  move(request: import('./workspace').WorkspaceMoveRequest): Promise<import('@easyview/contracts').OperationResult<WorkspaceEntry>>;
  reorder(request: import('./workspace').WorkspaceReorderRequest): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  delete(request: WorkspaceDeleteRequest): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  copyClipboard(relativePaths: string[]): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  pasteClipboard(request: WorkspacePasteRequest): Promise<import('@easyview/contracts').OperationResult<WorkspaceEntry>>;
  importExternal(request: WorkspaceImportExternalRequest): Promise<import('@easyview/contracts').OperationResult<WorkspaceEntry>>;
  getResourcePaths(relativePath: string): Promise<import('@easyview/contracts').OperationResult<WorkspaceResourcePaths>>;
  /** Copy/delete actions apply to `selectedRelativePaths` when it contains the clicked entry. */
  showContextMenu(relativePath: string, kind: WorkspaceEntry['kind'], selectedRelativePaths: string[]): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  /** Native type picker anchored at screen coordinates (button bottom-left). */
  popupNewFileMenu(parentRelativePath: string, x: number, y: number): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  openEntry(relativePath: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  onChanged(listener: (relativePaths: string[] | null) => void): { unsubscribe(): void };
  onContextCommand(listener: (command: WorkspaceContextCommand, relativePath: string, detail?: string) => void): { unsubscribe(): void };
}

export interface DesktopBrowserBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopBrowserState {
  tabId: string;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** Guest page zoom factor (1 = 100%). */
  zoomFactor: number;
}

export interface DesktopBrowserLayout {
  obscured: boolean;
  views: Array<{ tabId: string; bounds: DesktopBrowserBounds | null }>;
}

export interface DesktopBrowserExtensionInfo {
  path: string;
  name: string;
  version: string;
  manifestVersion: number;
  id?: string;
  loaded: boolean;
  iconDataUrl?: string;
  activeIconDataUrl?: string;
  active?: boolean;
  hasAction: boolean;
}

export interface DesktopBrowserHistorySuggestion {
  url: string;
  title: string;
  visitCount: number;
  lastVisitAt: number;
  source: 'easyview' | 'chrome' | 'edge' | 'brave' | 'safari' | 'chromium' | 'bookmark';
}

export interface DesktopBrowserBookmark {
  url: string;
  title: string;
  addedAt: number;
  source: 'easyview' | 'chrome' | 'edge' | 'brave' | 'chromium';
}

/** Bookmarks bar item — links or folders (Chrome bookmark_bar structure). */
export type DesktopBrowserBookmarkNode =
  | { kind: 'link'; id: string; url: string; title: string; source: DesktopBrowserBookmark['source']; addedAt?: number }
  | { kind: 'folder'; id: string; title: string; source: DesktopBrowserBookmark['source']; children: DesktopBrowserBookmarkNode[] };

export type DesktopBookmarksBarVisibility = 'always' | 'never' | 'new-tab';

export interface DesktopBrowserBookmarkList {
  items: DesktopBrowserBookmarkNode[];
  /** Chromium "Other bookmarks" folder children. */
  otherItems: DesktopBrowserBookmarkNode[];
  barVisibility: DesktopBookmarksBarVisibility;
  /** True when macOS blocks Chrome/Edge bookmark dirs and nothing was imported yet. */
  importNeeded: boolean;
}

export type DesktopBrowserBookmarkMenuAction =
  | { action: 'open' }
  | { action: 'open-all' }
  | { action: 'edit' }
  | { action: 'delete' }
  | { action: 'none' };

export interface DesktopBrowserApi {
  open(url?: string): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  navigate(tabId: string, address: string): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  back(tabId: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  forward(tabId: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  reload(tabId: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  /** Zoom the page in the guest view. Positive `delta` zooms in, negative zooms out (5% steps); 0 resets to 100%. */
  zoom(tabId: string, delta: number): Promise<import('@easyview/contracts').OperationResult<number>>;
  findInPage(
    tabId: string,
    query: string,
    options?: { forward?: boolean; findNext?: boolean },
  ): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  onFoundInPage(listener: (result: {
    tabId: string;
    activeMatchOrdinal: number;
    matches: number;
    finalUpdate: boolean;
  }) => void): { unsubscribe(): void };
  showPageMenu(
    tabId: string,
    page: { url: string; title: string; zoomFactor: number },
    anchor?: { x: number; y: number },
  ): Promise<import('@easyview/contracts').OperationResult<
    | { action: 'none' }
    | { action: 'bookmark-changed'; bookmarked: boolean }
    | { action: 'import-bookmarks' }
    | { action: 'bookmarks-bar-changed' }
    | { action: 'extensions' }
    | { action: 'find' }
  >>;
  setLayout(layout: DesktopBrowserLayout): void;
  onState(listener: (state: DesktopBrowserState) => void): { unsubscribe(): void };
  onChromeCommand(listener: (payload: {
    tabId: string;
    command: 'focusAddress' | 'find' | 'refreshBookmarks';
  }) => void): { unsubscribe(): void };
  setBookmarksBarVisibility(visibility: DesktopBookmarksBarVisibility): Promise<import('@easyview/contracts').OperationResult<DesktopBookmarksBarVisibility>>;
  bookmarkAllTabs(): Promise<import('@easyview/contracts').OperationResult<number>>;
  listExtensions(tabId?: string): Promise<import('@easyview/contracts').OperationResult<DesktopBrowserExtensionInfo[]>>;
  addExtension(): Promise<import('@easyview/contracts').OperationResult<DesktopBrowserExtensionInfo>>;
  removeExtension(path?: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  showExtensionsMenu(anchor?: { x: number; y: number }): Promise<import('@easyview/contracts').OperationResult<
    | { action: 'add'; extension: DesktopBrowserExtensionInfo }
    | { action: 'remove' }
    | { action: 'none' }
  >>;
  activateExtension(
    tabId: string,
    extensionId: string,
    anchor?: { x: number; y: number },
  ): Promise<import('@easyview/contracts').OperationResult<{ active: boolean }>>;
  showExtensionIconMenu(tabId: string, extensionId: string, anchor?: { x: number; y: number }): Promise<import('@easyview/contracts').OperationResult<
    | { action: 'activate'; active?: boolean }
    | { action: 'remove' }
    | { action: 'none' }
  >>;
  suggestHistory(query?: string): Promise<import('@easyview/contracts').OperationResult<DesktopBrowserHistorySuggestion[]>>;
  /** Floating omnibox list above the guest page (does not push page layout). */
  showOmniboxSuggestions(request: {
    tabId: string;
    rect: { x: number; y: number; width: number; height: number };
    items: DesktopBrowserHistorySuggestion[];
    selectedIndex: number;
  }): void;
  hideOmniboxSuggestions(): void;
  onOmniboxPicked(listener: (payload: { tabId: string; url: string }) => void): { unsubscribe(): void };
  refreshLocalHistory(): Promise<import('@easyview/contracts').OperationResult<number>>;
  listBookmarks(): Promise<import('@easyview/contracts').OperationResult<DesktopBrowserBookmarkList>>;
  isBookmarked(url: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  toggleBookmark(url: string, title?: string): Promise<import('@easyview/contracts').OperationResult<{ bookmarked: boolean; bookmark?: DesktopBrowserBookmark }>>;
  updateBookmark(oldUrl: string, next: { url: string; title: string }): Promise<import('@easyview/contracts').OperationResult<DesktopBrowserBookmark>>;
  removeBookmark(url: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  renameBookmarkFolder(folderId: string, title: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  removeBookmarkFolder(folderId: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  refreshLocalBookmarks(): Promise<import('@easyview/contracts').OperationResult<number>>;
  importLocalBookmarks(): Promise<import('@easyview/contracts').OperationResult<number>>;
  showBookmarkFolderMenu(tabId: string, children: DesktopBrowserBookmarkNode[], anchor?: { x: number; y: number }): Promise<import('@easyview/contracts').OperationResult<{ action: 'none' }>>;
  showBookmarkItemMenu(tabId: string, item: DesktopBrowserBookmarkNode, anchor?: { x: number; y: number }): Promise<import('@easyview/contracts').OperationResult<DesktopBrowserBookmarkMenuAction>>;
}

export interface DesktopTabsApi {
  getState(): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  openWorkspaceEntry(relativePath: string): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  openPreview(relativePath: string): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  activate(tabId: string): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  close(tabId: string): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot | null>>;
  closeOthers(tabId: string): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  closeAll(tabId: string): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  showContextMenu(tabId: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  executeContextCommand(tabId: string, command: DesktopTabContextCommand): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  /** VS Code-style drag: move a tab into another group or into a new split beside a group. */
  move(tabId: string, target: import('./workspace').DesktopTabMoveTarget): Promise<import('@easyview/contracts').OperationResult<DesktopTabSnapshot>>;
  /** Floating pill outside the BrowserWindow while tearing a tab off (fire-and-forget). */
  showTearOffPreview(label: string): void;
  hideTearOffPreview(): void;
  onChanged(listener: (state: DesktopTabSnapshot) => void): { unsubscribe(): void };
}

export interface DesktopTerminalSession {
  sessionId: string;
  cwd: string;
  shell: string;
  cols: number;
  rows: number;
  platform: string;
}

export interface DesktopTerminalOpenRequest {
  cwd?: string;
  cols?: number;
  rows?: number;
}

export interface DesktopTerminalDataEvent {
  sessionId: string;
  data: string;
}

export interface DesktopTerminalExitEvent {
  sessionId: string;
  exitCode: number;
  signal: number | null;
}

export interface DesktopTerminalApi {
  open(options?: DesktopTerminalOpenRequest): Promise<import('@easyview/contracts').OperationResult<DesktopTerminalSession>>;
  write(sessionId: string, data: string): void;
  resize(sessionId: string, cols: number, rows: number): void;
  pause(sessionId: string): void;
  resume(sessionId: string): void;
  close(sessionId: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  openExternal(cwd?: string): Promise<import('@easyview/contracts').OperationResult<boolean>>;
  onData(listener: (event: DesktopTerminalDataEvent) => void): { unsubscribe(): void };
  onExit(listener: (event: DesktopTerminalExitEvent) => void): { unsubscribe(): void };
}
