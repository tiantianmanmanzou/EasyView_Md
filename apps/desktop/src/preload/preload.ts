import { contextBridge, ipcRenderer, webFrame } from 'electron';
import type {
  EditorHostSubscription,
  HostToEditorMessage,
  OperationResult,
  EditorToHostMessage,
  WorkspaceSearchResult,
} from '@easyview/contracts';
import type {
  DesktopBrowserLayout,
  DesktopBrowserState,
  DesktopMenuCommand,
  DesktopMenuState,
  DesktopTerminalDataEvent,
  DesktopTerminalExitEvent,
  DesktopTerminalOpenRequest,
  DesktopTerminalSession,
  DesktopThemeMode,
  DocumentOpenResult,
  SaveDocumentResult,
  WorkspaceCreateRequest,
  WorkspaceDeleteRequest,
  WorkspaceMoveRequest,
  WorkspacePasteRequest,
  WorkspaceRenameRequest,
  WorkspaceReorderRequest,
  WorkspaceContextCommand,
  DesktopTabContextCommand,
  DesktopTabMoveTarget,
  DesktopWorkspaceState,
  RecentFolder,
  WorkspaceEntry,
  WorkspaceTreeSortMode,
  HttpPreviewRequest,
} from '../contracts';
import type { EasyViewDesktopApi } from './desktopApi';
import { DEFAULT_LOCALE, normalizeLocale, setLocale, type Locale } from '@easyview/contracts/i18n';
import {
  DESKTOP_EDITOR_ONLY_WINDOW_ARGUMENT,
  DESKTOP_LOCALE_ARGUMENT_PREFIX,
  DESKTOP_OPENED_FILE_AT_LAUNCH_ARGUMENT,
} from '../contracts/desktop';
import { tPreload } from './preload.i18n';

function assertString(value: unknown, name: string): asserts value is string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
}

function assertRelativePath(value: unknown): asserts value is string {
  if (typeof value !== 'string' || value.includes('\0')) throw new TypeError(tPreload('invalidArgument', { name: 'relativePath' }));
}

const locale: Locale = normalizeLocale(
  process.argv.find((argument) => argument.startsWith(DESKTOP_LOCALE_ARGUMENT_PREFIX))?.slice(DESKTOP_LOCALE_ARGUMENT_PREFIX.length),
) ?? DEFAULT_LOCALE;
setLocale(locale);

function subscription(unsubscribe: () => void): EditorHostSubscription {
  return { unsubscribe };
}

const api: EasyViewDesktopApi = {
  versionGuard: {
    onDiscovery: listener => { const handler = (_event: Electron.IpcRendererEvent, repositories: import('@easyview/contracts').GuardRepository[], warnings: string[]) => listener(repositories, warnings); ipcRenderer.on('versionGuard.discovery', handler); return { dispose: () => ipcRenderer.removeListener('versionGuard.discovery', handler) }; },
    request: request => ipcRenderer.invoke('versionGuard.request', request),
    subscribe: listener => { const handler = (_event: Electron.IpcRendererEvent, paths: string[] | null) => listener(paths); ipcRenderer.on('versionGuard.changed', handler); return { dispose: () => ipcRenderer.removeListener('versionGuard.changed', handler) }; },
  },
  timeline: {
    post: (message) => ipcRenderer.send('timeline.message', message),
    subscribe: (listener) => { const handle = (_event: Electron.IpcRendererEvent, message: import('@easyview/contracts').TimelineResultMessage) => listener(message); ipcRenderer.on('timeline.message', handle); return { dispose: () => ipcRenderer.removeListener('timeline.message', handle) }; },
    diagnostics: () => ipcRenderer.invoke('timeline.diagnostics'),
    comparison: (tabId) => ipcRenderer.invoke('timeline.comparison', tabId),
    getSettings: () => ipcRenderer.invoke('timeline.settings.get'),
    setSettings: (settings) => ipcRenderer.invoke('timeline.settings.set', settings),
  },

  document: {
    open: () => ipcRenderer.invoke('document.open') as Promise<OperationResult<DocumentOpenResult | null>>,
    save: (content, sessionId) => {
      assertString(content, 'content');
      assertString(sessionId, 'sessionId');
      return ipcRenderer.invoke('document.save', { content, sessionId }) as Promise<OperationResult<SaveDocumentResult | null>>;
    },
    saveAs: (content, suggestedFileName, lineEnding, sessionId) => {
      assertString(content, 'content');
      assertString(suggestedFileName, 'suggestedFileName');
      assertString(sessionId, 'sessionId');
      if (lineEnding !== '\n' && lineEnding !== '\r\n') throw new TypeError('invalid lineEnding');
      return ipcRenderer.invoke('document.saveAs', { content, suggestedFileName, lineEnding, sessionId }) as Promise<OperationResult<SaveDocumentResult | null>>;
    },
    rename: (fileName, sessionId) => {
      assertString(fileName, 'fileName');
      assertString(sessionId, 'sessionId');
      return ipcRenderer.invoke('document.rename', { fileName, sessionId }) as Promise<OperationResult<SaveDocumentResult>>;
    },
    onChanged: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: DocumentOpenResult) => listener(payload);
      ipcRenderer.on('document.changed', handler);
      return subscription(() => ipcRenderer.removeListener('document.changed', handler));
    },
  },
  window: {
    requestClose: () => ipcRenderer.invoke('window.requestClose') as Promise<OperationResult<boolean>>,
    titleBarDoubleClick: () => ipcRenderer.invoke('window.titleBarDoubleClick') as Promise<OperationResult<boolean>>,
    popupAppMenu: (x, y) => {
      const zoom = webFrame.getZoomFactor();
      return ipcRenderer.invoke('window.popupAppMenu', x * zoom, y * zoom) as Promise<OperationResult<boolean>>;
    },
    setTitleBarOverlay: (color, symbolColor) => {
      assertString(color, 'color');
      assertString(symbolColor, 'symbolColor');
      return ipcRenderer.invoke('window.setTitleBarOverlay', color, symbolColor) as Promise<OperationResult<boolean>>;
    },
  },
  external: {
    open: (url) => {
      assertString(url, 'url');
      return ipcRenderer.invoke('external.open', url) as Promise<OperationResult<boolean>>;
    },
  },
  clipboard: {
    writeText: (text) => {
      assertString(text, 'text');
      return ipcRenderer.invoke('clipboard.writeText', text) as Promise<OperationResult<boolean>>;
    },
    hasImage: () => ipcRenderer.invoke('clipboard.hasImage') as Promise<OperationResult<boolean>>,
  },
  app: {
    getTheme: () => ipcRenderer.invoke('app.getTheme') as Promise<OperationResult<DesktopThemeMode>>,
    newWindow: () => ipcRenderer.invoke('app.newWindow') as Promise<OperationResult<boolean>>,
    restoreSessionWindows: () => ipcRenderer.invoke('app.restoreSessionWindows') as Promise<OperationResult<boolean>>,
    discardSessionWindowRestore: () => ipcRenderer.invoke('app.discardSessionWindowRestore') as Promise<OperationResult<boolean>>,
    getZoomFactor: () => webFrame.getZoomFactor(),
    onZoomChanged: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, zoomFactor: unknown) => {
        if (typeof zoomFactor === 'number' && Number.isFinite(zoomFactor)) listener(zoomFactor);
      };
      ipcRenderer.on('app.zoomChanged', handler);
      return subscription(() => ipcRenderer.removeListener('app.zoomChanged', handler));
    },
    locale,
    openedFileAtLaunch: process.argv.includes(DESKTOP_OPENED_FILE_AT_LAUNCH_ARGUMENT),
    editorOnlyWindow: process.argv.includes(DESKTOP_EDITOR_ONLY_WINDOW_ARGUMENT),
    onThemeChanged: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, theme: DesktopThemeMode) => listener(theme);
      ipcRenderer.on('app.themeChanged', handler);
      return subscription(() => ipcRenderer.removeListener('app.themeChanged', handler));
    },
    onRevealDocument: (listener) => {
      const handler = () => listener();
      ipcRenderer.on('app.revealDocument', handler);
      return subscription(() => ipcRenderer.removeListener('app.revealDocument', handler));
    },
  },
  workspace: {
    openFolder: () => ipcRenderer.invoke('workspace.openFolder'),
    openRecentFolder: (folderPath: string) => {
      assertString(folderPath, 'folderPath');
      return ipcRenderer.invoke('workspace.openRecentFolder', folderPath);
    },
    getRecentFolders: () => ipcRenderer.invoke('workspace.getRecentFolders') as Promise<OperationResult<RecentFolder[]>>,
    removeRecentFolder: (folderPath: string) => {
      assertString(folderPath, 'folderPath');
      return ipcRenderer.invoke('workspace.removeRecentFolder', folderPath) as Promise<OperationResult<boolean>>;
    },
    onRootChanged: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, state: DesktopWorkspaceState) => listener(state);
      ipcRenderer.on('workspace.rootChanged', handler);
      return subscription(() => ipcRenderer.removeListener('workspace.rootChanged', handler));
    },
    getState: () => ipcRenderer.invoke('workspace.getState'),
    setState: (state: DesktopWorkspaceState) => ipcRenderer.invoke('workspace.setState', state),
    readDirectory: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('workspace.readDirectory', relativePath) as Promise<OperationResult<WorkspaceEntry[]>>;
    },
    search: (query: string) => {
      if (typeof query !== 'string') throw new TypeError(tPreload('invalidArgument', { name: 'query' }));
      return ipcRenderer.invoke('workspace.search', query) as Promise<OperationResult<WorkspaceSearchResult>>;
    },
    getSortMode: () => ipcRenderer.invoke('workspace.getSortMode') as Promise<OperationResult<WorkspaceTreeSortMode>>,
    setSortMode: (sortMode: WorkspaceTreeSortMode) => {
      if (sortMode !== 'name' && sortMode !== 'created' && sortMode !== 'custom') {
        throw new TypeError(tPreload('invalidSortMode'));
      }
      return ipcRenderer.invoke('workspace.setSortMode', sortMode) as Promise<OperationResult<WorkspaceTreeSortMode>>;
    },
    getEntrySize: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('workspace.getEntrySize', relativePath) as Promise<OperationResult<number>>;
    },
    getEntryChildCount: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('workspace.getEntryChildCount', relativePath) as Promise<OperationResult<import('@easyview/contracts').WorkspaceEntryChildCounts>>;
    },
    getShowSizeHover: () => ipcRenderer.invoke('workspace.getShowSizeHover') as Promise<OperationResult<boolean>>,
    setShowSizeHover: (showSizeHover: boolean) => {
      if (typeof showSizeHover !== 'boolean') throw new TypeError(tPreload('invalidArgument', { name: 'showSizeHover' }));
      return ipcRenderer.invoke('workspace.setShowSizeHover', showSizeHover) as Promise<OperationResult<boolean>>;
    },
    getShowSize: () => ipcRenderer.invoke('workspace.getShowSize') as Promise<OperationResult<boolean>>,
    setShowSize: (showSize: boolean) => {
      if (typeof showSize !== 'boolean') throw new TypeError(tPreload('invalidArgument', { name: 'showSize' }));
      return ipcRenderer.invoke('workspace.setShowSize', showSize) as Promise<OperationResult<boolean>>;
    },
    getShowCountHover: () => ipcRenderer.invoke('workspace.getShowCountHover') as Promise<OperationResult<boolean>>,
    setShowCountHover: (showCountHover: boolean) => {
      if (typeof showCountHover !== 'boolean') throw new TypeError(tPreload('invalidArgument', { name: 'showCountHover' }));
      return ipcRenderer.invoke('workspace.setShowCountHover', showCountHover) as Promise<OperationResult<boolean>>;
    },
    getShowCount: () => ipcRenderer.invoke('workspace.getShowCount') as Promise<OperationResult<boolean>>,
    setShowCount: (showCount: boolean) => {
      if (typeof showCount !== 'boolean') throw new TypeError(tPreload('invalidArgument', { name: 'showCount' }));
      return ipcRenderer.invoke('workspace.setShowCount', showCount) as Promise<OperationResult<boolean>>;
    },
    getShowCreatedAt: () => ipcRenderer.invoke('workspace.getShowCreatedAt') as Promise<OperationResult<boolean>>,
    setShowCreatedAt: (showCreatedAt: boolean) => {
      if (typeof showCreatedAt !== 'boolean') throw new TypeError(tPreload('invalidArgument', { name: 'showCreatedAt' }));
      return ipcRenderer.invoke('workspace.setShowCreatedAt', showCreatedAt) as Promise<OperationResult<boolean>>;
    },
    getShowUpdatedAt: () => ipcRenderer.invoke('workspace.getShowUpdatedAt') as Promise<OperationResult<boolean>>,
    setShowUpdatedAt: (showUpdatedAt: boolean) => {
      if (typeof showUpdatedAt !== 'boolean') throw new TypeError(tPreload('invalidArgument', { name: 'showUpdatedAt' }));
      return ipcRenderer.invoke('workspace.setShowUpdatedAt', showUpdatedAt) as Promise<OperationResult<boolean>>;
    },
    getShowDotEntries: () => ipcRenderer.invoke('workspace.getShowDotEntries') as Promise<OperationResult<boolean>>,
    setShowDotEntries: (showDotEntries: boolean) => {
      if (typeof showDotEntries !== 'boolean') throw new TypeError(tPreload('invalidArgument', { name: 'showDotEntries' }));
      return ipcRenderer.invoke('workspace.setShowDotEntries', showDotEntries) as Promise<OperationResult<boolean>>;
    },
    getShowTimestampHover: () => ipcRenderer.invoke('workspace.getShowTimestampHover') as Promise<OperationResult<boolean>>,
    setShowTimestampHover: (showTimestampHover: boolean) => {
      if (typeof showTimestampHover !== 'boolean') throw new TypeError(tPreload('invalidArgument', { name: 'showTimestampHover' }));
      return ipcRenderer.invoke('workspace.setShowTimestampHover', showTimestampHover) as Promise<OperationResult<boolean>>;
    },
    getTabPanelVisibility: (key: string) => {
      assertString(key, 'key');
      return ipcRenderer.invoke('workspace.getTabPanelVisibility', key) as Promise<OperationResult<import('../contracts').TabPanelVisibility | null>>;
    },
    setTabPanelVisibility: (key: string, visibility: import('../contracts').TabPanelVisibility) => {
      assertString(key, 'key');
      if (!visibility || typeof visibility !== 'object') throw new TypeError(tPreload('invalidArgument', { name: 'visibility' }));
      return ipcRenderer.invoke('workspace.setTabPanelVisibility', { key, visibility }) as Promise<OperationResult<import('../contracts').TabPanelVisibility>>;
    },
    create: (request: WorkspaceCreateRequest) => {
      assertRelativePath(request?.parentRelativePath);
      if (!request || (request.kind !== 'file' && request.kind !== 'directory')) throw new TypeError(tPreload('invalidCreate'));
      assertString(request.name, 'name');
      return ipcRenderer.invoke('workspace.create', request) as Promise<OperationResult<WorkspaceEntry>>;
    },
    rename: (request: WorkspaceRenameRequest) => {
      assertRelativePath(request?.relativePath);
      assertString(request?.newName, 'newName');
      return ipcRenderer.invoke('workspace.rename', request) as Promise<OperationResult<WorkspaceEntry>>;
    },
    move: (request: WorkspaceMoveRequest) => {
      assertRelativePath(request?.relativePath);
      assertRelativePath(request?.targetParentRelativePath);
      return ipcRenderer.invoke('workspace.move', request) as Promise<OperationResult<WorkspaceEntry>>;
    },
    reorder: (request: WorkspaceReorderRequest) => {
      assertRelativePath(request?.parentRelativePath);
      assertString(request?.movedName, 'movedName');
      if (!Array.isArray(request?.siblingNames)) throw new TypeError(tPreload('invalidArgument', { name: 'siblingNames' }));
      return ipcRenderer.invoke('workspace.reorder', request) as Promise<OperationResult<boolean>>;
    },
    delete: (request: WorkspaceDeleteRequest) => {
      const relativePaths = Array.isArray(request?.relativePaths) && request.relativePaths.length > 0
        ? request.relativePaths
        : typeof request?.relativePath === 'string' ? [request.relativePath] : [];
      if (relativePaths.length === 0) throw new TypeError(tPreload('invalidArgument', { name: 'relativePath' }));
      relativePaths.forEach(assertRelativePath);
      return ipcRenderer.invoke('workspace.delete', {
        ...request,
        relativePaths,
      }) as Promise<OperationResult<boolean>>;
    },
    copyClipboard: (relativePaths: string[]) => {
      relativePaths.forEach(assertRelativePath);
      return ipcRenderer.invoke('workspace.copyClipboard', relativePaths) as Promise<OperationResult<boolean>>;
    },
    pasteClipboard: (request: WorkspacePasteRequest) => {
      assertRelativePath(request?.targetRelativePath);
      return ipcRenderer.invoke('workspace.pasteClipboard', request) as Promise<OperationResult<WorkspaceEntry>>;
    },
    importExternal: (request) => {
      assertRelativePath(request?.targetParentRelativePath);
      return ipcRenderer.invoke('workspace.importExternal', request) as Promise<OperationResult<WorkspaceEntry>>;
    },
    getResourcePaths: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('workspace.getResourcePaths', relativePath);
    },
    showContextMenu: (relativePath: string, kind: WorkspaceEntry['kind'], selectedRelativePaths: string[]) => {
      assertRelativePath(relativePath);
      selectedRelativePaths.forEach(assertRelativePath);
      if (kind !== 'file' && kind !== 'directory' && kind !== 'symlink') throw new TypeError(tPreload('invalidKind'));
      return ipcRenderer.invoke('workspace.showContextMenu', { relativePath, kind, selectedRelativePaths });
    },
    popupNewFileMenu: (parentRelativePath: string, x: number, y: number) => {
      assertRelativePath(parentRelativePath);
      if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
        throw new TypeError(tPreload('invalidArgument', { name: 'popupNewFileMenu' }));
      }
      return ipcRenderer.invoke('workspace.popupNewFileMenu', { parentRelativePath, x, y });
    },
    openEntry: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('workspace.openEntry', relativePath) as Promise<OperationResult<boolean>>;
    },
    onChanged: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, paths: string[] | null) => listener(paths);
      ipcRenderer.on('workspace.changed', handler);
      return subscription(() => ipcRenderer.removeListener('workspace.changed', handler));
    },
    onContextCommand: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, command: WorkspaceContextCommand, relativePath: string, detail?: string) => listener(command, relativePath, detail);
      ipcRenderer.on('workspace.contextCommand', handler);
      return subscription(() => ipcRenderer.removeListener('workspace.contextCommand', handler));
    },
  },
  tabs: {
    getState: () => ipcRenderer.invoke('tabs.getState'),
    openWorkspaceEntry: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('tabs.openWorkspaceEntry', relativePath);
    },
    openPreview: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('tabs.openPreview', relativePath);
    },
    activate: (tabId: string) => {
      assertString(tabId, 'tabId');
      return ipcRenderer.invoke('tabs.activate', tabId);
    },
    close: (tabId: string) => {
      assertString(tabId, 'tabId');
      return ipcRenderer.invoke('tabs.close', tabId);
    },
    closeOthers: (tabId: string) => {
      assertString(tabId, 'tabId');
      return ipcRenderer.invoke('tabs.closeOthers', tabId);
    },
    closeAll: (tabId: string) => {
      assertString(tabId, 'tabId');
      return ipcRenderer.invoke('tabs.closeAll', tabId);
    },
    showContextMenu: (tabId: string) => {
      assertString(tabId, 'tabId');
      return ipcRenderer.invoke('tabs.showContextMenu', tabId);
    },
    executeContextCommand: (tabId: string, command: DesktopTabContextCommand) => {
      assertString(tabId, 'tabId');
      assertString(command, 'command');
      return ipcRenderer.invoke('tabs.executeContextCommand', { tabId, command });
    },
    move: (tabId: string, target: DesktopTabMoveTarget) => {
      assertString(tabId, 'tabId');
      return ipcRenderer.invoke('tabs.move', { tabId, target });
    },
    showTearOffPreview: (label: string) => {
      assertString(label, 'label');
      ipcRenderer.send('tabs.tearOffPreview.show', label);
    },
    hideTearOffPreview: () => {
      ipcRenderer.send('tabs.tearOffPreview.hide');
    },
    onChanged: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, state: import('../contracts').DesktopTabSnapshot) => listener(state);
      ipcRenderer.on('tabs.changed', handler);
      return subscription(() => ipcRenderer.removeListener('tabs.changed', handler));
    },
  },
  preview: {
    open: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('preview.open', relativePath);
    },
    close: (sessionId: string) => {
      assertString(sessionId, 'sessionId');
      return ipcRenderer.invoke('preview.close', sessionId);
    },
    readText: (sessionId: string) => {
      assertString(sessionId, 'sessionId');
      return ipcRenderer.invoke('preview.readText', sessionId);
    },
    writeBytes: (sessionId: string, bytesBase64: string) => {
      assertString(sessionId, 'sessionId');
      assertString(bytesBase64, 'bytesBase64');
      return ipcRenderer.invoke('preview.writeBytes', {
        sessionId,
        encoding: 'base64',
        bytes: bytesBase64,
      });
    },
    sendHttp: (request: HttpPreviewRequest) => {
      if (!request || typeof request.url !== 'string') throw new TypeError(tPreload('invalidHttpRequest'));
      return ipcRenderer.invoke('preview.http.send', request);
    },
    decompileJava: (sessionId: string) => {
      assertString(sessionId, 'sessionId');
      return ipcRenderer.invoke('preview.java.decompile', sessionId);
    },
    setDirty: (relativePath: string, dirty: boolean) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('preview.setDirty', { relativePath, dirty: !!dirty });
    },
    notifyEdit: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('preview.notifyEdit', { relativePath });
    },
    confirmUnsaved: async (fileName: string) => {
      assertString(fileName, 'fileName');
      const result = await ipcRenderer.invoke('preview.confirmUnsaved', fileName);
      if (result && result.ok && (result.value === 'save' || result.value === 'discard' || result.value === 'cancel')) {
        return result.value as 'save' | 'discard' | 'cancel';
      }
      return 'cancel';
    },
    onSaveRequest: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, request: { requestId: string; relativePath: string }) => listener(request);
      ipcRenderer.on('preview.saveRequest', handler);
      return subscription(() => ipcRenderer.removeListener('preview.saveRequest', handler));
    },
    reportSaveResult: (requestId: string, ok: boolean) => {
      assertString(requestId, 'requestId');
      return ipcRenderer.invoke('preview.saveResult', { requestId, ok: !!ok });
    },
    onClearDirty: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, relativePath: string) => listener(relativePath);
      ipcRenderer.on('preview.clearDirty', handler);
      return subscription(() => ipcRenderer.removeListener('preview.clearDirty', handler));
    },
    onFileChanged: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, relativePaths: string[]) => listener(relativePaths);
      ipcRenderer.on('preview.fileChanged', handler);
      return subscription(() => ipcRenderer.removeListener('preview.fileChanged', handler));
    },
  },
  system: {
    openWithDefaultApp: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('system.openWithDefaultApp', relativePath);
    },
    revealInFolder: (relativePath: string) => {
      assertRelativePath(relativePath);
      return ipcRenderer.invoke('system.revealInFolder', relativePath);
    },
  },
  archive: {
    list: (sessionId: string, password?: string) => {
      assertString(sessionId, 'sessionId');
      if (password !== undefined) assertString(password, 'password');
      return ipcRenderer.invoke('archive.list', { sessionId, password });
    },
    readEntry: (sessionId: string, entryPath: string, password?: string) => {
      assertString(sessionId, 'sessionId');
      assertRelativePath(entryPath);
      if (password !== undefined) assertString(password, 'password');
      return ipcRenderer.invoke('archive.readEntry', { sessionId, entryPath, password });
    },
    exportEntry: (sessionId: string, entryPath: string, password?: string) => {
      assertString(sessionId, 'sessionId');
      assertRelativePath(entryPath);
      if (password !== undefined) assertString(password, 'password');
      return ipcRenderer.invoke('archive.exportEntry', { sessionId, entryPath, password });
    },
    extract: (sessionId: string) => {
      assertString(sessionId, 'sessionId');
      return ipcRenderer.invoke('archive.extract', { sessionId });
    },
  },
  browser: {
    open: (url?: string) => {
      if (url !== undefined) assertString(url, 'url');
      return ipcRenderer.invoke('browser.open', url);
    },
    navigate: (tabId, address) => {
      assertString(tabId, 'tabId');
      assertString(address, 'address');
      return ipcRenderer.invoke('browser.navigate', tabId, address);
    },
    back: (tabId) => {
      assertString(tabId, 'tabId');
      return ipcRenderer.invoke('browser.back', tabId);
    },
    forward: (tabId) => {
      assertString(tabId, 'tabId');
      return ipcRenderer.invoke('browser.forward', tabId);
    },
    reload: (tabId) => {
      assertString(tabId, 'tabId');
      return ipcRenderer.invoke('browser.reload', tabId);
    },
    zoom: (tabId, delta) => {
      assertString(tabId, 'tabId');
      if (typeof delta !== 'number' || !Number.isFinite(delta)) throw new Error('delta must be a finite number');
      return ipcRenderer.invoke('browser.zoom', tabId, delta);
    },
    findInPage: (tabId, query, options) => {
      assertString(tabId, 'tabId');
      assertString(query, 'query');
      if (options !== undefined) {
        if (!options || typeof options !== 'object') throw new TypeError('options must be an object');
        if (options.forward !== undefined && typeof options.forward !== 'boolean') {
          throw new TypeError('options.forward must be a boolean');
        }
        if (options.findNext !== undefined && typeof options.findNext !== 'boolean') {
          throw new TypeError('options.findNext must be a boolean');
        }
      }
      return ipcRenderer.invoke('browser.findInPage', tabId, query, options);
    },
    onFoundInPage: (listener) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        result: { tabId: string; activeMatchOrdinal: number; matches: number; finalUpdate: boolean },
      ) => listener(result);
      ipcRenderer.on('browser.foundInPage', handler);
      return subscription(() => ipcRenderer.removeListener('browser.foundInPage', handler));
    },
    showPageMenu: (tabId, page, anchor?: { x: number; y: number }) => {
      assertString(tabId, 'tabId');
      if (!page || typeof page !== 'object') throw new TypeError('page must be an object');
      assertString(page.url, 'url');
      if (typeof page.title !== 'string') throw new TypeError('title must be a string');
      if (typeof page.zoomFactor !== 'number' || !Number.isFinite(page.zoomFactor)) {
        throw new TypeError('zoomFactor must be a finite number');
      }
      if (anchor !== undefined) {
        if (typeof anchor !== 'object' || anchor === null) throw new Error('anchor must be an object');
        if (typeof anchor.x !== 'number' || typeof anchor.y !== 'number') throw new Error('anchor.x/y must be numbers');
      }
      return ipcRenderer.invoke('browser.menu.page', tabId, page, anchor);
    },
    setLayout: (layout: DesktopBrowserLayout) => { ipcRenderer.send('browser.layout', layout); },
    onState: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, state: DesktopBrowserState) => listener(state);
      ipcRenderer.on('browser.state', handler);
      return subscription(() => ipcRenderer.removeListener('browser.state', handler));
    },
    onChromeCommand: (listener) => {
      const handler = (
        _event: Electron.IpcRendererEvent,
        payload: { tabId: string; command: 'focusAddress' | 'find' | 'refreshBookmarks' },
      ) => listener(payload);
      ipcRenderer.on('browser.chromeCommand', handler);
      return subscription(() => ipcRenderer.removeListener('browser.chromeCommand', handler));
    },
    listExtensions: (tabId?: string) => {
      if (tabId !== undefined) assertString(tabId, 'tabId');
      return ipcRenderer.invoke('browser.extensions.list', tabId);
    },
    addExtension: () => ipcRenderer.invoke('browser.extensions.add'),
    removeExtension: (extensionPath?: string) => {
      if (extensionPath !== undefined) assertString(extensionPath, 'extensionPath');
      return ipcRenderer.invoke('browser.extensions.remove', extensionPath);
    },
    showExtensionsMenu: (anchor?: { x: number; y: number }) => {
      if (anchor !== undefined) {
        if (typeof anchor !== 'object' || anchor === null) throw new Error('anchor must be an object');
        if (typeof anchor.x !== 'number' || typeof anchor.y !== 'number') throw new Error('anchor.x/y must be numbers');
      }
      return ipcRenderer.invoke('browser.extensions.menu', anchor);
    },
    activateExtension: (tabId, extensionId, anchor?: { x: number; y: number }) => {
      assertString(tabId, 'tabId');
      assertString(extensionId, 'extensionId');
      if (anchor !== undefined) {
        if (typeof anchor !== 'object' || anchor === null) throw new Error('anchor must be an object');
        if (typeof anchor.x !== 'number' || typeof anchor.y !== 'number') throw new Error('anchor.x/y must be numbers');
      }
      return ipcRenderer.invoke('browser.extensions.activate', tabId, extensionId, anchor);
    },
    showExtensionIconMenu: (tabId, extensionId, anchor?: { x: number; y: number }) => {
      assertString(tabId, 'tabId');
      assertString(extensionId, 'extensionId');
      if (anchor !== undefined) {
        if (typeof anchor !== 'object' || anchor === null) throw new Error('anchor must be an object');
        if (typeof anchor.x !== 'number' || typeof anchor.y !== 'number') throw new Error('anchor.x/y must be numbers');
      }
      return ipcRenderer.invoke('browser.extensions.iconMenu', tabId, extensionId, anchor);
    },
    suggestHistory: (query?: string) => {
      if (query !== undefined && typeof query !== 'string') throw new TypeError('query must be a string');
      return ipcRenderer.invoke('browser.history.suggest', query ?? '');
    },
    showOmniboxSuggestions: (request) => {
      assertString(request.tabId, 'tabId');
      if (!request.rect || typeof request.rect !== 'object') throw new TypeError('rect required');
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        if (typeof request.rect[key] !== 'number') throw new TypeError(`rect.${key} must be a number`);
      }
      if (!Array.isArray(request.items)) throw new TypeError('items must be an array');
      if (typeof request.selectedIndex !== 'number') throw new TypeError('selectedIndex must be a number');
      ipcRenderer.send('browser.omnibox.show', request);
    },
    hideOmniboxSuggestions: () => {
      ipcRenderer.send('browser.omnibox.hide');
    },
    onOmniboxPicked: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: { tabId: string; url: string }) => listener(payload);
      ipcRenderer.on('browser.omnibox.picked', handler);
      return subscription(() => ipcRenderer.removeListener('browser.omnibox.picked', handler));
    },
    refreshLocalHistory: () => ipcRenderer.invoke('browser.history.refreshLocal'),
    listBookmarks: () => ipcRenderer.invoke('browser.bookmarks.list'),
    setBookmarksBarVisibility: (visibility) => {
      if (visibility !== 'always' && visibility !== 'never' && visibility !== 'new-tab') {
        throw new TypeError('visibility must be always, never, or new-tab');
      }
      return ipcRenderer.invoke('browser.bookmarks.setBarVisibility', visibility);
    },
    bookmarkAllTabs: () => ipcRenderer.invoke('browser.bookmarks.bookmarkAllTabs'),
    isBookmarked: (url: string) => {
      assertString(url, 'url');
      return ipcRenderer.invoke('browser.bookmarks.isBookmarked', url);
    },
    toggleBookmark: (url: string, title?: string) => {
      assertString(url, 'url');
      if (title !== undefined && typeof title !== 'string') throw new TypeError('title must be a string');
      return ipcRenderer.invoke('browser.bookmarks.toggle', url, title ?? '');
    },
    updateBookmark: (oldUrl: string, next: { url: string; title: string }) => {
      assertString(oldUrl, 'oldUrl');
      assertString(next.url, 'url');
      if (typeof next.title !== 'string') throw new TypeError('title must be a string');
      return ipcRenderer.invoke('browser.bookmarks.update', oldUrl, next);
    },
    removeBookmark: (url: string) => {
      assertString(url, 'url');
      return ipcRenderer.invoke('browser.bookmarks.remove', url);
    },
    renameBookmarkFolder: (folderId: string, title: string) => {
      assertString(folderId, 'folderId');
      if (typeof title !== 'string') throw new TypeError('title must be a string');
      return ipcRenderer.invoke('browser.bookmarks.renameFolder', folderId, title);
    },
    removeBookmarkFolder: (folderId: string) => {
      assertString(folderId, 'folderId');
      return ipcRenderer.invoke('browser.bookmarks.removeFolder', folderId);
    },
    refreshLocalBookmarks: () => ipcRenderer.invoke('browser.bookmarks.refreshLocal'),
    importLocalBookmarks: () => ipcRenderer.invoke('browser.bookmarks.importLocal'),
    showBookmarkFolderMenu: (tabId, children, anchor?: { x: number; y: number }) => {
      assertString(tabId, 'tabId');
      if (!Array.isArray(children)) throw new TypeError('children must be an array');
      if (anchor !== undefined) {
        if (typeof anchor !== 'object' || anchor === null) throw new Error('anchor must be an object');
        if (typeof anchor.x !== 'number' || typeof anchor.y !== 'number') throw new Error('anchor.x/y must be numbers');
      }
      return ipcRenderer.invoke('browser.bookmarks.folderMenu', tabId, children, anchor);
    },
    showBookmarkItemMenu: (tabId, item, anchor?: { x: number; y: number }) => {
      assertString(tabId, 'tabId');
      if (!item || typeof item !== 'object') throw new TypeError('item must be an object');
      if (anchor !== undefined) {
        if (typeof anchor !== 'object' || anchor === null) throw new Error('anchor must be an object');
        if (typeof anchor.x !== 'number' || typeof anchor.y !== 'number') throw new Error('anchor.x/y must be numbers');
      }
      return ipcRenderer.invoke('browser.bookmarks.itemMenu', tabId, item, anchor);
    },
  },
  menu: {
    publishState: (state: DesktopMenuState) => ipcRenderer.send('desktop.menuState', state),
    onCommand: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, command: DesktopMenuCommand) => listener(command);
      ipcRenderer.on('desktop.menuCommand', handler);
      return subscription(() => ipcRenderer.removeListener('desktop.menuCommand', handler));
    },
    onRevealInIndexArea: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, relativePath: unknown) => {
        if (typeof relativePath === 'string') listener(relativePath);
      };
      ipcRenderer.on('workspace.revealInIndexArea', handler);
      return subscription(() => ipcRenderer.removeListener('workspace.revealInIndexArea', handler));
    },
  },
  editor: {
    postMessage: (message: EditorToHostMessage) => ipcRenderer.send('editor.message', message),
    subscribe: (listener: (message: HostToEditorMessage) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, message: HostToEditorMessage) => listener(message);
      ipcRenderer.on('editor.message', handler);
      return subscription(() => ipcRenderer.removeListener('editor.message', handler));
    },
  },
  terminal: {
    open: (options?: DesktopTerminalOpenRequest) =>
      ipcRenderer.invoke('terminal.open', options ?? {}) as Promise<OperationResult<DesktopTerminalSession>>,
    write: (sessionId: string, data: string) => {
      assertString(sessionId, 'sessionId');
      if (typeof data !== 'string') throw new TypeError('data must be a string');
      ipcRenderer.send('terminal.write', { sessionId, data });
    },
    resize: (sessionId: string, cols: number, rows: number) => {
      assertString(sessionId, 'sessionId');
      if (!Number.isInteger(cols) || cols < 1 || !Number.isInteger(rows) || rows < 1) return;
      ipcRenderer.send('terminal.resize', { sessionId, cols, rows });
    },
    pause: (sessionId: string) => {
      assertString(sessionId, 'sessionId');
      ipcRenderer.send('terminal.pause', { sessionId });
    },
    resume: (sessionId: string) => {
      assertString(sessionId, 'sessionId');
      ipcRenderer.send('terminal.resume', { sessionId });
    },
    close: (sessionId: string) => {
      assertString(sessionId, 'sessionId');
      return ipcRenderer.invoke('terminal.close', sessionId) as Promise<OperationResult<boolean>>;
    },
    openExternal: (cwd?: string) =>
      ipcRenderer.invoke('terminal.openExternal', cwd) as Promise<OperationResult<boolean>>,
    onData: (listener: (event: DesktopTerminalDataEvent) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: DesktopTerminalDataEvent) => listener(payload);
      ipcRenderer.on('terminal.data', handler);
      return subscription(() => ipcRenderer.removeListener('terminal.data', handler));
    },
    onExit: (listener: (event: DesktopTerminalExitEvent) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, payload: DesktopTerminalExitEvent) => listener(payload);
      ipcRenderer.on('terminal.exit', handler);
      return subscription(() => ipcRenderer.removeListener('terminal.exit', handler));
    },
  },
};

contextBridge.exposeInMainWorld('easyViewDesktop', api);
