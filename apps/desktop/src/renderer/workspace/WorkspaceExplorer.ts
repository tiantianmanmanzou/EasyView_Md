import {
  WorkspaceSearchPanel,
  WORKSPACE_SEARCH_ICON_SVG,
  maxPanelWidth,
  openWorkspaceSettingsDialog,
  openFolderIconPicker,
  type WorkspaceSettingsDialogHandle,
  type WorkspaceSettingsValues,
} from '@easyview/editor-core/workspace';
import {
  collectWorkspaceExpandAllPaths,
  collectWorkspaceExpandNextLevelPaths,
  getCustomFolderIcon,
  setCustomFolderIcon,
  getFolderIconDefinition,
  type FolderIconTheme,
  type FolderIconVariant,
} from '@easyview/contracts';
import type {
  DesktopExplorerDisplayMode,
  DesktopPanelLayout,
  DesktopWorkspaceState,
  WorkspaceEntry,
  WorkspaceTreeSortMode,
} from '../../contracts';
import { DOCK_GRIP_ICON_SVG } from '../panelDock';
import type { EasyViewDesktopApi } from '../../preload/desktopApi';
import {
  describeWorkspaceEntryTimestamps,
  formatWorkspaceEntryCount,
  formatWorkspaceSize,
  filterWorkspaceEntriesByDotVisibility,
  type WorkspaceEntryChildCounts,
  normalizeWorkspaceViewRelativePath as normalizeRelativePath,
  parentOfWorkspaceViewRelativePath as parentRelativePath,
  collectVisibleWorkspaceTreeRelativePaths,
  computeNextWorkspaceTreeSelection,
  resolveWorkspaceTreeKeyAction,
  resolveWorkspaceTreeDragSources,
  resolveWorkspaceTreeDropTarget,
  resolveWorkspaceTreeRowDropZone,
  workspaceTreeDepthFromPointer,
  workspaceTreeDropLineOffset,
  workspaceTreeGapBeforeName,
  isExternalWorkspaceFileDrag,
  collectWorkspaceExternalDropSources,
  EASYVIEW_WORKSPACE_PATHS_MIME,
  serializeEasyViewWorkspacePaths,
  resolveWorkspaceTreeIcon,
  type WorkspaceTreeDropTarget,
  workspaceEntryNameSelectionRange,
  isImeKeyboardEvent,
  armImeNameFieldSettle,
  clampWorkspaceFontSizeOffset,
  unusedWorkspaceCreateFileName,
  unusedWorkspaceCreateFolderName,
  isMarkdownFilePath,
} from '@easyview/contracts';
import { tExplorer } from './workspaceExplorer.i18n';

const WORKSPACE_SETTINGS_ICON_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4.5h6M11 4.5h3M2 8h2M7 8h7M2 11.5h7M12 11.5h2"/><circle cx="9.5" cy="4.5" r="1.5"/><circle cx="5.5" cy="8" r="1.5"/><circle cx="10.5" cy="11.5" r="1.5"/></svg>';
const WORKSPACE_NEW_FILE_ICON_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M5 14C4.448 14 4 13.552 4 13V3C4 2.448 4.448 2 5 2H8V4.5C8 5.328 8.672 6 9.5 6H12V6.025C12.344 6.056 12.677 6.121 13 6.213V5.414C13 5.016 12.842 4.635 12.561 4.353L9.647 1.439C9.366 1.158 8.984 1 8.586 1H5C3.895 1 3 1.895 3 3V13C3 14.105 3.895 15 5 15H7.261C7.008 14.693 6.791 14.357 6.607 14H5ZM9 2.207L11.793 5H9.5C9.224 5 9 4.776 9 4.5V2.207ZM11.5 7C9.015 7 7 9.015 7 11.5C7 13.985 9.015 16 11.5 16C13.985 16 16 13.985 16 11.5C16 9.015 13.985 7 11.5 7ZM14 12H12V14C12 14.276 11.776 14.5 11.5 14.5C11.224 14.5 11 14.276 11 14V12H9C8.724 12 8.5 11.776 8.5 11.5C8.5 11.224 8.724 11 9 11H11V9C11 8.724 11.224 8.5 11.5 8.5C11.776 8.5 12 8.724 12 9V11H14C14.276 11 14.5 11.224 14.5 11.5C14.5 11.776 14.276 12 14 12Z"/></svg>';
const WORKSPACE_NEW_FOLDER_ICON_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M2 4.5V6H5.58579C5.71839 6 5.84557 5.94732 5.93934 5.85355L7.29289 4.5L5.93934 3.14645C5.84557 3.05268 5.71839 3 5.58579 3H3.5C2.67157 3 2 3.67157 2 4.5ZM1 4.5C1 3.11929 2.11929 2 3.5 2H5.58579C5.98361 2 6.36514 2.15804 6.64645 2.43934L8.20711 4H12.5C13.8807 4 15 5.11929 15 6.5V7.25716C14.6929 7.00353 14.3578 6.78261 14 6.59971V6.5C14 5.67157 13.3284 5 12.5 5H8.20711L6.64645 6.56066C6.36514 6.84197 5.98361 7 5.58579 7H2V11.5C2 12.3284 2.67157 13 3.5 13H6.20703C6.30564 13.3486 6.43777 13.6832 6.59971 14H3.5C2.11929 14 1 12.8807 1 11.5V4.5ZM16 11.5C16 13.9853 13.9853 16 11.5 16C9.01472 16 7 13.9853 7 11.5C7 9.01472 9.01472 7 11.5 7C13.9853 7 16 9.01472 16 11.5ZM12 9C12 8.72386 11.7761 8.5 11.5 8.5C11.2239 8.5 11 8.72386 11 9V11H9C8.72386 11 8.5 11.2239 8.5 11.5C8.5 11.7761 8.72386 12 9 12H11V14C11 14.2761 11.2239 14.5 11.5 14.5C11.7761 14.5 12 14.2761 12 14V12H14C14.2761 12 14.5 11.7761 14.5 11.5C14.5 11.2239 14.2761 11 14 11H12V9Z"/></svg>';
/** Scope/crop corners + folder: focus this directory as the list-mode top level. */
const WORKSPACE_FOCUS_FOLDER_ICON_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 5.2V3.2h2M13.8 5.2V3.2h-2M2.2 10.8v2h2M13.8 10.8v2h-2"/><path d="M4.4 6.3h5.1l1.2 1.15H11.6v3.9H4.4z"/><path d="M4.4 6.3h2.1l.7.55H4.4z" fill="currentColor" stroke="none"/></svg>';
const WORKSPACE_REFRESH_ICON_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.46-3.54"/><path d="M11.8 1.8v2.9H8.9"/></svg>';
const WORKSPACE_COLLAPSE_ALL_ICON_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7.5l4-4 4 4M4 12.5l4-4 4 4"/></svg>';
const WORKSPACE_EXPAND_ALL_ICON_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 3.5l4 4 4-4M4 8.5l4 4 4-4"/></svg>';
/** Scheme G: location pin (copy absolute path). */
const WORKSPACE_COPY_PATH_ICON_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 1.8a3.6 3.6 0 0 1 3.6 3.6c0 2.7-3.6 7.4-3.6 7.4S4.4 8.1 4.4 5.4A3.6 3.6 0 0 1 8 1.8z"/><circle cx="8" cy="5.3" r="1.25"/></svg>';
/** Scheme G: origin + arrow (copy relative path). */
const WORKSPACE_COPY_RELATIVE_PATH_ICON_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="4" cy="12" r="1.35" fill="currentColor" stroke="none"/><path d="M5.3 10.8 12.2 3.9"/><path d="M8.6 3.6h4v4"/></svg>';
/** Box + outbound arrow: open with the OS default application (non-markdown files). */
const WORKSPACE_OPEN_DEFAULT_APP_ICON_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.2 3.5H3.8A1.3 1.3 0 0 0 2.5 4.8v7.4A1.3 1.3 0 0 0 3.8 13.5h7.4a1.3 1.3 0 0 0 1.3-1.3V9.3"/><path d="M9.2 2.5h4.3v4.3"/><path d="M7.8 8.2 13.5 2.5"/></svg>';

const FONT_SIZE_OFFSET_KEY = 'easyview.workspace.fontSizeOffset';
/** Must match the base `--workspace-font-size` in desktop.css. */
const DESKTOP_TREE_FONT_SIZE = 16;

const SHOW_NAME_HOVER_KEY = 'easyview.workspace.showNameHover';

function readFontSizeOffset(): number {
  try { return clampWorkspaceFontSizeOffset(Number(localStorage.getItem(FONT_SIZE_OFFSET_KEY))); } catch { return 0; }
}

function readShowNameHover(): boolean {
  try { return localStorage.getItem(SHOW_NAME_HOVER_KEY) !== 'false'; } catch { return true; }
}

function isClipped(element: HTMLElement): boolean {
  return element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1;
}

interface WorkspaceExplorerOptions {
  footer?: HTMLElement;
  onSelectionChanged?(filePath: string | null, visible: boolean): void;
  api: EasyViewDesktopApi;
  container: HTMLElement;
  onStateChange(state: DesktopWorkspaceState): void;
  onOpenFile(relativePath: string): Promise<boolean>;
  onOpenWithDefaultApp(relativePath: string): void;
  onRevealInFolder(relativePath: string): void;
  onAddToAiChat?(relativePaths: string[]): void;
}

const FOLDER_TREE_ICON_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 1.75v9a1.25 1.25 0 0 0 1.25 1.25H7.5M2.5 3.25a1.25 1.25 0 0 0 1.25 1.25H7.5"/><path d="M8.5 1.75h1.6l1 1.1h2.15a1 1 0 0 1 1 1v2.4a1 1 0 0 1-1 1H8.5a1 1 0 0 1-1-1v-3.5a1 1 0 0 1 1-1z"/><path d="M8.5 9.25h1.6l1 1.1h2.15a1 1 0 0 1 1 1v2.4a1 1 0 0 1-1 1H8.5a1 1 0 0 1-1-1v-3.5a1 1 0 0 1 1-1z"/></svg>';

export class WorkspaceExplorer {
  private state: DesktopWorkspaceState | null = null;
  private readonly entriesByDirectory = new Map<string, WorkspaceEntry[]>();
  private pendingCreate: { parentRelativePath: string; kind: 'file' | 'directory'; extension?: string; draftName?: string } | null = null;
  private renameRelativePath: string | null = null;
  /** In-progress rename text; survives tree re-renders while the field is open. */
  private renameDraftName: string | null = null;
  private selectedRelativePath: string | null = null;
  private selectedRelativePaths = new Set<string>();
  private selectionAnchorRelativePath: string | null = null;
  private resizing = false;
  private readonly subscriptions: Array<{ unsubscribe(): void }> = [];
  private activeRelativePath: string | null = null;
  /** When true, selection tracks the active tab. User tree clicks turn this off until the tab changes. */
  private selectionFollowsActive = true;
  private sortMode: WorkspaceTreeSortMode = 'name';
  private showSize = false;
  private showSizeHover = false;
  private showCount = false;
  private showCountHover = false;
  private sizeRequests = new Map<string, Promise<number | undefined>>();
  private countRequests = new Map<string, Promise<WorkspaceEntryChildCounts | undefined>>();
  private showCreatedAt = false;
  private showUpdatedAt = false;
  private showDotEntries = true;
  private showTimestampHover = true;
  private showNameHover = readShowNameHover();
  private settingsDialog: WorkspaceSettingsDialogHandle | null = null;
  private settingsQueue: Promise<void> = Promise.resolve();
  private fontSizeOffset = readFontSizeOffset();
  private searchOpen = false;
  private searchPanel: WorkspaceSearchPanel | null = null;
  private timestampTooltipEl: HTMLElement | null = null;
  private dragRelativePath: string | null = null;
  /** Everything a tree-row drag moves (the selection when the grabbed row is part of it). */
  private dragRelativePaths: string[] = [];
  private dropIndicator: HTMLElement | null = null;
  private dropHoverExpandTimer: number | undefined;
  private dropIntent: { targetRelativePath: string; target: WorkspaceTreeDropTarget } | null = null;
  /** Deferred toggle for already-selected folders so rapid double-click can focus instead. */
  private directoryClickTimer: ReturnType<typeof setTimeout> | null = null;
  private directoryClickPath: string | null = null;

  constructor(private readonly options: WorkspaceExplorerOptions) {}

  private get displayMode(): DesktopExplorerDisplayMode {
    return this.state?.explorerDisplayMode ?? 'list';
  }

  private get iconDirectory(): string {
    return this.state?.explorerIconDirectory ?? '';
  }

  private get focusedDirectory(): string {
    return this.state?.explorerFocusedDirectory ?? '';
  }

  /** Folder that root-level actions (new file, paste, external drop) target in the current view. */
  private get currentDirectory(): string {
    if (this.displayMode === 'icons') return this.iconDirectory;
    return this.focusedDirectory;
  }

  async initialize(): Promise<DesktopWorkspaceState> {
    const result = await this.options.api.workspace.getState();
    if (!result.ok) throw new Error(result.message);
    this.state = result.value;
    this.activeRelativePath = null;
    this.selectionFollowsActive = true;
    this.subscriptions.push(this.options.api.workspace.onChanged((paths) => { void this.refreshChanged(paths); }));
    this.subscriptions.push(this.options.api.workspace.onRootChanged((next) => { void this.applyOpenedRoot(next); }));
    this.subscriptions.push(this.options.api.workspace.onContextCommand((command, relativePath, detail) => {
      this.selectionFollowsActive = false;
      if (command === 'beginCreateFile') {
        this.beginCreate(relativePath, 'file', detail);
        return;
      }
      if (command === 'beginCreateFolder') {
        this.beginCreate(relativePath, 'directory');
        return;
      }
      if (command === 'customizeIcon') {
        this.openIconPicker(relativePath);
        return;
      }
      if (command === 'expandNextLevel') {
        void this.expandNextLevel(relativePath);
        return;
      }
      if (command === 'focusFolder') {
        void this.focusFolder(relativePath);
        return;
      }
      if (command === 'clearFolderFocus') {
        this.clearFolderFocus();
        return;
      }
      if (command === 'paste') {
        void this.loadDirectory(parentRelativePath(relativePath));
        return;
      }
      if (command === 'extractArchive' || command === 'createFolderZip') {
        void this.loadDirectory(parentRelativePath(relativePath)).then(() => this.select(relativePath));
        return;
      }
      if (command === 'addToAiChat') {
        let paths: string[] = [];
        try {
          const parsed = detail ? JSON.parse(detail) as unknown : [];
          if (Array.isArray(parsed)) paths = parsed.filter((item): item is string => typeof item === 'string');
        } catch {
          paths = relativePath ? [relativePath] : [];
        }
        if (paths.length === 0 && relativePath) paths = [relativePath];
        this.options.onAddToAiChat?.(paths);
        return;
      }
      if (relativePath) this.select(relativePath);
      if (command === 'rename') this.beginRename(relativePath);
    }));
    this.options.container.tabIndex = 0;
    this.options.container.addEventListener('keydown', this.handleKeyDown);
    this.options.container.addEventListener('dragover', this.handleContainerDragOver);
    this.options.container.addEventListener('drop', this.handleContainerDrop);
    this.render();
    if (this.state.rootPath) {
      await this.loadSortMode();
      await this.refreshExpanded();
    }
    return this.state;
  }

  dispose(): void {
    this.settingsDialog?.close();
    for (const subscription of this.subscriptions) subscription.unsubscribe();
    this.options.container.removeEventListener('keydown', this.handleKeyDown);
    this.options.container.removeEventListener('dragover', this.handleContainerDragOver);
    this.options.container.removeEventListener('drop', this.handleContainerDrop);
    this.hideTimestampTooltip();
    this.timestampTooltipEl?.remove();
    this.timestampTooltipEl = null;
    this.searchPanel?.dispose();
    this.searchPanel = null;
  }

  toggle(): void {
    if (!this.state) return;
    if (!this.state.rootPath) { void this.openFolder(); return; }
    this.updateState({ explorerVisible: !this.state.explorerVisible });
  }

  isExplorerVisible(): boolean {
    return this.state?.explorerVisible === true;
  }

  setExplorerVisible(visible: boolean): void {
    if (!this.state || this.state.explorerVisible === visible) return;
    this.updateState({ explorerVisible: visible });
  }

  async openFolder(): Promise<boolean> {
    const result = await this.options.api.workspace.openFolder();
    if (!result.ok || !result.value) return false;
    await this.applyOpenedRoot(result.value);
    return true;
  }

  async openRecentFolder(folderPath: string): Promise<boolean> {
    const result = await this.options.api.workspace.openRecentFolder(folderPath);
    if (!result.ok) { window.alert(result.message); return false; }
    if (!result.value) return false;
    await this.applyOpenedRoot(result.value);
    return true;
  }

  /** Both the IPC reply and the `rootChanged` broadcast land here; only the first one reloads. */
  private async applyOpenedRoot(next: DesktopWorkspaceState): Promise<void> {
    if (this.state?.rootPath === next.rootPath) {
      // Tear-off chrome (editorOnly / sidebars) can change without a root change.
      const patch: Partial<DesktopWorkspaceState> = {};
      if (this.state.explorerVisible !== next.explorerVisible) patch.explorerVisible = next.explorerVisible;
      if (this.state.outlineVisible !== next.outlineVisible) patch.outlineVisible = next.outlineVisible;
      if ((this.state.aiChatVisible === true) !== (next.aiChatVisible === true)) patch.aiChatVisible = next.aiChatVisible;
      if ((this.state.versionGuardVisible === true) !== (next.versionGuardVisible === true)) {
        patch.versionGuardVisible = next.versionGuardVisible;
      }
      if ((this.state.editorOnly === true) !== (next.editorOnly === true)) patch.editorOnly = next.editorOnly;
      if (Object.keys(patch).length > 0) this.updateState(patch);
      return;
    }
    this.state = next;
    this.activeRelativePath = null;
    this.selectionFollowsActive = true;
    this.selectedRelativePath = null;
    this.selectedRelativePaths.clear();
    this.selectionAnchorRelativePath = null;
    this.entriesByDirectory.clear();
    this.sizeRequests.clear();
    this.countRequests.clear();
    this.pendingCreate = null;
    this.renameRelativePath = null;
    this.renameDraftName = null;
    this.searchOpen = false;
    this.searchPanel?.reset();
    this.render();
    this.options.onStateChange(next);
    await this.loadSortMode();
    await this.refreshExpanded();
  }

  setOutlineVisible(visible: boolean): void {
    if (this.state?.outlineVisible !== visible) this.updateState({ outlineVisible: visible });
  }

  /** Panel layout rides on the explorer's state so its whole-state saves never overwrite it. */
  setVersionGuardState(visible: boolean, width: number): void {
    this.updateState({ versionGuardVisible: visible, versionGuardWidth: width });
  }

  setAiChatVisible(visible: boolean): void {
    if (this.state && (this.state.aiChatVisible === true) !== visible) this.updateState({ aiChatVisible: visible });
  }

  setPanelLayout(layout: DesktopPanelLayout): void {
    this.updateState({ panelLayout: layout });
  }

  setActiveDocument(filePath: string | null): void { this.setActiveRelativePath(this.relativePathFor(filePath)); }

  setActiveRelativePath(relativePath: string | null): void {
    if (!this.state) return;
    const changed = this.activeRelativePath !== relativePath;
    if (!changed) {
      // Same open file: never yank selection back while the user is browsing the tree.
      return;
    }

    this.activeRelativePath = relativePath;
    if (this.editingName()) return;
    // Switching the active tab resumes follow-mode (default lock to the visible tab).
    this.selectionFollowsActive = true;
    if (relativePath && this.displayMode === 'icons') {
      void this.showInIconDirectory(relativePath);
    } else if (relativePath) {
      this.selectedRelativePaths = new Set([relativePath]);
      this.selectionAnchorRelativePath = relativePath;
      this.selectedRelativePath = relativePath;
      const expanded = new Set(this.state.expandedRelativePaths);
      const segments = relativePath.split('/');
      segments.pop();
      let expandedChanged = false;
      for (let index = 1; index <= segments.length; index += 1) {
        const parent = segments.slice(0, index).join('/');
        if (expanded.has(parent)) continue;
        expanded.add(parent);
        expandedChanged = true;
      }
      // Only rebuild the tree when parents must expand; otherwise paint selection/active.
      if (expandedChanged) {
        this.updateState({ expandedRelativePaths: [...expanded] });
        void this.refreshChanged([...expanded, '']);
      } else {
        this.paintSelection();
      }
    } else {
      this.selectedRelativePath = null;
      this.selectedRelativePaths.clear();
      this.selectionAnchorRelativePath = null;
      this.paintSelection();
    }
  }

  /** Reveal in IndexArea: open the panel, expand parents, select and scroll to the node. */
  async revealRelativePath(relativePath: string): Promise<void> {
    if (!this.state?.rootPath) return;
    if (this.displayMode === 'icons') {
      if (!this.state.explorerVisible) this.updateState({ explorerVisible: true });
      this.selectionFollowsActive = true;
      await this.showInIconDirectory(relativePath);
      return;
    }
    const expanded = new Set(this.state.expandedRelativePaths);
    const segments = relativePath.split('/');
    segments.pop();
    const parents: string[] = [];
    for (let index = 1; index <= segments.length; index += 1) parents.push(segments.slice(0, index).join('/'));
    parents.forEach((parent) => expanded.add(parent));
    this.updateState({ explorerVisible: true, expandedRelativePaths: [...expanded] });
    await Promise.all(['', ...parents].map((parent) => this.loadDirectory(parent)));
    this.selectionFollowsActive = true;
    this.select(relativePath);
    const row = [...this.options.container.querySelectorAll<HTMLElement>('.workspace-entry')]
      .find((element) => element.dataset.relativePath === relativePath);
    row?.scrollIntoView({ block: 'center' });
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof Element && event.target.closest('.easyview-timeline')) return;
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'f'
      && !(event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
      event.preventDefault();
      this.openSearch();
      return;
    }
    const action = resolveWorkspaceTreeKeyAction(event, {
      targetIsEditable: event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement,
      hasSelection: this.selectedRelativePaths.size > 0,
      hasPrimarySelection: this.selectedRelativePath !== null,
    });
    if (!action) return;
    event.preventDefault();
    if (action === 'rename' && this.selectedRelativePath) {
      this.beginRename(this.selectedRelativePath);
      return;
    }
    if (action === 'copy' && this.selectedRelativePaths.size > 0) {
      void this.options.api.workspace.copyClipboard(this.orderedSelection());
      return;
    }
    if (action === 'copyPath' || action === 'copyRelativePath') {
      void this.copySelectionPaths(action === 'copyPath' ? 'absolutePath' : 'relativePath');
      return;
    }
    if (action === 'paste') {
      void this.pasteEntry(this.selectedRelativePath ?? this.currentDirectory);
      return;
    }
    if (action === 'delete') void this.deleteEntries([...this.selectedRelativePaths], { confirm: true });
    if (action === 'deleteDirect') void this.deleteEntries([...this.selectedRelativePaths], { confirm: false });
  };

  private async copySelectionPaths(field: 'absolutePath' | 'relativePath'): Promise<void> {
    await this.copyEntryPaths(this.orderedSelection(), field);
  }

  private async copyEntryPaths(relativePaths: string[], field: 'absolutePath' | 'relativePath'): Promise<void> {
    const results = await Promise.all(relativePaths.map((relativePath) => this.options.api.workspace.getResourcePaths(relativePath)));
    const paths = results.flatMap((result) => (result.ok ? [result.value[field]] : []));
    if (paths.length > 0) await this.options.api.clipboard.writeText(paths.join('\n'));
  }

  private async pasteEntry(targetRelativePath: string): Promise<void> {
    const result = await this.options.api.workspace.pasteClipboard({ targetRelativePath });
    if (!result.ok) return;
    this.selectedRelativePath = result.value.relativePath;
    await this.refreshChanged([parentRelativePath(result.value.relativePath)]);
    this.render();
  }

  private async loadDirectory(relativePath: string): Promise<void> {
    if (!this.state?.rootPath) return;
    const result = await this.options.api.workspace.readDirectory(relativePath);
    if (!result.ok) {
      if (relativePath && this.displayMode === 'icons' && relativePath === this.iconDirectory) {
        await this.navigateIconDirectory(parentRelativePath(relativePath));
      } else if (relativePath && relativePath === this.focusedDirectory) {
        const parent = parentRelativePath(relativePath);
        if (parent) await this.focusFolder(parent);
        else this.clearFolderFocus();
      }
      return;
    }
    this.invalidateCountRequest(relativePath);
    for (const entry of result.value) {
      this.sizeRequests.delete(entry.relativePath);
      this.invalidateCountRequest(entry.relativePath);
    }
    this.entriesByDirectory.set(relativePath, result.value);
    // Rebuilding the tree mid-rename destroys the input and breaks IME (Space → parent button).
    if (!this.editingName()) this.render();
  }

  private async refreshChanged(relativeDirectories: string[] | null): Promise<void> {
    if (!this.state?.rootPath) return;
    this.sizeRequests.clear();
    this.countRequests.clear();
    if (this.searchOpen) this.searchPanel?.refresh();
    if (this.editingName()) return;
    if (this.showSize || this.showCount) this.render();
    if (relativeDirectories === null) {
      this.entriesByDirectory.clear();
      await this.refreshExpanded();
      return;
    }
    const expanded = new Set(['', this.currentDirectory, ...this.state.expandedRelativePaths]);
    const targets = [...new Set(relativeDirectories.map(normalizeRelativePath))].filter((value) => expanded.has(value));
    await Promise.all(targets.map((relativePath) => this.loadDirectory(relativePath)));
  }

  private async refreshExpanded(): Promise<void> {
    if (!this.state?.rootPath) return;
    const directories = new Set(['', this.currentDirectory, ...this.state.expandedRelativePaths]);
    await Promise.all([...directories].map((relativePath) => this.loadDirectory(relativePath)));
  }

  private toggleDirectory(relativePath: string): void {
    if (!this.state) return;
    const expanded = new Set(this.state.expandedRelativePaths);
    if (expanded.has(relativePath)) expanded.delete(relativePath);
    else expanded.add(relativePath);
    this.updateState({ expandedRelativePaths: [...expanded] });
    if (expanded.has(relativePath)) void this.loadDirectory(relativePath);
  }

  private clearPendingDirectoryClick(): void {
    if (this.directoryClickTimer !== null) {
      clearTimeout(this.directoryClickTimer);
      this.directoryClickTimer = null;
    }
    this.directoryClickPath = null;
  }

  /** Deferred toggle for already-selected folders so a rapid double-click can focus instead. */
  private scheduleDirectoryToggle(relativePath: string): void {
    this.clearPendingDirectoryClick();
    this.directoryClickPath = relativePath;
    this.directoryClickTimer = setTimeout(() => {
      const path = this.directoryClickPath;
      this.directoryClickTimer = null;
      this.directoryClickPath = null;
      if (path) this.toggleDirectory(path);
    }, 280);
  }

  /** Context menu: expand this folder to show only 下一级 (collapse deeper). */
  private async expandNextLevel(relativePath: string): Promise<void> {
    if (!this.state?.rootPath) return;
    this.clearPendingDirectoryClick();
    const listChildren = async (path: string) => {
      if (!this.entriesByDirectory.has(path)) {
        const result = await this.options.api.workspace.readDirectory(path);
        if (!result.ok) return [];
        this.invalidateCountRequest(path);
        for (const entry of result.value) {
          this.sizeRequests.delete(entry.relativePath);
          this.invalidateCountRequest(entry.relativePath);
        }
        this.entriesByDirectory.set(path, result.value);
      }
      return filterWorkspaceEntriesByDotVisibility(
        this.entriesByDirectory.get(path) ?? [],
        this.showDotEntries,
      );
    };
    const expanded = await collectWorkspaceExpandNextLevelPaths({
      parentRelativePath: relativePath,
      alreadyExpanded: this.state.expandedRelativePaths,
      listChildren,
    });
    this.updateState({ expandedRelativePaths: expanded });
  }

  /** Toggle: any open folder → collapse all; fully collapsed → expand every loaded directory. */
  private async toggleExpandCollapse(): Promise<void> {
    if (!this.state) return;
    if (this.state.expandedRelativePaths.length > 0) {
      this.updateState({ expandedRelativePaths: [] });
      return;
    }
    await this.expandAllDirectories();
  }

  private async expandAllDirectories(): Promise<void> {
    if (!this.state?.rootPath) return;
    const expanded = await collectWorkspaceExpandAllPaths({
      rootRelativePath: this.currentDirectory,
      listChildren: async (relativePath) => {
        if (!this.entriesByDirectory.has(relativePath)) {
          const result = await this.options.api.workspace.readDirectory(relativePath);
          if (!result.ok) return [];
          this.invalidateCountRequest(relativePath);
          for (const entry of result.value) {
            this.sizeRequests.delete(entry.relativePath);
            this.invalidateCountRequest(entry.relativePath);
          }
          this.entriesByDirectory.set(relativePath, result.value);
        }
        return filterWorkspaceEntriesByDotVisibility(
          this.entriesByDirectory.get(relativePath) ?? [],
          this.showDotEntries,
        );
      },
    });
    this.updateState({ expandedRelativePaths: expanded });
  }

  private async focusFolder(relativePath: string): Promise<void> {
    const next = normalizeRelativePath(relativePath);
    if (!next || this.displayMode === 'icons') return;
    // updateState already re-renders; loadDirectory refreshes children under the focus root.
    this.updateState({ explorerFocusedDirectory: next });
    await this.loadDirectory(next);
  }

  private clearFolderFocus(): void {
    if (!this.focusedDirectory) return;
    this.updateState({ explorerFocusedDirectory: '' });
  }

  private appendFocusBreadcrumb(container: HTMLElement): void {
    if (this.displayMode === 'icons' || !this.focusedDirectory || !this.state?.rootPath) return;
    const segments = this.focusedDirectory.split('/').filter(Boolean);
    if (segments.length === 0) return;
    const crumb = document.createElement('nav');
    crumb.className = 'workspace-focus-crumb';
    crumb.setAttribute('aria-label', tExplorer('focus.breadcrumbAria'));
    const rootName = this.state.rootPath.split(/[\\/]/).at(-1) || this.state.rootPath;
    const root = document.createElement('button');
    root.type = 'button';
    root.className = 'workspace-focus-crumb-link';
    root.textContent = rootName;
    root.title = tExplorer('focus.exit');
    root.addEventListener('click', (event) => {
      event.stopPropagation();
      this.clearFolderFocus();
    });
    crumb.appendChild(root);
    for (let index = 0; index < segments.length; index += 1) {
      const sep = document.createElement('span');
      sep.className = 'workspace-focus-crumb-sep';
      sep.textContent = '/';
      crumb.appendChild(sep);
      const path = segments.slice(0, index + 1).join('/');
      const isCurrent = index === segments.length - 1;
      if (isCurrent) {
        const current = document.createElement('span');
        current.className = 'workspace-focus-crumb-current';
        current.textContent = segments[index];
        current.title = path;
        crumb.appendChild(current);
      } else {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'workspace-focus-crumb-link';
        button.textContent = segments[index];
        button.title = path;
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          void this.focusFolder(path);
        });
        crumb.appendChild(button);
      }
    }
    const exit = document.createElement('button');
    exit.type = 'button';
    exit.className = 'workspace-focus-crumb-exit';
    exit.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.5H3.5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1H6"/><path d="M10.5 11l3-3-3-3"/><path d="M13.5 8H6.5"/></svg>';
    exit.title = tExplorer('focus.exit');
    exit.setAttribute('aria-label', tExplorer('focus.exit'));
    exit.addEventListener('click', (event) => {
      event.stopPropagation();
      this.clearFolderFocus();
    });
    crumb.appendChild(exit);
    container.appendChild(crumb);
  }

  private select(
    relativePath: string,
    options?: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean },
  ): void {
    const next = computeNextWorkspaceTreeSelection(
      { selected: this.selectedRelativePaths, anchor: this.selectionAnchorRelativePath },
      {
        target: relativePath,
        visible: this.visibleRelativePaths(),
        shiftKey: Boolean(options?.shiftKey),
        toggleKey: Boolean(options?.metaKey || options?.ctrlKey),
      },
    );
    this.selectedRelativePaths = new Set(next.selected);
    this.selectionAnchorRelativePath = next.anchor;
    this.selectedRelativePath = relativePath;
    this.options.container.focus({ preventScroll: true });
    // Selection-only: paint classes in place. Full replaceChildren() on every click
    // freezes large trees and makes the whole renderer feel laggy.
    this.paintSelection();
  }

  /** Update selected classes without rebuilding the tree DOM. */
  private paintSelection(): void {
    const selected = this.selectedRelativePaths;
    for (const row of this.options.container.querySelectorAll<HTMLElement>('[data-relative-path]')) {
      const path = row.dataset.relativePath;
      if (path === undefined) continue;
      const isSelected = selected.has(path);
      row.classList.toggle('selected', isSelected);
      if (row.getAttribute('role') === 'treeitem' || row.hasAttribute('aria-selected')) {
        row.setAttribute('aria-selected', String(isSelected));
      }
    }
    this.emitSelectionChanged();
  }

  private emitSelectionChanged(): void {
    const relative = this.selectedRelativePath;
    const entry = this.entriesByDirectory.get(relative ? parentRelativePath(relative) : '')?.find((item) => item.relativePath === relative);
    this.options.onSelectionChanged?.(
      this.state?.rootPath && relative && entry?.kind !== 'directory' ? `${this.state.rootPath}/${relative}` : null,
      this.state?.explorerVisible ?? false,
    );
  }

  private visibleRelativePaths(): string[] {
    if (this.displayMode === 'icons') {
      return filterWorkspaceEntriesByDotVisibility(this.entriesByDirectory.get(this.iconDirectory) ?? [], this.showDotEntries)
        .map((entry) => entry.relativePath);
    }
    const expanded = new Set(this.state?.expandedRelativePaths ?? []);
    return collectVisibleWorkspaceTreeRelativePaths(this.entriesByDirectory, (path) => expanded.has(path));
  }

  /** Selection in on-screen order, so copied paths read top to bottom. */
  private orderedSelection(): string[] {
    const visible = this.visibleRelativePaths().filter((path) => this.selectedRelativePaths.has(path));
    return [...visible, ...[...this.selectedRelativePaths].filter((path) => !visible.includes(path))];
  }

  private updateState(patch: Partial<DesktopWorkspaceState>): void {
    if (!this.state) return;
    this.state = { ...this.state, ...patch };
    this.render();
    this.options.onStateChange(this.state);
    void this.options.api.workspace.setState(this.state);
  }

  private render(): void {
    const previousTree = this.options.container.querySelector<HTMLElement>('.workspace-tree');
    const scrollTop = previousTree?.scrollTop ?? 0, scrollLeft = previousTree?.scrollLeft ?? 0;
    this.renderTree();
    if (this.options.footer) this.options.container.append(this.options.footer);
    const tree = this.options.container.querySelector<HTMLElement>('.workspace-tree');
    if (tree) { tree.scrollTop = scrollTop; tree.scrollLeft = scrollLeft; }
    this.emitSelectionChanged();
  }

  private renderTree(): void {
    const { container } = this.options;
    const state = this.state;
    const previousTree = container.querySelector<HTMLElement>('.workspace-tree');
    const previousScrollTop = previousTree?.scrollTop ?? 0;
    const previousScrollLeft = previousTree?.scrollLeft ?? 0;
    this.clearDropVisuals();
    this.dropIndicator = null;
    this.hideTimestampTooltip();
    container.classList.toggle('is-hidden', !state?.explorerVisible);
    document.documentElement.style.setProperty('--workspace-font-offset', `${this.fontSizeOffset}px`);
    if (state) container.style.width = `${state.explorerWidth}px`;
    const searchFocused = this.searchPanel?.hasFocus() ?? false;
    container.replaceChildren();
    if (!state?.rootPath) {
      const empty = document.createElement('button');
      empty.type = 'button'; empty.className = 'workspace-empty'; empty.textContent = tExplorer('openFolder');
      empty.addEventListener('click', () => { void this.openFolder(); });
      container.appendChild(empty);
      return;
    }

    const header = document.createElement('div');
    header.className = 'workspace-header';
    const grip = document.createElement('span');
    grip.className = 'workspace-dock-grip';
    grip.dataset.dockGrip = 'explorer';
    grip.title = tExplorer('dragToDock');
    grip.innerHTML = DOCK_GRIP_ICON_SVG;
    header.appendChild(grip);
    const panelIcon = document.createElement('span');
    panelIcon.className = 'workspace-header-icon';
    panelIcon.title = tExplorer('panelTitle');
    panelIcon.setAttribute('role', 'img');
    panelIcon.setAttribute('aria-label', tExplorer('panelTitle'));
    panelIcon.innerHTML = FOLDER_TREE_ICON_SVG;
    header.appendChild(panelIcon);
    const title = document.createElement('span');
    title.className = 'workspace-header-title';
    title.textContent = state.rootPath.split(/[\\/]/).at(-1) || state.rootPath;
    title.title = state.rootPath;
    header.appendChild(title);
    const searchButton = document.createElement('button');
    searchButton.type = 'button';
    searchButton.className = 'workspace-action workspace-search-toggle';
    searchButton.classList.toggle('is-active', this.searchOpen);
    searchButton.title = tExplorer('search');
    searchButton.setAttribute('aria-pressed', String(this.searchOpen));
    searchButton.innerHTML = WORKSPACE_SEARCH_ICON_SVG;
    searchButton.addEventListener('click', (event) => {
      event.stopPropagation();
      if (this.searchOpen) this.closeSearch();
      else this.openSearch();
    });
    header.appendChild(searchButton);
    const settingsButton = document.createElement('button');
    settingsButton.type = 'button';
    settingsButton.className = 'workspace-action workspace-settings-toggle';
    settingsButton.classList.toggle('is-active', this.settingsDialog !== null);
    settingsButton.title = tExplorer('settings');
    settingsButton.setAttribute('aria-haspopup', 'dialog');
    settingsButton.setAttribute('aria-expanded', String(this.settingsDialog !== null));
    settingsButton.innerHTML = WORKSPACE_SETTINGS_ICON_SVG;
    settingsButton.addEventListener('click', (event) => {
      event.stopPropagation();
      if (this.settingsDialog) this.settingsDialog.close();
      else this.openSettings();
    });
    const newFileButton = document.createElement('button');
    newFileButton.type = 'button';
    newFileButton.className = 'workspace-action';
    newFileButton.innerHTML = WORKSPACE_NEW_FILE_ICON_SVG;
    newFileButton.title = tExplorer('newFile');
    newFileButton.setAttribute('aria-haspopup', 'menu');
    newFileButton.addEventListener('click', (event) => {
      event.stopPropagation();
      this.popupNewFileTypes(this.createTargetDirectory(), newFileButton);
    });
    header.appendChild(newFileButton);
    for (const [iconSvg, titleText, action] of [
      [WORKSPACE_NEW_FOLDER_ICON_SVG, tExplorer('newFolder'), () => this.beginCreate(this.createTargetDirectory(), 'directory')],
      [WORKSPACE_REFRESH_ICON_SVG, tExplorer('refresh'), () => { this.entriesByDirectory.clear(); void this.refreshExpanded(); }],
    ] as const) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'workspace-action';
      button.innerHTML = iconSvg; button.title = titleText;
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        action();
      });
      header.appendChild(button);
    }
    const hasExpanded = (this.state?.expandedRelativePaths.length ?? 0) > 0;
    const expandToggle = document.createElement('button');
    expandToggle.type = 'button';
    expandToggle.className = 'workspace-action';
    expandToggle.innerHTML = hasExpanded ? WORKSPACE_COLLAPSE_ALL_ICON_SVG : WORKSPACE_EXPAND_ALL_ICON_SVG;
    expandToggle.title = tExplorer(hasExpanded ? 'collapseAll' : 'expandAll');
    expandToggle.setAttribute('aria-label', expandToggle.title);
    expandToggle.addEventListener('click', (event) => {
      event.stopPropagation();
      void this.toggleExpandCollapse();
    });
    header.appendChild(expandToggle);
    header.appendChild(settingsButton);
    container.appendChild(header);
    this.appendFocusBreadcrumb(container);

    if (this.searchOpen && this.searchPanel) {
      container.appendChild(this.searchPanel.element);
      if (searchFocused) this.searchPanel.focus();
      if (this.searchPanel.hasQuery) {
        this.appendResizer(container);
        return;
      }
    }

    const tree = document.createElement('div');
    tree.className = 'workspace-tree';
    if (this.displayMode === 'icons') {
      tree.classList.add('workspace-icon-view');
      tree.appendChild(this.renderIconDirectory());
    } else {
      tree.setAttribute('role', 'tree');
      // Shared-width row shell: grows with the widest name, keeps every hover/selection fill full-bleed.
      const rows = document.createElement('div');
      rows.className = 'workspace-tree-rows';
      rows.appendChild(this.renderDirectory(this.focusedDirectory, 0));
      tree.appendChild(rows);
    }
    tree.addEventListener('click', (event) => {
      if (event.target instanceof Element
        && event.target.closest('.workspace-entry, .workspace-create-row, .workspace-icon-tile, .workspace-icon-navigation')) return;
      this.selectionFollowsActive = false;
      this.options.container.focus({ preventScroll: true });
      if (this.selectedRelativePaths.size === 0 && this.selectedRelativePath === null) return;
      this.selectedRelativePath = null;
      this.selectedRelativePaths.clear();
      this.selectionAnchorRelativePath = null;
      this.paintSelection();
    });
    tree.addEventListener('contextmenu', (event) => {
      if (event.target instanceof Element
        && event.target.closest('.workspace-entry, .workspace-icon-tile, .workspace-create-row, .workspace-icon-navigation')) return;
      event.preventDefault();
      this.selectionFollowsActive = false;
      void this.options.api.workspace.showContextMenu(this.currentDirectory, 'directory', []);
    });
    container.appendChild(tree);
    tree.scrollTop = previousScrollTop;
    tree.scrollLeft = previousScrollLeft;
    this.appendResizer(container);
  }

  private openSettings(): void {
    if (this.settingsDialog || !this.state?.rootPath) return;
    this.settingsDialog = openWorkspaceSettingsDialog({
      values: {
        displayMode: this.displayMode,
        sortMode: this.sortMode,
        showCreatedAt: this.showCreatedAt,
        showUpdatedAt: this.showUpdatedAt,
        showSize: this.showSize,
        showSizeHover: this.showSizeHover,
        showCount: this.showCount,
        showCountHover: this.showCountHover,
        showTimestampHover: this.showTimestampHover,
        showNameHover: this.showNameHover,
        showDotEntries: this.showDotEntries,
        fontSizeOffset: this.fontSizeOffset,
      },
      baseFontSize: DESKTOP_TREE_FONT_SIZE,
      onPreview: (values) => this.queueSettings(values),
      onSave: (values) => this.queueSettings(values),
      onClose: () => {
        this.settingsDialog = null;
        this.render();
      },
    });
    this.render();
  }

  private queueSettings(values: WorkspaceSettingsValues): void {
    this.settingsQueue = this.settingsQueue.catch(() => undefined).then(() => this.applySettings(values));
  }

  private async applySettings(values: WorkspaceSettingsValues): Promise<void> {
    if (values.fontSizeOffset !== this.fontSizeOffset) this.changeFontSizeOffset(values.fontSizeOffset);
    if (values.showCreatedAt !== this.showCreatedAt) await this.changeShowCreatedAt(values.showCreatedAt);
    if (values.showUpdatedAt !== this.showUpdatedAt) await this.changeShowUpdatedAt(values.showUpdatedAt);
    if (values.showSize !== this.showSize) await this.changeShowSize(values.showSize);
    if (values.showSizeHover !== this.showSizeHover) await this.changeShowSizeHover(values.showSizeHover);
    if (values.showCount !== this.showCount) await this.changeShowCount(values.showCount);
    if (values.showCountHover !== this.showCountHover) await this.changeShowCountHover(values.showCountHover);
    if (values.showTimestampHover !== this.showTimestampHover) await this.changeShowTimestampHover(values.showTimestampHover);
    if (values.showNameHover !== this.showNameHover) this.changeShowNameHover(values.showNameHover);
    if (values.showDotEntries !== this.showDotEntries) await this.changeShowDotEntries(values.showDotEntries);
    if (values.sortMode !== this.sortMode) await this.changeSortMode(values.sortMode);
    if (values.displayMode !== this.displayMode) await this.changeDisplayMode(values.displayMode);
  }

  private changeFontSizeOffset(offset: number): void {
    this.fontSizeOffset = clampWorkspaceFontSizeOffset(offset);
    try { localStorage.setItem(FONT_SIZE_OFFSET_KEY, String(this.fontSizeOffset)); } catch { /* storage unavailable */ }
    this.render();
  }

  private changeShowNameHover(showNameHover: boolean): void {
    this.hideTimestampTooltip();
    this.showNameHover = showNameHover;
    try { localStorage.setItem(SHOW_NAME_HOVER_KEY, String(showNameHover)); } catch { /* storage unavailable */ }
  }

  private appendResizer(container: HTMLElement): void {
    const resizer = document.createElement('div');
    resizer.className = 'workspace-resizer';
    resizer.addEventListener('pointerdown', (event) => this.beginResize(event));
    container.appendChild(resizer);
  }

  openSearch(): void {
    if (!this.state?.rootPath) return;
    this.searchPanel ??= new WorkspaceSearchPanel({
      search: async (query) => {
        const result = await this.options.api.workspace.search(query);
        return result.ok ? result.value : null;
      },
      onOpen: (entry) => { void this.openSearchResult(entry); },
      onClose: () => this.closeSearch(),
      onQueryActiveChange: () => this.render(),
    });
    this.settingsDialog?.close();
    if (!this.state.explorerVisible) this.updateState({ explorerVisible: true });
    this.searchOpen = true;
    this.render();
    this.searchPanel.focus(true);
  }

  private closeSearch(): void {
    if (!this.searchOpen) return;
    this.searchOpen = false;
    this.searchPanel?.reset();
    this.render();
    this.options.container.focus({ preventScroll: true });
    this.options.container.querySelector('.workspace-entry.selected')?.scrollIntoView({ block: 'nearest' });
  }

  private async openSearchResult(entry: WorkspaceEntry): Promise<void> {
    if (entry.kind === 'directory') {
      this.closeSearch();
      if (this.displayMode === 'icons') {
        await this.navigateIconDirectory(entry.relativePath);
        return;
      }
      await this.revealRelativePath(entry.relativePath);
      if (!this.state?.expandedRelativePaths.includes(entry.relativePath)) this.toggleDirectory(entry.relativePath);
      return;
    }
    const opened = await this.options.onOpenFile(entry.relativePath);
    if (!opened) return;
    this.selectionFollowsActive = true;
    this.setActiveRelativePath(entry.relativePath);
  }

  private async changeDisplayMode(mode: DesktopExplorerDisplayMode): Promise<void> {
    if (!this.state || mode === this.displayMode) {
      this.render();
      return;
    }
    if (mode === 'icons') {
      const directory = this.selectedDirectory();
      if (this.selectedRelativePath && parentRelativePath(this.selectedRelativePath) !== directory) this.clearSelection();
      this.updateState({ explorerDisplayMode: 'icons', explorerIconDirectory: directory });
      await this.loadDirectory(directory);
      return;
    }
    const expanded = new Set(this.state.expandedRelativePaths);
    const segments = this.iconDirectory.split('/').filter(Boolean);
    for (let index = 1; index <= segments.length; index += 1) expanded.add(segments.slice(0, index).join('/'));
    this.updateState({ explorerDisplayMode: 'list', expandedRelativePaths: [...expanded] });
    await this.refreshExpanded();
  }

  /** The selected folder, or the folder holding the selected file. */
  private selectedDirectory(): string {
    const selected = this.selectedRelativePath;
    if (!selected) return '';
    const parent = parentRelativePath(selected);
    const entry = this.entriesByDirectory.get(parent)?.find((item) => item.relativePath === selected);
    return entry?.kind === 'directory' ? selected : parent;
  }

  /** Folder that toolbar create actions target: selected folder (or parent of selected file), else current view folder. */
  private createTargetDirectory(): string {
    if (this.selectedRelativePath) return this.selectedDirectory();
    return this.currentDirectory;
  }

  private clearSelection(): void {
    this.selectedRelativePath = null;
    this.selectedRelativePaths.clear();
    this.selectionAnchorRelativePath = null;
  }

  private async navigateIconDirectory(relativePath: string): Promise<void> {
    const tree = this.options.container.querySelector<HTMLElement>('.workspace-tree');
    if (tree) tree.scrollTop = 0;
    this.clearSelection();
    this.pendingCreate = null;
    this.renameRelativePath = null;
    this.renameDraftName = null;
    this.updateState({ explorerIconDirectory: normalizeRelativePath(relativePath) });
    await this.loadDirectory(this.iconDirectory);
  }

  private async showInIconDirectory(relativePath: string): Promise<void> {
    const directory = parentRelativePath(relativePath);
    if (directory !== this.iconDirectory) this.updateState({ explorerIconDirectory: directory });
    await this.loadDirectory(directory);
    this.select(relativePath);
    [...this.options.container.querySelectorAll<HTMLElement>('.workspace-icon-tile')]
      .find((tile) => tile.dataset.relativePath === relativePath)
      ?.scrollIntoView({ block: 'nearest' });
  }

  private renderIconDirectory(): HTMLElement {
    const content = document.createElement('div');
    content.className = 'workspace-icon-content';
    const navigation = document.createElement('div');
    navigation.className = 'workspace-icon-navigation';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'workspace-icon-back';
    back.textContent = '‹';
    back.title = tExplorer('iconsBack');
    back.setAttribute('aria-label', back.title);
    back.disabled = this.iconDirectory === '';
    back.addEventListener('click', () => { void this.navigateIconDirectory(parentRelativePath(this.iconDirectory)); });
    const rootName = this.state?.rootPath?.split(/[\\/]/).at(-1) || tExplorer('iconsRootFallback');
    const pathLabel = document.createElement('span');
    pathLabel.className = 'workspace-icon-path';
    pathLabel.textContent = this.iconDirectory.split('/').at(-1) || rootName;
    pathLabel.title = this.iconDirectory || rootName;
    navigation.append(back, pathLabel);
    content.appendChild(navigation);

    const grid = document.createElement('div');
    grid.className = 'workspace-icon-grid';
    grid.setAttribute('role', 'grid');
    grid.setAttribute('aria-label', tExplorer('iconsGridLabel', { name: pathLabel.textContent }));
    const entries = filterWorkspaceEntriesByDotVisibility(
      this.entriesByDirectory.get(this.iconDirectory) ?? [],
      this.showDotEntries,
    );
    if (entries.length === 0 && !this.pendingCreate) {
      const empty = document.createElement('p');
      empty.className = 'workspace-icon-empty';
      empty.textContent = tExplorer('iconsEmptyFolder');
      grid.appendChild(empty);
    }
    for (const entry of entries) grid.appendChild(this.renderIconTile(entry));
    if (this.pendingCreate?.parentRelativePath === this.iconDirectory) {
      const create = this.renderCreateInput(0);
      create.style.paddingInlineStart = '';
      grid.appendChild(create);
    }
    grid.addEventListener('dragover', (event) => {
      if (this.dragRelativePath && parentRelativePath(this.dragRelativePath) === this.iconDirectory) {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      }
    });
    grid.addEventListener('drop', (event) => {
      if (!this.dragRelativePath || parentRelativePath(this.dragRelativePath) !== this.iconDirectory) return;
      if (event.target instanceof Element && event.target.closest('.workspace-icon-tile')) return;
      event.preventDefault();
      event.stopPropagation();
      void this.reorderBefore(this.iconDirectory, this.dragRelativePath.split('/').at(-1)!, undefined);
    });
    content.appendChild(grid);
    return content;
  }

  private renderIconTile(entry: WorkspaceEntry): HTMLElement {
    const tile = document.createElement('div');
    tile.className = 'workspace-icon-tile';
    tile.dataset.relativePath = entry.relativePath;
    tile.dataset.kind = entry.kind;
    tile.tabIndex = 0;
    tile.setAttribute('role', 'gridcell');
    const selected = this.selectedRelativePaths.has(entry.relativePath);
    tile.setAttribute('aria-selected', String(selected));
    tile.classList.toggle('selected', selected);
    const icon = document.createElement('span');
    icon.className = entry.kind === 'directory' ? 'workspace-icon-large is-folder' : 'workspace-icon-large';
    
    // Check for custom folder icon
    if (entry.kind === 'directory' && this.state?.rootPath) {
      const customIcon = getCustomFolderIcon(this.state.rootPath, entry.relativePath);
      if (customIcon) {
        const customDef = getFolderIconDefinition(customIcon.theme, customIcon.variant);
        icon.classList.remove('is-folder');
        icon.classList.add('is-custom-icon');
        icon.innerHTML = customDef.svg;
      }
    } else if (entry.kind !== 'directory') {
      const descriptor = resolveWorkspaceTreeIcon({ kind: entry.kind, name: entry.name });
      icon.dataset.icon = descriptor.id;
      icon.innerHTML = descriptor.svg;
    }
    tile.appendChild(icon);
    if (this.renameRelativePath === entry.relativePath) tile.appendChild(this.renderRenameInput(entry));
    else {
      const label = document.createElement('span');
      label.className = 'workspace-icon-label';
      label.textContent = entry.name;
      tile.appendChild(label);
      this.attachHoverInfo(tile, entry, label);
    }
    this.appendEntryTimestamps(tile, entry);
    this.appendEntrySize(tile, entry);
    this.appendEntryCount(tile, entry);
    tile.addEventListener('click', (event) => {
      this.selectionFollowsActive = false;
      this.select(entry.relativePath, { shiftKey: event.shiftKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey });
    });
    tile.addEventListener('dblclick', (event) => {
      event.preventDefault();
      if (entry.kind === 'directory') {
        void this.navigateIconDirectory(entry.relativePath);
        return;
      }
      void this.options.onOpenFile(entry.relativePath).then((opened) => {
        if (!opened) return;
        this.selectionFollowsActive = true;
        this.setActiveRelativePath(entry.relativePath);
      });
    });
    tile.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      this.selectionFollowsActive = false;
      if (!this.selectedRelativePaths.has(entry.relativePath)) this.select(entry.relativePath);
      void this.options.api.workspace.showContextMenu(entry.relativePath, entry.kind, this.orderedSelection());
    });
    this.attachIconDragHandlers(tile, entry);
    return tile;
  }

  private attachIconDragHandlers(tile: HTMLElement, entry: WorkspaceEntry): void {
    const clearMarkers = () => {
      this.options.container.querySelectorAll('.workspace-icon-tile')
        .forEach((item) => item.classList.remove('is-drop-before', 'is-drop-after'));
    };
    const reorderable = () => Boolean(this.dragRelativePath)
      && this.dragRelativePath !== entry.relativePath
      && parentRelativePath(this.dragRelativePath!) === this.iconDirectory;
    tile.draggable = true;
    tile.addEventListener('dragstart', (event) => {
      this.dragRelativePath = entry.relativePath;
      this.writeWorkspaceDragPayload(event.dataTransfer, [entry.relativePath]);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copyMove';
      tile.classList.add('is-dragging');
    });
    tile.addEventListener('dragend', () => {
      this.dragRelativePath = null;
      tile.classList.remove('is-dragging');
      clearMarkers();
    });
    tile.addEventListener('dragover', (event) => {
      if (!reorderable()) return;
      event.preventDefault();
      event.stopPropagation();
      clearMarkers();
      const rect = tile.getBoundingClientRect();
      tile.classList.add(event.clientX < rect.left + rect.width / 2 ? 'is-drop-before' : 'is-drop-after');
    });
    tile.addEventListener('drop', (event) => {
      if (!reorderable()) return;
      event.preventDefault();
      event.stopPropagation();
      const siblings = (this.entriesByDirectory.get(this.iconDirectory) ?? []).map((item) => item.name);
      const targetIndex = siblings.indexOf(entry.name);
      const beforeName = tile.classList.contains('is-drop-after') ? siblings[targetIndex + 1] : entry.name;
      clearMarkers();
      void this.reorderBefore(this.iconDirectory, this.dragRelativePath!.split('/').at(-1)!, beforeName);
    });
  }

  private renderDirectory(relativePath: string, depth: number): DocumentFragment {
    const fragment = document.createDocumentFragment();
    const entries = filterWorkspaceEntriesByDotVisibility(
      this.entriesByDirectory.get(relativePath) ?? [],
      this.showDotEntries,
    );
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = `workspace-entry workspace-entry-${entry.kind}`;
      row.dataset.relativePath = entry.relativePath;
      row.dataset.kind = entry.kind;
      row.style.paddingInlineStart = `${8 + depth * 16}px`;
      row.classList.toggle('selected', this.selectedRelativePaths.has(entry.relativePath));
      row.setAttribute('role', 'treeitem');
      row.setAttribute('aria-selected', String(this.selectedRelativePaths.has(entry.relativePath)));
      const expanded = entry.kind === 'directory' && Boolean(this.state?.expandedRelativePaths.includes(entry.relativePath));
      if (entry.kind === 'directory') row.setAttribute('aria-expanded', String(expanded));

      // Inputs must not be nested in buttons: Space keyup activates the parent
      // button, selecting/rerendering the row and corrupting IME composition.
      const renaming = this.renameRelativePath === entry.relativePath;
      const name: HTMLElement = document.createElement(renaming ? 'div' : 'button');
      if (name instanceof HTMLButtonElement) name.type = 'button';
      name.className = 'workspace-entry-name';
      const chevron = document.createElement('span');
      chevron.className = 'workspace-chevron';
      if (entry.kind === 'directory') {
        chevron.classList.add('is-directory');
        chevron.classList.toggle('is-expanded', expanded);
      }
      const icon = document.createElement('span');
      icon.className = 'workspace-entry-icon';

      // Check for custom folder icon
      let iconDesc;
      if (entry.kind === 'directory' && this.state?.rootPath) {
        const customIcon = getCustomFolderIcon(this.state.rootPath, entry.relativePath);
        if (customIcon) {
          const customDef = getFolderIconDefinition(customIcon.theme, customIcon.variant);
          iconDesc = {
            id: `custom-${customIcon.theme}-${customIcon.variant}`,
            codicon: 'folder',
            color: '#dcb67a',
            svg: customDef.svg,
          };
          icon.classList.add('is-custom-folder-icon');
        } else {
          iconDesc = resolveWorkspaceTreeIcon({
            kind: entry.kind,
            name: entry.name,
            expanded,
          });
        }
      } else {
        iconDesc = resolveWorkspaceTreeIcon({
          kind: entry.kind,
          name: entry.name,
          expanded: entry.kind === 'directory' ? expanded : false,
        });
      }
      icon.dataset.icon = iconDesc.id;
      icon.innerHTML = iconDesc.svg;
      name.append(chevron, icon);
      if (renaming) name.appendChild(this.renderRenameInput(entry));
      else {
        const label = document.createElement('span'); label.textContent = entry.name; name.appendChild(label);
      }
      // Hit the whole row (indent, blank tail, timestamps), not only the label text.
      row.addEventListener('click', (event) => {
        if (event.target instanceof Element
          && event.target.closest('.workspace-entry-actions, .workspace-rename-input')) return;
        const clickedChevron = entry.kind === 'directory'
          && event.target instanceof Element
          && Boolean(event.target.closest('.workspace-chevron'));
        const wasOnlySelected = this.selectedRelativePaths.size === 1
          && this.selectedRelativePaths.has(entry.relativePath);
        this.selectionFollowsActive = false;
        this.select(entry.relativePath, {
          shiftKey: event.shiftKey,
          metaKey: event.metaKey,
          ctrlKey: event.ctrlKey,
        });
        if (event.shiftKey || event.metaKey || event.ctrlKey) return;
        if (entry.kind === 'directory') {
          if (clickedChevron) {
            this.clearPendingDirectoryClick();
            this.toggleDirectory(entry.relativePath);
          } else if (wasOnlySelected && event.detail === 1) {
            this.scheduleDirectoryToggle(entry.relativePath);
          }
          return;
        }
        void this.options.onOpenFile(entry.relativePath).then((opened) => {
          if (!opened) return;
          // Opening from the tree should lock selection to that file again.
          this.selectionFollowsActive = true;
          this.setActiveRelativePath(entry.relativePath);
        });
      });
      row.addEventListener('dblclick', (event) => {
        if (event.target instanceof Element
          && event.target.closest('.workspace-chevron, .workspace-entry-actions, .workspace-rename-input')) return;
        if (entry.kind !== 'directory') return;
        event.preventDefault();
        this.clearPendingDirectoryClick();
        void this.focusFolder(entry.relativePath);
      });
      row.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        this.selectionFollowsActive = false;
        if (!this.selectedRelativePaths.has(entry.relativePath)) this.select(entry.relativePath);
        void this.options.api.workspace.showContextMenu(entry.relativePath, entry.kind, this.orderedSelection());
      });
      this.attachDragHandlers(row, entry);
      row.appendChild(name);
      if (this.renameRelativePath !== entry.relativePath) this.attachHoverInfo(row, entry, name);
      this.appendEntryTimestamps(row, entry);
      this.appendEntrySize(row, entry);
      this.appendEntryCount(row, entry);
      this.appendEntryHoverActions(row, entry);
      fragment.appendChild(row);
      if (entry.kind === 'directory' && expanded) fragment.appendChild(this.renderDirectory(entry.relativePath, depth + 1));
    }
    if (this.pendingCreate?.parentRelativePath === relativePath) fragment.appendChild(this.renderCreateInput(depth));
    return fragment;
  }

  private getEntrySize(entry: WorkspaceEntry): Promise<number | undefined> {
    let request = this.sizeRequests.get(entry.relativePath);
    if (!request && entry.kind === 'file' && entry.sizeBytes !== undefined) {
      request = Promise.resolve(entry.sizeBytes);
      this.sizeRequests.set(entry.relativePath, request);
    }
    if (!request) {
      request = this.options.api.workspace.getEntrySize(entry.relativePath).then((result) => result.ok ? result.value : undefined).catch(() => undefined);
      this.sizeRequests.set(entry.relativePath, request);
    }
    return request;
  }

  private appendEntrySize(row: HTMLElement, entry: WorkspaceEntry): void {
    if (!this.showSize || entry.kind === 'symlink') return;
    const value = document.createElement('span');
    value.className = 'workspace-entry-size';
    row.classList.add('has-timestamps');
    if (entry.kind === 'directory') row.classList.add('has-directory-size');
    let meta = row.querySelector<HTMLElement>('.workspace-entry-timestamps');
    if (!meta) {
      meta = document.createElement('span');
      meta.className = 'workspace-entry-timestamps';
      row.appendChild(meta);
    }
    meta.appendChild(value);
    const request = this.getEntrySize(entry);
    void request.then((size) => {
      if (this.sizeRequests.get(entry.relativePath) === request && size !== undefined) value.textContent = formatWorkspaceSize(size);
    });
  }

  private countRequestKey(relativePath: string, showDotEntries = this.showDotEntries): string {
    // Dot visibility changes the answer; key so a post-clear hover cannot reuse the old promise.
    return `${relativePath}\0${showDotEntries ? '1' : '0'}`;
  }

  private invalidateCountRequest(relativePath: string): void {
    this.countRequests.delete(this.countRequestKey(relativePath, true));
    this.countRequests.delete(this.countRequestKey(relativePath, false));
  }

  private getEntryChildCount(entry: WorkspaceEntry): Promise<WorkspaceEntryChildCounts | undefined> {
    const key = this.countRequestKey(entry.relativePath);
    let request = this.countRequests.get(key);
    if (!request) {
      request = this.options.api.workspace.getEntryChildCount(entry.relativePath)
        .then((result) => {
          if (result.ok) return result.value;
          // Do not cache failures — a later hover/badge refresh should retry.
          this.countRequests.delete(key);
          return undefined;
        })
        .catch(() => {
          this.countRequests.delete(key);
          return undefined;
        });
      this.countRequests.set(key, request);
    }
    return request;
  }

  private appendEntryCount(row: HTMLElement, entry: WorkspaceEntry): void {
    if (!this.showCount || entry.kind !== 'directory') return;
    const value = document.createElement('span');
    value.className = 'workspace-entry-count';
    row.classList.add('has-timestamps', 'has-directory-count');
    let meta = row.querySelector<HTMLElement>('.workspace-entry-timestamps');
    if (!meta) {
      meta = document.createElement('span');
      meta.className = 'workspace-entry-timestamps';
      row.appendChild(meta);
    }
    meta.appendChild(value);
    const request = this.getEntryChildCount(entry);
    const key = this.countRequestKey(entry.relativePath);
    void request.then((counts) => {
      if (this.countRequests.get(key) === request && counts !== undefined) {
        value.textContent = formatWorkspaceEntryCount(counts);
      }
    });
  }

  /** Brief accent flash so the user sees the hover icon registered the click. */
  private flashEntryAction(button: HTMLElement): void {
    button.classList.remove('is-activated');
    // Force reflow so re-clicking the same icon retriggers the transition.
    void button.offsetWidth;
    button.classList.add('is-activated');
    window.setTimeout(() => button.classList.remove('is-activated'), 420);
  }

  /** Hover strip: copy path / relative path (+ new-file for directories; open-default for non-md files). */
  private appendEntryHoverActions(row: HTMLElement, entry: WorkspaceEntry): void {
    const actions = document.createElement('div');
    actions.className = 'workspace-entry-actions';
    if (entry.kind === 'directory') row.classList.add('has-hover-create');

    const copyPath = document.createElement('button');
    copyPath.type = 'button';
    copyPath.className = 'workspace-entry-action';
    copyPath.title = tExplorer('copyPath');
    copyPath.setAttribute('aria-label', tExplorer('copyPath'));
    copyPath.innerHTML = WORKSPACE_COPY_PATH_ICON_SVG;
    copyPath.addEventListener('click', (event) => {
      event.stopPropagation();
      this.flashEntryAction(copyPath);
      void this.copyEntryPaths([entry.relativePath], 'absolutePath');
    });

    const copyRelative = document.createElement('button');
    copyRelative.type = 'button';
    copyRelative.className = 'workspace-entry-action';
    copyRelative.title = tExplorer('copyRelativePath');
    copyRelative.setAttribute('aria-label', tExplorer('copyRelativePath'));
    copyRelative.innerHTML = WORKSPACE_COPY_RELATIVE_PATH_ICON_SVG;
    copyRelative.addEventListener('click', (event) => {
      event.stopPropagation();
      this.flashEntryAction(copyRelative);
      void this.copyEntryPaths([entry.relativePath], 'relativePath');
    });

    // Relative first (left), absolute second (right).
    actions.append(copyRelative, copyPath);

    if (entry.kind === 'directory') {
      const createFile = document.createElement('button');
      createFile.type = 'button';
      createFile.className = 'workspace-entry-create';
      createFile.innerHTML = WORKSPACE_NEW_FILE_ICON_SVG;
      createFile.title = tExplorer('newFile');
      createFile.setAttribute('aria-label', tExplorer('newFile'));
      createFile.setAttribute('aria-haspopup', 'menu');
      createFile.addEventListener('click', (event) => {
        event.stopPropagation();
        this.flashEntryAction(createFile);
        this.popupNewFileTypes(entry.relativePath, createFile);
      });
      const createFolder = document.createElement('button');
      createFolder.type = 'button';
      createFolder.className = 'workspace-entry-create';
      createFolder.innerHTML = WORKSPACE_NEW_FOLDER_ICON_SVG;
      createFolder.title = tExplorer('newFolder');
      createFolder.setAttribute('aria-label', tExplorer('newFolder'));
      createFolder.addEventListener('click', (event) => {
        event.stopPropagation();
        this.flashEntryAction(createFolder);
        this.beginCreate(entry.relativePath, 'directory');
      });
      const focusFolder = document.createElement('button');
      focusFolder.type = 'button';
      focusFolder.className = 'workspace-entry-create';
      focusFolder.innerHTML = WORKSPACE_FOCUS_FOLDER_ICON_SVG;
      focusFolder.title = tExplorer('focusFolder');
      focusFolder.setAttribute('aria-label', tExplorer('focusFolder'));
      focusFolder.addEventListener('click', (event) => {
        event.stopPropagation();
        this.flashEntryAction(focusFolder);
        void this.focusFolder(entry.relativePath);
      });
      actions.append(createFile, createFolder, focusFolder);
    } else if (!isMarkdownFilePath(entry.name)) {
      // Far right: open with the OS default app (Word/Excel/etc.).
      const openDefault = document.createElement('button');
      openDefault.type = 'button';
      openDefault.className = 'workspace-entry-action';
      openDefault.title = tExplorer('openWithDefaultApp');
      openDefault.setAttribute('aria-label', tExplorer('openWithDefaultApp'));
      openDefault.innerHTML = WORKSPACE_OPEN_DEFAULT_APP_ICON_SVG;
      openDefault.addEventListener('click', (event) => {
        event.stopPropagation();
        this.flashEntryAction(openDefault);
        this.options.onOpenWithDefaultApp(entry.relativePath);
      });
      actions.append(openDefault);
    }

    row.appendChild(actions);
  }

  private appendEntryTimestamps(row: HTMLElement, entry: WorkspaceEntry): void {
    const display = describeWorkspaceEntryTimestamps(entry, {
      showCreatedAt: this.showCreatedAt,
      showUpdatedAt: this.showUpdatedAt,
    });
    if (!display || display.parts.length === 0) return;
    row.classList.add('has-timestamps');
    const meta = document.createElement('span');
    meta.className = 'workspace-entry-timestamps';
    for (const part of display.parts) {
      const item = document.createElement('span');
      item.className = `workspace-entry-timestamp is-${part.kind}`;
      const icon = document.createElement('span');
      icon.className = `workspace-entry-timestamp-icon is-${part.kind}`;
      icon.setAttribute('aria-hidden', 'true');
      const value = document.createElement('span');
      value.className = 'workspace-entry-timestamp-value';
      value.textContent = part.value;
      item.append(icon, value);
      meta.appendChild(item);
    }
    row.appendChild(meta);
  }

  /** Shows the full name when `nameBox` clips it, plus timestamps, decided at hover time. */
  private attachHoverInfo(target: HTMLElement, entry: WorkspaceEntry, nameBox: HTMLElement): void {
    let hovering = false;
    target.addEventListener('pointerenter', (event) => {
      hovering = true;
      const lines: string[] = [];
      if (this.showNameHover && isClipped(nameBox)) lines.push(entry.name);
      const timestamps = this.showTimestampHover ? describeWorkspaceEntryTimestamps(entry)?.title : undefined;
      if (timestamps) lines.push(timestamps);
      if (lines.length > 0) this.showTimestampTooltip(lines.join('\n'), event.clientX, event.clientY);
      if (this.showSizeHover && entry.kind !== 'symlink') {
        const request = this.getEntrySize(entry);
        void request.then((size) => {
          // Ignore request-identity after clear(): settings/render may replace the map while the
          // pointer is still on this row; still show size if hover + showSizeHover hold.
          if (!hovering || !target.isConnected || !this.showSizeHover || size === undefined) return;
          lines.push(tExplorer('sizeLabel', { size: formatWorkspaceSize(size) }));
          this.showTimestampTooltip(lines.join('\n'), event.clientX, event.clientY);
        });
      }
      if (this.showCountHover && entry.kind === 'directory') {
        const showDots = this.showDotEntries;
        const request = this.getEntryChildCount(entry);
        const key = this.countRequestKey(entry.relativePath, showDots);
        void request.then((counts) => {
          // Drop stale answers if dot-visibility changed mid-flight; identity still required so a
          // clear()+newer request cannot be overwritten by an older promise.
          if (!hovering || !target.isConnected || !this.showCountHover || counts === undefined) return;
          if (this.showDotEntries !== showDots || this.countRequests.get(key) !== request) return;
          lines.push(tExplorer('countImmediateLabel', { count: String(counts.immediate) }));
          lines.push(tExplorer('countTotalLabel', { count: String(counts.total) }));
          this.showTimestampTooltip(lines.join('\n'), event.clientX, event.clientY);
        });
      }
    });
    target.addEventListener('pointerleave', () => { hovering = false; this.hideTimestampTooltip(); });
  }

  private showTimestampTooltip(text: string, x: number, y: number): void {
    const el = this.timestampTooltipEl ?? document.createElement('div');
    if (!this.timestampTooltipEl) {
      el.className = 'workspace-timestamp-tooltip';
      document.body.appendChild(el);
      this.timestampTooltipEl = el;
    }
    el.textContent = text;
    el.hidden = false;
    const pad = 8;
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    let left = x + 12;
    let top = y + 16;
    if (left + width > window.innerWidth - pad) left = Math.max(pad, window.innerWidth - width - pad);
    if (top + height > window.innerHeight - pad) top = Math.max(pad, y - height - 12);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }

  private hideTimestampTooltip(): void {
    if (this.timestampTooltipEl) this.timestampTooltipEl.hidden = true;
  }

  private openIconPicker(relativePath: string): void {
    if (!this.state?.rootPath) return;
    const rootPath = this.state.rootPath;
    const current = getCustomFolderIcon(rootPath, relativePath);

    const tabLabels: Record<FolderIconTheme, string> = {
      default: tExplorer('iconTab.default'),
      outline: tExplorer('iconTab.outline'),
      'filled-line': tExplorer('iconTab.filledLine'),
      flat: tExplorer('iconTab.flat'),
      glyph: tExplorer('iconTab.glyph'),
      gradient: tExplorer('iconTab.gradient'),
      macos: tExplorer('iconTab.macos'),
      windows: tExplorer('iconTab.windows'),
      christmas: tExplorer('iconTab.christmas'),
      lunar: tExplorer('iconTab.lunar'),
      valentine: tExplorer('iconTab.valentine'),
    };

    openFolderIconPicker({
      title: tExplorer('customizeIconTitle'),
      resetLabel: tExplorer('resetIcon'),
      tabLabels,
      selected: current,
      onSelect: (theme: FolderIconTheme, variant: FolderIconVariant) => {
        // Picking the Default group clears any custom mapping (same as reset).
        if (theme === 'default') setCustomFolderIcon(rootPath, relativePath, null);
        else setCustomFolderIcon(rootPath, relativePath, { theme, variant });
        this.render();
        void this.loadDirectory(parentRelativePath(relativePath));
        if (relativePath === '') void this.refreshExpanded();
      },
      onReset: () => {
        setCustomFolderIcon(rootPath, relativePath, null);
        this.render();
        void this.loadDirectory(parentRelativePath(relativePath));
        if (relativePath === '') void this.refreshExpanded();
      },
      onClose: () => {
        // Dialog closed without selection
      },
    });
  }

  private renderRenameInput(entry: WorkspaceEntry): HTMLInputElement {
    const input = document.createElement('input');
    input.className = 'workspace-rename-input';
    input.value = this.renameDraftName ?? entry.name;
    input.addEventListener('click', (event) => event.stopPropagation());
    // Right-click in the field edits text; the row's file menu would paste files and end the rename.
    input.addEventListener('contextmenu', (event) => event.stopPropagation());
    // IME Space-confirm can emit a trailing Enter/blur after compositionend; hold the guard past a microtask.
    let imeGuard = false;
    let cancelImeSettle: (() => void) | null = null;
    const armImeGuard = (): void => {
      cancelImeSettle?.();
      cancelImeSettle = armImeNameFieldSettle((active) => { imeGuard = active; });
    };
    input.addEventListener('compositionstart', () => {
      cancelImeSettle?.();
      cancelImeSettle = null;
      imeGuard = true;
    });
    input.addEventListener('compositionend', armImeGuard);
    input.addEventListener('input', () => { this.renameDraftName = input.value; });
    input.addEventListener('keydown', (event) => {
      // During live composition, do not stopPropagation/preventDefault — Space must
      // reach the IME to confirm a candidate. After compositionend, suppress the
      // trailing Enter/Space some IMEs emit so they cannot commit rename or insert.
      if (isImeKeyboardEvent(event)) return;
      if (imeGuard) {
        if (event.key === 'Enter' || event.key === ' ') event.preventDefault();
        return;
      }
      event.stopPropagation();
      if (event.key === 'Escape') {
        cancelImeSettle?.();
        this.renameRelativePath = null;
        this.renameDraftName = null;
        this.render();
      }
      if (event.key === 'Enter') { event.preventDefault(); void this.renameEntry(entry.relativePath, input.value); }
    });
    // Leaving the window (e.g. to copy a name in another app) blurs the field too; that keeps the edit open.
    // Defer commit so a compositionend settle timer still covers IME teardown blur.
    input.addEventListener('blur', () => {
      if (imeGuard) return;
      if (!document.hasFocus() || this.renameRelativePath !== entry.relativePath) return;
      queueMicrotask(() => {
        if (imeGuard || !input.isConnected || this.renameRelativePath !== entry.relativePath) return;
        if (document.hasFocus()) void this.renameEntry(entry.relativePath, input.value);
      });
    });
    const shouldSelectStem = this.renameDraftName === null;
    requestAnimationFrame(() => {
      // Editing may already have started before this frame (focus, select-all, typing).
      // Re-applying the stem selection then would replace only the stem and keep the
      // extension, turning "new.md" into "new.md.md".
      if (!input.isConnected || document.activeElement === input) return;
      // Keep horizontal tree scroll: focus/selection would otherwise scroll long names into view.
      const tree = input.closest('.workspace-tree');
      const scrollLeft = tree?.scrollLeft ?? 0;
      input.focus({ preventScroll: true });
      if (shouldSelectStem) input.setSelectionRange(...workspaceEntryNameSelectionRange(input.value));
      if (tree) tree.scrollLeft = scrollLeft;
      requestAnimationFrame(() => { if (tree?.isConnected) tree.scrollLeft = scrollLeft; });
    });
    return input;
  }

  /** A rename or new-item name field is open: re-rendering would rebuild it and blur commits it. */
  private editingName(): boolean {
    return this.renameRelativePath !== null || this.pendingCreate !== null;
  }

  private beginRename(relativePath: string): void {
    this.pendingCreate = null;
    this.renameRelativePath = relativePath;
    this.renameDraftName = null;
    this.render();
  }

  private renameSubmitting = false;

  private async renameEntry(relativePath: string, newName: string): Promise<void> {
    if (this.renameSubmitting || this.renameRelativePath !== relativePath) return;
    this.renameSubmitting = true;
    this.renameRelativePath = null;
    this.renameDraftName = null;
    try {
      const trimmed = newName.trim();
      const currentName = relativePath.includes('/')
        ? relativePath.slice(relativePath.lastIndexOf('/') + 1)
        : relativePath;
      // Unchanged name: just leave rename mode — do not re-open (avoids ENOENT races after IME).
      if (trimmed === currentName) {
        this.render();
        return;
      }
      const result = await this.options.api.workspace.rename({ relativePath, newName: trimmed });
      if (!result.ok) { window.alert(result.message); this.render(); return; }
      const renamed = result.value;
      this.selectedRelativePaths = new Set([renamed.relativePath]);
      this.selectedRelativePath = renamed.relativePath;
      this.selectionAnchorRelativePath = renamed.relativePath;
      await this.loadDirectory(parentRelativePath(renamed.relativePath));
      // Match a normal tree click: selection highlight alone is not enough — open the file.
      if (renamed.kind === 'directory') return;
      const opened = await this.options.onOpenFile(renamed.relativePath);
      if (!opened) return;
      this.selectionFollowsActive = true;
      this.setActiveRelativePath(renamed.relativePath);
    } finally {
      this.renameSubmitting = false;
    }
  }

  private async deleteEntry(relativePath: string): Promise<void> {
    await this.deleteEntries([relativePath]);
  }

  private async deleteEntries(
    relativePaths: string[],
    options: { confirm?: boolean } = {},
  ): Promise<void> {
    const unique = [...new Set(relativePaths.filter(Boolean))];
    if (unique.length === 0) return;
    const result = await this.options.api.workspace.delete({
      relativePaths: unique,
      confirm: options.confirm !== false,
    });
    if (!result.ok && result.code !== 'CANCELLED') window.alert(result.message);
    if (result.ok) {
      for (const relativePath of unique) {
        this.selectedRelativePaths.delete(relativePath);
        if (this.selectedRelativePath === relativePath) this.selectedRelativePath = null;
        if (this.selectionAnchorRelativePath === relativePath) this.selectionAnchorRelativePath = null;
      }
    }
    this.render();
  }

  private relativePathFor(filePath: string | null): string | null {
    return this.state?.rootPath && filePath ? workspaceRelativePath(this.state.rootPath, filePath) : null;
  }

  private popupNewFileTypes(parentRelativePath: string, anchor: HTMLElement): void {
    const rect = anchor.getBoundingClientRect();
    void this.options.api.workspace.popupNewFileMenu(parentRelativePath, rect.left, rect.bottom);
  }

  private beginCreate(parentRelativePath: string, kind: 'file' | 'directory', extension?: string): void {
    if (!this.state) return;
    const expanded = new Set(this.state.expandedRelativePaths);
    if (parentRelativePath) expanded.add(parentRelativePath);
    this.renameRelativePath = null;
    this.renameDraftName = null;
    const normalizedExt = kind === 'file'
      ? (extension && extension.startsWith('.') ? extension : extension ? `.${extension}` : '.md')
      : undefined;
    this.pendingCreate = { parentRelativePath, kind, extension: normalizedExt };
    this.updateState({ expandedRelativePaths: [...expanded] });
    if (parentRelativePath) void this.loadDirectory(parentRelativePath);
    else this.render();
  }

  private defaultCreateName(kind: 'file' | 'directory', extension?: string): string {
    const existing = (this.entriesByDirectory.get(this.pendingCreate?.parentRelativePath ?? '') ?? []).map((entry) => entry.name);
    if (kind === 'directory') {
      return unusedWorkspaceCreateFolderName(tExplorer('create.defaultFolderName'), existing);
    }
    const ext = extension && extension.startsWith('.') ? extension : `.${extension || 'md'}`;
    return unusedWorkspaceCreateFileName(tExplorer('create.defaultFileStem'), ext, existing);
  }

  private renderCreateInput(depth: number): HTMLElement {
    const wrapper = document.createElement('form');
    wrapper.className = 'workspace-create-row';
    const pending = this.pendingCreate;
    const kind = pending?.kind ?? 'file';
    const draftName = pending
      ? pending.draftName ?? this.defaultCreateName(pending.kind, pending.extension)
      : unusedWorkspaceCreateFileName(tExplorer('create.defaultFileStem'), '.md', []);
    const iconsMode = this.displayMode === 'icons';
    if (!iconsMode) {
      wrapper.style.paddingInlineStart = `${10 + depth * 16}px`;
      const chevron = document.createElement('span');
      chevron.className = 'workspace-chevron';
      if (kind === 'directory') chevron.classList.add('is-directory');
      wrapper.appendChild(chevron);
    }
    const icon = document.createElement('span');
    const paintIcon = (name: string): void => {
      if (iconsMode && kind === 'directory') {
        icon.className = 'workspace-icon-large is-folder';
        icon.removeAttribute('data-icon');
        icon.replaceChildren();
        return;
      }
      if (iconsMode) icon.className = 'workspace-icon-large';
      else icon.className = 'workspace-entry-icon';
      const iconDesc = resolveWorkspaceTreeIcon({ kind, name, expanded: false });
      icon.dataset.icon = iconDesc.id;
      icon.innerHTML = iconDesc.svg;
    };
    paintIcon(draftName);
    wrapper.appendChild(icon);
    const input = document.createElement('input');
    // No HTML autofocus: it scrolls the wide tree horizontally to the focused field.
    input.value = draftName;
    wrapper.appendChild(input);
    let submitting = false;
    let imeGuard = false;
    let cancelImeSettle: (() => void) | null = null;
    const armImeGuard = (): void => {
      cancelImeSettle?.();
      cancelImeSettle = armImeNameFieldSettle((active) => { imeGuard = active; });
    };
    const commit = async (): Promise<void> => {
      if (submitting || !pending || this.pendingCreate !== pending) return;
      submitting = true;
      await this.createEntry(pending, input.value);
      submitting = false;
    };
    wrapper.addEventListener('submit', (event) => {
      event.preventDefault();
      if (imeGuard) return;
      void commit();
    });
    input.addEventListener('compositionstart', () => {
      cancelImeSettle?.();
      cancelImeSettle = null;
      imeGuard = true;
    });
    input.addEventListener('compositionend', armImeGuard);
    input.addEventListener('input', () => {
      if (pending) pending.draftName = input.value;
      if (kind === 'file') paintIcon(input.value || draftName);
    });
    // Re-rendering (e.g. the parent folder finishing its load) replaces this input, and Chromium
    // blurs a focused node while removing it; only a blur that leaves the input mounted commits.
    // Leaving the window (e.g. to copy a name in another app) blurs it too; that keeps the edit open.
    input.addEventListener('blur', () => {
      if (imeGuard) return;
      if (document.hasFocus()) queueMicrotask(() => { if (input.isConnected && !imeGuard) void commit(); });
    });
    input.addEventListener('keydown', (event) => {
      if (isImeKeyboardEvent(event)) return;
      if (imeGuard) {
        if (event.key === 'Enter' || event.key === ' ') event.preventDefault();
        return;
      }
      event.stopPropagation();
      if (event.key === 'Escape') { this.pendingCreate = null; this.render(); }
    });
    requestAnimationFrame(() => {
      if (!input.isConnected || document.activeElement === input) return;
      const tree = input.closest('.workspace-tree');
      const scrollLeft = tree?.scrollLeft ?? 0;
      input.focus({ preventScroll: true });
      if (pending?.draftName === undefined) input.setSelectionRange(...workspaceEntryNameSelectionRange(input.value));
      if (tree) tree.scrollLeft = scrollLeft;
      // Selection/layout can scroll again on the next frame; pin horizontal position.
      requestAnimationFrame(() => { if (tree?.isConnected) tree.scrollLeft = scrollLeft; });
    });
    return wrapper;
  }

  private async createEntry(pending: NonNullable<WorkspaceExplorer['pendingCreate']>, name: string): Promise<void> {
    const result = await this.options.api.workspace.create({ parentRelativePath: pending.parentRelativePath, name, kind: pending.kind });
    if (!result.ok) { window.alert(result.message); return; }
    this.pendingCreate = null;
    const created = result.value;
    await this.loadDirectory(pending.parentRelativePath);
    // Confirming the create name must select AND open (same as clicking an existing file).
    // Previously only selectedRelativePath was set — tree looked selected without opening preview.
    if (created.kind === 'directory') {
      this.select(created.relativePath);
      return;
    }
    const opened = await this.options.onOpenFile(created.relativePath);
    if (!opened) {
      this.select(created.relativePath);
      return;
    }
    this.selectionFollowsActive = true;
    this.setActiveRelativePath(created.relativePath);
  }

  private beginResize(event: PointerEvent): void {
    if (!this.state) return;
    event.preventDefault(); this.resizing = true; this.options.container.classList.add('resizing');
    const startX = event.clientX;
    const startWidth = this.state.explorerWidth;
    const maxWidth = maxPanelWidth(this.options.container, 220);
    const direction = this.options.container.dataset.dockSide === 'right' ? -1 : 1;
    const onMove = (moveEvent: PointerEvent) => {
      if (!this.resizing || !this.state) return;
      const explorerWidth = Math.max(220, Math.min(maxWidth, Math.round(startWidth + direction * (moveEvent.clientX - startX))));
      // Apply width locally while dragging — updateState would rebuild the tree + IPC every move.
      this.state = { ...this.state, explorerWidth };
      this.options.container.style.width = `${explorerWidth}px`;
    };
    const onEnd = () => {
      this.resizing = false;
      this.options.container.classList.remove('resizing');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      if (!this.state) return;
      this.options.onStateChange(this.state);
      void this.options.api.workspace.setState(this.state);
    };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onEnd);
  }

  private async loadSortMode(): Promise<void> {
    const [sortResult, createdResult, updatedResult, hoverResult, dotResult, sizeResult, sizeHoverResult, countResult, countHoverResult] = await Promise.all([
      this.options.api.workspace.getSortMode(),
      this.options.api.workspace.getShowCreatedAt(),
      this.options.api.workspace.getShowUpdatedAt(),
      this.options.api.workspace.getShowTimestampHover(),
      this.options.api.workspace.getShowDotEntries(),
      this.options.api.workspace.getShowSize(),
      this.options.api.workspace.getShowSizeHover(),
      this.options.api.workspace.getShowCount(),
      this.options.api.workspace.getShowCountHover(),
    ]);
    if (sortResult.ok) this.sortMode = sortResult.value;
    if (createdResult.ok) this.showCreatedAt = createdResult.value;
    if (updatedResult.ok) this.showUpdatedAt = updatedResult.value;
    if (hoverResult.ok) this.showTimestampHover = hoverResult.value;
    if (dotResult.ok) this.showDotEntries = dotResult.value;
    if (sizeResult.ok) this.showSize = sizeResult.value;
    if (sizeHoverResult.ok) this.showSizeHover = sizeHoverResult.value;
    if (countResult.ok) this.showCount = countResult.value;
    if (countHoverResult.ok) this.showCountHover = countHoverResult.value;
  }

  private async changeSortMode(sortMode: WorkspaceTreeSortMode): Promise<void> {
    if (sortMode === this.sortMode) {
      this.render();
      return;
    }
    const result = await this.options.api.workspace.setSortMode(sortMode);
    if (!result.ok) {
      window.alert(result.message);
      this.render();
      return;
    }
    this.sortMode = result.value;
    this.entriesByDirectory.clear();
    await this.refreshExpanded();
  }

  private async changeShowSizeHover(showSizeHover: boolean): Promise<void> {
    this.hideTimestampTooltip();
    const result = await this.options.api.workspace.setShowSizeHover(showSizeHover);
    if (!result.ok) { window.alert(result.message); return; }
    this.showSizeHover = result.value;
    this.render();
  }

  private async changeShowSize(showSize: boolean): Promise<void> {
    const result = await this.options.api.workspace.setShowSize(showSize);
    if (!result.ok) { window.alert(result.message); return; }
    this.showSize = result.value;
    this.sizeRequests.clear();
    this.render();
  }

  private async changeShowCountHover(showCountHover: boolean): Promise<void> {
    // Set before await so a second live-preview/save in the settings queue does not re-enter.
    if (this.showCountHover === showCountHover) return;
    this.hideTimestampTooltip();
    this.showCountHover = showCountHover;
    const result = await this.options.api.workspace.setShowCountHover(showCountHover);
    if (!result.ok) {
      window.alert(result.message);
      this.showCountHover = !showCountHover;
      this.render();
      return;
    }
    this.showCountHover = result.value;
    this.render();
  }

  private async changeShowCount(showCount: boolean): Promise<void> {
    // Set before await so overlapping settings-queue calls do not clear in-flight hover counts twice.
    if (this.showCount === showCount) return;
    this.showCount = showCount;
    this.countRequests.clear();
    const result = await this.options.api.workspace.setShowCount(showCount);
    if (!result.ok) {
      window.alert(result.message);
      this.showCount = !showCount;
      this.render();
      return;
    }
    this.showCount = result.value;
    this.countRequests.clear();
    this.render();
  }

  private async changeShowCreatedAt(showCreatedAt: boolean): Promise<void> {
    const result = await this.options.api.workspace.setShowCreatedAt(showCreatedAt);
    if (!result.ok) {
      window.alert(result.message);
      this.render();
      return;
    }
    this.showCreatedAt = result.value;
    this.render();
  }

  private async changeShowUpdatedAt(showUpdatedAt: boolean): Promise<void> {
    const result = await this.options.api.workspace.setShowUpdatedAt(showUpdatedAt);
    if (!result.ok) {
      window.alert(result.message);
      this.render();
      return;
    }
    this.showUpdatedAt = result.value;
    this.render();
  }

  private async changeShowTimestampHover(showTimestampHover: boolean): Promise<void> {
    this.hideTimestampTooltip();
    const result = await this.options.api.workspace.setShowTimestampHover(showTimestampHover);
    if (!result.ok) {
      window.alert(result.message);
      this.render();
      return;
    }
    this.showTimestampHover = result.value;
    this.render();
  }

  private async changeShowDotEntries(showDotEntries: boolean): Promise<void> {
    const result = await this.options.api.workspace.setShowDotEntries(showDotEntries);
    if (!result.ok) {
      window.alert(result.message);
      this.render();
      return;
    }
    this.showDotEntries = result.value;
    this.countRequests.clear();
    this.render();
  }

  private writeWorkspaceDragPayload(dataTransfer: DataTransfer | null | undefined, paths: readonly string[]): void {
    if (!dataTransfer) return;
    dataTransfer.setData('text/plain', paths[0] ?? '');
    const filePaths = paths.filter((relativePath) => {
      const entry = this.findEntry(relativePath);
      return !entry || entry.kind === 'file' || entry.kind === 'symlink';
    });
    if (filePaths.length > 0) {
      dataTransfer.setData(EASYVIEW_WORKSPACE_PATHS_MIME, serializeEasyViewWorkspacePaths(filePaths));
    }
  }

  private findEntry(relativePath: string): WorkspaceEntry | undefined {
    for (const entries of this.entriesByDirectory.values()) {
      const found = entries.find((entry) => entry.relativePath === relativePath);
      if (found) return found;
    }
    return undefined;
  }

  private attachDragHandlers(row: HTMLElement, entry: WorkspaceEntry): void {
    row.draggable = true;
    row.addEventListener('dragstart', (event) => {
      this.dragRelativePath = entry.relativePath;
      this.dragRelativePaths = resolveWorkspaceTreeDragSources(this.orderedSelection(), entry.relativePath);
      this.writeWorkspaceDragPayload(event.dataTransfer, this.dragRelativePaths);
      event.dataTransfer!.effectAllowed = 'copyMove';
      row.classList.add('is-dragging');
      this.clearDropVisuals();
    });
    row.addEventListener('dragend', () => {
      this.dragRelativePath = null;
      this.dragRelativePaths = [];
      row.classList.remove('is-dragging');
      this.clearDropVisuals();
    });
    row.addEventListener('dragover', (event) => {
      const external = isExternalWorkspaceFileDrag(event.dataTransfer, this.dragRelativePath !== null);
      if (!external && (!this.dragRelativePath || this.dragRelativePath === entry.relativePath)) return;
      const target = this.resolveDropTarget(row, event, external);
      if (!target) {
        this.clearDropVisuals();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer!.dropEffect = external ? 'copy' : 'move';
      this.dropIntent = { targetRelativePath: entry.relativePath, target };
      this.renderDropVisuals(target);
    });
    row.addEventListener('dragleave', (event) => {
      const related = event.relatedTarget;
      if (related instanceof Node && row.contains(related)) return;
      if (this.dropIntent?.targetRelativePath === entry.relativePath) {
        this.clearDropVisuals();
      }
    });
    row.addEventListener('drop', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const external = isExternalWorkspaceFileDrag(event.dataTransfer, this.dragRelativePath !== null);
      const intent = this.dropIntent;
      const target = intent?.targetRelativePath === entry.relativePath
        ? intent.target
        : this.resolveDropTarget(row, event, external);
      this.clearDropVisuals();
      if (!target) return;
      if (external && event.dataTransfer) {
        void this.importExternalDrop(
          event.dataTransfer,
          target.kind === 'into' ? target.relativePath : target.placement.parentRelativePath,
        );
        return;
      }
      const fallback = event.dataTransfer?.getData('text/plain');
      const sources = this.dragRelativePaths.length > 0 ? this.dragRelativePaths : fallback ? [fallback] : [];
      if (sources.length === 0) return;
      void this.handleDrop(sources, target);
    });
  }

  private treeRows(): HTMLElement[] {
    return [...this.options.container.querySelectorAll<HTMLElement>('.workspace-tree .workspace-entry')];
  }

  private resolveDropTarget(row: HTMLElement, event: DragEvent, external: boolean): WorkspaceTreeDropTarget | null {
    const rows = this.treeRows();
    const rect = row.getBoundingClientRect();
    const kind = (row.dataset.kind ?? 'file') as WorkspaceEntry['kind'];
    return resolveWorkspaceTreeDropTarget({
      rows: rows.map((element) => ({
        relativePath: element.dataset.relativePath ?? '',
        kind: (element.dataset.kind ?? 'file') as WorkspaceEntry['kind'],
      })),
      index: rows.indexOf(row),
      zone: resolveWorkspaceTreeRowDropZone(kind, event.clientY, rect.top, rect.height),
      pointerDepth: workspaceTreeDepthFromPointer(event.clientX - rect.left),
      draggedRelativePaths: external ? [] : this.dragRelativePaths,
    });
  }

  private renderDropVisuals(target: WorkspaceTreeDropTarget): void {
    this.options.container.querySelectorAll('.workspace-entry.is-drop-into').forEach((node) => {
      node.classList.remove('is-drop-into');
    });
    if (!this.dropIndicator) {
      this.dropIndicator = document.createElement('div');
      this.dropIndicator.className = 'workspace-drop-indicator';
      this.options.container.appendChild(this.dropIndicator);
    }
    const rows = this.treeRows();

    if (target.kind === 'into') {
      this.dropIndicator.classList.remove('is-visible');
      rows.find((element) => element.dataset.relativePath === target.relativePath)?.classList.add('is-drop-into');
      return;
    }

    const lineRow = rows[target.lineRowIndex];
    const tree = this.options.container.querySelector('.workspace-tree');
    if (!lineRow || !tree) return;
    const containerRect = this.options.container.getBoundingClientRect();
    const rowRect = lineRow.getBoundingClientRect();
    const treeRect = tree.getBoundingClientRect();
    // The line starts at the target level's indent so the user can see which folder receives the drop.
    const left = rowRect.left - containerRect.left + workspaceTreeDropLineOffset(target.placement.depth);
    const right = treeRect.left - containerRect.left + tree.clientWidth - 8;
    const edge = target.lineEdge === 'top' ? rowRect.top : rowRect.bottom;
    this.dropIndicator.style.left = `${Math.max(0, left)}px`;
    this.dropIndicator.style.width = `${Math.max(24, right - left)}px`;
    this.dropIndicator.style.top = `${edge - containerRect.top - 1}px`;
    this.dropIndicator.classList.add('is-visible');
  }

  private clearDropVisuals(): void {
    window.clearTimeout(this.dropHoverExpandTimer);
    this.dropHoverExpandTimer = undefined;
    this.dropIntent = null;
    this.options.container.querySelectorAll('.workspace-entry.is-drop-into, .workspace-entry.is-drop-target').forEach((node) => {
      node.classList.remove('is-drop-into', 'is-drop-target');
    });
    if (this.dropIndicator) this.dropIndicator.classList.remove('is-visible');
  }

  private readonly handleContainerDragOver = (event: DragEvent): void => {
    if (!this.state?.rootPath || !isExternalWorkspaceFileDrag(event.dataTransfer, this.dragRelativePath !== null)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };

  private readonly handleContainerDrop = (event: DragEvent): void => {
    if (!this.state?.rootPath || !event.dataTransfer) return;
    if (!isExternalWorkspaceFileDrag(event.dataTransfer, this.dragRelativePath !== null)) return;
    event.preventDefault();
    this.clearDropVisuals();
    void this.importExternalDrop(event.dataTransfer, this.currentDirectory);
  };

  private async importExternalDrop(dataTransfer: DataTransfer, targetParentRelativePath: string): Promise<void> {
    if (!this.state?.rootPath) return;
    const sources = await collectWorkspaceExternalDropSources(dataTransfer);
    const items = sources.items.map((item) => ({
      kind: item.kind,
      relativePath: item.relativePath,
      ...(item.bytes ? { dataBase64: bytesToBase64(item.bytes) } : {}),
    }));
    if (sources.sourcePaths.length === 0 && sources.sourceUris.length === 0 && items.length === 0) return;
    const result = await this.options.api.workspace.importExternal({
      targetParentRelativePath,
      sourcePaths: sources.sourcePaths,
      sourceUris: sources.sourceUris,
      items,
    });
    if (!result.ok) {
      window.alert(result.message);
      return;
    }
    this.selectedRelativePath = result.value.relativePath;
    this.selectedRelativePaths = new Set([result.value.relativePath]);
    this.selectionAnchorRelativePath = result.value.relativePath;
    if (targetParentRelativePath && this.state) {
      const expanded = new Set(this.state.expandedRelativePaths);
      expanded.add(targetParentRelativePath);
      this.updateState({ expandedRelativePaths: [...expanded] });
    }
    await this.refreshChanged([targetParentRelativePath]);
    this.render();
  }

  private async handleDrop(
    sourceRelativePaths: string[],
    dropTarget: WorkspaceTreeDropTarget,
  ): Promise<void> {
    const targetParent = dropTarget.kind === 'into' ? dropTarget.relativePath : dropTarget.placement.parentRelativePath;
    if (sourceRelativePaths.some((source) => targetParent === source || targetParent.startsWith(`${source}/`))) {
      window.alert(tExplorer('moveIntoSelf'));
      return;
    }
    // Dropping onto the folder that already holds an item leaves that item where it is.
    const sources = dropTarget.kind === 'into'
      ? sourceRelativePaths.filter((source) => parentRelativePath(source) !== targetParent)
      : sourceRelativePaths;
    if (sources.length === 0) return;
    const siblingNames = (this.entriesByDirectory.get(targetParent) ?? []).map((entry) => entry.name);
    const gapBeforeName = dropTarget.kind === 'gap' ? workspaceTreeGapBeforeName(dropTarget.placement, siblingNames) : undefined;
    if (sources.length === 1 && parentRelativePath(sources[0]) === targetParent) {
      await this.reorderBefore(targetParent, sources[0].split('/').at(-1)!, gapBeforeName);
      return;
    }

    const movedNames: string[] = [];
    const movedPaths: string[] = [];
    const changedParents = new Set([targetParent]);
    for (const source of sources) {
      const sourceParent = parentRelativePath(source);
      if (sourceParent === targetParent) {
        movedNames.push(source.split('/').at(-1)!);
        movedPaths.push(source);
        continue;
      }
      const result = await this.options.api.workspace.move({ relativePath: source, targetParentRelativePath: targetParent });
      if (!result.ok) {
        window.alert(result.message);
        break;
      }
      changedParents.add(sourceParent);
      movedNames.push(result.value.name);
      movedPaths.push(result.value.relativePath);
    }

    if (movedNames.length > 0 && (this.sortMode === 'custom' || (await this.options.api.workspace.setSortMode('custom')).ok)) {
      this.sortMode = 'custom';
      const moved = new Set(movedNames);
      // The drop slot may sit next to a dragged item; anchor on the first sibling that stays put.
      let anchorIndex = gapBeforeName === undefined ? -1 : siblingNames.indexOf(gapBeforeName);
      while (anchorIndex >= 0 && anchorIndex < siblingNames.length && moved.has(siblingNames[anchorIndex])) anchorIndex += 1;
      const beforeName = anchorIndex >= 0 ? siblingNames[anchorIndex] : undefined;
      const allNames = [...siblingNames, ...movedNames.filter((name) => !siblingNames.includes(name))];
      for (const movedName of movedNames) {
        const result = await this.options.api.workspace.reorder({
          parentRelativePath: targetParent,
          movedName,
          siblingNames: allNames,
          beforeName,
        });
        if (!result.ok) {
          window.alert(result.message);
          break;
        }
      }
    }
    if (movedPaths.length > 0) {
      this.selectedRelativePaths = new Set(movedPaths);
      this.selectedRelativePath = movedPaths[0];
      this.selectionAnchorRelativePath = movedPaths[0];
    }
    if (targetParent && this.state && !this.state.expandedRelativePaths.includes(targetParent)) {
      this.updateState({ expandedRelativePaths: [...this.state.expandedRelativePaths, targetParent] });
    }
    await this.refreshChanged([...changedParents]);
  }

  /** `beforeName` undefined appends to the end of the folder. */
  private async reorderBefore(parentRelativePathValue: string, movedName: string, beforeName: string | undefined): Promise<void> {
    if (movedName === beforeName) return;
    const siblings = (this.entriesByDirectory.get(parentRelativePathValue) ?? []).map((entry) => entry.name);
    // Dropping right after itself (or at the end while already last) keeps the current order.
    const index = siblings.indexOf(movedName);
    if (index >= 0 && siblings[index + 1] === beforeName) return;
    if (this.sortMode !== 'custom') {
      const sortResult = await this.options.api.workspace.setSortMode('custom');
      if (!sortResult.ok) {
        window.alert(sortResult.message);
        return;
      }
      this.sortMode = 'custom';
    }
    const result = await this.options.api.workspace.reorder({
      parentRelativePath: parentRelativePathValue,
      movedName,
      siblingNames: siblings,
      beforeName,
    });
    if (!result.ok) {
      window.alert(result.message);
      return;
    }
    await this.loadDirectory(parentRelativePathValue);
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((value) => {
    binary += String.fromCharCode(value);
  });
  return btoa(binary);
}

function workspaceRelativePath(rootPath: string, targetPath: string): string | null {
  const root = rootPath.replace(/[\\/]+$/, '').replace(/\\/g, '/');
  const target = targetPath.replace(/\\/g, '/');
  if (!target.startsWith(`${root}/`)) return null;
  return target.slice(root.length + 1);
}
