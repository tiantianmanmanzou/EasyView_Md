import { promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  createWorkspaceNodeId,
  isWorkspaceOperationError,
  type WorkspaceCreateRequest,
  type WorkspaceDeleteRequest,
  type WorkspaceEntry,
  type WorkspaceMoveRequest,
  type WorkspaceRenameRequest,
  type WorkspaceEntryChildCounts,
  type WorkspaceSearchResult,
  type WorkspaceTreeSortMode,
  WorkspaceOperationError,
} from '@easyview/contracts';
import {
  DEFAULT_WORKSPACE_TREE_ORDER_CONFIG,
  LocalWorkspaceGateway,
  normalizeWorkspaceRelativePath,
  parentWorkspaceRelativePath,
  searchWorkspaceTree,
  type TabPanelVisibility,
  WORKSPACE_TAB_PANEL_VISIBILITY_RELATIVE_PATH,
  WORKSPACE_TREE_ORDER_RELATIVE_PATH,
  WorkspaceFileOperationService,
  WorkspaceTabPanelVisibilityState,
  WorkspaceTreeModel,
  WorkspaceTreeOrderState,
  workspaceEntryChildCount,
  workspaceEntrySize,
} from '@easyview/node-runtime';
import type { WorkspaceCopyRequest, WorkspaceResourcePaths } from '../../../contracts/workspace';
import { tWorkspace } from './workspace.i18n';

/** Stable single-root id for the Desktop host (one folder window). */
export const DESKTOP_WORKSPACE_ROOT_ID = 'desktop';

/** Errors whose message is already user-facing and is shown as-is. */
const hostMessageErrors = new WeakSet<WorkspaceOperationError>();

function hostMessageError(code: WorkspaceOperationError['code'], message: string): WorkspaceOperationError {
  const error = new WorkspaceOperationError(code, message);
  hostMessageErrors.add(error);
  return error;
}

/**
 * Desktop adapter over the shared workspace core.
 * Host-only concerns stay here: trash via Electron, copy/paste, absolute path helpers.
 */
export class DesktopWorkspaceCore {
  private readonly gateway: LocalWorkspaceGateway;
  private readonly orderState = new WorkspaceTreeOrderState();
  private readonly tabPanelVisibilityState = new WorkspaceTabPanelVisibilityState();
  private readonly model: WorkspaceTreeModel;
  private readonly operations: WorkspaceFileOperationService;
  private boundRootPath: string | null = null;
  /** True after the first successful bind-time order load (file or defaults). */
  private orderConfigHydrated = false;
  private persistTimer: NodeJS.Timeout | undefined;
  private tabPanelVisibilityPersistTimer: NodeJS.Timeout | undefined;

  constructor(trash?: (absolutePath: string) => Promise<void>) {
    this.gateway = new LocalWorkspaceGateway([], {
      trash: trash
        ? async (request) => {
          await trash(request.absolutePath);
        }
        : undefined,
    });
    this.model = new WorkspaceTreeModel(this.gateway, { sortProvider: this.orderState });
    this.operations = new WorkspaceFileOperationService(this.gateway, this.model, this.orderState);
  }

  get rootId(): string {
    return DESKTOP_WORKSPACE_ROOT_ID;
  }

  getRootPath(): string | null {
    return this.boundRootPath;
  }

  getSortMode(): WorkspaceTreeSortMode {
    return this.orderState.getSortMode();
  }

  async bindRoot(selectedPath: string): Promise<string> {
    const stat = await fs.stat(selectedPath);
    if (!stat.isDirectory()) {
      throw hostMessageError('NOT_DIRECTORY', tWorkspace('open.notDirectory'));
    }
    const rootPath = await fs.realpath(selectedPath);
    this.model.clear();
    this.gateway.registerRoot({
      id: DESKTOP_WORKSPACE_ROOT_ID,
      rootPath,
      name: path.basename(rootPath),
    });
    this.boundRootPath = rootPath;
    this.orderConfigHydrated = false;
    await Promise.all([this.loadOrderConfig(), this.loadTabPanelVisibilityConfig()]);
    return rootPath;
  }

  clear(): void {
    this.model.clear();
    this.gateway.unregisterRoot(DESKTOP_WORKSPACE_ROOT_ID);
    this.boundRootPath = null;
    this.orderConfigHydrated = false;
    this.orderState.replaceConfig({ ...DEFAULT_WORKSPACE_TREE_ORDER_CONFIG, orders: {} });
    this.tabPanelVisibilityState.clear();
  }

  getTabPanelVisibility(key: string): TabPanelVisibility | null {
    return this.tabPanelVisibilityState.getEntry(key);
  }

  setTabPanelVisibility(key: string, visibility: TabPanelVisibility): TabPanelVisibility {
    if (this.tabPanelVisibilityState.setEntry(key, visibility)) {
      this.schedulePersistTabPanelVisibilityConfig();
    }
    return this.tabPanelVisibilityState.getEntry(key) ?? { ...visibility };
  }

  async listChildren(relativePath = ''): Promise<WorkspaceEntry[]> {
    this.requireRoot();
    const entries = await this.model.listChildren(DESKTOP_WORKSPACE_ROOT_ID, relativePath);
    return entries.map((entry) => ({ ...entry }));
  }

  async getEntrySize(relativePath: string): Promise<number> {
    this.requireRoot();
    return workspaceEntrySize(this.gateway, DESKTOP_WORKSPACE_ROOT_ID, relativePath);
  }

  async getEntryChildCount(relativePath: string): Promise<WorkspaceEntryChildCounts> {
    this.requireRoot();
    return workspaceEntryChildCount(this.gateway, DESKTOP_WORKSPACE_ROOT_ID, relativePath, {
      showDotEntries: this.getShowDotEntries(),
    });
  }

  async search(query: string): Promise<WorkspaceSearchResult> {
    this.requireRoot();
    const result = await searchWorkspaceTree(this.model, DESKTOP_WORKSPACE_ROOT_ID, query, {
      showDotEntries: this.getShowDotEntries(),
    });
    return { entries: result.entries.map((entry) => ({ ...entry })), truncated: result.truncated };
  }

  async setSortMode(sortMode: WorkspaceTreeSortMode): Promise<WorkspaceTreeSortMode> {
    this.requireRoot();
    this.orderState.setSortMode(sortMode);
    this.model.invalidateAll(DESKTOP_WORKSPACE_ROOT_ID);
    await this.persistOrderConfig();
    return sortMode;
  }

  getShowCreatedAt(): boolean {
    return this.orderState.getShowCreatedAt();
  }

  getShowUpdatedAt(): boolean {
    return this.orderState.getShowUpdatedAt();
  }

  getShowSizeHover(): boolean { return this.orderState.getShowSizeHover(); }

  async setShowSizeHover(showSizeHover: boolean): Promise<boolean> {
    this.requireRoot();
    this.orderState.setShowSizeHover(showSizeHover);
    await this.persistOrderConfig();
    return showSizeHover;
  }

  getShowSize(): boolean { return this.orderState.getShowSize(); }

  async setShowSize(showSize: boolean): Promise<boolean> {
    this.requireRoot();
    this.orderState.setShowSize(showSize);
    await this.persistOrderConfig();
    return showSize;
  }

  getShowCountHover(): boolean { return this.orderState.getShowCountHover(); }

  async setShowCountHover(showCountHover: boolean): Promise<boolean> {
    this.requireRoot();
    this.orderState.setShowCountHover(showCountHover);
    await this.persistOrderConfig();
    return showCountHover;
  }

  getShowCount(): boolean { return this.orderState.getShowCount(); }

  async setShowCount(showCount: boolean): Promise<boolean> {
    this.requireRoot();
    this.orderState.setShowCount(showCount);
    await this.persistOrderConfig();
    return showCount;
  }

  getShowDotEntries(): boolean {
    return this.orderState.getShowDotEntries();
  }

  getShowTimestampHover(): boolean {
    return this.orderState.getShowTimestampHover();
  }

  getShowTimestamps(): boolean {
    return this.orderState.getShowTimestamps();
  }

  async setShowCreatedAt(showCreatedAt: boolean): Promise<boolean> {
    this.requireRoot();
    this.orderState.setShowCreatedAt(showCreatedAt);
    await this.persistOrderConfig();
    return showCreatedAt === true;
  }

  async setShowUpdatedAt(showUpdatedAt: boolean): Promise<boolean> {
    this.requireRoot();
    this.orderState.setShowUpdatedAt(showUpdatedAt);
    await this.persistOrderConfig();
    return showUpdatedAt === true;
  }

  async setShowDotEntries(showDotEntries: boolean): Promise<boolean> {
    this.requireRoot();
    this.orderState.setShowDotEntries(showDotEntries);
    await this.persistOrderConfig();
    return showDotEntries !== false;
  }

  async setShowTimestampHover(showTimestampHover: boolean): Promise<boolean> {
    this.requireRoot();
    this.orderState.setShowTimestampHover(showTimestampHover);
    await this.persistOrderConfig();
    return showTimestampHover !== false;
  }

  async reorder(
    parentRelativePath: string,
    movedName: string,
    siblingNames: readonly string[],
    beforeName?: string,
  ): Promise<void> {
    this.requireRoot();
    this.orderState.reorder(parentRelativePath, movedName, siblingNames, beforeName);
    this.model.invalidateDirectory(DESKTOP_WORKSPACE_ROOT_ID, parentRelativePath);
    await this.persistOrderConfig();
  }

  async create(request: WorkspaceCreateRequest): Promise<WorkspaceEntry> {
    this.requireRoot();
    const entry = await this.operations.create(DESKTOP_WORKSPACE_ROOT_ID, request);
    this.schedulePersistOrderConfig();
    return entry;
  }

  async rename(request: WorkspaceRenameRequest): Promise<WorkspaceEntry> {
    this.requireRoot();
    const entry = await this.operations.rename(DESKTOP_WORKSPACE_ROOT_ID, request);
    this.schedulePersistOrderConfig();
    return entry;
  }

  async move(request: WorkspaceMoveRequest): Promise<WorkspaceEntry> {
    this.requireRoot();
    const entry = await this.operations.move(DESKTOP_WORKSPACE_ROOT_ID, request);
    this.schedulePersistOrderConfig();
    return entry;
  }

  async delete(request: WorkspaceDeleteRequest): Promise<void> {
    this.requireRoot();
    await this.operations.delete(DESKTOP_WORKSPACE_ROOT_ID, {
      relativePath: request.relativePath,
      options: {
        useTrash: request.options?.useTrash ?? true,
        recursive: request.options?.recursive ?? true,
      },
    });
    this.schedulePersistOrderConfig();
  }

  /** Desktop clipboard paste — not part of the shared mutation facade. */
  async copy(request: WorkspaceCopyRequest): Promise<WorkspaceEntry> {
    const root = this.requireRoot();
    const sourceRelativePath = normalizeWorkspaceRelativePath(request.sourceRelativePath);
    const targetParentRelativePath = normalizeWorkspaceRelativePath(request.targetParentRelativePath);
    if (!sourceRelativePath) {
      throw new WorkspaceOperationError('INVALID_PATH', tWorkspace('core.cannotCopyRoot'));
    }

    const sourcePath = this.resolveAbsolutePath(sourceRelativePath);
    const parentPath = this.resolveAbsolutePath(targetParentRelativePath);
    const sourceStat = await fs.lstat(sourcePath);
    if (sourceStat.isSymbolicLink()) {
      throw hostMessageError('SYMLINK_NOT_TRAVERSABLE', tWorkspace('core.copySymlinkUnsupported'));
    }

    const parentStat = await fs.lstat(parentPath);
    if (!parentStat.isDirectory() || parentStat.isSymbolicLink()) {
      throw new WorkspaceOperationError('NOT_DIRECTORY', tWorkspace('core.targetUnavailable'));
    }
    const realParent = await fs.realpath(parentPath);
    this.ensureWithinRoot(root, realParent);

    if (sourceStat.isDirectory()) {
      const realSource = await fs.realpath(sourcePath);
      if (realParent === realSource || realParent.startsWith(`${realSource}${path.sep}`)) {
        throw hostMessageError('INVALID_PATH', tWorkspace('core.pasteIntoSelf'));
      }
    }

    const targetPath = await uniqueCopyTargetPath(realParent, path.basename(sourcePath), sourceStat.isDirectory());
    this.ensureWithinRoot(root, targetPath);
    await fs.cp(sourcePath, targetPath, { recursive: true, errorOnExist: true, force: false });

    const relativePath = normalizeWorkspaceRelativePath(path.relative(root, targetPath));
    this.orderState.noteCreated(relativePath);
    this.model.invalidateDirectory(DESKTOP_WORKSPACE_ROOT_ID, targetParentRelativePath);
    this.schedulePersistOrderConfig();
    return {
      id: createWorkspaceNodeId(DESKTOP_WORKSPACE_ROOT_ID, relativePath),
      rootId: DESKTOP_WORKSPACE_ROOT_ID,
      relativePath,
      name: path.basename(targetPath),
      kind: sourceStat.isDirectory() ? 'directory' : 'file',
    };
  }

  /** Copy a file or folder from outside the workspace into a tree directory. */
  async importExternal(sourcePath: string, targetParentRelativePath: string): Promise<WorkspaceEntry> {
    const root = this.requireRoot();
    const targetParent = normalizeWorkspaceRelativePath(targetParentRelativePath);
    const parentPath = this.resolveAbsolutePath(targetParent);
    const sourceStat = await fs.lstat(sourcePath);
    if (sourceStat.isSymbolicLink()) {
      throw hostMessageError('SYMLINK_NOT_TRAVERSABLE', tWorkspace('core.importSymlinkUnsupported'));
    }

    const parentStat = await fs.lstat(parentPath);
    if (!parentStat.isDirectory() || parentStat.isSymbolicLink()) {
      throw new WorkspaceOperationError('NOT_DIRECTORY', tWorkspace('core.targetUnavailable'));
    }
    const realParent = await fs.realpath(parentPath);
    this.ensureWithinRoot(root, realParent);

    const realSource = sourceStat.isDirectory() ? await fs.realpath(sourcePath) : path.resolve(sourcePath);
    const realRoot = await fs.realpath(root);
    if (realSource === realRoot) {
      throw hostMessageError('INVALID_PATH', tWorkspace('core.importRootIntoSelf'));
    }
    if (sourceStat.isDirectory() && (realParent === realSource || realParent.startsWith(`${realSource}${path.sep}`))) {
      throw hostMessageError('INVALID_PATH', tWorkspace('core.importIntoSelf'));
    }

    const targetPath = await uniqueCopyTargetPath(realParent, path.basename(sourcePath), sourceStat.isDirectory());
    this.ensureWithinRoot(root, targetPath);
    await fs.cp(sourcePath, targetPath, { recursive: true, errorOnExist: true, force: false });

    const relativePath = normalizeWorkspaceRelativePath(path.relative(root, targetPath));
    this.orderState.noteCreated(relativePath);
    this.model.invalidateDirectory(DESKTOP_WORKSPACE_ROOT_ID, targetParent);
    this.schedulePersistOrderConfig();
    return {
      id: createWorkspaceNodeId(DESKTOP_WORKSPACE_ROOT_ID, relativePath),
      rootId: DESKTOP_WORKSPACE_ROOT_ID,
      relativePath,
      name: path.basename(targetPath),
      kind: sourceStat.isDirectory() ? 'directory' : 'file',
    };
  }

  async importExternalItems(
    targetParentRelativePath: string,
    items: ReadonlyArray<{ kind: 'file' | 'directory'; relativePath: string; data?: Uint8Array }>,
  ): Promise<WorkspaceEntry | undefined> {
    const root = this.requireRoot();
    const targetParent = normalizeWorkspaceRelativePath(targetParentRelativePath);
    const parentPath = this.resolveAbsolutePath(targetParent);
    const parentStat = await fs.lstat(parentPath);
    if (!parentStat.isDirectory() || parentStat.isSymbolicLink()) {
      throw new WorkspaceOperationError('NOT_DIRECTORY', tWorkspace('core.targetUnavailable'));
    }
    const realParent = await fs.realpath(parentPath);
    this.ensureWithinRoot(root, realParent);

    const rename = new Map<string, string>();
    const topLevels = [...new Set(items.map((item) => item.relativePath.split('/')[0] ?? item.relativePath))];
    for (const name of topLevels) {
      const isDirectory = items.some((item) => (
        (item.relativePath === name && item.kind === 'directory')
        || item.relativePath.startsWith(`${name}/`)
      ));
      const unique = await uniqueCopyTargetPath(realParent, name, isDirectory);
      rename.set(name, path.basename(unique));
    }

    const remapped = items
      .map((item) => ({ ...item, relativePath: applyTopLevelRename(item.relativePath, rename) }))
      .sort((left, right) => {
        if (left.kind === right.kind) return left.relativePath.localeCompare(right.relativePath);
        return left.kind === 'directory' ? -1 : 1;
      });

    let last: WorkspaceEntry | undefined;
    for (const item of remapped) {
      const relativePath = normalizeWorkspaceRelativePath(item.relativePath);
      const createdRelativePath = [targetParent, relativePath].filter(Boolean).join('/');
      const targetPath = this.resolveAbsolutePath(createdRelativePath);
      this.ensureWithinRoot(root, targetPath);
      if (item.kind === 'directory') {
        await fs.mkdir(targetPath, { recursive: true });
      } else {
        await fs.mkdir(path.dirname(targetPath), { recursive: true });
        await fs.writeFile(targetPath, item.data ?? new Uint8Array());
      }
      this.orderState.noteCreated(createdRelativePath);
      last = {
        id: createWorkspaceNodeId(DESKTOP_WORKSPACE_ROOT_ID, createdRelativePath),
        rootId: DESKTOP_WORKSPACE_ROOT_ID,
        relativePath: createdRelativePath,
        name: path.basename(targetPath),
        kind: item.kind,
      };
    }
    this.model.invalidateDirectory(DESKTOP_WORKSPACE_ROOT_ID, targetParent);
    this.schedulePersistOrderConfig();
    return last;
  }

  resourcePaths(relativePath: string): WorkspaceResourcePaths {
    const root = this.requireRoot();
    const normalized = normalizeWorkspaceRelativePath(relativePath);
    const absolutePath = this.resolveAbsolutePath(normalized);
    return {
      resourceUri: pathToFileURL(absolutePath).href,
      absolutePath,
      relativePath: normalized,
    };
  }

  resolveAbsolutePath(relativePath: string): string {
    const root = this.requireRoot();
    const normalized = normalizeWorkspaceRelativePath(relativePath);
    const absolutePath = normalized
      ? path.resolve(root, ...normalized.split('/'))
      : path.resolve(root);
    this.ensureWithinRoot(root, absolutePath);
    return absolutePath;
  }

  /**
   * Invalidate shared tree caches after filesystem watcher events.
   * Returns directory relative paths the renderer should refresh, or null for full reload.
   */
  invalidateFromWatcher(relativePaths: string[] | null): string[] | null {
    if (!this.boundRootPath) return relativePaths;
    if (relativePaths === null) {
      this.model.invalidateAll(DESKTOP_WORKSPACE_ROOT_ID);
      return null;
    }
    const normalized = relativePaths.map((value) => normalizeWorkspaceRelativePath(value.replace(/\\/g, '/')));
    if (normalized.some((value) => value === WORKSPACE_TREE_ORDER_RELATIVE_PATH || value === '.easyview')) {
      void this.loadOrderConfig();
    }
    if (normalized.some((value) => (
      value === WORKSPACE_TAB_PANEL_VISIBILITY_RELATIVE_PATH || value === '.easyview'
    ))) {
      void this.loadTabPanelVisibilityConfig();
    }
    return this.model.invalidate(DESKTOP_WORKSPACE_ROOT_ID, normalized).map((entry) => entry.relativePath);
  }

  parentRelativePath(relativePath: string): string {
    return parentWorkspaceRelativePath(relativePath);
  }

  private async loadOrderConfig(): Promise<void> {
    const root = this.boundRootPath;
    if (!root) return;
    const configPath = path.join(root, ...WORKSPACE_TREE_ORDER_RELATIVE_PATH.split('/'));
    try {
      const raw = await fs.readFile(configPath, 'utf8');
      this.orderState.loadFromJson(raw);
      this.orderConfigHydrated = true;
    } catch {
      // Persist creates `.easyview/` before the JSON lands; the watcher then reloads and
      // must not wipe in-memory settings (e.g. showDotEntries) back to defaults.
      // Same for empty/truncated reads during write — keep current state once hydrated.
      if (!this.orderConfigHydrated) {
        this.orderState.replaceConfig({ ...DEFAULT_WORKSPACE_TREE_ORDER_CONFIG, orders: {} });
        this.orderConfigHydrated = true;
      }
    }
    this.model.invalidateAll(DESKTOP_WORKSPACE_ROOT_ID);
  }

  private schedulePersistOrderConfig(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = undefined;
      void this.persistOrderConfig();
    }, 120);
  }

  private async persistOrderConfig(): Promise<void> {
    const root = this.boundRootPath;
    if (!root) return;
    const easyviewDir = path.join(root, '.easyview');
    const configPath = path.join(root, ...WORKSPACE_TREE_ORDER_RELATIVE_PATH.split('/'));
    const tempPath = `${configPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.mkdir(easyviewDir, { recursive: true });
    // Atomic replace so a watcher-driven reload never reads a truncated JSON.
    await fs.writeFile(tempPath, this.orderState.toJson(), 'utf8');
    await fs.rename(tempPath, configPath);
  }

  private async loadTabPanelVisibilityConfig(): Promise<void> {
    const root = this.boundRootPath;
    if (!root) return;
    const configPath = path.join(root, ...WORKSPACE_TAB_PANEL_VISIBILITY_RELATIVE_PATH.split('/'));
    try {
      const raw = await fs.readFile(configPath, 'utf8');
      this.tabPanelVisibilityState.loadFromJson(raw);
    } catch {
      this.tabPanelVisibilityState.clear();
    }
  }

  private schedulePersistTabPanelVisibilityConfig(): void {
    if (this.tabPanelVisibilityPersistTimer) clearTimeout(this.tabPanelVisibilityPersistTimer);
    this.tabPanelVisibilityPersistTimer = setTimeout(() => {
      this.tabPanelVisibilityPersistTimer = undefined;
      void this.persistTabPanelVisibilityConfig();
    }, 120);
  }

  private async persistTabPanelVisibilityConfig(): Promise<void> {
    const root = this.boundRootPath;
    if (!root) return;
    const easyviewDir = path.join(root, '.easyview');
    const configPath = path.join(root, ...WORKSPACE_TAB_PANEL_VISIBILITY_RELATIVE_PATH.split('/'));
    await fs.mkdir(easyviewDir, { recursive: true });
    await fs.writeFile(configPath, this.tabPanelVisibilityState.toJson(), 'utf8');
  }

  private requireRoot(): string {
    if (!this.boundRootPath) {
      throw new WorkspaceOperationError('ROOT_NOT_FOUND', tWorkspace('notOpen'));
    }
    return this.boundRootPath;
  }

  private ensureWithinRoot(rootPath: string, candidatePath: string): void {
    const root = path.resolve(rootPath);
    const candidate = path.resolve(candidatePath);
    if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) {
      throw new WorkspaceOperationError('ROOT_ESCAPE', tWorkspace('core.outsideRoot'));
    }
  }
}

export function desktopWorkspaceErrorMessage(error: unknown): string {
  if (isWorkspaceOperationError(error)) {
    switch (error.code) {
      case 'ALREADY_EXISTS':
        return tWorkspace('error.alreadyExists');
      case 'ROOT_ESCAPE':
        return tWorkspace('core.outsideRoot');
      case 'INVALID_NAME':
        return tWorkspace('error.invalidName');
      case 'INVALID_PATH':
        return hostMessageErrors.has(error) ? error.message : tWorkspace('error.invalidPath');
      case 'NOT_DIRECTORY':
      case 'SYMLINK_NOT_TRAVERSABLE':
        return hostMessageErrors.has(error) ? error.message : tWorkspace('error.unreadable');
      case 'ROOT_NOT_FOUND':
        return tWorkspace('notOpen');
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : tWorkspace('error.failed');
}

function applyTopLevelRename(relativePath: string, rename: ReadonlyMap<string, string>): string {
  const top = relativePath.split('/')[0] ?? relativePath;
  const next = rename.get(top) ?? top;
  return relativePath === top ? next : `${next}${relativePath.slice(top.length)}`;
}

async function uniqueCopyTargetPath(parentPath: string, baseName: string, isDirectory: boolean): Promise<string> {
  const extension = isDirectory ? '' : path.extname(baseName);
  const stem = isDirectory ? baseName : path.basename(baseName, extension);
  let index = 0;
  while (true) {
    const name = index === 0
      ? baseName
      : index === 1
        ? `${stem} copy${extension}`
        : `${stem} copy ${index}${extension}`;
    const candidate = path.join(parentPath, name);
    try {
      await fs.lstat(candidate);
      index += 1;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return candidate;
      throw error;
    }
  }
}
