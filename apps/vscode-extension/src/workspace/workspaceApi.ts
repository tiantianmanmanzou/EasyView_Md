import path from 'node:path';
import * as vscode from 'vscode';
import { renameMarkdownResource } from '../application/document/renameMarkdownResource';
import {
  createWorkspaceNodeId,
  WorkspaceOperationError,
  type WorkspaceCreateRequest,
  type WorkspaceDeleteRequest,
  type WorkspaceEntry,
  type WorkspaceEntryKind,
  type WorkspaceGateway,
  type WorkspaceMoveRequest,
  type WorkspaceRenameRequest,
  type WorkspaceTreeSortMode,
} from '@easyview/contracts';
import {
  initialContentsForNewFile,
  joinWorkspaceRelativePath,
  normalizeWorkspaceRelativePath,
  parentWorkspaceRelativePath,
  searchWorkspaceTree,
  validateWorkspaceEntryName as validateSharedWorkspaceEntryName,
  WORKSPACE_TREE_ORDER_RELATIVE_PATH,
  WorkspaceFileOperationService,
  WorkspaceTreeModel,
  WorkspaceTreeOrderState,
  workspaceEntryChildCount,
  workspaceEntrySize,
} from '@easyview/node-runtime';
import { tWorkspace } from './workspace.i18n';

export type { WorkspaceCreateRequest, WorkspaceEntry, WorkspaceEntryKind };

export interface VscodeWorkspaceEntry extends WorkspaceEntry {
  uri: vscode.Uri;
  writable: boolean;
}

/**
 * VS Code URI/WorkspaceEdit adapter for the shared workspace contracts.
 * All host-specific behavior is isolated here; the TreeView only consumes the
 * shared WorkspaceTreeModel and WorkspaceFileOperationService through the
 * WorkspaceTreeService facade below.
 */
export class VscodeWorkspaceGateway implements WorkspaceGateway {
  private readonly roots = new Map<string, vscode.Uri>();

  registerRoot(root: vscode.Uri): string {
    const rootId = workspaceRootId(root);
    this.roots.set(rootId, root);
    return rootId;
  }

  clearRoots(): void {
    this.roots.clear();
  }

  uriFor(rootId: string, relativePath: string): vscode.Uri {
    const root = this.roots.get(rootId);
    if (!root) throw new WorkspaceOperationError('ROOT_NOT_FOUND', tWorkspace('op.rootNotRegistered'));
    return relativePath ? vscode.Uri.joinPath(root, ...relativePath.split('/')) : root;
  }

  async listChildren(rootId: string, relativePath: string): Promise<WorkspaceEntry[]> {
    const directory = this.uriFor(rootId, relativePath);
    const entries = await vscode.workspace.fs.readDirectory(directory);
    return Promise.all(entries.map(async ([name, fileType]) => {
      const childRelativePath = joinWorkspaceRelativePath(relativePath, name);
      const childUri = this.uriFor(rootId, childRelativePath);
      let createdAt: number | undefined;
      let updatedAt: number | undefined;
      let sizeBytes: number | undefined;
      try {
        const stat = await vscode.workspace.fs.stat(childUri);
        sizeBytes = (fileType & vscode.FileType.SymbolicLink) === 0 && (fileType & vscode.FileType.File) !== 0 ? stat.size : undefined;
        createdAt = Number.isFinite(stat.ctime) ? Math.trunc(stat.ctime) : undefined;
        updatedAt = Number.isFinite(stat.mtime) ? Math.trunc(stat.mtime) : undefined;
      } catch {
        createdAt = undefined;
        updatedAt = undefined;
      }
      return {
        id: createWorkspaceNodeId(rootId, childRelativePath),
        rootId,
        name,
        relativePath: childRelativePath,
        kind: fileTypeToEntryKind(fileType),
        ...(sizeBytes !== undefined ? { sizeBytes } : {}),
        ...(createdAt !== undefined ? { createdAt } : {}),
        ...(updatedAt !== undefined ? { updatedAt } : {}),
      };
    }));
  }

  async create(rootId: string, request: WorkspaceCreateRequest): Promise<WorkspaceEntry> {
    validateSharedWorkspaceEntryName(request.name);
    const relativePath = joinWorkspaceRelativePath(request.parentRelativePath, request.name);
    const target = this.uriFor(rootId, relativePath);
    if (request.kind === 'directory') {
      await vscode.workspace.fs.createDirectory(target);
    } else {
      // Seed in the same createFile edit so custom editors never open a 0-byte OOXML stub.
      const contents = await initialContentsForNewFile(request.name);
      const bytes = typeof contents === 'string' ? Buffer.from(contents, 'utf8') : contents;
      const edit = new vscode.WorkspaceEdit();
      edit.createFile(target, {
        overwrite: false,
        ignoreIfExists: false,
        contents: bytes,
      });
      if (!await vscode.workspace.applyEdit(edit)) {
        throw new WorkspaceOperationError('IO_ERROR', tWorkspace('op.createFailed', { name: request.name }));
      }
    }
    return {
      id: createWorkspaceNodeId(rootId, relativePath),
      rootId,
      name: request.name,
      relativePath,
      kind: request.kind,
    };
  }

  async rename(rootId: string, request: WorkspaceRenameRequest): Promise<WorkspaceEntry> {
    validateSharedWorkspaceEntryName(request.newName);
    const source = this.uriFor(rootId, request.relativePath);
    const parentRelativePath = parentWorkspaceRelativePath(request.relativePath);
    const relativePath = joinWorkspaceRelativePath(parentRelativePath, request.newName);
    const target = this.uriFor(rootId, relativePath);
    const sourceStat = await vscode.workspace.fs.stat(source);
    if (!await renameMarkdownResource(source, target)) {
      throw new WorkspaceOperationError('IO_ERROR', tWorkspace('op.renameFailed', { name: workspaceBasename(source) }));
    }
    return {
      id: createWorkspaceNodeId(rootId, relativePath),
      rootId,
      name: request.newName,
      relativePath,
      kind: fileTypeToEntryKind(sourceStat.type),
      createdAt: Number.isFinite(sourceStat.ctime) ? Math.trunc(sourceStat.ctime) : undefined,
      updatedAt: Number.isFinite(sourceStat.mtime) ? Math.trunc(sourceStat.mtime) : undefined,
    };
  }

  async move(rootId: string, request: WorkspaceMoveRequest): Promise<WorkspaceEntry> {
    const source = this.uriFor(rootId, request.relativePath);
    const sourceName = workspaceBasename(source);
    const nextName = request.newName ?? sourceName;
    validateSharedWorkspaceEntryName(nextName);
    const targetParentRelativePath = request.targetParentRelativePath;
    const relativePath = joinWorkspaceRelativePath(targetParentRelativePath, nextName);
    const target = this.uriFor(rootId, relativePath);
    const sourceStat = await vscode.workspace.fs.stat(source);
    const isDirectory = (sourceStat.type & vscode.FileType.Directory) !== 0;
    if (isDirectory) {
      const sourcePath = normalizeUriPath(source.path);
      const parentPath = normalizeUriPath(this.uriFor(rootId, targetParentRelativePath).path);
      if (parentPath === sourcePath || parentPath.startsWith(`${sourcePath}/`)) {
        throw new WorkspaceOperationError('INVALID_PATH', tWorkspace('op.moveIntoSelf'));
      }
    }
    const edit = new vscode.WorkspaceEdit();
    edit.renameFile(source, target, { overwrite: false, ignoreIfExists: false });
    if (!await vscode.workspace.applyEdit(edit)) {
      throw new WorkspaceOperationError('IO_ERROR', tWorkspace('op.moveFailed', { name: workspaceBasename(source) }));
    }
    return {
      id: createWorkspaceNodeId(rootId, relativePath),
      rootId,
      name: nextName,
      relativePath,
      kind: fileTypeToEntryKind(sourceStat.type),
      createdAt: Number.isFinite(sourceStat.ctime) ? Math.trunc(sourceStat.ctime) : undefined,
      updatedAt: Number.isFinite(sourceStat.mtime) ? Math.trunc(sourceStat.mtime) : undefined,
    };
  }

  async delete(rootId: string, request: WorkspaceDeleteRequest): Promise<void> {
    const target = this.uriFor(rootId, request.relativePath);
    const useTrash = request.options?.useTrash ?? true;
    const recursive = request.options?.recursive ?? true;
    try {
      await vscode.workspace.fs.delete(target, { recursive, useTrash });
    } catch (error) {
      throw new WorkspaceOperationError(
        'IO_ERROR',
        tWorkspace('op.deleteFailed', { name: workspaceBasename(target) }),
        { cause: error },
      );
    }
  }

  async copy(
    rootId: string,
    sourceRelativePath: string,
    targetParentRelativePath: string,
  ): Promise<WorkspaceEntry> {
    const source = this.uriFor(rootId, sourceRelativePath);
    const parent = this.uriFor(rootId, targetParentRelativePath);
    const sourceStat = await vscode.workspace.fs.stat(source);
    if ((sourceStat.type & vscode.FileType.SymbolicLink) !== 0) {
      throw new WorkspaceOperationError('SYMLINK_NOT_TRAVERSABLE', tWorkspace('op.copySymlink'));
    }
    const isDirectory = (sourceStat.type & vscode.FileType.Directory) !== 0;
    if (isDirectory) {
      const sourcePath = normalizeUriPath(source.path);
      const parentPath = normalizeUriPath(parent.path);
      if (parentPath === sourcePath || parentPath.startsWith(`${sourcePath}/`)) {
        throw new WorkspaceOperationError('INVALID_PATH', tWorkspace('op.pasteIntoSelf'));
      }
    }
    const target = await uniqueCopyTargetUri(parent, workspaceBasename(source), isDirectory);
    try {
      await vscode.workspace.fs.copy(source, target, { overwrite: false });
    } catch (error) {
      throw new WorkspaceOperationError(
        'IO_ERROR',
        tWorkspace('op.pasteFailed', { name: workspaceBasename(source) }),
        { cause: error },
      );
    }
    const relativePath = joinWorkspaceRelativePath(
      targetParentRelativePath,
      workspaceBasename(target),
    );
    return {
      id: createWorkspaceNodeId(rootId, relativePath),
      rootId,
      relativePath,
      name: workspaceBasename(target),
      kind: isDirectory ? 'directory' : 'file',
    };
  }
}

export class WorkspaceTreeService {
  private readonly gateway = new VscodeWorkspaceGateway();
  private readonly orderState = new WorkspaceTreeOrderState();
  private readonly model = new WorkspaceTreeModel(this.gateway, { sortProvider: this.orderState });
  private readonly operations = new WorkspaceFileOperationService(
    this.gateway,
    this.model,
    this.orderState,
  );
  private rootUri: vscode.Uri | undefined;
  private persistTimer: NodeJS.Timeout | undefined;
  private orderLoaded: Promise<void> = Promise.resolve();
  private orderConfigHydrated = false;

  setRoot(root: vscode.Uri | undefined): void {
    this.gateway.clearRoots();
    this.model.clear();
    this.rootUri = root;
    this.orderConfigHydrated = false;
    this.orderState.replaceConfig({
      version: 1,
      sortMode: 'name',
      showCreatedAt: false,
      showUpdatedAt: false,
      showSize: false,
      showSizeHover: false,
      showCount: false,
      showCountHover: false,
      showDotEntries: true,
      showTimestampHover: true,
      orders: {},
    });
    if (root) this.gateway.registerRoot(root);
    this.orderLoaded = root ? this.loadOrderConfig() : Promise.resolve();
  }

  /** Reads before this resolves would use the default sort and visibility instead of the root's tree-order.json. */
  whenOrderLoaded(): Promise<void> {
    return this.orderLoaded;
  }

  getSortMode(): WorkspaceTreeSortMode {
    return this.orderState.getSortMode();
  }

  getShowCreatedAt(): boolean {
    return this.orderState.getShowCreatedAt();
  }

  getShowUpdatedAt(): boolean {
    return this.orderState.getShowUpdatedAt();
  }

  getShowSizeHover(): boolean { return this.orderState.getShowSizeHover(); }

  async setShowSizeHover(showSizeHover: boolean): Promise<void> {
    this.orderState.setShowSizeHover(showSizeHover);
    await this.persistOrderConfig();
  }

  getShowSize(): boolean { return this.orderState.getShowSize(); }

  async setShowSize(showSize: boolean): Promise<void> {
    this.orderState.setShowSize(showSize);
    await this.persistOrderConfig();
  }

  getShowCountHover(): boolean { return this.orderState.getShowCountHover(); }

  async setShowCountHover(showCountHover: boolean): Promise<void> {
    this.orderState.setShowCountHover(showCountHover);
    await this.persistOrderConfig();
  }

  getShowCount(): boolean { return this.orderState.getShowCount(); }

  async setShowCount(showCount: boolean): Promise<void> {
    this.orderState.setShowCount(showCount);
    await this.persistOrderConfig();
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

  async setSortMode(sortMode: WorkspaceTreeSortMode): Promise<void> {
    this.orderState.setSortMode(sortMode);
    this.model.invalidateAll(this.rootUri ? this.gateway.registerRoot(this.rootUri) : undefined);
    await this.persistOrderConfig();
  }

  async setShowCreatedAt(showCreatedAt: boolean): Promise<void> {
    this.orderState.setShowCreatedAt(showCreatedAt);
    await this.persistOrderConfig();
  }

  async setShowUpdatedAt(showUpdatedAt: boolean): Promise<void> {
    this.orderState.setShowUpdatedAt(showUpdatedAt);
    await this.persistOrderConfig();
  }

  async setShowDotEntries(showDotEntries: boolean): Promise<void> {
    this.orderState.setShowDotEntries(showDotEntries);
    await this.persistOrderConfig();
  }

  async setShowTimestampHover(showTimestampHover: boolean): Promise<void> {
    this.orderState.setShowTimestampHover(showTimestampHover);
    await this.persistOrderConfig();
  }

  async reorder(
    parentRelativePath: string,
    movedName: string,
    siblingNames: readonly string[],
    beforeName?: string,
  ): Promise<void> {
    this.orderState.reorder(parentRelativePath, movedName, siblingNames, beforeName);
    if (this.rootUri) {
      this.model.invalidateDirectory(this.gateway.registerRoot(this.rootUri), parentRelativePath);
    }
    await this.persistOrderConfig();
  }

  async getEntrySize(root: vscode.Uri, relativePath: string): Promise<number> {
    return workspaceEntrySize(this.gateway, this.gateway.registerRoot(root), relativePath);
  }

  async getEntryChildCount(root: vscode.Uri, relativePath: string): Promise<import('@easyview/contracts').WorkspaceEntryChildCounts> {
    return workspaceEntryChildCount(this.gateway, this.gateway.registerRoot(root), relativePath, {
      showDotEntries: this.getShowDotEntries(),
    });
  }

  async readChildren(root: vscode.Uri, relativePath: string): Promise<VscodeWorkspaceEntry[]> {
    await this.orderLoaded;
    const rootId = this.gateway.registerRoot(root);
    const entries = await this.model.listChildren(rootId, relativePath);
    const writable = vscode.workspace.fs.isWritableFileSystem(root.scheme) !== false;
    return entries.map((entry) => ({
      ...entry,
      uri: this.gateway.uriFor(rootId, entry.relativePath),
      writable,
    }));
  }

  async search(root: vscode.Uri, query: string): Promise<{ entries: VscodeWorkspaceEntry[]; truncated: boolean }> {
    await this.orderLoaded;
    const rootId = this.gateway.registerRoot(root);
    const result = await searchWorkspaceTree(this.model, rootId, query, { showDotEntries: this.getShowDotEntries() });
    const writable = vscode.workspace.fs.isWritableFileSystem(root.scheme) !== false;
    return {
      entries: result.entries.map((entry) => ({ ...entry, uri: this.gateway.uriFor(rootId, entry.relativePath), writable })),
      truncated: result.truncated,
    };
  }

  invalidate(root: vscode.Uri, relativePaths: readonly string[]): void {
    this.model.invalidate(this.gateway.registerRoot(root), relativePaths);
  }

  invalidateAll(root?: vscode.Uri): void {
    this.model.invalidateAll(root ? this.gateway.registerRoot(root) : undefined);
  }

  async rename(root: vscode.Uri, relativePath: string, newName: string): Promise<VscodeWorkspaceEntry> {
    const rootId = this.gateway.registerRoot(root);
    const entry = await this.operations.rename(rootId, { relativePath, newName });
    this.schedulePersistOrderConfig();
    return {
      ...entry,
      uri: this.gateway.uriFor(rootId, entry.relativePath),
      writable: vscode.workspace.fs.isWritableFileSystem(root.scheme) !== false,
    };
  }

  async move(
    root: vscode.Uri,
    relativePath: string,
    targetParentRelativePath: string,
  ): Promise<VscodeWorkspaceEntry> {
    const rootId = this.gateway.registerRoot(root);
    const entry = await this.operations.move(rootId, { relativePath, targetParentRelativePath });
    this.schedulePersistOrderConfig();
    return {
      ...entry,
      uri: this.gateway.uriFor(rootId, entry.relativePath),
      writable: vscode.workspace.fs.isWritableFileSystem(root.scheme) !== false,
    };
  }

  async delete(root: vscode.Uri, relativePath: string): Promise<void> {
    await this.operations.delete(this.gateway.registerRoot(root), {
      relativePath,
      options: { useTrash: true, recursive: true },
    });
    this.schedulePersistOrderConfig();
  }

  async copy(
    root: vscode.Uri,
    sourceRelativePath: string,
    targetParentRelativePath: string,
  ): Promise<VscodeWorkspaceEntry> {
    const rootId = this.gateway.registerRoot(root);
    const entry = await this.gateway.copy(rootId, sourceRelativePath, targetParentRelativePath);
    this.orderState.noteCreated(entry.relativePath);
    this.model.invalidateDirectory(rootId, targetParentRelativePath);
    this.schedulePersistOrderConfig();
    return {
      ...entry,
      uri: this.gateway.uriFor(rootId, entry.relativePath),
      writable: vscode.workspace.fs.isWritableFileSystem(root.scheme) !== false,
    };
  }

  async importExternalUri(
    root: vscode.Uri,
    source: vscode.Uri,
    targetParentRelativePath: string,
  ): Promise<VscodeWorkspaceEntry> {
    const rootId = this.gateway.registerRoot(root);
    const parent = this.gateway.uriFor(rootId, targetParentRelativePath);
    const sourceStat = await vscode.workspace.fs.stat(source);
    if ((sourceStat.type & vscode.FileType.SymbolicLink) !== 0) {
      throw new WorkspaceOperationError('SYMLINK_NOT_TRAVERSABLE', tWorkspace('op.importSymlink'));
    }
    const isDirectory = (sourceStat.type & vscode.FileType.Directory) !== 0;
    const target = await uniqueCopyTargetUri(parent, workspaceBasename(source), isDirectory);
    try {
      await vscode.workspace.fs.copy(source, target, { overwrite: false });
    } catch (error) {
      throw new WorkspaceOperationError(
        'IO_ERROR',
        tWorkspace('op.importFailed', { name: workspaceBasename(source) }),
        { cause: error },
      );
    }
    const relativePath = joinWorkspaceRelativePath(targetParentRelativePath, workspaceBasename(target));
    this.orderState.noteCreated(relativePath);
    this.model.invalidateDirectory(rootId, targetParentRelativePath);
    this.schedulePersistOrderConfig();
    return {
      id: createWorkspaceNodeId(rootId, relativePath),
      rootId,
      relativePath,
      name: workspaceBasename(target),
      kind: isDirectory ? 'directory' : 'file',
      uri: target,
      writable: vscode.workspace.fs.isWritableFileSystem(root.scheme) !== false,
    };
  }

  async importExternalItems(
    root: vscode.Uri,
    targetParentRelativePath: string,
    items: ReadonlyArray<{ kind: 'file' | 'directory'; relativePath: string; data?: Uint8Array }>,
  ): Promise<VscodeWorkspaceEntry | undefined> {
    const rootId = this.gateway.registerRoot(root);
    const parent = this.gateway.uriFor(rootId, targetParentRelativePath);
    const rename = new Map<string, string>();
    const topLevels = [...new Set(items.map((item) => item.relativePath.split('/')[0] ?? item.relativePath))];
    for (const name of topLevels) {
      const isDirectory = items.some((item) => (
        (item.relativePath === name && item.kind === 'directory')
        || item.relativePath.startsWith(`${name}/`)
      ));
      const unique = await uniqueCopyTargetUri(parent, name, isDirectory);
      rename.set(name, workspaceBasename(unique));
    }

    const remapped = items
      .map((item) => ({ ...item, relativePath: applyTopLevelRename(item.relativePath, rename) }))
      .sort((left, right) => {
        if (left.kind === right.kind) return left.relativePath.localeCompare(right.relativePath);
        return left.kind === 'directory' ? -1 : 1;
      });

    let lastEntry: VscodeWorkspaceEntry | undefined;
    for (const item of remapped) {
      const relativePath = normalizeWorkspaceRelativePath(item.relativePath);
      const createdRelativePath = [targetParentRelativePath, relativePath].filter(Boolean).join('/');
      const target = this.gateway.uriFor(rootId, createdRelativePath);
      if (item.kind === 'directory') {
        await vscode.workspace.fs.createDirectory(target);
      } else {
        await vscode.workspace.fs.writeFile(target, item.data ?? new Uint8Array());
      }
      this.orderState.noteCreated(createdRelativePath);
      lastEntry = {
        id: createWorkspaceNodeId(rootId, createdRelativePath),
        rootId,
        relativePath: createdRelativePath,
        name: relativePath.split('/').at(-1) ?? relativePath,
        kind: item.kind,
        uri: target,
        writable: vscode.workspace.fs.isWritableFileSystem(root.scheme) !== false,
      };
    }
    this.model.invalidateDirectory(rootId, targetParentRelativePath);
    this.schedulePersistOrderConfig();
    return lastEntry;
  }

  async create(
    root: vscode.Uri,
    request: WorkspaceCreateRequest,
  ): Promise<VscodeWorkspaceEntry> {
    const rootId = this.gateway.registerRoot(root);
    const entry = await this.operations.create(rootId, request);
    this.schedulePersistOrderConfig();
    return {
      ...entry,
      uri: this.gateway.uriFor(rootId, entry.relativePath),
      writable: vscode.workspace.fs.isWritableFileSystem(root.scheme) !== false,
    };
  }

  private orderConfigUri(root: vscode.Uri): vscode.Uri {
    return vscode.Uri.joinPath(root, ...WORKSPACE_TREE_ORDER_RELATIVE_PATH.split('/'));
  }

  private async loadOrderConfig(): Promise<void> {
    const root = this.rootUri;
    if (!root) return;
    try {
      const bytes = await vscode.workspace.fs.readFile(this.orderConfigUri(root));
      this.orderState.loadFromJson(Buffer.from(bytes).toString('utf8'));
      this.model.invalidateAll(this.gateway.registerRoot(root));
    } catch {
      // Missing/empty/corrupt file on first load → defaults. Later failures must not wipe
      // settings the host already applied (same race as desktop watcher reload).
      if (!this.orderConfigHydrated) {
        this.orderState.replaceConfig({
          version: 1,
          sortMode: 'name',
          showCreatedAt: false,
          showUpdatedAt: false,
          showSize: false,
          showSizeHover: false,
          showCount: false,
          showCountHover: false,
          showDotEntries: true,
          showTimestampHover: true,
          orders: {},
        });
      }
    } finally {
      this.orderConfigHydrated = true;
    }
  }

  private schedulePersistOrderConfig(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = setTimeout(() => {
      this.persistTimer = undefined;
      void this.persistOrderConfig();
    }, 120);
  }

  private async persistOrderConfig(): Promise<void> {
    const root = this.rootUri;
    if (!root) return;
    if (vscode.workspace.fs.isWritableFileSystem(root.scheme) === false) return;
    const uri = this.orderConfigUri(root);
    const easyviewDir = vscode.Uri.joinPath(root, '.easyview');
    try {
      await vscode.workspace.fs.createDirectory(easyviewDir);
    } catch {
      // Directory may already exist.
    }
    await vscode.workspace.fs.writeFile(uri, Buffer.from(this.orderState.toJson(), 'utf8'));
  }
}

export function validateWorkspaceEntryName(name: string): string | undefined {
  try {
    validateSharedWorkspaceEntryName(name);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : tWorkspace('op.invalidName');
  }
}

export function workspaceRelativePath(root: vscode.Uri, resource: vscode.Uri): string | undefined {
  if (root.scheme !== resource.scheme || root.authority !== resource.authority) return undefined;

  const relativePath = path.posix.relative(normalizeUriPath(root.path), normalizeUriPath(resource.path));
  if (relativePath === '') return '';
  if (relativePath === '..' || relativePath.startsWith('../') || path.posix.isAbsolute(relativePath)) {
    return undefined;
  }
  return relativePath;
}

export function workspaceParentUri(resource: vscode.Uri): vscode.Uri {
  const parentPath = path.posix.dirname(normalizeUriPath(resource.path));
  return resource.with({ path: parentPath, query: '', fragment: '' });
}

export function workspaceBasename(resource: vscode.Uri): string {
  return path.posix.basename(normalizeUriPath(resource.path));
}

/** Pick an unused default name under parent, e.g. untitled.md / untitled 2.md, New Folder / New Folder 2. */
export async function uniqueWorkspaceCreateName(
  parent: vscode.Uri,
  kind: 'file' | 'directory',
): Promise<string> {
  const baseName = kind === 'directory' ? tWorkspace('op.defaultFolderName') : tWorkspace('op.defaultFileName');
  const extension = kind === 'directory' ? '' : path.posix.extname(baseName);
  const stem = kind === 'directory' ? baseName : path.posix.basename(baseName, extension);
  let index = 0;
  while (true) {
    const name = index === 0 ? baseName : `${stem} ${index + 1}${extension}`;
    const candidate = vscode.Uri.joinPath(parent, name);
    try {
      await vscode.workspace.fs.stat(candidate);
      index += 1;
    } catch {
      return name;
    }
  }
}

function workspaceRootId(root: vscode.Uri): string {
  return root.toString(true);
}

function fileTypeToEntryKind(fileType: vscode.FileType): WorkspaceEntryKind {
  if ((fileType & vscode.FileType.SymbolicLink) !== 0) return 'symlink';
  if ((fileType & vscode.FileType.Directory) !== 0) return 'directory';
  return 'file';
}

function normalizeUriPath(uriPath: string): string {
  const normalized = path.posix.normalize(uriPath);
  return normalized.length > 1 ? normalized.replace(/\/$/, '') : normalized;
}

function applyTopLevelRename(relativePath: string, rename: ReadonlyMap<string, string>): string {
  const top = relativePath.split('/')[0] ?? relativePath;
  const next = rename.get(top) ?? top;
  return relativePath === top ? next : `${next}${relativePath.slice(top.length)}`;
}

async function uniqueCopyTargetUri(
  parent: vscode.Uri,
  baseName: string,
  isDirectory: boolean,
): Promise<vscode.Uri> {
  const extension = isDirectory ? '' : path.posix.extname(baseName);
  const stem = isDirectory ? baseName : path.posix.basename(baseName, extension);
  let index = 0;
  while (true) {
    const name = index === 0
      ? baseName
      : index === 1
        ? `${stem} copy${extension}`
        : `${stem} copy ${index}${extension}`;
    const candidate = vscode.Uri.joinPath(parent, name);
    try {
      await vscode.workspace.fs.stat(candidate);
      index += 1;
    } catch {
      return candidate;
    }
  }
}
