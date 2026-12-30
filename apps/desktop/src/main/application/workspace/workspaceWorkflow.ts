import { copyFilesToSystemClipboard, createFolderZip, extractArchive, migrateRenamedHistory } from '@easyview/node-runtime';
import { DESKTOP_TAB_CLOSE_SHORTCUT } from '../../../contracts';
import { captureDesktopHistoryPath, desktopHistory } from '../document/desktopHistory';
import { extractableArchiveSuffix, isMarkdownFilePath, WORKSPACE_CREATABLE_FILE_TYPES, type WorkspaceCreatableFileTypeId } from '@easyview/contracts';
import { Menu, clipboard, dialog, screen, shell } from 'electron';
import { once } from 'node:events';
import { promises as fs, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isLocalHtmlPath } from '../browser/browserPolicy';
import { getBrowserWebContents, openBrowserTab, retargetBrowserFile } from '../browser/browserWorkflow';
import { normalizeWorkspaceRelativePath } from '@easyview/node-runtime';
import type { OperationResult } from '@easyview/contracts';
import type {
  DesktopTab,
  DesktopTabContextCommand,
  DesktopTabMoveTarget,
  DesktopTabSnapshot,
  DesktopWorkspaceState,
  WorkspaceContextCommand,
  WorkspaceDeleteRequest,
  WorkspaceEntry,
  WorkspaceImportExternalRequest,
  WorkspacePasteRequest,
  WorkspaceRenameRequest,
} from '../../../contracts';
import { desktopWorkspaceErrorMessage } from './DesktopWorkspaceCore';
import { openWithSystemApplicationPicker } from './openWithSystemApplicationPicker';
import { WorkspaceWatcher } from './WorkspaceWatcher';
import { recentFolderStore } from './recentFolders';
import { explorerExpansionStore } from './explorerExpansion';
import { tWorkspace } from './workspace.i18n';
import { pruneNestedWorkspaceRelativePaths, resolveWorkspaceDeleteRelativePaths } from './workspaceDeletePaths';
export { pruneNestedWorkspaceRelativePaths, resolveWorkspaceDeleteRelativePaths } from './workspaceDeletePaths';
import { resolvePreviewRoute } from '../../../contracts';
import {
  documentSessions,
  failure,
  filePathKey,
  isMarkdownPath,
  getMainWindow,
  getWorkspaceFileClipboard,
  getWorkspaceWatcher,
  hostHooks,
  getWindowContext,
  notifyActiveDocument,
  previewFailure,
  previewSessions,
  rendererWindow,
  sendToWindow,
  setWorkspaceFileClipboard,
  setWorkspaceState,
  getWorkspaceState,
  showMessageBoxFor,
  success,
  syncTabState,
  tabRegistry,
  tabSnapshot,
  workspaceCore,
  workspaceRoot,
  setClosing,
  setWorkspaceWatcher,
  runInWindowContext,
  windowSessions,
} from '../host/desktopRuntime';
import {
  closeAllTabResources,
  closeGroupTabs,
  closeOtherTabs,
  closeTab,
  closeTabIds,
  confirmCloseAll,
  forceDetachTab,
  loadEditorTab,
  openWorkspaceEntryTab,
  refreshVisibleGitChanges,
  registerPreviewTab,
  releasePreviewTabs,
  reloadOpenDocumentsInCurrentWindow,
  resolveWorkspaceFilePath,
  stopWatcher,
  watchDocumentSession,
} from '../document/documentWorkflow';
import type { DesktopWindowContext } from '../host/windowContext';

type TabNewWindowSeed =
  | { kind: 'editor'; filePath: string; content: string; rawContent: string; dirty: boolean; pinned?: boolean }
  | { kind: 'preview'; relativePath: string; pinned?: boolean }
  | { kind: 'browser'; url: string; relativePath?: string; pinned?: boolean };

function captureTabNewWindowSeed(tab: DesktopTab): TabNewWindowSeed | null {
  if (tab.kind === 'editor') {
    const session = documentSessions.get(tab.id);
    if (!session) return null;
    return {
      kind: 'editor',
      filePath: tab.filePath,
      content: session.content,
      rawContent: session.rawContent,
      dirty: session.dirty,
      pinned: tab.pinned,
    };
  }
  if (tab.kind === 'preview') {
    return { kind: 'preview', relativePath: tab.relativePath, pinned: tab.pinned };
  }
  if (tab.kind === 'browser') {
    // Prefer the live guest URL — registry can still say about:blank while the page has navigated.
    const contents = getBrowserWebContents(tab.id);
    const live = contents && !contents.isDestroyed() ? contents.getURL() : '';
    const url = live && live !== 'about:blank' ? live : tab.url;
    return { kind: 'browser', url, relativePath: tab.relativePath, pinned: tab.pinned };
  }
  return null;
}

async function openSeededTabInCurrentWindow(seed: TabNewWindowSeed): Promise<OperationResult<DesktopTabSnapshot>> {
  if (seed.kind === 'editor') {
    const opened = await loadEditorTab(seed.filePath);
    if (!opened.ok) return opened;
    const tab = tabRegistry.active();
    if (tab?.kind !== 'editor') return failure('UNKNOWN', tWorkspace('tabs.moveToNewWindowFailed'));
    if (seed.pinned) tabRegistry.setPinned(tab.id, true);
    if (seed.dirty) {
      const session = documentSessions.get(tab.id);
      if (session) {
        session.rawContent = seed.rawContent;
        session.content = seed.content;
        session.sync.applySnapshot(session.content, session.sync.snapshot.revision + 1);
        session.dirty = session.content !== session.diskContent;
        tabRegistry.setEditorDirty(tab.id, session.dirty);
        notifyActiveDocument('initial');
      }
    }
    syncTabState();
    return success(tabSnapshot());
  }
  if (seed.kind === 'preview') {
    const snapshot = await registerPreviewTab(seed.relativePath);
    if (seed.pinned) {
      const tab = tabRegistry.active();
      if (tab?.kind === 'preview') tabRegistry.setPinned(tab.id, true);
      syncTabState();
    }
    return success(snapshot);
  }
  const opened = await openBrowserTab({
    url: seed.url,
    relativePath: seed.relativePath,
  });
  if (!opened.ok) return opened;
  if (seed.pinned) {
    const tab = tabRegistry.active();
    if (tab?.kind === 'browser') tabRegistry.setPinned(tab.id, true);
    syncTabState();
  }
  return opened;
}

async function bindWorkspaceRootForEditorOnlyWindow(rootPath: string): Promise<OperationResult<DesktopWorkspaceState>> {
  try {
    const bound = await workspaceCore.bindRoot(rootPath);
    const next = setWorkspaceState({
      rootPath: bound,
      openTabs: [],
      activeTabId: null,
      explorerIconDirectory: '',
      explorerFocusedDirectory: '',
      explorerVisible: false,
      outlineVisible: false,
      aiChatVisible: false,
      versionGuardVisible: false,
      editorOnly: true,
      expandedRelativePaths: [],
    });
    getWindowContext().editorOnly = true;
    startWorkspaceWatcher(bound);
    syncTabState();
    sendToWindow('workspace.rootChanged', next);
    return success(next);
  } catch (error) {
    return failure('INVALID_ARGUMENT', desktopWorkspaceErrorMessage(error));
  }
}

function publishEditorOnlyChrome(): DesktopWorkspaceState {
  const context = getWindowContext();
  context.editorOnly = true;
  const next = setWorkspaceState({
    explorerVisible: false,
    outlineVisible: false,
    aiChatVisible: false,
    versionGuardVisible: false,
    editorOnly: true,
  });
  sendToWindow('workspace.rootChanged', next);
  return next;
}

function clearEditorOnlyChrome(): void {
  const context = getWindowContext();
  if (!context.editorOnly && !getWorkspaceState().editorOnly) return;
  context.editorOnly = false;
  const next = setWorkspaceState({ editorOnly: false });
  sendToWindow('workspace.rootChanged', next);
}

/** Close a tear-off window once its last tab has been moved elsewhere. */
function maybeCloseEmptyEditorOnlyWindow(): void {
  const context = getWindowContext();
  if (!context.editorOnly) return;
  const hasTabs = tabSnapshot().groups.some((group) => group.tabs.length > 0);
  if (hasTabs) return;
  const window = context.window;
  if (!window || window.isDestroyed()) return;
  setClosing(true);
  window.close();
}

async function openSeedInWindowContext(
  context: DesktopWindowContext,
  seed: TabNewWindowSeed,
  rootPath: string | null,
  editorOnly: boolean,
): Promise<OperationResult<DesktopTabSnapshot>> {
  return runInWindowContext(context, async () => {
    if (editorOnly) {
      if (rootPath) {
        const bound = await bindWorkspaceRootForEditorOnlyWindow(rootPath);
        if (!bound.ok) return bound;
      } else {
        publishEditorOnlyChrome();
      }
    } else if (rootPath && workspaceRoot() !== rootPath) {
      const folder = await openWorkspaceFolder(rootPath);
      if (!folder.ok) return folder;
    } else {
      clearEditorOnlyChrome();
    }
    return openSeededTabInCurrentWindow(seed);
  });
}

/**
 * VS Code Move / Copy into New Window, and drag tear-off / merge-back:
 * - Drag drop over another EasyView window → move/copy the tab into that window.
 * - Drag drop back on the source window → cancel (no-op).
 * - Drag drop on the desktop / menu command → open an editor-only auxiliary window.
 */
export async function moveOrCopyTabToNewWindow(
  tabId: string,
  mode: 'move' | 'copy',
  options?: { allowMerge?: boolean },
): Promise<OperationResult<DesktopTabSnapshot>> {
  const allowMerge = options?.allowMerge !== false;
  const sourceContext = getWindowContext();
  const tab = tabRegistry.get(tabId);
  if (!tab) return failure('NOT_FOUND', tWorkspace('tabs.notFound'));
  if (tab.kind === 'history') return failure('INVALID_ARGUMENT', tWorkspace('tabs.historyNewWindowUnsupported'));

  if (mode === 'move' && tab.kind === 'preview' && tab.dirty) {
    if (!(await releasePreviewTabs([tabId]))) {
      return failure('CANCELLED', tWorkspace('tabs.closeCancelled'));
    }
  }

  const seed = captureTabNewWindowSeed(tab);
  if (!seed) return failure('NOT_FOUND', tWorkspace('tabs.moveToNewWindowFailed'));
  const rootPath = workspaceRoot();
  const sourceWindow = sourceContext.window ?? null;

  const { createNewWindow, findBrowserWindowAtScreenPoint } = await import('../window/windowService');
  const { windowBoundsContainPoint } = await import('../window/windowHitTest');
  if (allowMerge) {
    const point = screen.getCursorScreenPoint();
    const dropWindow = findBrowserWindowAtScreenPoint(point, sourceWindow);
    if (dropWindow) {
      const destination = windowSessions.fromWebContents(dropWindow.webContents);
      if (!destination) return failure('UNKNOWN', tWorkspace('tabs.moveToNewWindowFailed'));
      const opened = await openSeedInWindowContext(
        destination.context,
        seed,
        rootPath,
        destination.context.editorOnly,
      );
      if (!opened.ok) return opened;
      if (mode === 'move') {
        await runInWindowContext(sourceContext, async () => {
          await forceDetachTab(tabId);
          maybeCloseEmptyEditorOnlyWindow();
        });
      }
      if (!dropWindow.isDestroyed()) {
        dropWindow.show();
        dropWindow.focus();
      }
      return runInWindowContext(sourceContext, () => success(tabSnapshot()));
    }
    // Released back over the source window without a drop target → cancel tear-off.
    if (sourceWindow && !sourceWindow.isDestroyed() && windowBoundsContainPoint(sourceWindow.getBounds(), point)) {
      return success(tabSnapshot());
    }
  }

  // Fresh window id (no workspaceRoot) so two windows of the same folder do not share state files.
  const window = await createNewWindow({ editorOnly: true });
  const destination = windowSessions.fromWebContents(window.webContents);
  if (!destination) return failure('UNKNOWN', tWorkspace('tabs.moveToNewWindowFailed'));
  if (window.webContents.isLoading()) await once(window.webContents, 'did-finish-load');
  // Wait until createWindow's ready-to-show has finished so our placement is not overwritten.
  await new Promise<void>((resolve) => {
    if (window.isDestroyed() || window.isVisible()) {
      resolve();
      return;
    }
    const done = (): void => {
      window.removeListener('ready-to-show', done);
      window.removeListener('show', done);
      resolve();
    };
    window.once('ready-to-show', done);
    window.once('show', done);
    queueMicrotask(() => { if (window.isDestroyed() || window.isVisible()) done(); });
  });

  if (!window.isDestroyed()) {
    const { hideTabTearOffPreview } = await import('../window/tabTearOffPreview');
    hideTabTearOffPreview();
    const bounds = sourceWindow && !sourceWindow.isDestroyed()
      ? sourceWindow.getBounds()
      : { width: 1200, height: 800 };
    const width = Math.max(720, Math.round(bounds.width * 0.72));
    const height = Math.max(520, Math.round(bounds.height * 0.78));
    // Drop where the cursor stayed (VS Code): clamp into the nearest display work area.
    const point = screen.getCursorScreenPoint();
    const { workArea } = screen.getDisplayNearestPoint(point);
    const x = Math.min(
      Math.max(point.x - 48, workArea.x),
      workArea.x + Math.max(0, workArea.width - width),
    );
    const y = Math.min(
      Math.max(point.y - 24, workArea.y),
      workArea.y + Math.max(0, workArea.height - height),
    );
    const { clampWindowBoundsToDisplays, persistWindowBoundsForContext } = await import('../window/windowService');
    const placed = clampWindowBoundsToDisplays({ x, y, width, height });
    window.setBounds({
      x: placed.x ?? x,
      y: placed.y ?? y,
      width: placed.width,
      height: placed.height,
    });
    persistWindowBoundsForContext(destination.context, window);
    void destination.context.appStateStore?.flush().catch(() => { /* best-effort */ });
  }

  const opened = await openSeedInWindowContext(destination.context, seed, rootPath, true);
  if (!opened.ok) {
    if (!window.isDestroyed()) window.close();
    return opened;
  }

  if (mode === 'move') {
    await runInWindowContext(sourceContext, async () => {
      await forceDetachTab(tabId);
      maybeCloseEmptyEditorOnlyWindow();
    });
  }

  if (!window.isDestroyed()) {
    window.show();
    window.focus();
  }
  return runInWindowContext(sourceContext, () => success(tabSnapshot()));
}

export function stopWorkspaceWatcher(): void {
  getWorkspaceWatcher()?.stop();
  setWorkspaceWatcher(undefined);
}

export function startWorkspaceWatcher(rootPath: string): void {
  stopWorkspaceWatcher();
  const context = getWindowContext();
  const watcher = new WorkspaceWatcher(rootPath, {
    onChange(relativePaths) {
      runInWindowContext(context, () => {
        const affected = workspaceCore.invalidateFromWatcher(relativePaths);
        sendToWindow('workspace.changed', affected);
        void previewSessions.staleRelativePaths(relativePaths).then((stale) => {
          if (stale.length) runInWindowContext(context, () => sendToWindow('preview.fileChanged', stale));
        }).catch((error) => console.warn('[Preview]', error));
        // `.git` metadata changes (index, HEAD, refs) alter Git status without touching the document.
        if (relativePaths === null || relativePaths.some((relativePath) => /(^|[\\/])\.git([\\/]|$)/.test(relativePath))) {
          refreshVisibleGitChanges();
        }
        const markdownPaths = relativePaths === null
          ? undefined
          : relativePaths.filter((relativePath) => isMarkdownFilePath(relativePath)).map((relativePath) => path.join(rootPath, relativePath));
        if (markdownPaths === undefined || markdownPaths.length > 0) {
          reloadOpenDocumentsInCurrentWindow({ filePaths: markdownPaths });
        }
        for (const relativePath of relativePaths ?? []) if (isMarkdownFilePath(relativePath)) void captureDesktopHistoryPath(path.join(rootPath, relativePath)).catch((error) => { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[Timeline]', error); });
      });
    },
  });
  setWorkspaceWatcher(watcher);
  try {
    watcher.start();
  } catch (error) {
    console.warn('[EasyView_Md] Workspace watcher unavailable:', error);
    stopWorkspaceWatcher();
  }
}

export async function openWorkspaceFolder(folderPath?: string): Promise<OperationResult<DesktopWorkspaceState | null>> {
  let requestedPath = folderPath;
  if (!requestedPath) {
    const selected = await dialog.showOpenDialog(getMainWindow()!, {
      properties: ['openDirectory'],
      title: tWorkspace('open.title'),
    });
    if (selected.canceled || !selected.filePaths[0]) return success(null);
    requestedPath = selected.filePaths[0];
  }
  let candidateRoot: string;
  try {
    candidateRoot = await fs.realpath(requestedPath);
    const candidateStat = await fs.stat(candidateRoot);
    if (!candidateStat.isDirectory()) return failure('INVALID_ARGUMENT', tWorkspace('open.notDirectory'));
  } catch (error) {
    if (folderPath && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      await recentFolderStore().forget(folderPath);
      hostHooks.createMenu();
      return failure('NOT_FOUND', tWorkspace('open.folderMissing', { folderPath }));
    }
    return failure('INVALID_ARGUMENT', desktopWorkspaceErrorMessage(error));
  }
  try {
    if (workspaceRoot() !== candidateRoot) {
      if (!(await confirmCloseAll())) return success(null);
      await closeAllTabResources();
      setWorkspaceFileClipboard(null);
    }
    const rootPath = await workspaceCore.bindRoot(candidateRoot);
    // Opening a folder always promotes an auxiliary tear-off into a full workbench window.
    getWindowContext().editorOnly = false;
    const next = setWorkspaceState({
      rootPath, openTabs: [], activeTabId: null, explorerIconDirectory: '', explorerFocusedDirectory: '', explorerVisible: true,
      editorOnly: false,
      expandedRelativePaths: await explorerExpansionStore().get(rootPath),
    });
    startWorkspaceWatcher(rootPath);
    syncTabState();
    if (folderPath && folderPath !== rootPath) await recentFolderStore().forget(folderPath);
    await recentFolderStore().remember(rootPath);
    hostHooks.createMenu();
    sendToWindow('workspace.rootChanged', next);
    return success(next);
  } catch (error) {
    return failure('INVALID_ARGUMENT', desktopWorkspaceErrorMessage(error));
  }
}

export function workspaceEntryAbsolutePath(relativePath: string): string {
  return workspaceCore.resolveAbsolutePath(relativePath);
}

/** Extracts into a sibling folder and refreshes the explorer when it lands in the workspace; resolves to that folder's path. */
export async function extractArchiveFile(archivePath: string): Promise<string> {
  const target = await extractArchive(archivePath);
  notifyWorkspacePathChanged(target);
  return target;
}

/** Zips a folder into a sibling archive and refreshes the explorer; resolves to that zip's path. */
export async function createFolderZipArchive(folderPath: string): Promise<string> {
  const target = await createFolderZip(folderPath);
  notifyWorkspacePathChanged(target);
  return target;
}

function notifyWorkspacePathChanged(absolutePath: string): void {
  const rootPath = workspaceRoot();
  const relative = rootPath ? path.relative(rootPath, absolutePath) : '';
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    sendToWindow('workspace.changed', workspaceCore.invalidateFromWatcher([relative.split(path.sep).join('/')]));
  }
}

export async function openWorkspacePreview(relativePath: string): Promise<OperationResult<DesktopTabSnapshot>> {
  try {
    const filePath = await resolveWorkspaceFilePath(relativePath);
    const stat = await fs.lstat(filePath);
    if (!stat.isFile() && !stat.isSymbolicLink()) return failure('INVALID_ARGUMENT', tWorkspace('preview.filesOnly'));
    if (isLocalHtmlPath(filePath)) return openBrowserTab({ url: pathToFileURL(filePath).href, relativePath });
    const snapshot = await registerPreviewTab(relativePath);
    return success(snapshot);
  } catch (error) {
    return previewFailure(error);
  }
}

export function tabResourcePaths(tab: DesktopTab): { absolutePath: string; relativePath: string } | null {
  if (tab.kind === 'editor') {
    const rootPath = workspaceRoot();
    const relativePath = rootPath ? path.relative(rootPath, tab.filePath).split(path.sep).join('/') : tab.fileName;
    return { absolutePath: tab.filePath, relativePath };
  }
  if (tab.kind === 'browser') {
    if (tab.relativePath && workspaceRoot()) {
      try {
        const paths = workspaceCore.resourcePaths(tab.relativePath);
        return { absolutePath: paths.absolutePath, relativePath: paths.relativePath };
      } catch { /* fall through to the address */ }
    }
    return { absolutePath: tab.url, relativePath: tab.relativePath ?? tab.url };
  }
  if (!workspaceRoot()) return null;
  const paths = workspaceCore.resourcePaths(tab.relativePath);
  return { absolutePath: paths.absolutePath, relativePath: paths.relativePath };
}

export async function executeTabContextCommand(tabId: string, command: DesktopTabContextCommand): Promise<OperationResult<DesktopTabSnapshot>> {
  const tab = tabRegistry.get(tabId);
  if (!tab) return failure('NOT_FOUND', tWorkspace('tabs.notFound'));
  if (command === 'close') {
    const result = await closeTab(tabId);
    return result.ok && result.value ? success(result.value) : result.ok ? failure('CANCELLED', tWorkspace('tabs.closeCancelled')) : result;
  }
  if (command === 'closeOthers') return closeOtherTabs(tabId);
  if (command === 'closeAll') return closeGroupTabs(tabId);
  if (command === 'pin' || command === 'unpin') {
    if (!tabRegistry.setPinned(tabId, command === 'pin')) return failure('INVALID_ARGUMENT', tWorkspace('tabs.notPinnable'));
    syncTabState();
    return success(tabSnapshot());
  }
  if (command === 'copyPath' || command === 'copyRelativePath') {
    const paths = tabResourcePaths(tab);
    if (!paths) return failure('INVALID_ARGUMENT', tWorkspace('tabs.noCopyablePath'));
    clipboard.writeText(command === 'copyPath' ? paths.absolutePath : paths.relativePath);
    return success(tabSnapshot());
  }
  if (command === 'revealInIndexArea') {
    const paths = tabResourcePaths(tab);
    const rootPath = workspaceRoot();
    if (!paths || !rootPath || paths.relativePath.startsWith('..') || path.isAbsolute(paths.relativePath)) {
      return failure('NOT_FOUND', tWorkspace('tabs.notInIndexArea'));
    }
    sendToWindow('workspace.revealInIndexArea', paths.relativePath);
    return success(tabSnapshot());
  }
  if (command === 'splitUp' || command === 'splitDown' || command === 'splitLeft' || command === 'splitRight') {
    const direction = command === 'splitUp' ? 'up' : command === 'splitDown' ? 'down' : command === 'splitLeft' ? 'left' : 'right';
    const group = tabRegistry.split(tabId, direction);
    if (!group) return failure('NOT_FOUND', tWorkspace('tabs.splitFailed'));
    const created = group.tabs[0];
    if (created?.kind === 'editor') {
      const source = documentSessions.get(tabId);
      if (source) documentSessions.alias(created.id, source.tabId);
    }
    syncTabState();
    if (created?.kind === 'editor') notifyActiveDocument('initial');
    return success(tabSnapshot());
  }
  if (command === 'moveNewWindow') return moveOrCopyTabToNewWindow(tabId, 'move', { allowMerge: false });
  if (command === 'copyNewWindow') return moveOrCopyTabToNewWindow(tabId, 'copy', { allowMerge: false });
  return failure('INVALID_ARGUMENT', tWorkspace('tabs.notFound'));
}

/** VS Code drag-move: relocate a tab into another group, a new split, or a new window. */
export async function moveTab(tabId: string, target: DesktopTabMoveTarget): Promise<OperationResult<DesktopTabSnapshot>> {
  if (!tabRegistry.get(tabId)) return failure('NOT_FOUND', tWorkspace('tabs.moveFailed'));
  if (target.kind === 'newWindow') return moveOrCopyTabToNewWindow(tabId, 'move', { allowMerge: true });
  if (!tabSnapshot().splitRenderingAvailable) return failure('INVALID_ARGUMENT', tWorkspace('tabs.splitFailed'));

  if (target.kind === 'group') {
    if (!tabRegistry.moveToGroup(tabId, target.groupId, target.beforeTabId, target.pinned)) {
      return failure('NOT_FOUND', tWorkspace('tabs.moveFailed'));
    }
  } else if (!tabRegistry.moveSplit(tabId, target.direction, target.anchorGroupId)) {
    return failure('NOT_FOUND', tWorkspace('tabs.moveFailed'));
  }

  syncTabState();
  const active = tabRegistry.active();
  if (active?.kind === 'editor') notifyActiveDocument('initial');
  return success(tabSnapshot());
}

export async function renameWorkspaceEntry(request: WorkspaceRenameRequest): Promise<OperationResult<WorkspaceEntry>> {
  const rootPath = workspaceRoot();
  if (!rootPath) return failure('INVALID_ARGUMENT', tWorkspace('notOpen'));
  try {
    const oldPaths = workspaceCore.resourcePaths(request.relativePath);
    const nextRelativePath = path.posix.join(workspaceCore.parentRelativePath(request.relativePath), request.newName);
    const nextPaths = workspaceCore.resourcePaths(nextRelativePath);
    const affected = documentSessions.findWithinPath(oldPaths.absolutePath);
    const entry = await documentSessions.renamePath(oldPaths.absolutePath, nextPaths.absolutePath, () => workspaceCore.rename(request));
    for (const session of affected) {
      await stopWatcher(session);
      tabRegistry.renameEditor(session.tabId, session.filePath!, session.fileName);
      void watchDocumentSession(session);
    }
    tabRegistry.renamePreview(request.relativePath, entry.relativePath, entry.name);
    retargetBrowserFile(request.relativePath, entry.relativePath, entry.name, nextPaths.absolutePath);
    syncTabState();
    if (tabRegistry.active()?.kind === 'editor') notifyActiveDocument('reload');
    sendToWindow('workspace.changed', [workspaceCore.parentRelativePath(request.relativePath), workspaceCore.parentRelativePath(entry.relativePath)]);
    await migrateRenamedHistory((await desktopHistory()).local, oldPaths.absolutePath, nextPaths.absolutePath);
    return success(entry);
  } catch (error) {
    return failure('INVALID_ARGUMENT', desktopWorkspaceErrorMessage(error));
  }
}

export async function deleteWorkspaceEntry(request: WorkspaceDeleteRequest, owner = getMainWindow() ?? null): Promise<OperationResult<boolean>> {
  return deleteWorkspaceEntries(resolveWorkspaceDeleteRelativePaths(request), owner, { confirm: request.confirm !== false });
}

export async function deleteWorkspaceEntries(
  relativePaths: readonly string[],
  owner = getMainWindow() ?? null,
  options: { confirm?: boolean } = {},
): Promise<OperationResult<boolean>> {
  const rootPath = workspaceRoot();
  if (!rootPath) return failure('INVALID_ARGUMENT', tWorkspace('notOpen'));
  const targets = pruneNestedWorkspaceRelativePaths(relativePaths);
  if (targets.length === 0) return failure('INVALID_ARGUMENT', tWorkspace('notOpen'));
  const confirm = options.confirm !== false;
  try {
    const resolved = await Promise.all(targets.map(async (relativePath) => {
      const paths = workspaceCore.resourcePaths(relativePath);
      const stat = await fs.lstat(paths.absolutePath);
      return { relativePath, paths, isDirectory: stat.isDirectory() };
    }));
    if (confirm) {
      const confirmation = await showMessageBoxFor(owner, {
        type: 'warning',
        buttons: [tWorkspace('delete.moveToTrash'), tWorkspace('delete.cancel')],
        defaultId: 0,
        cancelId: 1,
        message: resolved.length === 1
          ? tWorkspace('delete.message', { name: path.basename(resolved[0].paths.absolutePath) })
          : tWorkspace('delete.messageMany', { count: resolved.length }),
        detail: resolved.length === 1 ? tWorkspace('delete.detail') : tWorkspace('delete.detailMany'),
      });
      if (confirmation.response !== 0) return failure('CANCELLED', tWorkspace('delete.cancelled'));
    }

    const affectedTabs = tabSnapshot().groups.flatMap((group) => group.tabs).filter((tab) => {
      return resolved.some(({ relativePath, paths, isDirectory }) => {
        if (tab.kind === 'editor') {
          const key = filePathKey(tab.filePath);
          const targetKey = filePathKey(paths.absolutePath);
          return key === targetKey || (isDirectory && key.startsWith(`${targetKey}${path.sep}`));
        }
        const relative = tab.relativePath;
        if (!relative) return false;
        const normalized = relative.replace(/\\/g, '/');
        return normalized === relativePath || (isDirectory && normalized.startsWith(`${relativePath}/`));
      });
    });
    if (!(await closeTabIds([...new Set(affectedTabs.map((tab) => tab.id))]))) {
      return failure('CANCELLED', tWorkspace('delete.cancelled'));
    }
    for (const { relativePath } of resolved) {
      await workspaceCore.delete({ relativePath, options: { useTrash: true, recursive: true } });
    }
    sendToWindow('workspace.changed', [...new Set(resolved.map(({ relativePath }) => workspaceCore.parentRelativePath(relativePath)))]);
    return success(true);
  } catch (error) {
    return failure('UNKNOWN', desktopWorkspaceErrorMessage(error));
  }
}

export function copyWorkspaceEntryToClipboard(relativePaths: readonly string[]): OperationResult<boolean> {
  const rootPath = workspaceRoot();
  if (!rootPath) return failure('INVALID_ARGUMENT', tWorkspace('notOpen'));
  try {
    const paths = relativePaths.map((relativePath) => workspaceCore.resourcePaths(relativePath));
    setWorkspaceFileClipboard({ relativePaths: paths.map((entry) => entry.relativePath) });
    clipboard.writeText(paths.map((entry) => entry.absolutePath).join('\n'));
    return success(true);
  } catch (error) {
    return failure('INVALID_ARGUMENT', desktopWorkspaceErrorMessage(error));
  }
}

async function resolvePasteTargetDirectory(targetRelativePath: string): Promise<string> {
  const rootPath = workspaceRoot();
  if (!rootPath) throw new Error(tWorkspace('notOpen'));
  const paths = workspaceCore.resourcePaths(targetRelativePath);
  const stat = await fs.lstat(paths.absolutePath);
  if (stat.isDirectory() && !stat.isSymbolicLink()) return paths.relativePath;
  return workspaceCore.parentRelativePath(paths.relativePath);
}

export async function importExternalWorkspaceEntries(
  request: WorkspaceImportExternalRequest,
  owner = getMainWindow() ?? null,
): Promise<OperationResult<WorkspaceEntry>> {
  const rootPath = workspaceRoot();
  if (!rootPath) return failure('INVALID_ARGUMENT', tWorkspace('notOpen'));
  const sourcePaths = [
    ...(Array.isArray(request.sourcePaths) ? request.sourcePaths : []),
    ...urisToFilePaths(request.sourceUris),
  ].filter((value) => typeof value === 'string' && value.trim().length > 0);
  const items = Array.isArray(request.items) ? request.items : [];
  if (sourcePaths.length === 0 && items.length === 0) return failure('INVALID_ARGUMENT', tWorkspace('import.nothingToImport'));
  try {
    const targetParentRelativePath = normalizeWorkspaceRelativePath(request.targetParentRelativePath ?? '');
    let last: WorkspaceEntry | undefined;
    if (sourcePaths.length > 0) {
      for (const sourcePath of sourcePaths) {
        last = await workspaceCore.importExternal(sourcePath, targetParentRelativePath);
      }
    } else {
      last = await workspaceCore.importExternalItems(
        targetParentRelativePath,
        items.map((item) => ({
          kind: item.kind,
          relativePath: item.relativePath,
          ...(item.dataBase64 ? { data: Buffer.from(item.dataBase64, 'base64') } : {}),
        })),
      );
    }
    if (!last) return failure('INVALID_ARGUMENT', tWorkspace('import.nothingToImport'));
    sendToWindow('workspace.changed', [targetParentRelativePath]);
    return success(last);
  } catch (error) {
    const message = desktopWorkspaceErrorMessage(error);
    void showMessageBoxFor(owner, { type: 'error', message });
    return failure('INVALID_ARGUMENT', message);
  }
}

function urisToFilePaths(uris: unknown): string[] {
  if (!Array.isArray(uris)) return [];
  const paths: string[] = [];
  for (const value of uris) {
    if (typeof value !== 'string' || !value.trim()) continue;
    try {
      paths.push(fileURLToPath(value));
    } catch {
      // Ignore non-file URIs from the renderer drop payload.
    }
  }
  return paths;
}

export async function pasteWorkspaceClipboard(request: WorkspacePasteRequest, owner = getMainWindow() ?? null): Promise<OperationResult<WorkspaceEntry>> {
  const rootPath = workspaceRoot();
  if (!rootPath) return failure('INVALID_ARGUMENT', tWorkspace('notOpen'));
  const clipboardState = getWorkspaceFileClipboard();
  if (!clipboardState) return failure('INVALID_ARGUMENT', tWorkspace('paste.clipboardEmpty'));
  try {
    const targetParentRelativePath = await resolvePasteTargetDirectory(request.targetRelativePath);
    let last: WorkspaceEntry | undefined;
    for (const sourceRelativePath of clipboardState.relativePaths) {
      last = await workspaceCore.copy({ sourceRelativePath, targetParentRelativePath });
    }
    if (!last) return failure('INVALID_ARGUMENT', tWorkspace('paste.clipboardEmpty'));
    sendToWindow('workspace.changed', [targetParentRelativePath]);
    return success(last);
  } catch (error) {
    const message = desktopWorkspaceErrorMessage(error);
    void showMessageBoxFor(owner, { type: 'error', message });
    return failure('INVALID_ARGUMENT', message);
  }
}

function bindMenuToWindowContext(
  items: Electron.MenuItemConstructorOptions[],
  context: ReturnType<typeof getWindowContext>,
): Electron.MenuItemConstructorOptions[] {
  return items.map((item) => ({
    ...item,
    ...(item.click ? { click: (...args: Parameters<NonNullable<typeof item.click>>) => runInWindowContext(context, () => item.click!(...args)) } : {}),
    ...(Array.isArray(item.submenu) ? { submenu: bindMenuToWindowContext(item.submenu, context) } : {}),
  }));
}

/** Native menu clicks arrive outside the IPC call that opened the menu, so they would otherwise act on the active window's workspace. */
function popupContextMenu(items: Electron.MenuItemConstructorOptions[], options: Electron.PopupOptions): void {
  Menu.buildFromTemplate(bindMenuToWindowContext(items, getWindowContext())).popup(options);
}

export function showOpenWithPicker(relativePath: string, owner: Electron.BrowserWindow | null): void {
  const absolutePath = workspaceEntryAbsolutePath(relativePath);
  const fileName = path.basename(absolutePath);
  const markdown = isMarkdownPath(absolutePath);
  const previewRoute = resolvePreviewRoute(fileName);
  const items: Electron.MenuItemConstructorOptions[] = [];

  if (markdown) {
    items.push({
      label: tWorkspace('openWith.editor'),
      click: () => {
        void openWorkspaceEntryTab(relativePath).then((result) => {
          if (!result.ok) void showMessageBoxFor(owner, { type: 'error', message: result.message });
        });
      },
    });
  }
  if (previewRoute || !markdown) {
    items.push({
      label: tWorkspace('openWith.preview'),
      click: () => {
        void openWorkspacePreview(relativePath).then((result) => {
          if (!result.ok) void showMessageBoxFor(owner, { type: 'error', message: result.message });
        });
      },
    });
  }
  items.push({
    label: tWorkspace('openWith.defaultApplication'),
    click: () => {
      void shell.openPath(absolutePath).then((error) => {
        if (error) void showMessageBoxFor(owner, { type: 'error', message: error });
      });
    },
  });
  items.push({ type: 'separator' });
  items.push({
    label: tWorkspace('openWith.chooseApplication'),
    click: () => {
      void openWithSystemApplicationPicker(absolutePath, owner).catch((error) => {
        void showMessageBoxFor(owner, {
          type: 'error',
          message: error instanceof Error ? error.message : tWorkspace('openWith.openFailed'),
        });
      });
    },
  });

  popupContextMenu(items, { window: owner ?? undefined });
}


function createTypeLabel(id: WorkspaceCreatableFileTypeId): string {
  switch (id) {
    case 'markdown': return tWorkspace('create.type.markdown');
    case 'word': return tWorkspace('create.type.word');
    case 'excel': return tWorkspace('create.type.excel');
    case 'text': return tWorkspace('create.type.text');
    case 'excalidraw': return tWorkspace('create.type.excalidraw');
  }
}

/**
 * Opens an inline name input from a native menu. The page must own focus again first, or macOS
 * anchors the IME candidates to the previous caret (e.g. the Word editor's off-screen input).
 */
function beginInlineEdit(sender: Electron.WebContents, ...args: [WorkspaceContextCommand | 'beginCreateFile' | 'beginCreateFolder', string, string?]): void {
  sender.focus();
  sender.send('workspace.contextCommand', ...args);
}

function newFileTypeMenuItems(
  sender: Electron.WebContents,
  parentRelativePath: string,
): Electron.MenuItemConstructorOptions[] {
  return WORKSPACE_CREATABLE_FILE_TYPES.map((type) => ({
    label: createTypeLabel(type.id),
    click: () => beginInlineEdit(sender, 'beginCreateFile', parentRelativePath, type.extension),
  }));
}

/** Toolbar / row "+" — native type picker at screen coordinates. */
export function showNewFileTypeMenu(
  sender: Electron.WebContents,
  parentRelativePath: string,
  x: number,
  y: number,
): void {
  const owner = rendererWindow(sender);
  popupContextMenu(newFileTypeMenuItems(sender, parentRelativePath), {
    window: owner ?? undefined,
    x: Math.round(x),
    y: Math.round(y),
  });
}

export function showWorkspaceContextMenu(
  sender: Electron.WebContents,
  relativePath: string,
  kind: WorkspaceEntry['kind'],
  selectedRelativePaths: readonly string[],
): void {
  const targets = selectedRelativePaths.includes(relativePath) ? [...selectedRelativePaths] : [relativePath];
  const isFile = kind === 'file' || kind === 'symlink';
  const isDirectory = kind === 'directory';
  const isRoot = relativePath === '';
  const canPaste = getWorkspaceFileClipboard() !== null;
  const owner = rendererWindow(sender);
  const run = (command: WorkspaceContextCommand): void => {
    if (command === 'rename') {
      beginInlineEdit(sender, command, relativePath);
      return;
    }
    if (command === 'delete' || command === 'deleteDirect') {
      void deleteWorkspaceEntries(targets, owner, { confirm: command === 'delete' }).then((result) => {
        if (!result.ok && result.code !== 'CANCELLED') void showMessageBoxFor(owner, { type: 'error', message: result.message });
      });
      return;
    }
    if (command === 'customizeIcon') {
      sender.send('workspace.contextCommand', 'customizeIcon', relativePath);
      return;
    }
    if (command === 'addToAiChat') {
      const fileTargets = targets.filter((target) => {
        try {
          return statSync(workspaceEntryAbsolutePath(target)).isFile();
        } catch {
          return false;
        }
      });
      sender.send('workspace.contextCommand', 'addToAiChat', relativePath, JSON.stringify(fileTargets));
      return;
    }
    if (command === 'expandNextLevel') {
      sender.send('workspace.contextCommand', 'expandNextLevel', relativePath);
      return;
    }
    if (command === 'focusFolder' || command === 'clearFolderFocus') {
      sender.send('workspace.contextCommand', command, relativePath);
      return;
    }
    if (command === 'openPreview') { void openWorkspacePreview(relativePath); return; }
    if (command === 'openWith') { showOpenWithPicker(relativePath, owner); return; }
    if (command === 'openDefault') { void shell.openPath(workspaceEntryAbsolutePath(relativePath)); return; }
    if (command === 'extractArchive') {
      void extractArchiveFile(workspaceEntryAbsolutePath(relativePath)).then(
        (target) => sender.send('workspace.contextCommand', 'extractArchive', path.posix.join(workspaceCore.parentRelativePath(relativePath), path.basename(target))),
        (error: unknown) => { void showMessageBoxFor(owner, { type: 'error', message: error instanceof Error ? error.message : String(error) }); },
      );
      return;
    }
    if (command === 'createFolderZip') {
      void createFolderZipArchive(workspaceEntryAbsolutePath(relativePath)).then(
        (target) => sender.send('workspace.contextCommand', 'createFolderZip', path.posix.join(workspaceCore.parentRelativePath(relativePath), path.basename(target))),
        (error: unknown) => { void showMessageBoxFor(owner, { type: 'error', message: error instanceof Error ? error.message : String(error) }); },
      );
      return;
    }
    if (command === 'reveal') { shell.showItemInFolder(workspaceEntryAbsolutePath(relativePath)); return; }
    if (command === 'copy') {
      const result = copyWorkspaceEntryToClipboard(targets);
      if (!result.ok) void showMessageBoxFor(owner, { type: 'error', message: result.message });
      return;
    }
    if (command === 'copyFile') {
      void copyFilesToSystemClipboard(targets.map(workspaceEntryAbsolutePath)).catch((error: unknown) => {
        void showMessageBoxFor(owner, { type: 'error', message: error instanceof Error ? error.message : String(error) });
      });
      return;
    }
    if (command === 'paste') {
      void pasteWorkspaceClipboard({ targetRelativePath: relativePath }, owner).then((result) => {
        if (result.ok) sender.send('workspace.contextCommand', 'paste', result.value.relativePath);
      });
      return;
    }
    const rootPath = workspaceRoot();
    if (!rootPath) return;
    const paths = targets.map((target) => workspaceCore.resourcePaths(target));
    clipboard.writeText(paths.map((entry) => (command === 'copyPath' ? entry.absolutePath : entry.relativePath)).join('\n'));
  };
  const createItems: Electron.MenuItemConstructorOptions[] = isDirectory ? [
    {
      label: tWorkspace('menu.newFile'),
      submenu: newFileTypeMenuItems(sender, relativePath),
    },
    {
      label: tWorkspace('menu.newFolder'),
      click: () => beginInlineEdit(sender, 'beginCreateFolder', relativePath),
    },
    ...(isRoot ? [] : [{ label: tWorkspace('menu.createFolderZip'), click: () => run('createFolderZip') }]),
    { type: 'separator' },
  ] : [];
  const focusedDirectory = getWorkspaceState().explorerFocusedDirectory ?? '';
  const directoryActionItems: Electron.MenuItemConstructorOptions[] = isDirectory ? [
    {
      label: tWorkspace('menu.expandNextLevel'),
      click: () => run('expandNextLevel'),
    },
    ...(isRoot ? [] : [
      { label: tWorkspace('menu.customizeIcon'), click: () => run('customizeIcon') },
      ...(relativePath === focusedDirectory
        ? []
        : [{
          label: tWorkspace('menu.focusFolder'),
          // Display-only hint (not a real accelerator).
          accelerator: tWorkspace('menu.focusFolderHint'),
          registerAccelerator: false,
          click: () => run('focusFolder'),
        }]),
    ]),
    ...(focusedDirectory
      ? [{ label: tWorkspace('menu.clearFolderFocus'), click: () => run('clearFolderFocus') }]
      : []),
    { type: 'separator' },
  ] : [];
  const template: Electron.MenuItemConstructorOptions[] = [
    ...createItems,
    { label: tWorkspace('menu.openPreview'), enabled: isFile, click: () => run('openPreview') },
    { label: tWorkspace('menu.addToAiChat'), enabled: isFile, click: () => run('addToAiChat') },
    { label: tWorkspace('menu.openWith'), enabled: isFile, click: () => run('openWith') },
    { label: tWorkspace('menu.openDefault'), enabled: isFile, click: () => run('openDefault') },
    ...(isFile && extractableArchiveSuffix(relativePath) ? [{ label: tWorkspace('menu.extractArchive'), click: () => run('extractArchive') }] : []),
    { label: tWorkspace(process.platform === 'darwin' ? 'menu.revealInFinder' : 'menu.revealInFileExplorer'), click: () => run('reveal') },
    { type: 'separator' },
    ...directoryActionItems,
    { label: tWorkspace('menu.copy'), accelerator: 'CmdOrCtrl+C', enabled: !isRoot, click: () => run('copy') },
    { label: tWorkspace('menu.copyFile'), enabled: !isRoot, click: () => run('copyFile') },
    { label: tWorkspace('menu.paste'), accelerator: 'CmdOrCtrl+V', enabled: canPaste, click: () => run('paste') },
    { label: tWorkspace('menu.copyPath'), accelerator: 'Alt+CmdOrCtrl+C', enabled: !isRoot, click: () => run('copyPath') },
    { label: tWorkspace('menu.copyRelativePath'), accelerator: 'Shift+Alt+CmdOrCtrl+C', enabled: !isRoot, click: () => run('copyRelativePath') },
    { type: 'separator' },
    { label: tWorkspace('menu.rename'), enabled: !isRoot, click: () => run('rename') },
    {
      label: tWorkspace('menu.delete'),
      accelerator: process.platform === 'darwin' ? 'Shift+Cmd+Backspace' : 'Shift+Delete',
      enabled: !isRoot,
      click: () => run('delete'),
    },
    {
      label: tWorkspace('menu.deleteDirect'),
      accelerator: process.platform === 'darwin' ? 'Cmd+Backspace' : 'Delete',
      enabled: !isRoot,
      click: () => run('deleteDirect'),
    },
  ];
  popupContextMenu(template, { window: owner ?? undefined });
}

export function showTabContextMenu(sender: Electron.WebContents, tabId: string): void {
  const tab = tabRegistry.get(tabId);
  if (!tab) return;
  const run = (command: DesktopTabContextCommand): void => {
    void executeTabContextCommand(tabId, command).then((result) => {
      if (!result.ok) void showMessageBoxFor(rendererWindow(sender), { type: 'info', message: result.message });
    });
  };
  const splitEnabled = tabSnapshot().splitRenderingAvailable;
  popupContextMenu([
    { label: tWorkspace('tabMenu.close'), accelerator: DESKTOP_TAB_CLOSE_SHORTCUT.accelerator, registerAccelerator: false, click: () => run('close') },
    { label: tWorkspace('tabMenu.closeOthers'), click: () => run('closeOthers') },
    { label: tWorkspace('tabMenu.closeAll'), click: () => run('closeAll') },
    { type: 'separator' },
    { label: tWorkspace('menu.copyPath'), click: () => run('copyPath') },
    { label: tWorkspace('menu.copyRelativePath'), click: () => run('copyRelativePath') },
    { type: 'separator' },
    { label: tWorkspace('tabMenu.revealInIndexArea'), click: () => run('revealInIndexArea') },
    { type: 'separator' },
    ...(tab.kind === 'history' ? [] : [
      tab.pinned
        ? { label: tWorkspace('tabMenu.unpin'), click: () => run('unpin') }
        : { label: tWorkspace('tabMenu.pin'), click: () => run('pin') },
      { type: 'separator' as const },
    ]),
    { label: tWorkspace('tabMenu.splitAndMove'), submenu: [
      { label: tWorkspace('tabMenu.splitUp'), enabled: splitEnabled, click: () => run('splitUp') },
      { label: tWorkspace('tabMenu.splitDown'), enabled: splitEnabled, click: () => run('splitDown') },
      { label: tWorkspace('tabMenu.splitLeft'), enabled: splitEnabled, click: () => run('splitLeft') },
      { label: tWorkspace('tabMenu.splitRight'), enabled: splitEnabled, click: () => run('splitRight') },
      { type: 'separator' },
      { label: tWorkspace('tabMenu.moveNewWindow'), enabled: tab.kind !== 'history', click: () => run('moveNewWindow') },
      { label: tWorkspace('tabMenu.copyNewWindow'), enabled: tab.kind !== 'history', click: () => run('copyNewWindow') },
    ] },
  ], { window: rendererWindow(sender) ?? undefined });
}
