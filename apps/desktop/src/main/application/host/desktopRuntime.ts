import {
  BrowserWindow,
  clipboard,
  dialog,
  shell,
} from 'electron';
import {
  isMarkdownFilePath,
  operationFailure,
  operationSuccess,
  stripMarkdownExtension,
} from '@easyview/contracts';
import { TerminalService } from '@easyview/node-runtime';
import type { AppStateStore } from '../document/appState';
import { DesktopWindowRegistry } from '../document/DesktopWindowRegistry';
import { WorkspaceWatcher } from '../workspace/WorkspaceWatcher';
import { HttpPreviewError } from '../preview/HttpPreviewService';
import { PreviewSessionError } from '../preview/PreviewSession';
import {
  filePathKey,
  type DocumentSession,
} from '../document/DocumentSessionService';
import { hashContent } from '@easyview/editor-sync';
import type {
  HostToEditorMessage,
  OperationErrorCode,
  OperationResult,
} from '@easyview/contracts';
import type {
  DesktopMenuState,
  DesktopTab,
  DesktopTabSnapshot,
  DesktopWorkspaceState,
  DocumentOpenResult,
} from '../../../contracts';
import type { AiChatHost } from '@easyview/node-runtime';
import {
  createDesktopWindowContext,
  currentDesktopWindowContext,
  runInDesktopWindowContext,
  type DesktopWindowContext,
} from './windowContext';
import { PRIMARY_WINDOW_CONTEXT_ID } from '../window/windowIds';
import { tRuntime } from './desktopRuntime.i18n';

const defaultContext = createDesktopWindowContext(PRIMARY_WINDOW_CONTEXT_ID, async (absolutePath) => {
  await shell.trashItem(absolutePath);
});
let activeContext = defaultContext;

function contextProxy<T extends object>(resolve: (context: DesktopWindowContext) => T): T {
  return new Proxy({} as T, {
    get(_target, property) {
      const value = Reflect.get(resolve(currentDesktopWindowContext(defaultContext)), property);
      return typeof value === 'function'
        ? value.bind(resolve(currentDesktopWindowContext(defaultContext)))
        : value;
    },
  });
}

export const tabRegistry = contextProxy((context) => context.tabs);
export const documentSessions = contextProxy((context) => context.documentSessions);
export const workspaceCore = contextProxy((context) => context.workspaceCore);
export const windowSessions = new DesktopWindowRegistry();
export const previewSessions = contextProxy((context) => context.previewSessions);
export const archivePreviewService = contextProxy((context) => context.archivePreviewService);
export const javaDecompileService = contextProxy((context) => context.javaDecompileService);
export const previewProtocolSessions = {
  async resolveContent(contentId: string) {
    for (const session of windowSessions.values()) {
      try { return await session.context.previewSessions.resolveContent(contentId); } catch { /* try next window */ }
    }
    throw new Error('Preview session not found');
  },
  async resolveRelatedContent(contentId: string, assetPath: string) {
    for (const session of windowSessions.values()) {
      try { return await session.context.previewSessions.resolveRelatedContent(contentId, assetPath); } catch { /* try next window */ }
    }
    throw new Error('Preview session not found');
  },
};

export let tableFirstRowStickyDefault = false;

export const hostHooks = {
  createMenu(): void {
    throw new Error('createMenu is not bound yet');
  },
};

export function getWindowContext(): DesktopWindowContext {
  return currentDesktopWindowContext(activeContext);
}

export function setActiveWindowContext(context: DesktopWindowContext): void {
  activeContext = context;
}

/** Primary workbench context — never borrow an auxiliary window's store/tabs for this. */
export function getPrimaryWindowContext(): DesktopWindowContext {
  return windowSessions.get(PRIMARY_WINDOW_CONTEXT_ID)?.context ?? defaultContext;
}

export { PRIMARY_WINDOW_CONTEXT_ID };

export function getWindowContextForSender(sender: Electron.WebContents): DesktopWindowContext | null {
  return windowSessions.fromWebContents(sender)?.context ?? null;
}

export function runInWindowContext<T>(context: DesktopWindowContext, operation: () => T): T {
  return runInDesktopWindowContext(context, operation);
}

/**
 * Bind a BrowserWindow to a specific context. Do not route this through the active
 * ALS context — auxiliary windows must keep their own `context.window` pointer.
 */
export function bindWindowToContext(context: DesktopWindowContext, window: BrowserWindow | undefined): void {
  context.window = window;
}

/** @deprecated Prefer bindWindowToContext(context, window) so primary/auxiliary stay distinct. */
export function setMainWindow(window: BrowserWindow | undefined): void {
  bindWindowToContext(getWindowContext(), window);
}

export function setClosing(value: boolean): void {
  getWindowContext().isClosing = value;
}

export function setPendingOpenPath(value: string | undefined): void {
  getWindowContext().pendingOpenPath = value;
}

export function getPendingOpenPath(): string | undefined { return getWindowContext().pendingOpenPath; }

/**
 * BrowserWindow bound to the current ALS / active context.
 * Prefer this for tabs.changed, title, and any UI that must match getWindowContext() state.
 */
export function getContextWindow(): BrowserWindow | undefined {
  const window = getWindowContext().window;
  return window && !window.isDestroyed() ? window : undefined;
}

/**
 * Window for user-facing dialogs / menus: focused EasyView window, else context, else primary.
 * Do not use for syncing a specific context's tabs or title — use getContextWindow().
 */
export function getMainWindow(): BrowserWindow | undefined {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused && !focused.isDestroyed() && windowSessions.fromWebContents(focused.webContents)) {
    return focused;
  }
  return getContextWindow() ?? getPrimaryWindow();
}

export function getPrimaryWindow(): BrowserWindow | undefined {
  const window = getPrimaryWindowContext().window;
  return window && !window.isDestroyed() ? window : undefined;
}
export function isWindowClosing(): boolean { return getWindowContext().isClosing; }
export function getTerminalService(): TerminalService | undefined { return getWindowContext().terminalService; }
export function getActiveTerminalSessionId(): string | undefined { return getWindowContext().activeTerminalSessionId; }
export function getWorkspaceFileClipboard(): { relativePaths: string[] } | null { return getWindowContext().workspaceFileClipboard; }
export function getWorkspaceWatcher(): WorkspaceWatcher | undefined { return getWindowContext().workspaceWatcher; }
export function getAiChatHost(): AiChatHost | undefined { return getWindowContext().aiChatHost; }
export function getDesktopMenuState(): DesktopMenuState { return getWindowContext().desktopMenuState; }

export function setTableFirstRowStickyDefault(value: boolean): void {
  tableFirstRowStickyDefault = value;
}

export function setActiveTerminalSessionId(value: string | undefined): void {
  getWindowContext().activeTerminalSessionId = value;
}

export function setTerminalService(value: TerminalService | undefined): void {
  getWindowContext().terminalService = value;
}

export function setAppStateStore(value: AppStateStore): void {
  getWindowContext().appStateStore = value;
}

export function setAiChatHost(value: AiChatHost | undefined): void {
  getWindowContext().aiChatHost = value;
}

export function setDesktopMenuState(value: DesktopMenuState): void {
  getWindowContext().desktopMenuState = value;
}

export function setWorkspaceFileClipboard(value: { relativePaths: string[] } | null): void {
  getWindowContext().workspaceFileClipboard = value;
}

export function setWorkspaceWatcher(value: WorkspaceWatcher | undefined): void {
  getWindowContext().workspaceWatcher = value;
}

export function getAppStateStore(): AppStateStore {
  const store = getWindowContext().appStateStore;
  if (!store) throw new Error('App state store is not initialized');
  return store;
}

export function success<T>(value: T): OperationResult<T> {
  return operationSuccess(value);
}

export function failure(code: OperationErrorCode, message: string): OperationResult<never> {
  return operationFailure(code, message);
}

export function previewFailure(error: unknown): OperationResult<never> {
  if (error instanceof PreviewSessionError) {
    const code: OperationErrorCode = error.kind === 'not-found' || error.kind === 'stale' ? 'NOT_FOUND'
      : error.kind === 'permission' ? 'PERMISSION_DENIED'
        : error.kind === 'unsupported' ? 'DEPENDENCY_MISSING'
          : 'INVALID_ARGUMENT';
    return failure(code, error.message);
  }
  if (error instanceof HttpPreviewError) {
    return failure(error.kind === 'permission' ? 'PERMISSION_DENIED' : error.kind === 'invalid' ? 'INVALID_ARGUMENT' : 'UNKNOWN', error.message);
  }
  return failure('UNKNOWN', error instanceof Error ? error.message : tRuntime('preview.failed'));
}

export function trustedRenderer(event: { sender: Electron.WebContents }): boolean {
  return windowSessions.fromWebContents(event.sender) !== null;
}

export function rendererWindow(sender?: Electron.WebContents): BrowserWindow | null {
  if (sender) return BrowserWindow.fromWebContents(sender);
  return getMainWindow() ?? null;
}

export function showMessageBoxFor(owner: BrowserWindow | null, options: Electron.MessageBoxOptions): Promise<Electron.MessageBoxReturnValue> {
  return owner ? dialog.showMessageBox(owner, options) : dialog.showMessageBox(options);
}

export function sendToWindow(channel: string, ...args: unknown[]): boolean {
  // Always the context that owns the state being published — never the focused sibling.
  const target = getContextWindow();
  if (!target || target.isDestroyed() || target.webContents.isDestroyed()) return false;
  target.webContents.send(channel, ...args);
  return true;
}

export function sendEditorMessage(message: HostToEditorMessage): void {
  sendToWindow('editor.message', message);
}

export function assertTrustedRenderer(event: { sender: Electron.WebContents }): OperationResult<never> | null {
  return trustedRenderer(event) ? null : failure('UNKNOWN', tRuntime('request.untrustedWindow'));
}

export function isMarkdownPath(filePath: string): boolean {
  return isMarkdownFilePath(filePath);
}

export function markdownFileName(value: unknown, session?: DocumentSession): string | null {
  if (typeof value !== 'string') return null;
  let fileName = value.trim();
  if (!fileName || fileName === '.' || fileName === '..' || /[\\/]/.test(fileName)) return null;
  if (!isMarkdownPath(fileName)) {
    const extension = session?.filePath ? pathExtname(session.filePath) : '.md';
    fileName += extension || '.md';
  }
  return isMarkdownPath(fileName) ? fileName : null;
}

function pathExtname(filePath: string): string {
  const slash = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  const base = slash >= 0 ? filePath.slice(slash + 1) : filePath;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot) : '';
}

export function fileNameWithoutExtension(fileName: string): string {
  return stripMarkdownExtension(fileName);
}

export function documentResult(session: DocumentSession): DocumentOpenResult {
  return {
    filePath: session.filePath ?? '',
    fileName: session.fileName,
    content: session.content,
    lineEnding: session.lineEnding,
    mtimeMs: session.diskMtimeMs ?? 0,
  };
}

export function getWorkspaceState(): DesktopWorkspaceState {
  return getAppStateStore().getWorkspace();
}

export function setWorkspaceState(patch: Partial<DesktopWorkspaceState>): DesktopWorkspaceState {
  const next = { ...getWorkspaceState(), ...patch };
  getAppStateStore().setWorkspace(next);
  return next;
}

export function workspaceRoot(): string | null {
  return getWorkspaceState().rootPath;
}

export function tabSnapshot(): DesktopTabSnapshot {
  return tabRegistry.snapshot();
}

export function persistTabs(): void {
  const snapshot = tabSnapshot();
  setWorkspaceState({
    openTabs: tabRegistry.persisted(),
    activeTabId: snapshot.activeTabId,
    editorGroups: tabRegistry.persistedGroups(),
    activeEditorGroupId: snapshot.activeGroupId,
    editorGroupLayout: tabRegistry.persistedLayout(),
  });
}

export function publishTabs(): DesktopTabSnapshot {
  const snapshot = tabSnapshot();
  sendToWindow('tabs.changed', snapshot);
  return snapshot;
}

export function updateWindowTitle(): void {
  const window = getContextWindow();
  if (!window || window.isDestroyed()) return;
  window.setTitle(desktopWindowTitle(tabRegistry.active(), workspaceRoot()));
}

/** Titles feed the macOS Dock / Window menu lists, so they name both the file and its folder. */
export function desktopWindowTitle(active: DesktopTab | null, rootPath: string | null): string {
  const folderName = rootPath ? rootPath.split(/[\\/]/).filter(Boolean).at(-1) ?? rootPath : null;
  const suffix = folderName ?? 'EasyView_Md';
  if (!active) return tRuntime('window.welcomeTitle', { suffix });
  const dirtyMarker = (active.kind === 'editor' || active.kind === 'preview') && active.dirty ? ' •' : '';
  return `${active.fileName}${dirtyMarker} — ${suffix}`;
}

export function syncTabState(): DesktopTabSnapshot {
  persistTabs();
  updateWindowTitle();
  const active = tabRegistry.active();
  setDesktopMenuState({
    ...getDesktopMenuState(),
    hasActiveDocument: active?.kind === 'editor',
    isMarkdownDocument: active?.kind === 'editor' && (!active.filePath || isMarkdownPath(active.filePath)),
  });
  hostHooks.createMenu();
  return publishTabs();
}

export function activeEditorTab(): Extract<DesktopTab, { kind: 'editor' }> | null {
  const active = tabRegistry.active();
  return active?.kind === 'editor' ? active : null;
}

export function activateEditorSession(tabId: string): DocumentSession | null {
  return documentSessions.get(tabId) ?? null;
}

export function allOpenTabs(): DesktopTab[] {
  return tabSnapshot().groups.flatMap((group) => group.tabs);
}

export function sessionIsActive(session: DocumentSession): boolean {
  const active = activeEditorTab();
  return Boolean(active && documentSessions.get(active.id) === session);
}

export function sessionIsVisible(session: DocumentSession): boolean {
  return tabSnapshot().groups.some((group) => (
    group.activeTabId !== null && documentSessions.get(group.activeTabId) === session
  ));
}

export function activeSession(): DocumentSession | undefined {
  const tab = activeEditorTab();
  return tab ? documentSessions.get(tab.id) : undefined;
}

export function requireActiveSession(): OperationResult<DocumentSession> {
  return documentSessions.require(activeEditorTab()?.id);
}

export function editorDocumentMessage(
  session: DocumentSession,
  reason: 'initial' | 'visible' | 'resync' | 'reload' = 'visible',
): HostToEditorMessage {
  return {
    type: 'documentSnapshot',
    documentId: session.documentId,
    revision: session.sync.snapshot.revision,
    content: session.content,
    contentHash: hashContent(session.content),
    reason,
    filename: fileNameWithoutExtension(session.fileName),
    filePath: session.filePath ?? '',
    fullWidth: true,
    tocVisible: getWorkspaceState().outlineVisible,
    tableWrap: false,
    imagePathMap: {},
    tableFirstRowStickyDefault,
    initialCursorLine: 0,
    initialCursorCharacter: 0,
    initialTotalLines: Math.max(1, session.content.split('\n').length),
    uiState: session.uiState,
  };
}

export function currentEditorDocumentMessage(reason: 'initial' | 'visible' | 'resync' | 'reload' = 'visible'): HostToEditorMessage | null {
  const session = activeSession();
  return session ? editorDocumentMessage(session, reason) : null;
}

export function editorActivateMessage(session: DocumentSession): HostToEditorMessage {
  return {
    type: 'documentActivate',
    documentId: session.documentId,
    revision: session.sync.snapshot.revision,
    contentHash: hashContent(session.content),
    reason: 'visible',
  };
}

const gitChangeTasks = new Map<string, number>();

export async function notifyActiveGitChanges(session: DocumentSession): Promise<void> {
  const taskId = (gitChangeTasks.get(session.documentId) ?? 0) + 1;
  gitChangeTasks.set(session.documentId, taskId);
  const revision = session.sync.snapshot.revision;
  const contentHash = hashContent(session.content);
  const result = await documentSessions.getChangeSnapshot(session.tabId);
  if (!result.ok || !sessionIsVisible(session) || gitChangeTasks.get(session.documentId) !== taskId
    || session.sync.snapshot.revision !== revision || hashContent(session.content) !== contentHash
    || result.value.currentContentHash !== contentHash) return;
  sendEditorMessage({
    type: 'gitStatusChanged',
    documentId: session.documentId,
    revision,
    lineRanges: result.value.lineRanges,
    snapshot: {
      indexObjectId: result.value.indexObjectId,
      baseContent: result.value.baseContent,
      currentContentHash: result.value.currentContentHash,
      isUntracked: result.value.isUntracked,
    },
  });
}

export function notifyActiveDocument(reason: 'initial' | 'visible' | 'resync' | 'reload' = 'visible'): void {
  const active = activeEditorTab();
  const session = active ? activateEditorSession(active.id) : null;
  if (!session) return;
  sendToWindow('document.changed', documentResult(session));
  sendEditorMessage(reason === 'visible' ? editorActivateMessage(session) : editorDocumentMessage(session, reason));
  void notifyActiveGitChanges(session);
}

export function publishMenuCommand(command: import('../../../contracts').DesktopMenuCommand): void {
  sendToWindow('desktop.menuCommand', command);
}

export function isAllowedExternalUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function sameFile(left: string, right: string): boolean {
  return filePathKey(left) === filePathKey(right);
}

export { clipboard, dialog, shell, filePathKey };
