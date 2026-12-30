/**
 * EasyView_Md Webview Entry Point
 *
 * Thin host shell: creates Extensions + EditorCore, handles VS Code messaging and UI.
 * All ProseMirror logic is in Extensions and EditorCore.
 */

import { NodeSelection } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { undo, redo, undoDepth, redoDepth, isHistoryTransaction } from 'prosemirror-history';
import { undo as cmUndo, redo as cmRedo, undoDepth as cmUndoDepth, redoDepth as cmRedoDepth } from '@codemirror/commands';
import { goToNextCell } from 'prosemirror-tables';

import { EditorCore } from './editor/EditorCore';

// Extensions
import { KeyboardOverridesExtension } from './extensions/behavior/keyboard-overrides/KeyboardOverridesExtension';
import { ListsExtension } from './extensions/blocks/lists/ListsExtension';
import { SmartTextExtension } from './extensions/behavior/smart-text/SmartTextExtension';
import { MarksExtension } from './extensions/inline/marks/MarksExtension';
import { HeadingExtension } from './extensions/blocks/heading/HeadingExtension';
import { BlockquoteExtension } from './extensions/blocks/blockquote/BlockquoteExtension';
import { CodeBlockExtension } from './extensions/blocks/code-block/CodeBlockExtension';
import { NoticeExtension } from './extensions/blocks/notice/NoticeExtension';
import { HorizontalRuleExtension } from './extensions/blocks/horizontal-rule/HorizontalRuleExtension';
import { TableExtension } from './extensions/blocks/table/TableExtension';
import { setFirstRowStickyDefault } from './extensions/blocks/table/TablePreferences';
import type { ImagePasteRequest, PastedImage } from './editor/ImagePaste';
import { ImageExtension } from './extensions/inline/image/ImageExtension';
import { MermaidExtension } from './extensions/blocks/mermaid/MermaidExtension';
import { PlantUmlExtension } from './extensions/blocks/plantuml/PlantUmlExtension';
import { ExternalDiagramExtension } from './extensions/blocks/external-diagram/ExternalDiagramExtension';
import { FrontmatterExtension } from './extensions/blocks/frontmatter/FrontmatterExtension';
import { DetailsExtension } from './extensions/blocks/details/DetailsExtension';
import { HtmlBlockExtension } from './extensions/blocks/html-block/HtmlBlockExtension';
import { DrawioExtension } from './extensions/integrations/drawio/DrawioExtension';
import { MathExtension } from './extensions/inline/math/MathExtension';
import { FootnotesExtension } from './extensions/inline/footnotes/FootnotesExtension';
import { InlineDiffExtension } from './extensions/inline/inline-diff/InlineDiffExtension';
import { DescriptionListExtension } from './extensions/blocks/description-list/DescriptionListExtension';
import { TocExtension } from './extensions/blocks/toc/TocExtension';
import { VideoAudioExtension } from './extensions/inline/video-audio/VideoAudioExtension';
import { EmojiExtension } from './extensions/inline/emoji/EmojiExtension';
import { BlockDragExtension } from './extensions/behavior/block-drag/BlockDragExtension';
import { SlashMenuExtension } from './extensions/behavior/slash-menu/SlashMenuExtension';
import { FindReplaceExtension } from './extensions/behavior/find-replace/FindReplaceExtension';
import { BlockEdgeCursorExtension } from './extensions/behavior/block-edge-cursor/BlockEdgeCursorExtension';
import { InlineCursorExtension } from './extensions/behavior/inline-cursor/InlineCursorExtension';
import { EditorCaretExtension } from './extensions/behavior/editor-caret/EditorCaretExtension';
import { MarkBoundaryExtension } from './extensions/behavior/mark-boundary/MarkBoundaryExtension';
import { TrailingNodeExtension } from './extensions/behavior/trailing-node/TrailingNodeExtension';
import { PlaceholderExtension } from './extensions/behavior/placeholder/PlaceholderExtension';
import { ClipboardExtension } from './extensions/behavior/clipboard/ClipboardExtension';
import {
  AiChangesExtension,
  GIT_CHANGE_META,
  refreshAiChangeMarkers,
} from './extensions/integrations/ai-changes/AiChangesExtension';
import { initContextMenu } from './ui/ContextMenu';
import { tContextMenu } from './ui/contextMenu.i18n';
import { createPasteParser, extractTextblockLineMap, extractBlockLineMap } from './editor/lib/MarkdownParser';
import { stripSettingsComment } from '@easyview/markdown-core/editor-settings';
import { LazyExportController } from './controllers/lazyExportController';
import { SourceModeController, sourceModeShortcutTarget } from './controllers/SourceModeController';
import { LayoutController } from './controllers/LayoutController';
import { ChangeViewController } from './controllers/ChangeViewController';
import { ExternalFollowController } from './controllers/ExternalFollowController';
import { ShortcutController } from './controllers/ShortcutController';
import { EditorBootstrap } from './controllers/EditorBootstrap';

// UI
import { FloatingToolbar } from './extensions/behavior/toolbar/ToolbarFloating';
import { TABLE_CELL_POPUP_CLOSE_EVENT, TABLE_CELL_POPUP_OPEN_EVENT } from './extensions/blocks/table/TableCellContentPopup';
import { createToolbarButtons } from './extensions/behavior/toolbar/ToolbarButtons';
import { LinkEditPopup } from './extensions/behavior/toolbar/ToolbarLinkPopup';
import { ImageToolbar } from './extensions/inline/image/ImageToolbar';
import { FindAndReplacePanel } from './extensions/behavior/find-replace/FindReplacePanel';
import { TableOfContents } from './extensions/blocks/heading/TableOfContents';
import { createSourceEditor } from './editor/SourceEditor';
import { DualModeHistory } from './editor/DualModeHistory';
import { EditOperationLog } from './editor/EditOperationLog';
import { describeProseMirrorTransaction, describeSourceDocChange } from './editor/describeEditOperation';
import { createFileHeader, type EasyViewAccentTheme, type ToolbarShortcutAction, type ToolbarShortcutConfig } from './ui/FileHeader';
export type { EasyViewAccentTheme } from './ui/FileHeader';
import type { EditorAppearanceStore } from './ui/EditorAppearance';
export { EditorAppearanceStore, applyEditorAppearance, type EditorAppearanceState } from './ui/EditorAppearance';
export { AI_CHAT_ICON_HTML } from './ui/aiChatIcon';
export {
  OVERLAY_SCROLLBAR_SCROLLING_CLASS,
  installOverlayScrollbarReveal,
} from './ui/overlayScrollbarReveal';
import { installOverlayScrollbarReveal } from './ui/overlayScrollbarReveal';
import { HistoryPanel } from './ui/HistoryPanel';
import { createStickyNoteModal } from './ui/StickyNoteModal';
import { createLazyTerminalModal, type TerminalAppearance, type TerminalModal } from './ui/lazyTerminalModal';
import { createLazyAiChatPanel } from './ui/lazyAiChatPanel';
export { createLazyAiChatPanel, type AiChatPanel } from './ui/lazyAiChatPanel';
import type { EditorHostTransport, EditorSourceDocumentRequest, GitRefreshStatus, HostToEditorMessage } from '@easyview/contracts';
import { EditorSyncAdapter } from './sync/editorSyncAdapter';
import type { EasyViewEditorHostActions } from './hosts/host-actions';
export type { EasyViewEditorHostActions } from './hosts/host-actions';
export { browserLinkFromEvent } from './ui/browserLinkTarget';
import { handleHostMessageSideEffect } from './hostMessageRouter';
import { tEditorCore } from './editorCore.i18n';
import { createEditorDomContext, type EasyViewEditorRoot } from './runtime/editorDomContext';

export interface EasyViewEditorOptions {
  host: EditorHostTransport;
  initialMessage?: HostToEditorMessage;
  hostActions?: EasyViewEditorHostActions;
  uiMode?: 'standard' | 'desktop';
  /**
   * MD top bar without the filename (toolbar fills the strip, centered).
   * Defaults to true when `uiMode === 'desktop'`. VS Code/Cursor plugin sets this
   * so the tab title owns the name and the toolbar gets the full header row.
   */
  toolbarOnly?: boolean;
  outlinePosition?: 'left' | 'right';
  aiChatContainer?: HTMLElement | null;
  /**
   * `host` — the shell owns the AI panel (desktop). This editor only mirrors chrome
   * state and exposes document accessors; it does not mount its own chat UI.
   * `editor` — the default: each editor instance mounts and owns its AI panel.
   */
  aiChatOwnership?: 'editor' | 'host';
  /** DOM subtree owned by this editor instance. Defaults to the current document. */
  root?: EasyViewEditorRoot;
  /** Product appearance owned by the host; omitted for a standalone webview. */
  appearance?: EditorAppearanceStore;
}

export type EasyViewEditorCommand =
  | 'toggleOutline' | 'toggleSourceMode' | 'toggleFullWidth' | 'toggleTableWrap'
  | 'toggleViewChanges' | 'toggleTheme'
  | 'zoomIn' | 'zoomOut' | 'resetZoom' | 'scrollTop' | 'scrollBottom'
  | 'toggleHeadingCollapse' | 'toggleHistory' | 'toggleStickyNote' | 'toggleAiChat' | 'openTerminal'
  | 'stageFile' | 'openCommit' | 'syncGit' | 'exportHtmlLight' | 'exportHtmlDark'
  | 'exportPdfLight' | 'exportPdfDark' | 'exportDocx' | 'findReplace';

export interface EasyViewEditorUiState {
  sourceMode: boolean;
  outlineVisible: boolean;
  aiChatVisible: boolean;
  fullWidth: boolean;
  tableWrap: boolean;
  viewChanges: boolean;
}

export type EasyViewThemeMode = 'light' | 'gray' | 'dark';

export interface EasyViewEditorThemeState {
  mode: EasyViewThemeMode;
  depth: number;
}

export interface EasyViewEditorInstance {
  executeCommand(command: EasyViewEditorCommand): void;
  setDirty?(dirty: boolean): void;
  setOutlineVisible(visible: boolean): void;
  setAiChatVisible(visible: boolean): void;
  /** Desktop shell-owned terminal panel. No-op when this editor owns its terminal modal. */
  setTerminalVisible?(visible: boolean): void;
  addWorkspaceFileRefs(relativePaths: string[]): void;
  /** Current markdown body for a host-owned AI panel (Agent edits). */
  getDocumentContent(): string;
  getDocumentFilePath(): string;
  getDocumentFileName(): string;
  applyDocumentEdit(content: string): void | Promise<void>;
  getUiState(): EasyViewEditorUiState;
  subscribeUiState(listener: (state: EasyViewEditorUiState) => void): { unsubscribe(): void };
  setOutlineWidth(width: number): void;
  setOutlinePosition(position: 'left' | 'right'): void;
  getThemeState(): EasyViewEditorThemeState;
  setThemeMode(mode: EasyViewThemeMode): void;
  setThemeDepth(depth: number): void;
  getAccentTheme(): EasyViewAccentTheme;
  setAccentTheme(theme: EasyViewAccentTheme): void;
  setDocumentActive(active: boolean): void;
  dispose(): void;
}

/** Creates one editor instance for the current document/page. */
export function createEasyViewEditor({ host, initialMessage, hostActions = {}, uiMode = 'standard', toolbarOnly, outlinePosition = 'left', aiChatContainer = null, aiChatOwnership = 'editor', root = document, appearance }: EasyViewEditorOptions): EasyViewEditorInstance {
  const dom = createEditorDomContext(root);

  if (host.capabilities.sourceMode === 'native' && !hostActions.openSourceDocument) {
    throw new Error('Native source mode requires the host openSourceDocument action');
  }
  if (host.capabilities.shortcutPersistence && !hostActions.persistOpenEditorShortcut) {
    throw new Error('Shortcut persistence requires the host persistOpenEditorShortcut action');
  }

  let disposed = false;
  const imagePasteTasks = new Set<Promise<void>>();
  const imagePasteRequests = new Map<string, { resolve(image: PastedImage): void; reject(error: Error): void }>();
  let readyRetryTimer: ReturnType<typeof setInterval> | null = null;
  let readyRetryStopTimer: ReturnType<typeof setTimeout> | null = null;
  let globalEditorView: EditorView | null = null;

  // ─── State ──────────────────────────────────────────────────────────────────

let currentContent = '';
let currentFilePath = '';
let documentActive = true;
let autoFollowExternalEdits = true;
let gitBaseContent = '';
let gitHasChanges = false;
let gitRefreshStatus: GitRefreshStatus = 'ready';
let changeViewController: ChangeViewController | null = null;
let externalFollowController: ExternalFollowController | null = null;
// View Change is a per-document selection and must survive reused webviews.
const rememberedChangeViewByPath = new Map<string, boolean>();
let suppressChangeViewPersist = false;
let restoreRememberedChangeView: () => void = () => undefined;
let isFullWidth = true;
let isTocVisible = false; // TOC sidebar starts closed; keep button state in sync
let isTableWrap = false; // default: disabled
let isSourceMode = false;
let getThemeStateImpl: () => EasyViewEditorThemeState = () => ({ mode: 'light', depth: 0.5 });
let setThemeDepthImpl: (depth: number) => void = () => undefined;
let setThemeModeImpl: (mode: EasyViewThemeMode) => void = () => undefined;
let getAccentThemeImpl: () => EasyViewAccentTheme = () => 'default';
let setAccentThemeImpl: (theme: EasyViewAccentTheme) => void = () => undefined;
let setDocumentActiveImpl: (active: boolean) => void = (active) => { documentActive = active; };
let setOutlineVisibleImpl: (visible: boolean) => void = (visible) => { isTocVisible = visible; };
let currentOutlinePosition = outlinePosition;
let setOutlinePositionImpl: (position: 'left' | 'right') => void = (position) => { currentOutlinePosition = position; };
const uiStateListeners = new Set<(state: EasyViewEditorUiState) => void>();
let executeCommandImpl: (command: EasyViewEditorCommand) => void = () => undefined;
let setDirtyImpl: (dirty: boolean) => void = () => undefined;
let pendingAiChatVisible = false;
let isAiChatOpen = (): boolean => pendingAiChatVisible;
let setAiChatVisibleImpl: (visible: boolean) => void = (visible) => { pendingAiChatVisible = visible; };
let setTerminalVisibleImpl: (visible: boolean) => void = () => undefined;
let addWorkspaceFileRefsImpl: (relativePaths: string[]) => void = () => undefined;
let getDocumentContentImpl: () => string = () => currentContent;
let getDocumentFilePathImpl: () => string = () => currentFilePath;
let getDocumentFileNameImpl: () => string = () => currentFilePath.split('/').pop() || '';
let applyDocumentEditImpl: (content: string) => void | Promise<void> = () => undefined;
  const getUiState = (): EasyViewEditorUiState => ({
  sourceMode: isSourceMode,
  outlineVisible: isTocVisible,
  aiChatVisible: isAiChatOpen(),
  fullWidth: isFullWidth,
  tableWrap: isTableWrap,
  viewChanges: Boolean(changeViewController?.isActive()),
});
const notifyUiState = (): void => {
  const state = getUiState();
  uiStateListeners.forEach((listener) => listener(state));
  const documentId = editorSync?.documentId;
  if (documentId) {
    host.postMessage({
      type: 'updateUiState',
      documentId,
      state: {
        sourceMode: state.sourceMode,
        tocVisible: state.outlineVisible,
        fullWidth: state.fullWidth,
        tableWrap: state.tableWrap,
        viewChanges: state.viewChanges,
      },
    });
  }
};
let canPostEditsToHost = false;
let editorSync: EditorSyncAdapter | null = null;
let sourceEditor: ReturnType<typeof createSourceEditor> | null = null;
let sourceModeController: SourceModeController | null = null;
const openSourceDocument = (): void => { sourceModeController?.openSourceDocument(); };
const toggleSourceMode = (): void => {
  const run = (): void => {
    if (disposed) return;
    if (sourceModeShortcutTarget(host.capabilities.sourceMode) === 'native-document') openSourceDocument();
    else sourceModeController?.toggleSourceMode();
  };
  if (imagePasteTasks.size === 0) {
    run();
    return;
  }
  const pending = Promise.all(imagePasteTasks).then(() => undefined);
  const timeout = new Promise<void>((resolve) => { setTimeout(resolve, 8000); });
  void Promise.race([pending, timeout]).catch(() => undefined).finally(run);
};
const openPreferredSourceMode = (): void => { toggleSourceMode(); };
let terminalAppearance: TerminalAppearance = {};
const dualHistory = new DualModeHistory();
const editOperationLog = new EditOperationLog();
let _skipDualHistoryRecord = false;
let _hasEditedInCurrentMode = false;
let _modeEntryContent = ''; // content snapshot when entering current mode
let toolbarShortcuts: ToolbarShortcutConfig = {
  openWithEasyView: 'Alt+E',
  toggleToc: 'Alt+W',
  toggleFullWidth: 'Alt+A',
  toggleTableWrap: 'Alt+D',
  toggleExternalFollow: 'Alt+F',
  toggleTheme: 'Alt+R',
  toggleTerminal: 'Alt+T',
  toggleStickyNote: 'Alt+N',
  toggleAiChat: 'Alt+I',
  openSourceMode: 'Alt+Q',
  toggleViewChanges: 'Alt+V',
  copyOutlinePath: 'Alt+Shift+O',
  copyFullPath: 'Alt+Shift+P',
  stageFile: 'Alt+S',
  commitFile: 'Alt+C',
  scrollTop: 'Alt+ArrowUp',
  scrollBottom: 'Alt+ArrowDown',
};

interface StickyNoteFacade {
  open: () => void;
  close: () => void;
  toggle: () => void;
  setDocumentContent: (content: string) => void;
  isOpen: () => boolean;
  destroy: () => void;
}

function createNoopStickyNote(): StickyNoteFacade {
  return {
    open() {},
    close() {},
    toggle() {},
    setDocumentContent() {},
    isOpen() {
      return false;
    },
    destroy() {},
  };
}

function normalizeShortcutKeyLabel(value: string): string {
  const lower = value.trim().toLowerCase();
  if (!lower) return '';
  if (lower === 'up' || lower === 'arrowup') return 'ArrowUp';
  if (lower === 'down' || lower === 'arrowdown') return 'ArrowDown';
  if (lower === 'left' || lower === 'arrowleft') return 'ArrowLeft';
  if (lower === 'right' || lower === 'arrowright') return 'ArrowRight';
  if (lower === 'space' || lower === ' ') return 'Space';
  if (/^f\d{1,2}$/i.test(lower)) return lower.toUpperCase();
  if (lower.length === 1) return lower.toUpperCase();
  return value[0].toUpperCase() + value.slice(1).toLowerCase();
}

function parseShortcut(shortcut: string): {
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
} | null {
  const raw = shortcut.trim();
  if (!raw) return null;
  const parts = raw
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const parsed = {
    ctrl: false,
    meta: false,
    alt: false,
    shift: false,
    key: '',
  };
  for (const partRaw of parts) {
    const part = partRaw.toLowerCase();
    if (part === 'ctrl' || part === 'control') {
      parsed.ctrl = true;
      continue;
    }
    if (part === 'meta' || part === 'cmd' || part === 'command') {
      parsed.meta = true;
      continue;
    }
    if (part === 'alt' || part === 'option') {
      parsed.alt = true;
      continue;
    }
    if (part === 'shift') {
      parsed.shift = true;
      continue;
    }
    parsed.key = normalizeShortcutKeyLabel(partRaw);
  }
  return parsed.key ? parsed : null;
}

function eventMatchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  const parsed = parseShortcut(shortcut);
  if (!parsed) return false;

  const code = event.code || '';
  const codeKeyMap: Record<string, string> = {
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backquote: '`',
    Space: 'Space',
    Tab: 'Tab',
    Enter: 'Enter',
    Escape: 'Escape',
    Delete: 'Delete',
    Backspace: 'Backspace',
  };
  let key = '';
  if (code.startsWith('Key') && code.length === 4) {
    key = code.slice(3).toUpperCase();
  } else if (code.startsWith('Digit') && code.length === 6) {
    key = code.slice(5);
  } else if (code.startsWith('Numpad') && code.length > 6) {
    const np = code.slice(6);
    const npMap: Record<string, string> = {
      Divide: '/',
      Multiply: '*',
      Subtract: '-',
      Add: '+',
      Decimal: '.',
      Enter: 'Enter',
    };
    key = npMap[np] ?? (np.length === 1 ? np : `Numpad${np}`);
  } else if (codeKeyMap[code]) {
    key = codeKeyMap[code];
  } else {
    const fallback = event.key === ' ' ? 'Space' : event.key;
    key = normalizeShortcutKeyLabel(fallback);
  }
  return (
    event.ctrlKey === parsed.ctrl &&
    event.metaKey === parsed.meta &&
    event.altKey === parsed.alt &&
    event.shiftKey === parsed.shift &&
    key === parsed.key
  );
}

function matchesToolbarShortcut(event: KeyboardEvent, action: ToolbarShortcutAction): boolean {
  return eventMatchesShortcut(event, toolbarShortcuts[action] || '');
}

function ensurePlaceholderHorizontalFlowStyles(): void {
  const styleId = 'easyview-placeholder-horizontal-flow';
  if (dom.document.getElementById(styleId)) return;

  const style = dom.document.createElement('style');
  style.id = styleId;
  style.textContent = `
    .ProseMirror .easyview-placeholder-host {
      position: relative;
    }

    .ProseMirror .easyview-placeholder-host::before {
      content: attr(data-placeholder);
      position: absolute;
      left: 0;
      top: 0;
      display: block;
      max-width: calc(100% - 12px);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      overflow-wrap: normal;
      word-break: keep-all;
      writing-mode: horizontal-tb;
      text-orientation: mixed;
      pointer-events: none;
      user-select: none;
      vertical-align: top;
      color: var(--vscode-input-placeholderForeground, #888);
      font-style: italic;
      opacity: 0.6;
      z-index: 0;
    }
  `;
  dom.document.head.appendChild(style);
}

function ensureMinimalGitChangeStyles(): void {
  const styleId = 'easyview-minimal-git-change-styles';
  if (dom.document.getElementById(styleId)) return;

  const style = dom.document.createElement('style');
  style.id = styleId;
  style.textContent = `
    .ProseMirror .block-ai-modified,
    .ProseMirror .block-ai-added,
    .ProseMirror .block-ai-active,
    .ProseMirror .block-ai-fadeout {
      position: relative;
      background: transparent !important;
      background-image: none !important;
      box-shadow: none !important;
      border-left: none !important;
      border-radius: 0 !important;
    }

    .ProseMirror .block-ai-modified::before,
    .ProseMirror .block-ai-added::before,
    .ProseMirror .block-ai-fadeout::before {
      content: none !important;
      display: none !important;
    }

    .ProseMirror .block-ai-active::before {
      content: none !important;
    }

    .ai-left-markers {
      position: fixed;
      width: 2px;
      z-index: 60;
      pointer-events: none;
    }

    .ai-left-marker {
      position: absolute;
      left: 0;
      width: 2px;
      min-height: 6px;
      border-radius: 999px;
      background: var(--vscode-editorWarning-foreground, #f59e0b);
    }

    .ai-left-marker.added {
      background: var(--vscode-gitDecoration-addedResourceForeground, #10b981);
    }

    .ai-left-marker.modified {
      background: var(--vscode-editorWarning-foreground, #f59e0b);
    }

    /* Change-marker visibility cycle (FileHeader button → documentElement dataset). */
    html[data-easyview-change-markers="left"] .ai-scroll-markers,
    html[data-easyview-change-markers="right"] .ai-left-markers,
    html[data-easyview-change-markers="none"] .ai-left-markers,
    html[data-easyview-change-markers="none"] .ai-scroll-markers {
      display: none !important;
    }
  `;
  dom.document.head.appendChild(style);
}

function ensureEditorContentGutterStyles(): void {
  const styleId = 'easyview-editor-content-gutter';
  if (dom.document.getElementById(styleId)) return;

  const style = dom.document.createElement('style');
  style.id = styleId;
  style.textContent = `
    #editor {
      padding-left: 48px !important;
      padding-right: 8px !important;
    }
    #editor.full-width,
    body.full-width #editor {
      padding-left: 48px !important;
      padding-right: 8px !important;
    }
    #source-editor {
      padding-left: 8px !important;
      padding-right: 8px !important;
    }
    .table-scrollable {
      padding-left: 16px !important;
      padding-right: 8px !important;
    }
    #editor:not(.full-width) .ProseMirror .table-wrapper {
      max-width: 100% !important;
    }
  `;
  dom.document.head.appendChild(style);
}

function ensureTableWidthStyles(): void {
  const styleId = 'easyview-table-width-without-minimum';
  if (dom.document.getElementById(styleId)) return;

  const style = dom.document.createElement('style');
  style.id = styleId;
  style.textContent = `
    /* Brighter table borders for better visibility */
    .ProseMirror table {
      border-color: rgba(160, 160, 160, 0.45) !important;
    }
    .ProseMirror th,
    .ProseMirror td {
      border-color: rgba(160, 160, 160, 0.45) !important;
      vertical-align: middle;
    }

    /* Opaque first-row band — same look when idle and when sticky clone is shown. */
    .ProseMirror table > tbody > tr:first-child > th,
    .ProseMirror table > tbody > tr:first-child > td,
    .ProseMirror tr[data-easyview-sticky="true"] > th,
    .ProseMirror tr[data-easyview-sticky="true"] > td,
    .easyview-sticky-table-header th,
    .easyview-sticky-table-header td {
      background: color-mix(
        in srgb,
        var(--vscode-editor-foreground, #cccccc) 7%,
        var(--vscode-editor-background, #1e1e1e)
      ) !important;
      border-bottom: 1px solid rgba(160, 160, 160, 0.45) !important;
    }

    .ProseMirror table > tbody > tr:first-child > .easyview-table-cell-content,
    .ProseMirror tr[data-easyview-sticky="true"] > .easyview-table-cell-content,
    .easyview-sticky-table-header .easyview-table-cell-content {
      background: inherit !important;
    }

    /* Explicit <col> widths are authoritative and must never be enlarged by
       the intrinsic width of text already inside the cell. */
    .ProseMirror table.table-manual-width {
      min-width: 0 !important;
      table-layout: fixed !important;
    }

    .ProseMirror table.table-manual-width th,
    .ProseMirror table.table-manual-width td {
      box-sizing: border-box;
      min-width: 0 !important;
      overflow: hidden;
    }

    /* Nested tables must not contribute min-content width to the host cell.
       Host columns can be dragged arbitrarily small or large; the nested table
       keeps its own width and scrolls horizontally inside the cell. */
    .ProseMirror td .table-wrapper,
    .ProseMirror th .table-wrapper {
      width: 0 !important;
      min-width: 100% !important;
      max-width: 100% !important;
      box-sizing: border-box;
    }

    .ProseMirror td .table-scrollable,
    .ProseMirror th .table-scrollable {
      width: 100%;
      max-width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }

    .ProseMirror .table-wrapper > .table-scrollable {
      padding-top: 26px !important;
      padding-left: 36px !important;
      padding-right: 8px !important;
    }

    .ProseMirror td .table-wrapper > .table-scrollable,
    .ProseMirror th .table-wrapper > .table-scrollable {
      padding-right: 36px !important;
    }

    /* Row markers now live inside .table-scrollable so they follow scroll.
       They stay hidden until the pointer enters the table. */
    .table-wrapper:hover > .table-scrollable > .table-controls > .table-grip,
    .table-wrapper:hover > .table-scrollable > .table-controls > .table-grip-row,
    .table-wrapper:hover > .table-scrollable > .table-controls > .table-add-row {
      opacity: 1;
    }

    .ProseMirror .table-grip {
      width: 14px;
      height: 14px;
      z-index: 6;
    }

    /* A nested table wrapper fills the host cell. Centre the nested table
       itself so extra host-cell width appears as equal side gutters. */
    .ProseMirror td .table-wrapper > .table-scrollable > table,
    .ProseMirror th .table-wrapper > .table-scrollable > table {
      margin-left: auto;
      margin-right: auto;
    }

    /* See TableView.syncStickyHeader(): horizontal table scrollports prevent
       native CSS sticky cells from following the editor's vertical scrollport. */
    .easyview-sticky-table-header {
      position: fixed;
      z-index: 72;
      pointer-events: none;
      overflow: visible;
      background: transparent;
      box-shadow: none;
    }

    /* The normal table grip starts hidden until the pointer enters the table. The sticky copy
       is an always-visible vertical-scroll anchor and remains interactive. */
    .ProseMirror th.easyview-table-header-filterable {
      position: relative;
      padding-right: 22px;
    }

    .easyview-table-filter-btn {
      position: absolute;
      right: 4px;
      top: 50%;
      transform: translateY(-50%);
      width: 16px;
      height: 16px;
      padding: 0;
      border: none;
      border-radius: 3px;
      background: transparent;
      color: var(--vscode-descriptionForeground, #999);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      z-index: 6;
      pointer-events: auto;
      opacity: 0.75;
    }

    .easyview-table-filter-btn:hover,
    .easyview-table-filter-btn.is-active {
      opacity: 1;
      color: var(--vscode-focusBorder, #007fd4);
      background: color-mix(in srgb, var(--vscode-focusBorder, #007fd4) 16%, transparent);
    }

    .easyview-table-row-filtered-out {
      display: none !important;
    }

    .easyview-table-filter-popup {
      position: fixed;
      z-index: 10000;
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: min(360px, 70vh);
      padding: 10px;
      box-sizing: border-box;
      border: 1px solid var(--vscode-widget-border, rgba(128, 128, 128, 0.35));
      border-radius: 6px;
      background: var(--vscode-editorWidget-background, var(--vscode-editor-background, #1e1e1e));
      color: var(--vscode-editorWidget-foreground, var(--vscode-editor-foreground, #ccc));
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    }

    .easyview-table-filter-search {
      width: 100%;
      box-sizing: border-box;
      padding: 4px 8px;
      border: 1px solid var(--vscode-input-border, rgba(128, 128, 128, 0.4));
      border-radius: 4px;
      background: var(--vscode-input-background, #3c3c3c);
      color: var(--vscode-input-foreground, #ccc);
    }

    .easyview-table-filter-actions,
    .easyview-table-filter-footer {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }

    .easyview-table-filter-actions button,
    .easyview-table-filter-footer button {
      border: 1px solid var(--vscode-button-border, transparent);
      border-radius: 4px;
      padding: 3px 8px;
      background: var(--vscode-button-secondaryBackground, #3a3d41);
      color: var(--vscode-button-secondaryForeground, #ccc);
      cursor: pointer;
    }

    .easyview-table-filter-footer button.primary {
      background: var(--vscode-button-background, #0e639c);
      color: var(--vscode-button-foreground, #fff);
    }

    .easyview-table-filter-list {
      overflow: auto;
      flex: 1 1 auto;
      min-height: 80px;
      max-height: 220px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .easyview-table-filter-option {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      cursor: pointer;
      font-size: 12px;
      line-height: 1.4;
    }

    .easyview-table-filter-option span {
      overflow-wrap: anywhere;
    }

    .easyview-sticky-table-grip {
      position: absolute;
      z-index: 8;
      pointer-events: auto;
      opacity: 1 !important;
      border-radius: 50%;
      background: var(--vscode-focusBorder, #007fd4);
      border: none;
      box-sizing: border-box;
      cursor: pointer;
    }

    .easyview-sticky-table-header .easyview-sticky-table {
      border-color: rgba(160, 160, 160, 0.45) !important;
    }

    .easyview-sticky-table-header th,
    .easyview-sticky-table-header td {
      border-color: rgba(160, 160, 160, 0.45) !important;
      font-weight: 500;
      text-transform: none;
      letter-spacing: 0;
      color: var(--vscode-editorWidget-foreground, var(--vscode-editor-foreground));
    }

    /* The fixed clone receives the source table's measured pixel width and
       computed border/cell styles in TableView. Do not force 100% here: that
       would let Chromium redistribute columns and misalign their boundaries. */
    .easyview-sticky-table-header .easyview-sticky-table {
      margin: 0 !important;
    }

    .easyview-sticky-table-header td,
    .easyview-sticky-table-header th {
      text-align: center;
      vertical-align: middle;
    }

    .easyview-sticky-table-header .easyview-table-cell-content {
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      box-sizing: border-box;
      width: 100%;
      height: 100%;
      text-align: center;
      background: inherit;
    }

    /* The clone lives on <body>, outside .ProseMirror, so the editor's paragraph
       reset does not reach it. Without this the browser's default <p> margins
       inflate the cell past the fixed overlay height and clip the header text. */
    .easyview-sticky-table-header .easyview-table-cell-content > * {
      margin: 0;
    }

    .ProseMirror td > .easyview-table-cell-content,
    .ProseMirror th > .easyview-table-cell-content {
      box-sizing: border-box;
      display: block;
      min-width: 0;
      max-width: 100%;
      min-height: 0;
    }

    /* Merged cells use their full rectangle as a flex viewport so short text
       is vertically centred by default, just like normal cells. */
    .ProseMirror td[data-easyview-merged-cell="true"],
    .ProseMirror th[data-easyview-merged-cell="true"] {
      vertical-align: middle !important;
      text-align: left !important;
    }
    .ProseMirror td[data-easyview-merged-cell="true"] > .easyview-table-cell-content,
    .ProseMirror th[data-easyview-merged-cell="true"] > .easyview-table-cell-content {
      display: flex !important;
      flex-direction: column;
      justify-content: center;
      align-items: stretch;
      width: 100% !important;
      min-height: 100%;
      height: 100% !important;
      max-height: none !important;
      overflow: visible !important;
      scrollbar-gutter: auto !important;
      text-align: left !important;
      white-space: normal !important;
      overflow-wrap: anywhere;
      word-break: normal;
    }

    /* A rowspan cell spans several logical rows. Remove its content from the
       table sizing flow so the merged area is governed by those rows rather
       than by a long paragraph, while retaining vertical centring and scroll. */
    .ProseMirror td[data-easyview-rowspan-merged],
    .ProseMirror th[data-easyview-rowspan-merged] {
      position: relative;
    }
    .ProseMirror td[data-easyview-rowspan-merged] > .easyview-table-cell-content,
    .ProseMirror th[data-easyview-rowspan-merged] > .easyview-table-cell-content {
      position: absolute !important;
      inset: 10px 14px !important;
      min-height: 0;
      height: auto !important;
      overflow-y: auto !important;
      overflow-x: auto;
    }

    /* Table cells: tighten list indent so bullets sit closer to the left edge. */
    .ProseMirror td ul,
    .ProseMirror td ol,
    .ProseMirror th ul,
    .ProseMirror th ol {
      padding-left: 12px;
    }

    .ProseMirror td li > ul.checkbox-list,
    .ProseMirror td li > ol,
    .ProseMirror td li > ul,
    .ProseMirror td li[data-type=checkbox_item] > ul,
    .ProseMirror td li[data-type=checkbox_item] > ol,
    .ProseMirror td li[data-type=checkbox_item] > ul.checkbox-list,
    .ProseMirror th li > ul.checkbox-list,
    .ProseMirror th li > ol,
    .ProseMirror th li > ul,
    .ProseMirror th li[data-type=checkbox_item] > ul,
    .ProseMirror th li[data-type=checkbox_item] > ol,
    .ProseMirror th li[data-type=checkbox_item] > ul.checkbox-list {
      padding-left: 12px;
    }

    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content {
      width: 100%;
      min-width: 0;
      max-width: 100%;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      overscroll-behavior-y: auto;
      /* Preserve the normal table-reading flow: ordinary text wraps to the
         explicit column width, then a fixed row-height viewport scrolls
         vertically when its content no longer fits. */
      white-space: normal;
      overflow-wrap: anywhere;
      word-break: normal;
    }

    /* Code remains an intentionally unbreakable payload. If it is wider than
       the resized cell, the cell/code viewport can still scroll horizontally. */
    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content code,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content code {
      white-space: nowrap;
      overflow-wrap: normal;
      word-break: normal;
    }

    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content pre,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content pre,
    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content pre code,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content pre code {
      white-space: pre;
      overscroll-behavior-x: contain;
    }

    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content,
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content,
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content,
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content {
      position: absolute;
      /* Width comes from the left/right insets; an explicit width would make
         right be ignored and push the scrollbar past the cell's clip edge. */
      width: auto;
      min-height: 0;
      max-height: none;
      overflow-y: auto;
      overscroll-behavior: auto;
      scrollbar-gutter: stable;
    }

    /* In fixed-height rows the content node is an absolutely positioned scroll
       viewport and becomes the containing block of the resize handle. The
       handle's default right:-4px would then widen the scrollable area and
       show a horizontal scrollbar once the column has an explicit width. */
    .ProseMirror tr[data-easyview-row-height] .column-resize-handle,
    .ProseMirror td[data-easyview-row-resized] .column-resize-handle,
    .ProseMirror th[data-easyview-row-resized] .column-resize-handle {
      right: 0;
    }

    /* Explicit row heights use the content node as the scroll viewport. The
       native td vertical-align property cannot reposition a full-height
       viewport, so TableCellView marks only short, non-overflowing content for
       scoped flex alignment. Overflow remains top-aligned and scrollable. */
    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content[data-easyview-vertical-alignment="middle"],
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content[data-easyview-vertical-alignment="middle"],
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content[data-easyview-vertical-alignment="middle"],
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content[data-easyview-vertical-alignment="middle"] {
      display: flex;
      flex-direction: column;
      justify-content: center;
    }

    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content[data-easyview-vertical-alignment="bottom"],
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content[data-easyview-vertical-alignment="bottom"],
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content[data-easyview-vertical-alignment="bottom"],
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content[data-easyview-vertical-alignment="bottom"] {
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
    }

    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content[data-easyview-vertical-alignment] > *,
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content[data-easyview-vertical-alignment] > *,
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content[data-easyview-vertical-alignment] > *,
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content[data-easyview-vertical-alignment] > * {
      flex: 0 0 auto;
    }

    /* Keep table scrollbars visually stable. VS Code supplies a darker hover
       slider color by default; use the normal slider color in every state so
       hovering a horizontal or vertical table scrollbar never turns it black. */
    .ProseMirror .table-scrollable {
      scrollbar-color: auto;
      scrollbar-width: auto;
      overflow-anchor: none;
    }

    .ProseMirror .table-scrollable::-webkit-scrollbar {
      width: 3px;
      height: 3px;
    }

    .ProseMirror .table-scrollable::-webkit-scrollbar-track {
      background: transparent;
    }

    .ProseMirror .table-scrollable::-webkit-scrollbar-thumb {
      background: transparent;
      border-radius: 2px;
    }

    .ProseMirror .table-scrollable:hover::-webkit-scrollbar-thumb,
    .ProseMirror .table-scrollable.is-scrolling::-webkit-scrollbar-thumb,
    .ProseMirror .table-scrollable:hover::-webkit-scrollbar-thumb:hover,
    .ProseMirror .table-scrollable.is-scrolling::-webkit-scrollbar-thumb:hover,
    .ProseMirror .table-scrollable:hover::-webkit-scrollbar-thumb:active,
    .ProseMirror .table-scrollable.is-scrolling::-webkit-scrollbar-thumb:active {
      background: var(--vscode-scrollbarSlider-background, rgba(128, 128, 128, 0.3));
    }

    /* A scrollable cell shows a very thin scrollbar only while the pointer is
       over it. The inherited standard scrollbar-color/width of the editor
       scroll area would override ::-webkit-scrollbar, so reset them. */
    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content,
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content,
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content,
    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content,
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content {
      scrollbar-color: auto;
      scrollbar-width: auto;
      overflow-anchor: none;
    }

    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content::-webkit-scrollbar,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content::-webkit-scrollbar,
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content::-webkit-scrollbar,
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content::-webkit-scrollbar,
    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content::-webkit-scrollbar,
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content::-webkit-scrollbar {
      width: 3px;
      height: 3px;
    }

    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content::-webkit-scrollbar-track,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content::-webkit-scrollbar-track,
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content::-webkit-scrollbar-track,
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content::-webkit-scrollbar-track,
    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content::-webkit-scrollbar-track,
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content::-webkit-scrollbar-track {
      background: transparent;
    }

    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content::-webkit-scrollbar-thumb,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content::-webkit-scrollbar-thumb,
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content::-webkit-scrollbar-thumb,
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content::-webkit-scrollbar-thumb,
    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content::-webkit-scrollbar-thumb,
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content::-webkit-scrollbar-thumb {
      background: transparent;
      border-radius: 2px;
    }

    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content:hover::-webkit-scrollbar-thumb,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content:hover::-webkit-scrollbar-thumb,
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content:hover::-webkit-scrollbar-thumb,
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content:hover::-webkit-scrollbar-thumb,
    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content:hover::-webkit-scrollbar-thumb,
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content:hover::-webkit-scrollbar-thumb,
    .ProseMirror td[data-easyview-column-resized] > .easyview-table-cell-content.is-scrolling::-webkit-scrollbar-thumb,
    .ProseMirror th[data-easyview-column-resized] > .easyview-table-cell-content.is-scrolling::-webkit-scrollbar-thumb,
    .ProseMirror td[data-easyview-row-resized] > .easyview-table-cell-content.is-scrolling::-webkit-scrollbar-thumb,
    .ProseMirror th[data-easyview-row-resized] > .easyview-table-cell-content.is-scrolling::-webkit-scrollbar-thumb,
    .ProseMirror tr[data-easyview-row-height] > td > .easyview-table-cell-content.is-scrolling::-webkit-scrollbar-thumb,
    .ProseMirror tr[data-easyview-row-height] > th > .easyview-table-cell-content.is-scrolling::-webkit-scrollbar-thumb {
      background: var(--vscode-scrollbarSlider-hoverBackground, rgba(128, 128, 128, 0.7));
    }

    .ProseMirror .table-scrollable::-webkit-scrollbar-corner {
      background: transparent;
    }

    /* Column-resize cursor must stay on the active table. Applying it to
       .ProseMirror restyles the entire document and flashes the screen. */
    .table-wrapper.easyview-col-resize-cursor,
    .table-wrapper.easyview-col-resize-cursor * {
      cursor: col-resize !important;
    }
  `;
  dom.document.head.appendChild(style);
}

function updateGitChangeRailOffset(): void {
  if (dom.themeRoot.closest('[hidden]')) return;
  const scrollArea = dom.getById('editor-scroll-area');
  const proseMirror = dom.query('#editor .ProseMirror') as HTMLElement | null;
  if (!scrollArea || !proseMirror) return;

  const scrollRect = scrollArea.getBoundingClientRect();
  const paneInset = 6;
  // Anchor the change rail to the editor content edge, not to the first
  // rendered block. A wide table can have its first visible text column near
  // the center of the viewport while the editor content itself still starts
  // at the left gutter; using that block's rect moves the rail into the table.
  const contentLeft = proseMirror.getBoundingClientRect().left;
  const offset = Math.max(12, Math.round(contentLeft - scrollRect.left - paneInset));
  const nextOffset = `${offset}px`;
  if (proseMirror.style.getPropertyValue('--easyview-change-rail-offset') !== nextOffset) {
    proseMirror.style.setProperty('--easyview-change-rail-offset', nextOffset);
  }
}

let changeRailsRaf: number | null = null;
let changeRailsTimer60: ReturnType<typeof setTimeout> | null = null;
let changeRailsTimer220: ReturnType<typeof setTimeout> | null = null;

function refreshChangeRailsAfterLayout(): void {
  if (dom.themeRoot.closest('[hidden]')) return;
  const refresh = () => {
    if (dom.themeRoot.closest('[hidden]')) return;
    updateGitChangeRailOffset();
    refreshAiChangeMarkers();
  };

  if (changeRailsRaf !== null) cancelAnimationFrame(changeRailsRaf);
  if (changeRailsTimer60 !== null) clearTimeout(changeRailsTimer60);
  if (changeRailsTimer220 !== null) clearTimeout(changeRailsTimer220);

  changeRailsRaf = requestAnimationFrame(() => {
    changeRailsRaf = null;
    refresh();
  });
  changeRailsTimer60 = setTimeout(() => {
    changeRailsTimer60 = null;
    refresh();
  }, 60);
  changeRailsTimer220 = setTimeout(() => {
    changeRailsTimer220 = null;
    refresh();
  }, 220);
}

function findFirstChangedLine(previousContent: string, nextContent: string): number | null {
  if (previousContent === nextContent) return null;
  const prevLines = previousContent.split('\n');
  const nextLines = nextContent.split('\n');
  const minCount = Math.min(prevLines.length, nextLines.length);

  for (let i = 0; i < minCount; i++) {
    if (prevLines[i] !== nextLines[i]) {
      return i + 1;
    }
  }

  return minCount + 1;
}

function getScrollPositionKey(content: string): string {
  let hash = 2166136261;
  for (let i = 0; i < content.length; i++) {
    hash ^= content.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `easyview-md-scroll:${(hash >>> 0).toString(16)}`;
}

function restoreEditorScrollPosition(scrollArea: HTMLElement, content: string): void {
  const raw = localStorage.getItem(getScrollPositionKey(content));
  const top = raw === null ? NaN : Number(raw);
  if (!Number.isFinite(top) || top <= 0) return;
  const restore = () => {
    const max = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight);
    scrollArea.scrollTop = Math.min(top, max);
  };
  requestAnimationFrame(restore);
  setTimeout(restore, 80);
  setTimeout(restore, 240);
}

function persistEditorScrollPosition(scrollArea: HTMLElement, content: string): void {
  localStorage.setItem(getScrollPositionKey(content), String(Math.max(0, scrollArea.scrollTop)));
}

function scrollWysiwygToApproxLine(line: number, totalLines: number): void {
  const scrollArea = dom.getById('editor-scroll-area');
  if (!scrollArea) return;

  const safeTotal = Math.max(1, totalLines);
  const safeLine = Math.min(Math.max(1, line), safeTotal);
  const ratio = (safeLine - 1) / Math.max(1, safeTotal - 1);
  const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const behavior: ScrollBehavior = prefersReducedMotion ? 'auto' : 'smooth';
  const animate = () => {
    const maxScrollTop = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight);
    const targetTop = Number.isFinite(ratio) ? Math.round(maxScrollTop * ratio) : 0;
    scrollArea.scrollTo({ top: targetTop, behavior });
  };

  requestAnimationFrame(animate);
  setTimeout(animate, 50);
}

/** Show a brief toast notification */
function showToast(message: string) {
  const existing = dom.query('.inlinemd-toast');
  if (existing) existing.remove();
  const toast = dom.document.createElement('div');
  toast.className = 'inlinemd-toast';
  toast.textContent = message;
  dom.themeRoot.appendChild(toast);
  toast.offsetHeight;
  toast.classList.add('visible');
  setTimeout(() => {
    toast.classList.remove('visible');
    setTimeout(() => toast.remove(), 200);
  }, 2000);
}

function normalizeMarkdownLineForMatch(line: string): string {
  return line
    .replace(/^\s{0,3}#{1,6}\s+/, '')
    .replace(/^\s{0,3}>\s?/, '')
    .replace(/^\s{0,3}(?:[-*+]|\d+\.)\s+(?:\[(?: |x|X|~)\]\s+)?/, '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~`]/g, '')
    .replace(/<\/?[^>]+>/g, '')
    .trim();
}

function findApproximateMarkdownPosition(
  markdown: string,
  lineText: string,
  textBeforeLine: string,
  wordPrefix: string
): { line: number; character: number } {
  const rawLines = markdown.split('\n');
  const normalizedLineText = normalizeMarkdownLineForMatch(lineText);
  const normalizedBefore = normalizeMarkdownLineForMatch(textBeforeLine);
  let best: { line: number; character: number; score: number } | null = null;

  for (let index = 0; index < rawLines.length; index++) {
    const rawLine = rawLines[index];
    const normalizedRaw = normalizeMarkdownLineForMatch(rawLine);
    let score = -1;

    if (normalizedBefore && normalizedRaw.includes(normalizedBefore)) {
      score = 3;
    } else if (normalizedLineText && normalizedRaw.includes(normalizedLineText)) {
      score = 2;
    } else if (wordPrefix && rawLine.toLowerCase().includes(wordPrefix.toLowerCase())) {
      score = 1;
    }

    if (score < 0) continue;

    let character = rawLine.length;
    const beforeIndex = textBeforeLine ? rawLine.indexOf(textBeforeLine) : -1;
    if (beforeIndex >= 0) {
      character = beforeIndex + textBeforeLine.length;
    } else {
      const wordIndex = wordPrefix ? rawLine.toLowerCase().lastIndexOf(wordPrefix.toLowerCase()) : -1;
      if (wordIndex >= 0) {
        character = wordIndex + wordPrefix.length;
      }
    }

    if (!best || score > best.score) {
      best = { line: index, character, score };
      if (score === 3) break;
    }
  }

  return best ? { line: best.line, character: best.character } : { line: 0, character: 0 };
}

interface WysiwygGhostSuggestion {
  anchor: number;
  replaceFrom: number;
  replaceTo: number;
  insertText: string;
  displayText: string;
}

interface WysiwygTabContext {
  anchor: number;
  replaceFrom: number;
  replaceTo: number;
  wordPrefix: string;
  approx: { line: number; character: number };
}

/** Update the settings comment line in CodeMirror when flags change */
function updateSourceSettingsComment(): void {
  return;
}

function postEdit(content: string, edits?: import('@easyview/editor-sync').TextOffsetPatch[]): void {
  if (!canPostEditsToHost || !editorSync?.isReady) {
    console.debug('[EasyView_Md] Suppressed pre-snapshot edit sync', { length: content.length });
    return;
  }
  setDirtyImpl(true);
  editorSync.applyLocalContent(content, 'local', edits);
}

type HeadingBreadcrumbEntry = { level: number; text: string; pos: number };

function normalizeHeadingText(text: string): string {
  const normalized = text
    .replace(/\s+#+\s*$/g, '')
    .replace(/[*_~`]/g, '')
    .trim();
  return normalized || '(empty)';
}

function computeHeadingBreadcrumbFromMarkdown(markdown: string, targetLine: number): string {
  const lines = markdown.split('\n');
  const stack: Array<{ level: number; text: string }> = [];
  let inFence = false;

  for (let index = 0; index < lines.length; index++) {
    const lineNo = index + 1;
    if (lineNo > targetLine) break;

    const line = lines[index];
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const match = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
    if (!match) continue;

    const level = match[1].length;
    const text = normalizeHeadingText(match[2] || '');
    while (stack.length > 0 && stack[stack.length - 1].level >= level) {
      stack.pop();
    }
    stack.push({ level, text });
  }

  return stack.map((entry) => entry.text).join('》');
}

function computeHeadingBreadcrumbForPos(pos: number): string {
  const doc = globalEditorView?.state.doc;
  if (!doc) return '';
  const stack: HeadingBreadcrumbEntry[] = [];

  doc.forEach((node, offset) => {
    if (offset > pos) return;
    if (node.type.name !== 'heading') return;
    const rawLevel = Number(node.attrs.level);
    if (!Number.isFinite(rawLevel) || rawLevel < 1 || rawLevel > 6) return;
    while (stack.length > 0 && stack[stack.length - 1].level >= rawLevel) {
      stack.pop();
    }
    stack.push({
      level: rawLevel,
      text: normalizeHeadingText(node.textContent || ''),
      pos: offset,
    });
  });

  return stack.map((entry) => entry.text).join('》');
}

function getCurrentSelectionAnchorPos(): number {
  return globalEditorView?.state.selection.from ?? 0;
}

function getCurrentOutlinePath(): string {
  if (isSourceMode && sourceEditor) {
    const head = sourceEditor.view.state.selection.main.head;
    const line = sourceEditor.view.state.doc.lineAt(head).number;
    return computeHeadingBreadcrumbFromMarkdown(sourceEditor.getContent(), line);
  }
  return computeHeadingBreadcrumbForPos(getCurrentSelectionAnchorPos());
}

async function copyTextToClipboard(text: string, successMessage: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      showToast(successMessage);
      return;
    }
  } catch {
    // Fall back to host clipboard.
  }
  host.postMessage({ type: 'copyTextToClipboard', text, successMessage });
}

function getOutlineContextText(outline: string): string {
  if (!outline) return '';
  const fileName = currentFilePath.split(/[\\/]/).pop()?.trim() || 'Unknown.md';
  const path = [fileName, ...outline.split('》').filter(Boolean)].join('  》');
  return `\n${tEditorCore('outline.location', { path })}\n`;
}

async function copyOutlinePathText(outline: string): Promise<void> {
  const text = getOutlineContextText(outline);
  if (!text) {
    showToast(tEditorCore('outline.notFound'));
    return;
  }
  await copyTextToClipboard(text, tEditorCore('outline.copied'));
}

async function copyOutlinePathForSelection(): Promise<void> {
  await copyOutlinePathText(getCurrentOutlinePath());
}

async function copyOutlinePathAtPos(pos: number): Promise<void> {
  await copyOutlinePathText(computeHeadingBreadcrumbForPos(pos));
}

async function sendHeadingContextToChat(pos: number): Promise<void> {
  const prompt = getOutlineContextText(computeHeadingBreadcrumbForPos(pos));
  if (!prompt) {
    showToast(tEditorCore('outline.notFound'));
    return;
  }
  if (!hostActions.openChatWithPrompt) {
    showToast(tEditorCore('chat.unavailable'));
    return;
  }
  try {
    await hostActions.openChatWithPrompt(prompt);
  } catch (error) {
    console.error('[EasyView_Md] Failed to open Cursor chat with heading context', error);
    showToast(tEditorCore('chat.openFailed'));
  }
}

function insertHeadingContextIntoITerm(pos: number): void {
  const text = getOutlineContextText(computeHeadingBreadcrumbForPos(pos));
  if (text) hostActions.insertIntoITerm?.(text);
}

const headingPathActions = {
  onCopyOutlinePath: (headingPos: number) => { void copyOutlinePathAtPos(headingPos); },
  onSendHeadingToChat: hostActions.openChatWithPrompt
    ? (headingPos: number) => { void sendHeadingContextToChat(headingPos); }
    : undefined,
  onInsertIntoITerm: hostActions.insertIntoITerm ? insertHeadingContextIntoITerm : undefined,
};

async function copyFullPathForSelection(): Promise<void> {
  const outline = getCurrentOutlinePath();
  if (!outline) {
    showToast(tEditorCore('outline.notFound'));
    return;
  }
  await copyTextToClipboard(tEditorCore('outline.fileAndLocation', { file: currentFilePath, outline }), tEditorCore('outline.fileAndOutlineCopied'));
}

/** Detect if VS Code is using a dark theme */
function isDarkTheme(): boolean {
  try {
    const stored = localStorage.getItem('mdpre-zalman-theme');
    if (stored === 'light' || stored === 'gray') return false;
    if (stored === 'dark') return true;
  } catch {
    // Webview storage can be unavailable in restricted contexts.
  }
  try {
    let bgColor = getComputedStyle(dom.themeRoot).getPropertyValue('--vscode-editor-background').trim();
    if (bgColor) {
      let r, g, b;
      if (bgColor.startsWith('#')) {
        const hex = bgColor.replace('#', '');
        r = parseInt(hex.substring(0, 2), 16) / 255;
        g = parseInt(hex.substring(2, 4), 16) / 255;
        b = parseInt(hex.substring(4, 6), 16) / 255;
      } else {
        const rgb = bgColor.match(/\d+/g);
        if (rgb && rgb.length >= 3) {
          r = parseInt(rgb[0]) / 255;
          g = parseInt(rgb[1]) / 255;
          b = parseInt(rgb[2]) / 255;
        } else {
          return false;
        }
      }
      return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
    }
  } catch (e) {
    console.warn('Could not detect theme', e);
  }
  return false;
}

// ─── Toggle All Headings ────────────────────────────────────────────────────

function toggleAllHeadings(view: EditorView, collapse: boolean): void {
  const { doc } = view.state;
  const tr = view.state.tr;
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, collapsed: collapse });
    }
  });
  if (tr.docChanged) view.dispatch(tr);
}

// ─── Editor Initialization ──────────────────────────────────────────────────

function initEditor() {
  const tInit = performance.now();
  const initialSnapshot = initialMessage?.type === 'documentSnapshot' ? initialMessage : undefined;
  console.log('[EasyView_Md perf] initEditor START');

  const editorElement = dom.getById('editor');
  if (!editorElement) {
    console.error('Editor element not found');
    return;
  }

  const imageToolbar = new ImageToolbar(dom);
  const linkEditPopup = new LinkEditPopup(dom);

  const wysiwygGhostEl = dom.document.createElement('span');
  wysiwygGhostEl.style.position = 'fixed';
  wysiwygGhostEl.style.display = 'none';
  wysiwygGhostEl.style.pointerEvents = 'none';
  wysiwygGhostEl.style.whiteSpace = 'pre';
  wysiwygGhostEl.style.color =
    'var(--vscode-inlineSuggestion-foreground, var(--vscode-editorGhostText-foreground, rgba(128, 128, 128, 0.7)))';
  wysiwygGhostEl.style.opacity = '0.9';
  wysiwygGhostEl.style.zIndex = '40';
  dom.themeRoot.appendChild(wysiwygGhostEl);

  let wysiwygGhostSuggestion: WysiwygGhostSuggestion | null = null;
  let wysiwygGhostRequestToken = 0;
  let wysiwygGhostTimer: ReturnType<typeof setTimeout> | null = null;
  let hideWysiwygGhost = () => {
    wysiwygGhostSuggestion = null;
    wysiwygGhostEl.style.display = 'none';
    wysiwygGhostEl.textContent = '';
  };
  let renderWysiwygGhost = () => {
    wysiwygGhostEl.style.display = 'none';
  };
  let getWysiwygTabContext = (_pmView: EditorView): WysiwygTabContext | null => null;
  let scheduleWysiwygGhost: ((pmView: EditorView) => void) | null = null;
  let runWysiwygTabCompletion: ((pmView: EditorView) => boolean) | null = null;
  let cachedLineMapMarkdown = '';
  let cachedTextblockLineMap: number[] = [];
  let cachedMarkdownLines: string[] = [];

  // Apply default table-wrap class (enabled by default)
  editorElement.classList.add('table-wrap');
  dom.eventTarget.dispatchEvent(new CustomEvent('easyview-table-wrap-layout-change'));

  const isDark = isDarkTheme();

  // 1. Create extensions (order matters for keymap priority)
  const tExt = performance.now();
  const aiChangesExtension = new AiChangesExtension(
    () => autoFollowExternalEdits,
    (pos, startLine, view) => {
      if (changeViewController?.isActive()) {
        let line = startLine;
        if (!line) {
          let blockIndex = 0;
          view.state.doc.forEach((_node, offset, index) => { if (offset <= pos) blockIndex = index; });
          line = extractBlockLineMap(currentContent)[blockIndex]?.startLine;
        }
        if (line) changeViewController.scrollToLine(line);
        return;
      }
      const domNode = view.nodeDOM(pos);
      if (domNode instanceof HTMLElement) domNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
    () => gitRefreshStatus,
  );
  const extensions = [
    new KeyboardOverridesExtension(),
    new ListsExtension(),
    // Before SmartText: its Enter must see `---` before the base splitBlock does.
    new HorizontalRuleExtension(),
    // Before SmartText: Enter must confirm the open slash menu instead of splitBlock
    // (which left a lone "/" and an empty paragraph with the placeholder).
    new SlashMenuExtension(),
    new SmartTextExtension(),
    new MarksExtension(),
    new HeadingExtension({
      document: dom.document,
      onToast: showToast,
      ...headingPathActions,
    }),
    new BlockquoteExtension(),
    new CodeBlockExtension(),
    new NoticeExtension(),
    new TableExtension(host),
    new ImageExtension(imageToolbar),
    new MermaidExtension(isDark, (href) => {
      host.postMessage({ type: 'openLink', href });
    }),
    new PlantUmlExtension(),
    new ExternalDiagramExtension(),
    new FrontmatterExtension(),
    new DetailsExtension(),
    new HtmlBlockExtension(),
    new DrawioExtension(),
    new MathExtension(),
    new FootnotesExtension(),
    new InlineDiffExtension(),
    new DescriptionListExtension(),
    new TocExtension(),
    new VideoAudioExtension(),
    new EmojiExtension(),
    new BlockDragExtension(),
    new FindReplaceExtension(),
    new BlockEdgeCursorExtension(),
    new InlineCursorExtension(),
    new EditorCaretExtension(),
    new MarkBoundaryExtension(),
    new TrailingNodeExtension(),
    new PlaceholderExtension(),
    new ClipboardExtension(),
    aiChangesExtension,
  ];

  console.log(`[EasyView_Md perf] create extensions: ${(performance.now() - tExt).toFixed(1)}ms`);

  // 2. Create UI components
  const tUI = performance.now();
  const fileHeader = createFileHeader({
    toolbarOnly: toolbarOnly ?? uiMode === 'desktop',
    dom,
    appearance,
    capabilities: host.capabilities,
    postMessage: (msg) => host.postMessage(msg),
    getState: () => ({
      isFullWidth,
      isTocVisible,
      isTableWrap,
      currentContent,
    }),
    setState: (patch) => {
      if (patch.isFullWidth !== undefined) isFullWidth = patch.isFullWidth;
      if (patch.isTocVisible !== undefined) isTocVisible = patch.isTocVisible;
      if (patch.isTableWrap !== undefined) isTableWrap = patch.isTableWrap;
    },
    onSettingsChange: () => updateSourceSettingsComment(),
  });
  getThemeStateImpl = () => fileHeader.getThemeState();
  setThemeDepthImpl = (depth) => fileHeader.setThemeDepth(depth);
  setThemeModeImpl = (mode) => fileHeader.setThemeMode(mode);
  getAccentThemeImpl = () => fileHeader.getAccentTheme();
  setAccentThemeImpl = (theme) => fileHeader.setAccentTheme(theme);
  fileHeader.setShortcutChangeHandler((config) => {
    toolbarShortcuts = config;
    if (host.capabilities.shortcutPersistence) {
      hostActions.persistOpenEditorShortcut!(config.openWithEasyView);
    }
  });
  fileHeader.setExternalFollowHandler((enabled) => {
    autoFollowExternalEdits = enabled;
    externalFollowController?.setEnabled(enabled);
    if (!enabled) aiChangesExtension.hideJumpToast();
    else aiChangesExtension.showCurrentJumpToast(globalEditorView);
  });
  fileHeader.setViewChangesHandler(() => {
    if (!changeViewController) return;
    if (!gitHasChanges) {
      if (changeViewController.isActive()) changeViewController.close();
      return;
    }
    changeViewController.toggle();
  });
  const editorBody = dom.getById('editor-body');
  if (editorBody) {
    editorBody.parentElement?.insertBefore(fileHeader.el, editorBody);
  }
  const toolbar = new FloatingToolbar(createToolbarButtons((view) => linkEditPopup.toggle(view)), dom);
  const tableCellPopupOpenHandler = () => toolbar.setSuppressed(true);
  const tableCellPopupCloseHandler = () => toolbar.setSuppressed(false);
  dom.window.addEventListener(TABLE_CELL_POPUP_OPEN_EVENT, tableCellPopupOpenHandler);
  dom.window.addEventListener(TABLE_CELL_POPUP_CLOSE_EVENT, tableCellPopupCloseHandler);
  (dom.root as any).__easyviewCopyOutlinePath = () => {
    void copyOutlinePathForSelection();
  };
  (dom.root as any).__easyviewCopyFullPath = () => {
    void copyFullPathForSelection();
  };
  console.log(`[EasyView_Md perf] create UI (FileHeader+Toolbar): ${(performance.now() - tUI).toFixed(1)}ms`);
  let stickyNote: StickyNoteFacade = createNoopStickyNote();
  const hostOwnsTerminal = typeof hostActions.toggleTerminal === 'function';
  let hostTerminalVisible = false;
  const terminalModal: TerminalModal = hostOwnsTerminal
    ? {
      toggle: () => { hostActions.toggleTerminal?.(); },
      open: () => { if (!hostTerminalVisible) hostActions.toggleTerminal?.(); },
      close: () => { if (hostTerminalVisible) hostActions.toggleTerminal?.(); },
      isOpen: () => hostTerminalVisible,
      updateAppearance: () => undefined,
      handleMessage: () => false,
      destroy: () => undefined,
    }
    : createLazyTerminalModal({
      postMessage: (msg) => host.postMessage(msg),
      appearance: terminalAppearance,
      onVisibilityChange: (visible) => fileHeader.syncTerminalState(visible),
    });
  setTerminalVisibleImpl = (visible) => {
    if (!hostOwnsTerminal) return;
    hostTerminalVisible = visible;
    fileHeader.syncTerminalState(visible);
  };

  const runNativeWysiwygTab = (pmView: EditorView, backwards = false): boolean => {
    if (goToNextCell(backwards ? -1 : 1)(pmView.state, pmView.dispatch)) {
      return true;
    }
    if (backwards) return false;
    const { from, to } = pmView.state.selection;
    pmView.dispatch(pmView.state.tr.insertText('\t', from, to));
    return true;
  };
  let updateTocStatusBar = () => {};
  let refreshHistoryPanel = () => {};

  // 3. Create EditorCore
  const tCore = performance.now();
  const editor = new EditorCore({
    extensions,
    keymaps: {
      Tab: (_state, _dispatch, view) => (view ? runNativeWysiwygTab(view, false) : false),
      'Shift-Tab': (_state, _dispatch, view) => (view ? runNativeWysiwygTab(view, true) : false),
      'Ctrl-k': (_state, _dispatch, view) => {
        if (view) linkEditPopup.toggle(view);
        return true;
      },
      'Mod-s': () => {
        editor.flushSync();
        fileHeader.syncSaveState(false);
        fileHeader.showSavedFeedback();
        host.postMessage({ type: 'save' });
        return true;
      },
    },
    onDispatch(view, tr) {
      toolbar.update(view);
      // Hide image toolbar when selection moves away from image
      const sel = view.state.selection;
      if (!(sel instanceof NodeSelection) || sel.node.type.name !== 'image') {
        if (imageToolbar.visible) imageToolbar.hide();
      }
      toc.update(view, {
        docChanged: tr.docChanged,
        selectionSet: tr.selectionSet,
      });
      updateTocStatusBar();
      if (tr.docChanged || tr.selectionSet) {
        hideWysiwygGhost();
        scheduleWysiwygGhost?.(view);
      } else {
        renderWysiwygGhost();
      }

      if (tr.docChanged && !isHistoryTransaction(tr) && tr.getMeta('addToHistory') !== false) {
        const label = describeProseMirrorTransaction(tr);
        if (label) editOperationLog.notePendingLabel(label, 'wysiwyg');
      }
      editOperationLog.sync(undoDepth(view.state), redoDepth(view.state), 'wysiwyg');
      refreshHistoryPanel();
    },
    onContentChange(markdown, edits) {
      _hasEditedInCurrentMode = true;
      currentContent = markdown;
      postEdit(markdown, edits);
    },
    onImageClick(view, pos, node, dom) {
      imageToolbar.show(view, pos, node, dom);
    },
    onOpenLink(href) {
      host.postMessage({ type: 'openLink', url: href });
    },
    onLinkSelect(view, href) {
      linkEditPopup.show(view, href);
    },
    onUndoExhausted() {
      const md = editor.getMarkdown();
      // Skip snapshots with identical content (no-op mode switches)
      dualHistory.skipIdenticalUndos(md);
      const snapshot = dualHistory.crossModeUndo(md, 'wysiwyg');
      if (!snapshot) return false;
      if (snapshot.mode === 'source') {
        _skipDualHistoryRecord = true;
        toggleSourceMode();
        _skipDualHistoryRecord = false;
      } else if (snapshot.editorState) {
        // Restore exact saved PM state (with full undo history)
        editor.view!.updateState(snapshot.editorState);
        currentContent = snapshot.markdown;
        postEdit(snapshot.markdown);
      } else {
        // Fallback: restore content via setContent
        editor.isUpdatingFromExtension = true;
        editor.setContent(snapshot.markdown);
        editor.isUpdatingFromExtension = false;
        currentContent = snapshot.markdown;
        postEdit(snapshot.markdown);
      }
      return true;
    },
    onRedoExhausted() {
      const md = editor.getMarkdown();
      const snapshot = dualHistory.crossModeRedo(md, 'wysiwyg');
      if (!snapshot) return false;
      if (snapshot.mode === 'source') {
        _skipDualHistoryRecord = true;
        toggleSourceMode();
        _skipDualHistoryRecord = false;
      } else if (snapshot.editorState) {
        editor.view!.updateState(snapshot.editorState);
        currentContent = snapshot.markdown;
        postEdit(snapshot.markdown);
      }
      return true;
    },
  });

  editorSync = new EditorSyncAdapter({
    postMessage: (message) => host.postMessage(message),
    getSettings: () => ({ fullWidth: isFullWidth, tocVisible: isTocVisible, tableWrap: isTableWrap }),
    onSnapshot: (content, revision, message) => {
      const isInit = !canPostEditsToHost;
      gitRefreshStatus = message.gitRefreshStatus ?? 'ready';
      const previousContentForFollow = currentContent;
      const previousPathForFollow = currentFilePath;
      externalFollowController?.reset();
      if (!isInit && message.filePath !== currentFilePath) {
        const previousPath = currentFilePath;
        const wasActive = Boolean(changeViewController?.isActive());
        if (previousPath) rememberedChangeViewByPath.set(previousPath, wasActive);
        suppressChangeViewPersist = true;
        changeViewController?.close();
        suppressChangeViewPersist = false;
        gitHasChanges = false;
        fileHeader.syncViewChangesState(false, false);
      }
      initReceived = true;
      currentContent = content;
      stickyNote.setDocumentContent(content);
      if (message.imagePathMap) editor.setImagePathMap(message.imagePathMap);
      if (message.filename) fileHeader.setName(message.filename);
      if (typeof message.filePath === 'string') {
        if (!isInit && message.filePath !== currentFilePath) {
          // Switching to a different document while this instance is reused (e.g. desktop
          // tab switch): the cross-mode undo/redo history and mode-entry bookkeeping below
          // belong to the previous document and must not leak into the newly loaded one.
          // See: undo-exhausted cross-document restore risk (dualHistory carries
          // ProseMirror/CodeMirror snapshots keyed only by mode, not by document).
          dualHistory.clear();
          _hasEditedInCurrentMode = false;
          _modeEntryContent = content;
        }
        currentFilePath = message.filePath;
        aiChatPanel.setFilePath(currentFilePath);
        toc.setFilePath(currentFilePath);
      }
      if (typeof message.uiState?.viewChanges === 'boolean' && currentFilePath) {
        rememberedChangeViewByPath.set(currentFilePath, message.uiState.viewChanges);
      }
      if (typeof message.fullWidth === 'boolean') { isFullWidth = message.fullWidth; dom.getById('editor')?.classList.toggle('full-width', isFullWidth); fileHeader.syncFullWidthState(isFullWidth); }
      if (typeof message.tocVisible === 'boolean' && uiMode !== 'desktop') { isTocVisible = message.tocVisible; isTocVisible ? toc.open() : toc.close(); fileHeader.syncTocState(isTocVisible); }
      if (typeof message.tableWrap === 'boolean') { isTableWrap = message.tableWrap; dom.getById('editor')?.classList.toggle('table-wrap', isTableWrap); fileHeader.syncTableWrapState(isTableWrap); }
      if (typeof message.tableFirstRowStickyDefault === 'boolean') setFirstRowStickyDefault(message.tableFirstRowStickyDefault);
      if (message.terminalAppearance) { terminalAppearance = message.terminalAppearance; terminalModal.updateAppearance(terminalAppearance); }
      changeViewController?.setContent(content);
      if (isSourceMode && sourceEditor) {
        sourceEditor.setContent(content);
      } else {
        if (!(isInit && initialSnapshot?.content === content)) {
          editor.setContent(content, isInit, isInit ? undefined : { externalChange: true, addToHistory: false, scrollIntoView: false });
        }
      }
      canPostEditsToHost = true;
      updateTocStatusBar();
      refreshChangeRailsAfterLayout();
      restoreRememberedChangeView();
      notifyUiState();
      if (
        !isInit
        && autoFollowExternalEdits
        && previousPathForFollow
        && previousPathForFollow === currentFilePath
        && previousContentForFollow !== content
      ) {
        requestAnimationFrame(() => externalFollowController?.enqueue(previousContentForFollow, content, revision));
      }

      if (isInit) {
        toolbar.update(view);
        toc.update(view);
        aiChangesExtension.showCurrentJumpToast(editor.view);
        requestAnimationFrame(() => {
          const scrollArea = dom.getById('editor-scroll-area');
          if (scrollArea) {
            const totalLines = Math.max(1, message.initialTotalLines ?? 1);
            const cursorLine = Math.min(Math.max(0, message.initialCursorLine ?? 0), totalLines - 1);
            const lineRatio = cursorLine / Math.max(1, totalLines - 1);
            const applyCursorScroll = () => {
              const maxScrollTop = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight);
              scrollArea.scrollTop = Number.isFinite(lineRatio) ? Math.round(maxScrollTop * lineRatio) : 0;
            };
            applyCursorScroll();
            requestAnimationFrame(applyCursorScroll);
            setTimeout(applyCursorScroll, 80);
            restoreEditorScrollPosition(scrollArea, content);
          }
          editor.view?.dom.querySelectorAll('.mdpre-source-line-gutter').forEach((el) => el.remove());
          dom.themeRoot.classList.remove('inlinemd-booting');
          dom.themeRoot.classList.add('inlinemd-ready');
        });
      }
    },
    onExternalContent: (content, patches) => {
      changeViewController?.setContent(content);
      if (isSourceMode && sourceEditor) {
        sourceEditor.setContent(content);
        currentContent = content;
        stickyNote.setDocumentContent(content);
        updateTocStatusBar();
        return true;
      }
      const applied = editor.applyTextPatches(patches, { externalChange: true, addToHistory: false, scrollIntoView: false });
      if (applied) {
        currentContent = content;
        stickyNote.setDocumentContent(content);
        updateTocStatusBar();
        refreshChangeRailsAfterLayout();
      }
      return applied;
    },
  });
  console.log(`[EasyView_Md perf] new EditorCore(): ${(performance.now() - tCore).toFixed(1)}ms`);

  try {
    stickyNote = createStickyNoteModal({
      getDocumentContent: () =>
        isSourceMode && sourceEditor
          ? stripSettingsComment(sourceEditor.getContent())
          : currentContent || editor.getMarkdown(),
      commitDocumentContent: (content, options) => {
        currentContent = content;
        if (isSourceMode && sourceEditor) {
          sourceEditor.setContent(content);
          updateTocStatusBar();
        } else {
          editor.setContent(content, false, { scrollIntoView: false });
          updateTocStatusBar();
        }
        postEdit(content);
        if (options?.save) {
          host.postMessage({ type: 'save' });
        }
      },
      requestTabCompletion({ line, character, wordPrefix }) {
        return requestTabCompletionFromHost(line, character, wordPrefix);
      },
      onVisibilityChange: (visible) => {
        fileHeader.syncStickyNoteState(visible);
      },
    });
  } catch (error) {
    console.error('[EasyView_Md] Sticky note initialization failed:', error);
    host.postMessage({
      type: 'webviewRuntimeError',
      source: 'sticky-note-init',
      message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      stack: error instanceof Error ? (error.stack ?? '') : '',
    });
    stickyNote = createNoopStickyNote();
  }

  const readDocumentContent = (): string => (isSourceMode && sourceEditor
    ? stripSettingsComment(sourceEditor.getContent())
    : currentContent || editor.getMarkdown());
  const readDocumentFilePath = (): string => currentFilePath;
  const readDocumentFileName = (): string => currentFilePath.split('/').pop() || '';
  const writeDocumentContent = async (content: string): Promise<void> => {
    currentContent = content;
    if (isSourceMode && sourceEditor) {
      sourceEditor.setContent(content, { addToHistory: true });
      updateTocStatusBar();
    } else {
      // externalChange meta lights up AiChangesExtension highlights;
      // addToHistory makes the whole AI edit a single undo step.
      editor.setContent(content, false, { externalChange: true, addToHistory: true, scrollIntoView: false });
      updateTocStatusBar();
    }
    postEdit(content);
    await editorSync?.whenSynced();
  };
  getDocumentContentImpl = readDocumentContent;
  getDocumentFilePathImpl = readDocumentFilePath;
  getDocumentFileNameImpl = readDocumentFileName;
  applyDocumentEditImpl = writeDocumentContent;

  let hostAiChatOpen = pendingAiChatVisible;
  const aiChatPanel = aiChatOwnership === 'host'
    ? {
      toggle: () => { hostActions.toggleAiChat?.(); },
      open: () => { hostActions.setAiChatVisible?.(true); },
      close: () => { hostActions.setAiChatVisible?.(false); },
      isOpen: () => hostAiChatOpen,
      setFilePath: () => undefined,
      setDocumentContextAvailable: () => undefined,
      setSuspended: () => undefined,
      addWorkspaceFileRefs: (relativePaths: string[]) => {
        hostActions.addWorkspaceFileRefs?.(relativePaths);
      },
      handleMessage: () => false,
      destroy: () => undefined,
    }
    : createLazyAiChatPanel({
      postMessage: (msg) => host.postMessage(msg),
      container: aiChatContainer,
      getDocumentContent: readDocumentContent,
      getFilePath: readDocumentFilePath,
      getFileName: readDocumentFileName,
      applyDocumentEdit: writeDocumentContent,
      copyText: (text, successMessage) => {
        void copyTextToClipboard(text, successMessage ?? tEditorCore('copied'));
      },
      onVisibilityChange: (visible) => {
        fileHeader.syncAiChatState(visible);
        dom.eventTarget.dispatchEvent(new CustomEvent('easyview-ai-chat-visibility-change', { detail: visible }));
        notifyUiState();
      },
    });
  if (aiChatOwnership !== 'host') {
    aiChatPanel.setSuspended(!documentActive);
    if (pendingAiChatVisible && host.capabilities.aiChat) aiChatPanel.open();
  } else if (pendingAiChatVisible) {
    fileHeader.syncAiChatState(true);
  }
  isAiChatOpen = () => (aiChatOwnership === 'host' ? hostAiChatOpen : aiChatPanel.isOpen());
  setAiChatVisibleImpl = (visible) => {
    if (!host.capabilities.aiChat) return;
    if (aiChatOwnership === 'host') {
      if (hostAiChatOpen === visible) return;
      hostAiChatOpen = visible;
      fileHeader.syncAiChatState(visible);
      notifyUiState();
      return;
    }
    if (aiChatPanel.isOpen() === visible) return;
    if (visible) aiChatPanel.open(); else aiChatPanel.close();
    notifyUiState();
  };
  addWorkspaceFileRefsImpl = (relativePaths) => {
    if (!host.capabilities.aiChat) return;
    if (aiChatOwnership === 'host') {
      hostActions.addWorkspaceFileRefs?.(relativePaths);
      return;
    }
    setAiChatVisibleImpl(true);
    aiChatPanel.addWorkspaceFileRefs(relativePaths);
  };
  setDocumentActiveImpl = (active) => {
    documentActive = active;
    if (aiChatOwnership !== 'host') aiChatPanel.setSuspended(!active);
  };

  let previousTocClickHandler: typeof toc.sourceClickHandler = null;
  const getVisibleSourceAnchor = (): { line: number; offsetFromTop: number } => {
    const scrollArea = dom.getById('editor-scroll-area');
    if (!scrollArea) return { line: 1, offsetFromTop: 0 };
    const hostTop = scrollArea.getBoundingClientRect().top;
    if (isSourceMode && sourceEditor) {
      const doc = sourceEditor.view.state.doc;
      for (let line = 1; line <= doc.lines; line++) {
        try {
          const coords = sourceEditor.view.coordsAtPos(doc.line(line).from);
          if (coords && coords.bottom > hostTop + 4) {
            return { line, offsetFromTop: Math.max(0, coords.top - hostTop) };
          }
        } catch { break; }
      }
      return { line: Math.max(1, sourceEditor.getTopLineNumber()), offsetFromTop: 0 };
    }
    const view = editor.view;
    if (!view) return { line: 1, offsetFromTop: 0 };
    const blocks = extractBlockLineMap(currentContent || editor.getMarkdown());
    let pos = 0;
    let fallback = { line: 1, offsetFromTop: 0 };
    for (let index = 0; index < view.state.doc.childCount; index++) {
      const child = view.state.doc.child(index);
      const domNode = view.nodeDOM(pos);
      pos += child.nodeSize;
      const startLine = blocks[index]?.startLine ?? fallback.line;
      if (!(domNode instanceof HTMLElement)) continue;
      const rect = domNode.getBoundingClientRect();
      if (rect.bottom > hostTop + 4) {
        return { line: Math.max(1, startLine), offsetFromTop: Math.max(0, rect.top - hostTop) };
      }
      fallback = { line: Math.max(1, startLine), offsetFromTop: 0 };
    }
    return fallback;
  };
  const revealSourceAnchor = (anchor: { line: number; offsetFromTop: number }): void => {
    const targetLine = Math.max(1, anchor.line);
    const yMargin = Math.max(0, anchor.offsetFromTop);
    const scrollArea = dom.getById('editor-scroll-area');
    if (!scrollArea) return;
    if (isSourceMode && sourceEditor) {
      const docLine = sourceEditor.view.state.doc.line(
        Math.min(targetLine, sourceEditor.view.state.doc.lines),
      );
      let nextTop: number | null = null;
      try {
        const coords = sourceEditor.view.coordsAtPos(docLine.from);
        if (coords) nextTop = scrollArea.scrollTop + (coords.top - scrollArea.getBoundingClientRect().top) - yMargin;
      } catch { /* jsdom */ }
      if (nextTop === null) {
        try { nextTop = sourceEditor.view.lineBlockAt(docLine.from).top - yMargin; } catch { return; }
      }
      if (typeof scrollArea.scrollTo === 'function') {
        scrollArea.scrollTo({ top: Math.max(0, nextTop), behavior: 'auto' });
      } else {
        scrollArea.scrollTop = Math.max(0, nextTop);
      }
      return;
    }
    const view = editor.view;
    if (!view) return;
    try {
      const blocks = extractBlockLineMap(currentContent || editor.getMarkdown());
      let index = blocks.findIndex((block) => targetLine >= block.startLine && targetLine <= block.endLine);
      if (index < 0 && blocks.length) {
        index = blocks.reduce((best, block, i) => {
          const dist = targetLine < block.startLine
            ? block.startLine - targetLine
            : targetLine > block.endLine ? targetLine - block.endLine : 0;
          if (best < 0) return i;
          const bestBlock = blocks[best];
          const bestDist = targetLine < bestBlock.startLine
            ? bestBlock.startLine - targetLine
            : targetLine > bestBlock.endLine ? targetLine - bestBlock.endLine : 0;
          return dist < bestDist ? i : best;
        }, -1);
      }
      if (index >= 0 && index < view.state.doc.childCount) {
        let pos = 0;
        for (let i = 0; i < index; i++) pos += view.state.doc.child(i).nodeSize;
        const domNode = view.nodeDOM(pos);
        if (domNode instanceof HTMLElement) {
          const nextTop = scrollArea.scrollTop
            + (domNode.getBoundingClientRect().top - scrollArea.getBoundingClientRect().top)
            - yMargin;
          if (typeof scrollArea.scrollTo === 'function') {
            scrollArea.scrollTo({ top: Math.max(0, nextTop), behavior: 'auto' });
          } else {
            scrollArea.scrollTop = Math.max(0, nextTop);
          }
          return;
        }
      }
    } catch { /* fall through */ }
    const totalLines = Math.max(1, (currentContent || editor.getMarkdown()).split('\n').length);
    const ratio = Math.min(targetLine - 1, totalLines - 1) / Math.max(1, totalLines - 1);
    const maxScrollTop = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight);
    const top = Math.round(maxScrollTop * ratio);
    if (typeof scrollArea.scrollTo === 'function') scrollArea.scrollTo({ top, behavior: 'auto' });
    else scrollArea.scrollTop = top;
  };
  changeViewController = new ChangeViewController({
    scrollArea: dom.getById('editor-scroll-area')!,
    editorElement,
    currentContent: () => currentContent || editor.getMarkdown(),
    setContent: (content) => {
      currentContent = content;
      if (isSourceMode && sourceEditor) sourceEditor.setContent(content, { addToHistory: true });
      else editor.setContent(content, false, { addToHistory: true, scrollIntoView: false });
      stickyNote.setDocumentContent(content);
      updateTocStatusBar();
    },
    getBaseContent: () => gitBaseContent,
    postEdit,
    stageHunk: (content) => {
      editor.flushSync();
      host.postMessage({ type: 'stageHunk', content });
    },
    getVisibleSourceAnchor,
    revealSourceAnchor,
    onStateChange: (active) => {
      if (!suppressChangeViewPersist && currentFilePath) rememberedChangeViewByPath.set(currentFilePath, active);
      if (active) {
        previousTocClickHandler = toc.sourceClickHandler;
        const reveal = (heading: { level: number; text: string }) => changeViewController?.revealHeading(heading.level, heading.text);
        toc.changeViewClickHandler = reveal;
        toc.sourceClickHandler = reveal;
        toc.enterSourceMode(
          () => changeViewController?.getActiveHeadingPos(toc.getHeadings()) ?? -1,
          dom.getById('editor-scroll-area')!,
        );
      } else {
        toc.exitSourceMode();
        toc.changeViewClickHandler = null;
        toc.sourceClickHandler = previousTocClickHandler;
        previousTocClickHandler = null;
      }
      fileHeader.syncViewChangesState(active, gitHasChanges);
      if (toc.visible) toc.update(editor.view!);
      if (!suppressChangeViewPersist) notifyUiState();
    },
  });
  restoreRememberedChangeView = (): void => {
    if (!changeViewController || !currentFilePath) {
      fileHeader.syncViewChangesState(false, gitHasChanges);
      return;
    }
    if (!gitHasChanges) {
      if (changeViewController.isActive()) {
        suppressChangeViewPersist = true;
        changeViewController.close();
        suppressChangeViewPersist = false;
      }
      fileHeader.syncViewChangesState(false, false);
      return;
    }
    const remembered = Boolean(rememberedChangeViewByPath.get(currentFilePath));
    if (remembered && !changeViewController.isActive()) changeViewController.open();
    fileHeader.syncViewChangesState(Boolean(changeViewController.isActive()), true);
  };
  const restoreChangeViewTocHandler = (): void => {
    if (!changeViewController?.isActive() || isSourceMode) return;
    // SourceModeController clears the ToC source handler when leaving the
    // embedded source editor. Reinstall the Change View handler afterwards so
    // ToC clicks continue to reveal the matching line in the change editor.
    toc.sourceClickHandler = (heading) => changeViewController?.revealHeading(heading.level, heading.text);
    toc.enterSourceMode(
      () => changeViewController?.getActiveHeadingPos(toc.getHeadings()) ?? -1,
      dom.getById('editor-scroll-area')!,
    );
  };
  // 4. Initialize editor
  const tEditorInit = performance.now();
  if (initialSnapshot?.imagePathMap) editor.setImagePathMap(initialSnapshot.imagePathMap);
  editor.init(editorElement, initialSnapshot?.content);
  console.log(`[EasyView_Md perf] editor.init(): ${(performance.now() - tEditorInit).toFixed(1)}ms`);

  const view = editor.view!;
  const revealExternalFollowLine = (line: number): void => {
    const targetLine = Math.max(1, line);
    if (changeViewController?.isActive()) {
      changeViewController.scrollToLine(targetLine);
      return;
    }
    if (isSourceMode && sourceEditor) {
      sourceEditor.scrollToLine(targetLine, 'smooth');
      return;
    }
    const view = editor.view;
    const scrollArea = dom.getById('editor-scroll-area');
    if (!view || !scrollArea) return;
    try {
      const blockLines = extractBlockLineMap(currentContent);
      let index = blockLines.findIndex((block) => targetLine >= block.startLine && targetLine <= block.endLine);
      if (index < 0 && blockLines.length) {
        index = blockLines.reduce((best, block, i) => {
          const dist = targetLine < block.startLine
            ? block.startLine - targetLine
            : targetLine > block.endLine ? targetLine - block.endLine : 0;
          if (best < 0) return i;
          const bestBlock = blockLines[best];
          const bestDist = targetLine < bestBlock.startLine
            ? bestBlock.startLine - targetLine
            : targetLine > bestBlock.endLine ? targetLine - bestBlock.endLine : 0;
          return dist < bestDist ? i : best;
        }, -1);
      }
      if (index >= 0 && index < view.state.doc.childCount) {
        let pos = 0;
        for (let i = 0; i < index; i++) pos += view.state.doc.child(i).nodeSize;
        const domNode = view.nodeDOM(pos);
        if (domNode instanceof HTMLElement) {
          domNode.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
      }
    } catch { /* fall through to line-ratio scroll */ }
    const totalLines = Math.max(1, currentContent.split('\n').length);
    const ratio = Math.min(targetLine - 1, totalLines - 1) / Math.max(1, totalLines - 1);
    const maxScrollTop = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight);
    scrollArea.scrollTo({ top: Math.round(maxScrollTop * ratio), behavior: 'smooth' });
  };
  externalFollowController = new ExternalFollowController(revealExternalFollowLine);
  externalFollowController.setEnabled(autoFollowExternalEdits);
  globalEditorView = view;
  dom.eventTarget.addEventListener('resize', renderWysiwygGhost);
  dom.eventTarget.addEventListener('resize', updateGitChangeRailOffset);
  dom.eventTarget.addEventListener('easyview-toc-layout-change', refreshChangeRailsAfterLayout);
  dom.eventTarget.addEventListener('easyview-editor-layout-change', refreshChangeRailsAfterLayout);
  const editorScrollArea = dom.getById('editor-scroll-area');
  editorScrollArea?.addEventListener('scroll', renderWysiwygGhost, { passive: true });
  const persistScrollHandler = editorScrollArea
    ? () => persistEditorScrollPosition(editorScrollArea, currentContent || editor.getMarkdown())
    : null;
  if (editorScrollArea && persistScrollHandler) {
    editorScrollArea.addEventListener('scroll', persistScrollHandler, { passive: true });
    restoreEditorScrollPosition(editorScrollArea, currentContent || editor.getMarkdown());
  }
  const layoutController = new LayoutController({
    editorElement,
    scrollArea: dom.getById('editor-scroll-area'),
    editorBody: dom.getById('editor-body'),
    isSourceMode: () => isSourceMode,
    getSourceEditor: () => sourceEditor,
    updateGitChangeRailOffset,
    refreshAiChangeMarkers,
    refreshChangeRailsAfterLayout,
    getView: () => editor.view,
    isDarkTheme,
  }, isDark);

  const editorFocusOutHandler = (): void => {
    wysiwygGhostRequestToken++;
    hideWysiwygGhost();
  };
  editorElement.addEventListener('focusout', editorFocusOutHandler);
  toolbar.attach(view);

  // Initialize custom context menu (Cut/Copy/Paste/Paste as Text)
  const contextPasteParser = createPasteParser();
  const contextMenuCleanup = initContextMenu(
    editorElement,
    () => editor.view,
    () => contextPasteParser,
    dom.root,
    error => showToast(error instanceof Error ? error.message : String(error)),
    hostActions.openInBuiltinBrowser
      ? { label: tContextMenu('openInBrowser'), open: hostActions.openInBuiltinBrowser }
      : undefined,
  );

  // Create Find & Replace panel
  const findReplacePanel = new FindAndReplacePanel(view);
  findReplacePanel.setSourceCallbacks(
    () => sourceEditor,
    () => isSourceMode
  );

  // Create Table of Contents sidebar
  const toc = new TableOfContents(view, {
    position: currentOutlinePosition,
    dom,
    ...headingPathActions,
    ...(uiMode === 'desktop' ? {
      miniMap: {
        onPin: () => setOutlineVisibleImpl(true),
        onUnpin: () => setOutlineVisibleImpl(false),
      },
      dockGrip: true,
    } : {}),
  });
  toc.setFilePath(currentFilePath);
  setOutlinePositionImpl = (position) => {
    currentOutlinePosition = position;
    toc.setPosition(position);
  };
  setOutlineVisibleImpl = (visible) => {
    if (visible === toc.visible && visible === isTocVisible) return;
    if (visible) toc.open();
    else toc.close();
    isTocVisible = toc.visible;
    if (isTocVisible) updateTocStatusBar();
    fileHeader.syncTocState(isTocVisible);
    refreshChangeRailsAfterLayout();
    notifyUiState();
  };
  {
    const previousSetDocumentActive = setDocumentActiveImpl;
    setDocumentActiveImpl = (active) => {
      previousSetDocumentActive(active);
      if (active) toc.setFilePath(currentFilePath);
    };
  }

  // Create History panel — pure visualizer, reads from PM/CM/DualHistory
  const historyPanel = new HistoryPanel({
    getView: () => editor.view,
    getDualHistory: () => dualHistory,
    getOperationLog: () => editOperationLog,
    getIsSourceMode: () => isSourceMode,
    getSourceView: () => sourceEditor?.view ?? null,
    triggerUndo() {
      if (isSourceMode && sourceEditor) {
        cmUndo(sourceEditor.view);
      } else if (editor.view) {
        undo(editor.view.state, editor.view.dispatch);
      }
    },
    triggerRedo() {
      if (isSourceMode && sourceEditor) {
        cmRedo(sourceEditor.view);
      } else if (editor.view) {
        redo(editor.view.state, editor.view.dispatch);
      }
    },
    onVisibilityChange(visible) {
      fileHeader.getHistoryBtn().classList.toggle('active', visible);
      refreshChangeRailsAfterLayout();
    },
  });
  refreshHistoryPanel = () => historyPanel.refresh();

  // 5. Wire file header handlers
  fileHeader.setScrollTopHandler(() => layoutController.scrollTop());
  fileHeader.setScrollBottomHandler(() => layoutController.scrollBottom());

  setDirtyImpl = (dirty) => fileHeader.syncSaveState(dirty);
  fileHeader.setSaveHandler(() => {
    editor.flushSync();
    fileHeader.syncSaveState(false);
    fileHeader.showSavedFeedback();
    host.postMessage({ type: 'save' });
  });

  fileHeader.setStageHandler(() => {
    editor.flushSync();
    host.postMessage({ type: 'stageFile' });
  });
  const openCommitComposer = (): void => {
    editor.flushSync();
    fileHeader.openCommitModal();
    fileHeader.setCommitMessageLoading(host.capabilities.aiCommitMessage);
    if (host.capabilities.aiCommitMessage) {
      host.postMessage({ type: 'generateCommitMessage' });
    }
  };
  fileHeader.setCommitHandler(openCommitComposer);
  fileHeader.setCommitConfirmHandler((message) => {
    editor.flushSync();
    fileHeader.setCommitInProgress(true, 'commit');
    host.postMessage({ type: 'commitFile', message });
  });
  fileHeader.setCommitSyncHandler((message) => {
    editor.flushSync();
    fileHeader.setCommitInProgress(true, 'sync');
    host.postMessage({ type: 'syncFile', message });
  });
  fileHeader.setTerminalHandler(() => {
    terminalModal.toggle();
  });
  fileHeader.setHistoryHandler(() => {
    historyPanel.toggle();
  });
  fileHeader.setTocHandler(() => setOutlineVisibleImpl(!toc.visible));

  let isAllCollapsed = false;
  fileHeader.setCollapseHandler(() => {
    isAllCollapsed = !isAllCollapsed;
    toggleAllHeadings(view, isAllCollapsed);
  });

  const exportController = new LazyExportController({
    editor,
    view,
    fileHeader,
    host,
    isSourceMode: () => isSourceMode,
    getSourceEditor: () => sourceEditor,
  });
  exportController.installImageResolutionBridge();
  exportController.registerFileHeaderHandlers();


  hideWysiwygGhost = () => {
    wysiwygGhostSuggestion = null;
    wysiwygGhostEl.style.display = 'none';
    wysiwygGhostEl.textContent = '';
  };

  renderWysiwygGhost = () => {
    if (isSourceMode || !editor.view || !wysiwygGhostSuggestion) {
      wysiwygGhostEl.style.display = 'none';
      return;
    }

    const selection = editor.view.state.selection;
    if (!selection.empty || selection.from !== wysiwygGhostSuggestion.anchor) {
      wysiwygGhostEl.style.display = 'none';
      return;
    }

    try {
      const caretRect = editor.view.coordsAtPos(wysiwygGhostSuggestion.anchor);
      const fontSource = (window.getSelection()?.anchorNode?.parentElement as HTMLElement | null) ?? editorElement;
      const computed = getComputedStyle(fontSource);

      wysiwygGhostEl.textContent = wysiwygGhostSuggestion.displayText;
      wysiwygGhostEl.style.left = `${caretRect.left}px`;
      wysiwygGhostEl.style.top = `${caretRect.top}px`;
      wysiwygGhostEl.style.lineHeight = `${caretRect.bottom - caretRect.top}px`;
      wysiwygGhostEl.style.fontFamily = computed.fontFamily;
      wysiwygGhostEl.style.fontSize = computed.fontSize;
      wysiwygGhostEl.style.fontWeight = computed.fontWeight;
      wysiwygGhostEl.style.fontStyle = computed.fontStyle;
      wysiwygGhostEl.style.letterSpacing = computed.letterSpacing;
      wysiwygGhostEl.style.display = 'block';
    } catch {
      wysiwygGhostEl.style.display = 'none';
    }
  };

  const getWysiwygApproxSourcePosition = (pmView: EditorView): { line: number; character: number } => {
    const selection = pmView.state.selection;
    const head = selection.from;
    const $from = pmView.state.doc.resolve(head);
    if (!$from.parent.isTextblock) return { line: 0, character: 0 };

    const textBeforeBlock = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n');
    const textBeforeLine = textBeforeBlock.split('\n').at(-1) ?? textBeforeBlock;
    const fullBlockText = $from.parent.textBetween(0, $from.parent.content.size, '\n', '\n');
    const blockLines = fullBlockText.split('\n');
    const currentLineIndex = Math.max(0, textBeforeBlock.split('\n').length - 1);
    const lineText = blockLines[currentLineIndex] ?? fullBlockText;
    const wordPrefixMatch = textBeforeLine.match(/[\p{L}\p{N}_-]+$/u);
    const wordPrefix = wordPrefixMatch?.[0] ?? '';
    const markdown = currentContent || editor.getMarkdown();
    const approx = findApproximateMarkdownPosition(markdown, lineText, textBeforeLine, wordPrefix);

    if (cachedLineMapMarkdown !== markdown) {
      cachedLineMapMarkdown = markdown;
      cachedTextblockLineMap = extractTextblockLineMap(markdown);
      cachedMarkdownLines = markdown.split('\n');
    }

    let textblockOrdinal = 0;
    let targetOrdinal = -1;
    pmView.state.doc.descendants((node, pos) => {
      if (!node.isTextblock) return;
      const from = pos + 1;
      const to = from + node.content.size;
      if (targetOrdinal === -1 && head >= from && head <= to) {
        targetOrdinal = textblockOrdinal;
        return false;
      }
      textblockOrdinal++;
    });

    if (targetOrdinal >= 0 && targetOrdinal < cachedTextblockLineMap.length) {
      const mappedLine1Based = cachedTextblockLineMap[targetOrdinal];
      const rawLine = cachedMarkdownLines[Math.max(0, mappedLine1Based - 1)] ?? '';
      const beforeIdx = textBeforeLine ? rawLine.indexOf(textBeforeLine) : -1;
      const character = beforeIdx >= 0 ? beforeIdx + textBeforeLine.length : approx.character;
      return {
        line: Math.max(0, mappedLine1Based - 1),
        character: Math.max(0, character),
      };
    }

    return approx;
  };

  let tocStatusRaf: number | null = null;
  const flushTocStatusBar = () => {
    if (!toc.visible) return;
    const markdown =
      isSourceMode && sourceEditor
        ? stripSettingsComment(sourceEditor.getContent())
        : currentContent || editor.getMarkdown();

    if (isSourceMode && sourceEditor) {
      const sourceSelection = sourceEditor.view.state.selection.main;
      const head = sourceSelection.head;
      const line = sourceEditor.view.state.doc.lineAt(head);
      toc.setStatus({
        totalChars: markdown.length,
        line: line.number,
        selectedChars: Math.abs(sourceSelection.to - sourceSelection.from),
      });
      return;
    }

    if (editor.view) {
      const approx = getWysiwygApproxSourcePosition(editor.view);
      const pmSelection = editor.view.state.selection;
      toc.setStatus({
        totalChars: markdown.length,
        line: approx.line + 1,
        selectedChars: Math.abs(pmSelection.to - pmSelection.from),
      });
      return;
    }

    toc.setStatus({
      totalChars: markdown.length,
      line: 1,
      selectedChars: 0,
    });
  };
  updateTocStatusBar = () => {
    if (!toc.visible) return;
    if (tocStatusRaf !== null) return;
    tocStatusRaf = requestAnimationFrame(() => {
      tocStatusRaf = null;
      flushTocStatusBar();
    });
  };
  updateTocStatusBar();

  getWysiwygTabContext = (pmView: EditorView) => {
    const selection = pmView.state.selection;
    if (!selection.empty) return null;

    const { $from } = selection;
    if (!$from.parent.isTextblock) return null;

    const textBeforeBlock = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n');
    const textBeforeLine = textBeforeBlock.split('\n').at(-1) ?? textBeforeBlock;
    const wordPrefixMatch = textBeforeLine.match(/[\p{L}\p{N}_-]+$/u);
    const wordPrefix = wordPrefixMatch?.[0] ?? '';
    if (textBeforeLine.trim().length === 0) return null;

    const approx = getWysiwygApproxSourcePosition(pmView);

    return {
      anchor: selection.from,
      replaceFrom: selection.from - wordPrefix.length,
      replaceTo: selection.from,
      wordPrefix,
      approx,
    };
  };

  scheduleWysiwygGhost = (pmView: EditorView) => {
    wysiwygGhostRequestToken++;
    if (wysiwygGhostTimer) {
      clearTimeout(wysiwygGhostTimer);
      wysiwygGhostTimer = null;
    }

    const selection = pmView.state.selection;
    if (!selection.empty || !selection.$from.parent.isTextblock) {
      hideWysiwygGhost();
      return;
    }

    const requestToken = wysiwygGhostRequestToken;
    wysiwygGhostTimer = setTimeout(() => {
      if (requestToken !== wysiwygGhostRequestToken || !editor.view) return;
      const context = getWysiwygTabContext(editor.view);
      if (!context) {
        hideWysiwygGhost();
        return;
      }
      void requestTabCompletionFromHost(context.approx.line, context.approx.character, context.wordPrefix)
        .then((completion) => {
          if (requestToken !== wysiwygGhostRequestToken || !editor.view) return;

          const activeSelection = editor.view.state.selection;
          if (!activeSelection.empty || activeSelection.from !== context.anchor) return;

          const insertText = completion?.insertText ?? '';
          const currentText = editor.view.state.doc.textBetween(context.replaceFrom, context.replaceTo, '\n', '\n');
          const displayText = insertText.startsWith(currentText) ? insertText.slice(currentText.length) : insertText;

          if (!displayText) {
            hideWysiwygGhost();
            return;
          }

          wysiwygGhostSuggestion = {
            anchor: context.anchor,
            replaceFrom: context.replaceFrom,
            replaceTo: context.replaceTo,
            insertText,
            displayText,
          };
          renderWysiwygGhost();
        })
        .catch(() => {
          if (requestToken === wysiwygGhostRequestToken) {
            hideWysiwygGhost();
          }
        });
    }, 120);
  };

  // Custom editors do not have a native Cursor completion provider. Sending a
  // host request for every ProseMirror selection update creates an unbounded
  // request/response loop in Cursor's inline-suggestion machinery. Keep the
  // unsupported capability local and let SourceEditor fall back to indentation.
  const requestTabCompletionFromHost = async (
    _line: number,
    _character: number,
    _wordPrefix: string,
  ): Promise<{
    insertText: string;
    replaceStartCharacter?: number;
    replaceEndCharacter?: number;
  } | null> => null;

  runWysiwygTabCompletion = (pmView: EditorView): boolean => {
    const selection = pmView.state.selection;
    if (!selection.empty) return false;

    if (wysiwygGhostSuggestion && selection.from === wysiwygGhostSuggestion.anchor) {
      pmView.dispatch(
        pmView.state.tr.insertText(
          wysiwygGhostSuggestion.insertText,
          wysiwygGhostSuggestion.replaceFrom,
          wysiwygGhostSuggestion.replaceTo
        )
      );
      hideWysiwygGhost();
      pmView.focus();
      return true;
    }

    const context = getWysiwygTabContext(pmView);
    if (!context) return false;

    void requestTabCompletionFromHost(context.approx.line, context.approx.character, context.wordPrefix).then(
      (completion) => {
        if (!completion?.insertText || !editor.view) return;

        const activeSelection = editor.view.state.selection;
        if (!activeSelection.empty || activeSelection.from !== context.anchor) return;

        editor.view.dispatch(
          editor.view.state.tr.insertText(completion.insertText, context.replaceFrom, context.replaceTo)
        );
        hideWysiwygGhost();
        editor.view.focus();
      }
    );

    return true;
  };

  // 6. Source mode toggle
  sourceModeController = new SourceModeController({
    dom,
    editor,
    openSourceDocument: (request: EditorSourceDocumentRequest) => {
      const action = hostActions.openSourceDocument;
      if (!action) throw new Error('Host source document action is unavailable');
      action(request);
    },
    fileHeader,
    toolbar,
    toc,
    dualHistory,
    editOperationLog,
    historyPanel,
    getSourceEditor: () => sourceEditor,
    setSourceEditor: (value) => { sourceEditor = value; },
    getView: () => editor.view,
    getCurrentContent: () => currentContent,
    setCurrentContent: (content) => { currentContent = content; },
    isSourceMode: () => isSourceMode,
    setSourceMode: (value) => {
      isSourceMode = value;
      notifyUiState();
    },
    getFullWidth: () => isFullWidth,
    getTocVisible: () => isTocVisible,
    getTableWrap: () => isTableWrap,
    getSkipHistoryRecord: () => _skipDualHistoryRecord,
    setSkipHistoryRecord: (value) => { _skipDualHistoryRecord = value; },
    setHasEditedInCurrentMode: (value) => { _hasEditedInCurrentMode = value; },
    setModeEntryContent: (content) => { _modeEntryContent = content; },
    hideGhost: () => hideWysiwygGhost(),
    postEdit,
    requestTabCompletion: requestTabCompletionFromHost,
    describeSourceDocChange,
    syncSourceHistory: (state) => {
      editOperationLog.sync(cmUndoDepth(state), cmRedoDepth(state), 'source');
    },
    updateTocStatus: updateTocStatusBar,
    scheduleWysiwygGhost: (currentView) => scheduleWysiwygGhost(currentView),
    getWysiwygApproxSourcePosition,
  });

  fileHeader.setSourceHandler(() => {
    openPreferredSourceMode();
    restoreChangeViewTocHandler();
  });
  if (host.capabilities.sourceMode === 'embedded') {
    fileHeader.getSourceBtn().title = tEditorCore('source.toggle');
  }
  fileHeader.setStickyNoteHandler(() => {
    stickyNote.toggle();
  });
  fileHeader.setAiChatHandler(() => {
    aiChatPanel.toggle();
  });

  let zoomLevel = 100;
  const applyDesktopZoom = (next: number): void => {
    zoomLevel = Math.max(50, Math.min(200, next));
    const scrollArea = dom.getById('editor-scroll-area');
    if (scrollArea) scrollArea.style.fontSize = `${zoomLevel}%`;
    dom.eventTarget.dispatchEvent(new CustomEvent('easyview-editor-layout-change'));
  };
  executeCommandImpl = (command) => {
    switch (command) {
      case 'toggleOutline':
        setOutlineVisibleImpl(!toc.visible);
        return;
      case 'toggleSourceMode':
        openPreferredSourceMode();
        restoreChangeViewTocHandler();
        notifyUiState();
        return;
      case 'toggleFullWidth':
        isFullWidth = !isFullWidth;
        dom.getById('editor')?.classList.toggle('full-width', isFullWidth);
        fileHeader.syncFullWidthState(isFullWidth);
        dom.eventTarget.dispatchEvent(new CustomEvent('easyview-editor-layout-change'));
        notifyUiState();
        return;
      case 'toggleTableWrap':
        isTableWrap = !isTableWrap;
        dom.getById('editor')?.classList.toggle('table-wrap', isTableWrap);
        fileHeader.syncTableWrapState(isTableWrap);
        dom.eventTarget.dispatchEvent(new CustomEvent('easyview-table-wrap-layout-change'));
        notifyUiState();
        return;
      case 'toggleViewChanges':
        if (host.capabilities.git) fileHeader.triggerViewChanges();
        return;
      case 'toggleTheme': fileHeader.cycleTheme(); return;
      case 'zoomIn': applyDesktopZoom(zoomLevel + 10); return;
      case 'zoomOut': applyDesktopZoom(zoomLevel - 10); return;
      case 'resetZoom': applyDesktopZoom(100); return;
      case 'scrollTop': layoutController.scrollTop(); return;
      case 'scrollBottom': layoutController.scrollBottom(); return;
      case 'toggleHeadingCollapse': isAllCollapsed = !isAllCollapsed; toggleAllHeadings(view, isAllCollapsed); return;
      case 'toggleHistory': historyPanel.toggle(); return;
      case 'toggleStickyNote': stickyNote.toggle(); return;
      case 'toggleAiChat':
        if (host.capabilities.aiChat) aiChatPanel.toggle();
        return;
      case 'openTerminal': terminalModal.toggle(); return;
      case 'stageFile': editor.flushSync(); host.postMessage({ type: 'stageFile' }); return;
      case 'openCommit': openCommitComposer(); return;
      case 'syncGit': openCommitComposer(); return;
      case 'exportHtmlLight': void exportController.exportHtml('light'); return;
      case 'exportHtmlDark': void exportController.exportHtml('dark'); return;
      case 'exportPdfLight': void exportController.exportPdf('light'); return;
      case 'exportPdfDark': void exportController.exportPdf('dark'); return;
      case 'exportDocx': void exportController.exportDocx(); return;
      case 'findReplace': findReplacePanel.open(true); return;
    }
  };

  const shortcutUnregister = new ShortcutController({
    host,
    fileHeader,
    layout: layoutController,
    terminal: terminalModal,
    stickyNote,
    aiChat: aiChatPanel,
    getShortcut: (action) => toolbarShortcuts[action],
    matchesShortcut: eventMatchesShortcut,
    isSourceMode: () => isSourceMode,
    toggleSourceMode,
    openSourceDocument: openPreferredSourceMode,
    openCommitComposer,
    copyOutlinePath: copyOutlinePathForSelection,
    copyFullPath: copyFullPathForSelection,
    flushEditor: () => editor.flushSync(),
    keyEventTarget: dom.root,
  }).register();

  // 7. Event listeners
  const openLinkHandler = ((e: CustomEvent) => {
    host.postMessage({ type: 'openLink', url: e.detail.url });
  }) as EventListener;
  const imageSelectedHandler = ((e: CustomEvent) => {
    const { pos, node, dom } = e.detail;
    imageToolbar.show(view, pos, node, dom);
  }) as EventListener;
  const pickImageHandler = ((e: CustomEvent) => {
    host.postMessage({ type: 'pickImage', pos: e.detail.pos });
  }) as EventListener;
  const dropImagesHandler = ((e: CustomEvent) => {
    const { paths, pos } = e.detail;
    host.postMessage({ type: 'dropImages', paths, pos });
  }) as EventListener;
  const pasteImageHandler = ((event: CustomEvent<ImagePasteRequest>) => {
    event.stopPropagation();
    const request = event.detail;
    const documentId = editorSync?.documentId;
    if (!documentId) { request.cancel(); return; }
    const requestId = crypto.randomUUID();
    const task = request.image.then(async ({ dataUrl, name }) => {
      if (disposed) return;
      const saved = new Promise<PastedImage>((resolve, reject) => {
        imagePasteRequests.set(requestId, { resolve, reject });
        Promise.resolve(host.postMessage({ type: 'pasteImage', requestId, documentId, dataUrl, name })).catch(reject);
      });
      const image = await saved;
      if (!disposed) request.insert(image);
    }).catch(error => {
      request.cancel();
      if (!disposed) showToast(error instanceof Error ? error.message : String(error));
    }).finally(() => {
      imagePasteRequests.delete(requestId);
      imagePasteTasks.delete(task);
    });
    imagePasteTasks.add(task);
  }) as EventListener;
  dom.eventTarget.addEventListener('inlinemd:openLink', openLinkHandler);
  dom.eventTarget.addEventListener('inlinemd:imageSelected', imageSelectedHandler);
  dom.eventTarget.addEventListener('inlinemd:pickImage', pickImageHandler);
  dom.eventTarget.addEventListener('inlinemd:dropImages', dropImagesHandler);
  dom.eventTarget.addEventListener('inlinemd:savePastedImage', pasteImageHandler);

  // 8. Theme change observer
  const themeChangeHandler = ((event: CustomEvent) => {
    layoutController.applyThemeChange(!!event.detail?.isDark);
  }) as EventListener;
  dom.eventTarget.addEventListener('inlinemd:themeChanged', themeChangeHandler);
  const themeObserver = new MutationObserver(() => layoutController.applyThemeChange());
  themeObserver.observe(dom.themeRoot, { attributes: true, attributeFilter: ['class', 'style'] });

  // 9. Message handling
  let initReceived = false;

  const handleHostMessage = (message: HostToEditorMessage): void => {
    if (message.type === 'pasteImageResult') {
      const request = imagePasteRequests.get(message.requestId);
      if (request) {
        if (message.result.ok) {
          editor.addImagePath(message.result.originalSrc, message.result.src);
          request.resolve(message.result);
        } else request.reject(new Error(message.result.message));
      }
      return;
    }
    if (terminalModal.handleMessage(message)) {
      return;
    }
    if (aiChatPanel.handleMessage(message)) {
      return;
    }

    if (handleHostMessageSideEffect(message, {
      onCommitMessageGenerated: (generatedMessage, source) => {
        if (generatedMessage.trim()) fileHeader.setCommitMessage(generatedMessage, source);
        else fileHeader.setCommitError(tEditorCore('commit.generateEmpty'));
      },
      onCommitMessageGenerationFailed: (messageText) => {
        fileHeader.setCommitError(messageText);
        showToast(messageText);
      },
      onStageFileCompleted: (messageText) => showToast(messageText),
      onStageFileFailed: (messageText) => showToast(messageText),
      onCommitFileCompleted: (messageText) => {
        fileHeader.setCommitInProgress(false);
        showToast(messageText);
      },
      onCommitFileFailed: (messageText) => {
        fileHeader.setCommitInProgress(false);
        fileHeader.setCommitError(messageText);
        showToast(messageText);
      },
      onSyncFileCompleted: (messageText) => {
        fileHeader.setCommitInProgress(false);
        fileHeader.closeCommitModal();
        showToast(messageText);
      },
      onSyncFileFailed: (messageText) => {
        fileHeader.setCommitInProgress(false, 'sync');
        fileHeader.setCommitError(messageText);
        showToast(messageText);
      },
      onClipboardCopyCompleted: (messageText) => showToast(messageText),
      onClipboardCopyFailed: (messageText) => showToast(messageText),
      onFocus: () => editor.focus(),
      onRevealCursor: (cursorLine, totalLinesFromMsg) => {
        const scrollArea = dom.getById('editor-scroll-area');
        if (!scrollArea) return;
        const totalLinesFromContent = Math.max(1, currentContent.split('\n').length);
        const safeTotal = Math.max(1, totalLinesFromMsg || totalLinesFromContent);
        const safeLine = Math.min(Math.max(0, cursorLine), safeTotal - 1);
        const ratio = safeLine / Math.max(1, safeTotal - 1);
        const applyReveal = () => {
          const maxScrollTop = Math.max(0, scrollArea.scrollHeight - scrollArea.clientHeight);
          scrollArea.scrollTop = Number.isFinite(ratio) ? Math.round(maxScrollTop * ratio) : 0;
        };
        applyReveal();
        requestAnimationFrame(applyReveal);
        setTimeout(applyReveal, 80);
      },
      onFileRenamed: (fileName) => fileHeader.setName(fileName),
      onRequestExportHtml: (theme) => void exportController.exportHtml(theme),
      onRequestExportPdf: (theme) => void exportController.exportPdf(theme),
      onRequestExportDocx: () => void exportController.exportDocx(),
      onImageSelected: ({ src, originalSrc, pos }) => {
        if (!src) return;
        editor.insertImage(src, originalSrc, pos);
        if (typeof pos === 'number' && pos >= 0) showToast(tEditorCore('image.replaced'));
      },
      onImagesDropped: ({ images, pos }) => {
        if (!images?.length) return;
        editor.insertImagesAtPos(images, typeof pos === 'number' ? pos : 0);
        showToast(images.length === 1 ? tEditorCore('image.inserted') : tEditorCore('image.insertedMany', { count: images.length }));
      },
    })) {
      return;
    }

    switch (message.type) {
      case 'flushDocument': {
        editor.flushSync();
        void (editorSync?.whenSynced() ?? Promise.resolve()).then(
          () => host.postMessage({ type: 'documentFlushed', requestId: message.requestId }),
          error => host.postMessage({ type: 'documentFlushed', requestId: message.requestId, error: String(error) }),
        );
        break;
      }
      case 'documentSnapshot':
      case 'documentActivate':
      case 'documentPatched':
      case 'editsApplied':
      case 'resyncRequired': {
        const previousContent = currentContent;
        editorSync?.handleMessage(message);
        if (message.type === 'documentPatched' && message.source === 'external' && currentContent !== previousContent) {
          externalFollowController?.enqueue(previousContent, currentContent, message.revision);
        }
        break;
      }

      case 'gitRefreshStatus':
        if (message.documentId === editorSync?.documentId && message.revision === editorSync.revision) {
          gitRefreshStatus = message.status;
          aiChangesExtension.refreshVisibleJumpToast(editor.view);
        }
        break;

      case 'gitStatusChanged':
        if (view && message.revision === (editorSync?.revision ?? message.revision)) {
          gitRefreshStatus = 'ready';
          gitBaseContent = message.snapshot?.baseContent ?? '';
          gitHasChanges = Array.isArray(message.lineRanges) && message.lineRanges.length > 0;
          restoreRememberedChangeView();
          changeViewController?.setBaseContent(gitBaseContent);
          view.dispatch(view.state.tr.setMeta(GIT_CHANGE_META, {
            revision: message.revision,
            markdown: currentContent,
            lineRanges: Array.isArray(message.lineRanges) ? message.lineRanges : [],
          }));
          aiChangesExtension.refreshVisibleJumpToast(view);
        }
        break;

      case 'setProductTheme': {
        const mode = message.mode;
        if (mode === 'light' || mode === 'gray' || mode === 'dark') {
          setThemeModeImpl(mode);
        }
        break;
      }

    }
  };

  const hostSubscription = host.subscribe(handleHostMessage);

  const isResizeObserverLoopDiagnostic = (message: string): boolean =>
    message === 'ResizeObserver loop completed with undelivered notifications.' ||
    message === 'ResizeObserver loop limit exceeded';

  const errorHandler = (event: ErrorEvent): void => {
    if (isResizeObserverLoopDiagnostic(event.message)) {
      // Chromium reports this as a window error even though it is a recoverable
      // layout diagnostic. Keep it out of the user-facing VS Code error dialog.
      console.warn(`[EasyView_Md] ${event.message}`);
      return;
    }

    host.postMessage({
      type: 'webviewRuntimeError',
      source: 'window-error',
      message: event.message,
      stack: event.error?.stack ?? '',
    });
  };
  dom.eventTarget.addEventListener('error', errorHandler as EventListener);

  const unhandledRejectionHandler = (event: PromiseRejectionEvent): void => {
    const reason = event.reason;
    host.postMessage({
      type: 'webviewRuntimeError',
      source: 'unhandled-rejection',
      message: reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason),
      stack: reason instanceof Error ? (reason.stack ?? '') : '',
    });
  };
  dom.eventTarget.addEventListener('unhandledrejection', unhandledRejectionHandler as EventListener);

  // 10. Bootstrap
  const tBootstrap = performance.now();
  console.log(`[EasyView_Md perf] pre-bootstrap setup: ${(tBootstrap - tInit).toFixed(1)}ms`);
  if (initialMessage) {
    handleHostMessage(initialMessage);
  }
  if (!editorSync?.isReady) {
    host.postMessage({ type: 'ready' });
    readyRetryTimer = setInterval(() => {
      if (initReceived || disposed) {
        if (readyRetryTimer) clearInterval(readyRetryTimer);
        readyRetryTimer = null;
        return;
      }
      host.postMessage({ type: 'ready' });
    }, 500);
    readyRetryStopTimer = setTimeout(() => {
      if (readyRetryTimer) clearInterval(readyRetryTimer);
      readyRetryTimer = null;
      readyRetryStopTimer = null;
    }, 10000);
  }

  return {
    executeCommand: (command: EasyViewEditorCommand) => executeCommandImpl(command),
    setDirty: (dirty: boolean) => setDirtyImpl(dirty),
    setOutlineVisible: (visible: boolean) => setOutlineVisibleImpl(visible),
    setAiChatVisible: (visible: boolean) => setAiChatVisibleImpl(visible),
    addWorkspaceFileRefs: (relativePaths: string[]) => addWorkspaceFileRefsImpl(relativePaths),
    getDocumentContent: () => getDocumentContentImpl(),
    getDocumentFilePath: () => getDocumentFilePathImpl(),
    getDocumentFileName: () => getDocumentFileNameImpl(),
    applyDocumentEdit: (content: string) => applyDocumentEditImpl(content),
    getUiState,
    subscribeUiState: (listener: (state: EasyViewEditorUiState) => void) => {
      uiStateListeners.add(listener);
      listener(getUiState());
      return { unsubscribe: () => uiStateListeners.delete(listener) };
    },
    setOutlineWidth: (width: number) => toc.setWidth(width),
    setOutlinePosition: setOutlinePositionImpl,
    getThemeState: getThemeStateImpl,
    setThemeDepth: setThemeDepthImpl,
    getAccentTheme: getAccentThemeImpl,
    setAccentTheme: setAccentThemeImpl,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      hostSubscription.unsubscribe();
      if (readyRetryTimer) clearInterval(readyRetryTimer);
      if (readyRetryStopTimer) clearTimeout(readyRetryStopTimer);
      editorSync?.dispose();
      editorSync = null;
      readyRetryTimer = null;
      readyRetryStopTimer = null;
      dom.eventTarget.removeEventListener('error', errorHandler as EventListener);
      dom.eventTarget.removeEventListener('unhandledrejection', unhandledRejectionHandler as EventListener);
      dom.eventTarget.removeEventListener('inlinemd:openLink', openLinkHandler);
      dom.eventTarget.removeEventListener('inlinemd:imageSelected', imageSelectedHandler);
      dom.eventTarget.removeEventListener('inlinemd:pickImage', pickImageHandler);
      dom.eventTarget.removeEventListener('inlinemd:dropImages', dropImagesHandler);
      dom.eventTarget.removeEventListener('inlinemd:savePastedImage', pasteImageHandler);
      imagePasteRequests.forEach(request => request.reject(new Error('Editor disposed')));
      imagePasteRequests.clear();
      dom.eventTarget.removeEventListener('inlinemd:themeChanged', themeChangeHandler);
      dom.eventTarget.removeEventListener('easyview-toc-layout-change', refreshChangeRailsAfterLayout);
      dom.eventTarget.removeEventListener('easyview-editor-layout-change', refreshChangeRailsAfterLayout);
      dom.window.removeEventListener(TABLE_CELL_POPUP_OPEN_EVENT, tableCellPopupOpenHandler);
      dom.window.removeEventListener(TABLE_CELL_POPUP_CLOSE_EVENT, tableCellPopupCloseHandler);
      dom.eventTarget.removeEventListener('resize', renderWysiwygGhost);
      dom.eventTarget.removeEventListener('resize', updateGitChangeRailOffset);
      editorScrollArea?.removeEventListener('scroll', renderWysiwygGhost);
      if (editorScrollArea && persistScrollHandler) editorScrollArea.removeEventListener('scroll', persistScrollHandler);
      editorElement.removeEventListener('focusout', editorFocusOutHandler);
      if (tocStatusRaf !== null) cancelAnimationFrame(tocStatusRaf);
      tocStatusRaf = null;
      if (changeRailsRaf !== null) cancelAnimationFrame(changeRailsRaf);
      changeRailsRaf = null;
      if (changeRailsTimer60 !== null) clearTimeout(changeRailsTimer60);
      changeRailsTimer60 = null;
      if (changeRailsTimer220 !== null) clearTimeout(changeRailsTimer220);
      changeRailsTimer220 = null;
      if (wysiwygGhostTimer) clearTimeout(wysiwygGhostTimer);
      wysiwygGhostTimer = null;
      wysiwygGhostRequestToken++;
      wysiwygGhostEl.remove();
      themeObserver.disconnect();
      contextMenuCleanup();
      shortcutUnregister();
      exportController.dispose();
      sourceModeController?.dispose();
      changeViewController?.dispose();
      changeViewController = null;
      externalFollowController?.dispose();
      externalFollowController = null;
      imageToolbar.destroy();
      linkEditPopup.destroy();
      fileHeader.destroy();
      terminalModal.destroy();
      aiChatPanel.destroy();
      historyPanel.destroy();
      findReplacePanel.destroy();
      layoutController.dispose();
      toc.destroy();
      toolbar.destroy();
      stickyNote.destroy();
      editor.destroy();
      (dom.root as any).__easyviewCopyOutlinePath = undefined;
      (dom.root as any).__easyviewCopyFullPath = undefined;
      globalEditorView = null;
    },
  };
}

  const bootstrap = new EditorBootstrap({
    initialize: () => {
      try {
        return initEditor();
      } catch (error) {
        throw error;
      }
    },
    document: dom.document,
    installStyles: () => {
      ensurePlaceholderHorizontalFlowStyles();
      ensureMinimalGitChangeStyles();
      ensureEditorContentGutterStyles();
      ensureTableWidthStyles();
      installOverlayScrollbarReveal(dom.document);
    },
  }).start();

  return {
    executeCommand: (command: EasyViewEditorCommand) => executeCommandImpl(command),
    setDirty: (dirty: boolean) => setDirtyImpl(dirty),
    setOutlineVisible: (visible: boolean) => setOutlineVisibleImpl(visible),
    setAiChatVisible: (visible: boolean) => setAiChatVisibleImpl(visible),
    setTerminalVisible: (visible: boolean) => setTerminalVisibleImpl(visible),
    addWorkspaceFileRefs: (relativePaths: string[]) => addWorkspaceFileRefsImpl(relativePaths),
    getDocumentContent: () => getDocumentContentImpl(),
    getDocumentFilePath: () => getDocumentFilePathImpl(),
    getDocumentFileName: () => getDocumentFileNameImpl(),
    applyDocumentEdit: (content: string) => applyDocumentEditImpl(content),
    getUiState,
    subscribeUiState: (listener: (state: EasyViewEditorUiState) => void) => {
      uiStateListeners.add(listener);
      listener(getUiState());
      return { unsubscribe: () => uiStateListeners.delete(listener) };
    },
    setOutlineWidth: (width: number) => {
      // The command facade is available after bootstrap; this method is safe
      // during host initialization because it only changes the TOC shell.
      const sidebar = dom.query<HTMLElement>('.toc-sidebar');
      if (sidebar) {
        const safeWidth = Math.max(220, Math.min(8000, Math.round(width)));
        sidebar.style.width = `${safeWidth}px`;
        sidebar.style.minWidth = `${safeWidth}px`;
      }
    },
    setOutlinePosition: (position: 'left' | 'right') => setOutlinePositionImpl(position),
    getThemeState: () => getThemeStateImpl(),
    setThemeMode: (mode: EasyViewThemeMode) => setThemeModeImpl(mode),
    setThemeDepth: (depth: number) => setThemeDepthImpl(depth),
    getAccentTheme: () => getAccentThemeImpl(),
    setAccentTheme: (theme: EasyViewAccentTheme) => setAccentThemeImpl(theme),
    setDocumentActive: (active: boolean) => setDocumentActiveImpl(active),
    dispose: () => {
      bootstrap.dispose();
    },
  };
}
export { TimelinePanel } from './timeline/TimelinePanel';
export { HistoryView } from './timeline/HistoryView';
export { setMermaidSandboxRenderer, type MermaidSvgRenderer } from './extensions/blocks/mermaid/MermaidPlugin';
