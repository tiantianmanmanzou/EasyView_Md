/**
 * Table of Contents Sidebar
 *
 * Displays headings (h1-h5) from the ProseMirror document.
 * Click to scroll, active heading highlight on scroll.
 * Based on Outline's Contents.tsx component.
 */

import type { EditorView } from 'prosemirror-view';
import type { Node as ProsemirrorNode } from 'prosemirror-model';
import { createEditorDomContext, type EditorDomContext } from '../../../runtime/editorDomContext';
import { TextSelection } from 'prosemirror-state';
import scrollIntoView from 'scroll-into-view-if-needed';
import { headingPathActionIcons } from './HeadingPathActionIcons';
import { tHeading } from './heading.i18n';
import { maxPanelWidth, PANEL_WIDTH_SANITY_MAX } from '../../../runtime/panelWidth';

// Outline: HEADING_OFFSET = 20
const HEADING_OFFSET = 20;

interface HeadingEntry {
  level: number;
  text: string;
  pos: number;
}

interface TableOfContentsOptions {
  position?: 'left' | 'right';
  dom?: EditorDomContext;
  onCopyOutlinePath?: (headingPos: number) => void;
  onSendHeadingToChat?: (headingPos: number) => void;
  onInsertIntoITerm?: (headingPos: number) => void;
  /** When set, a heading rail replaces the closed sidebar; hovering it shows the full outline. */
  miniMap?: { onPin: () => void; onUnpin: () => void };
  /** Shows a `[data-dock-grip="outline"]` handle the host's panel docking can drag. */
  dockGrip?: boolean;
}

const MINI_MAP_MAX_DASHES = 48;

type TocDropPlacement = 'before' | 'after';

interface TocExpandState {
  collapsedHeadingKeys: string[];
  expandedHeadingKeys: string[];
  collapsedTablePathKeys: string[];
  expandedTablePathKeys: string[];
  maxVisibleLevel: number | null;
}

const TOC_EXPAND_KEY_PREFIX = 'easyview-toc-expand:';
const TOC_PATH_SEP = '\u0001';

/** Stable outline key: ancestor `level:text` chain with sibling-occurrence disambiguation. */
function buildHeadingPosToKey(headings: HeadingEntry[]): Map<number, string> {
  const posToKey = new Map<number, string>();
  const stack: Array<{ level: number; key: string }> = [];
  const siblingCounts = new Map<string, number>();

  for (const heading of headings) {
    while (stack.length > 0 && stack[stack.length - 1].level >= heading.level) {
      stack.pop();
    }
    const parentKey = stack.length > 0 ? stack[stack.length - 1].key : '';
    const segment = `${heading.level}:${heading.text}`;
    const countKey = parentKey ? `${parentKey}${TOC_PATH_SEP}${segment}` : segment;
    const occurrence = siblingCounts.get(countKey) ?? 0;
    siblingCounts.set(countKey, occurrence + 1);
    const disambiguated = occurrence === 0 ? segment : `${segment}#${occurrence}`;
    const key = parentKey ? `${parentKey}${TOC_PATH_SEP}${disambiguated}` : disambiguated;
    posToKey.set(heading.pos, key);
    stack.push({ level: heading.level, key });
  }
  return posToKey;
}

function getHeadingSectionEnd(doc: ProsemirrorNode, headingPos: number, level: number): number {
  const headingNode = doc.nodeAt(headingPos);
  if (!headingNode) return headingPos;

  let sectionEnd = headingPos + headingNode.nodeSize;
  let foundBoundary = false;
  doc.forEach((node, offset) => {
    if (foundBoundary || offset <= headingPos) return;
    if (node.type.name === 'heading' && Number(node.attrs.level) <= level) {
      foundBoundary = true;
      return;
    }
    sectionEnd = offset + node.nodeSize;
  });
  return sectionEnd;
}

export class TableOfContents {
  private view: EditorView;
  private sidebar: HTMLElement | null = null;
  private tocList: HTMLElement | null = null;
  private statusBar: HTMLElement | null = null;
  private statusTotalChars: HTMLElement | null = null;
  private statusLine: HTMLElement | null = null;
  private statusSelectedChars: HTMLElement | null = null;
  private filterInput: HTMLInputElement | null = null;
  private levelButtons: Array<{ level: number; el: HTMLButtonElement }> = [];
  private levelToggleBtn: HTMLButtonElement | null = null;
  private tableModeToggleBtn: HTMLButtonElement | null = null;
  private tableMode: boolean;
  private maxVisibleLevel: number | null = null; // null = show all levels
  private collapsedHeadingKeys = new Set<string>();
  private expandedHeadingKeys = new Set<string>();
  private headingPosToKey = new Map<number, string>();
  private headings: HeadingEntry[] = [];
  private filterText = '';
  private isVisible = false;
  private activeIndex = -1;
  private activeClassAppliedPos: number | null = null;
  private scrollAreaEl: HTMLElement | null = null;
  private scrollHandler: (() => void) | null = null;
  private throttleTimer: ReturnType<typeof setTimeout> | null = null;
  private clickedPos: number | null = null;
  private programmaticScroll = false;
  /** While typing, prefer selection over scroll so TOC does not flash the first chapter. */
  private selectionActiveUntil = 0;
  private static readonly SELECTION_ACTIVE_HOLD_MS = 500;
  private draggedHeadingPos: number | null = null;
  private dragOverHeadingPos: number | null = null;
  private dragPlacement: TocDropPlacement | null = null;
  public sourceClickHandler: ((heading: { level: number; text: string }) => void) | null = null;
  /** Change View navigation remains registered while embedded source mode temporarily owns clicks. */
  public changeViewClickHandler: ((heading: { level: number; text: string }) => void) | null = null;
  private sourceScrollEl: HTMLElement | null = null;
  private sourceScrollHandler: (() => void) | null = null;
  private sourceGetActivePos: (() => number) | null = null;
  private visibleHeadingPosSet = new Set<number>();
  private tableTreeRows: Array<{ path: string[]; row: HTMLTableRowElement }> = [];
  private activeTablePathKey: string | null = null;
  private clickedTablePathKey: string | null = null;
  private collapsedTablePathKeys = new Set<string>();
  private expandedTablePathKeys = new Set<string>();
  private sidebarWidth: number;
  private resizer: HTMLElement | null = null;
  private isResizingSidebar = false;
  private currentFilePath = '';
  private contextMenu: HTMLElement | null = null;
  private miniMap: HTMLElement | null = null;
  private miniMapRail: HTMLElement | null = null;
  private miniMapList: HTMLElement | null = null;
  private miniMapActivePos = -1;

  private readonly hideContextMenu = (): void => {
    this.contextMenu?.remove();
    this.contextMenu = null;
  };

  private readonly onRootMouseDown = (event: MouseEvent): void => {
    if (this.contextMenu && !this.contextMenu.contains(event.target as Node)) this.hideContextMenu();
  };

  private readonly onRootKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') this.hideContextMenu();
  };

  private loadTableMode(): boolean {
    try {
      const saved = this.dom.window.localStorage.getItem('easyview-toc-source');
      if (saved === 'table' || saved === 'headings') return saved === 'table';
      // Ignore the previous `easyview-toc-mode` key: it defaulted to table and
      // was written on first construct, so it is not a real user preference.
      return false;
    } catch {
      return false;
    }
  }

  private saveTableMode(): void {
    try {
      this.dom.window.localStorage.setItem('easyview-toc-source', this.tableMode ? 'table' : 'headings');
    } catch {
      // Webview storage can be unavailable in restricted environments.
    }
  }

  private static readonly TOC_WIDTH_MIN = 180;
  private static readonly TOC_WIDTH_MAX = PANEL_WIDTH_SANITY_MAX;
  private static readonly TOC_WIDTH_DEFAULT = 256;

  private loadSidebarWidth(): number {
    try {
      const saved = Number(this.dom.window.localStorage.getItem('easyview-toc-width'));
      if (Number.isFinite(saved) && saved >= TableOfContents.TOC_WIDTH_MIN && saved <= TableOfContents.TOC_WIDTH_MAX) {
        return Math.round(saved);
      }
    } catch {
      // Webview storage can be unavailable in restricted environments.
    }
    return TableOfContents.TOC_WIDTH_DEFAULT;
  }

  private saveSidebarWidth(): void {
    try {
      this.dom.window.localStorage.setItem('easyview-toc-width', String(this.sidebarWidth));
    } catch {
      // Webview storage can be unavailable in restricted environments.
    }
  }

  private expandStorageKey(filePath = this.currentFilePath): string {
    return `${TOC_EXPAND_KEY_PREFIX}${filePath}`;
  }

  private clearExpandStateInMemory(): void {
    this.collapsedHeadingKeys.clear();
    this.expandedHeadingKeys.clear();
    this.collapsedTablePathKeys.clear();
    this.expandedTablePathKeys.clear();
    this.maxVisibleLevel = null;
  }

  private saveExpandState(): void {
    if (!this.currentFilePath) return;
    const payload: TocExpandState = {
      collapsedHeadingKeys: [...this.collapsedHeadingKeys],
      expandedHeadingKeys: [...this.expandedHeadingKeys],
      collapsedTablePathKeys: [...this.collapsedTablePathKeys],
      expandedTablePathKeys: [...this.expandedTablePathKeys],
      maxVisibleLevel: this.maxVisibleLevel,
    };
    const isDefault =
      payload.collapsedHeadingKeys.length === 0
      && payload.expandedHeadingKeys.length === 0
      && payload.collapsedTablePathKeys.length === 0
      && payload.expandedTablePathKeys.length === 0
      && payload.maxVisibleLevel === null;
    try {
      if (isDefault) {
        this.dom.window.localStorage.removeItem(this.expandStorageKey());
      } else {
        this.dom.window.localStorage.setItem(this.expandStorageKey(), JSON.stringify(payload));
      }
    } catch {
      // Webview storage can be unavailable in restricted environments.
    }
  }

  private loadExpandState(): void {
    this.clearExpandStateInMemory();
    if (!this.currentFilePath) return;
    try {
      const raw = this.dom.window.localStorage.getItem(this.expandStorageKey());
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<TocExpandState>;
      if (Array.isArray(parsed.collapsedHeadingKeys)) {
        parsed.collapsedHeadingKeys.forEach((key) => {
          if (typeof key === 'string') this.collapsedHeadingKeys.add(key);
        });
      }
      if (Array.isArray(parsed.expandedHeadingKeys)) {
        parsed.expandedHeadingKeys.forEach((key) => {
          if (typeof key === 'string') this.expandedHeadingKeys.add(key);
        });
      }
      if (Array.isArray(parsed.collapsedTablePathKeys)) {
        parsed.collapsedTablePathKeys.forEach((key) => {
          if (typeof key === 'string') this.collapsedTablePathKeys.add(key);
        });
      }
      if (Array.isArray(parsed.expandedTablePathKeys)) {
        parsed.expandedTablePathKeys.forEach((key) => {
          if (typeof key === 'string') this.expandedTablePathKeys.add(key);
        });
      }
      if (
        parsed.maxVisibleLevel === null
        || (typeof parsed.maxVisibleLevel === 'number'
          && Number.isInteger(parsed.maxVisibleLevel)
          && parsed.maxVisibleLevel >= 1
          && parsed.maxVisibleLevel <= 5)
      ) {
        this.maxVisibleLevel = parsed.maxVisibleLevel ?? null;
      }
    } catch {
      this.clearExpandStateInMemory();
    }
  }

  private rebuildHeadingKeyMap(): void {
    this.headingPosToKey = buildHeadingPosToKey(this.headings);
  }

  private headingKeyForPos(pos: number): string | null {
    return this.headingPosToKey.get(pos) ?? null;
  }

  private isHeadingCollapsed(pos: number): boolean {
    const key = this.headingKeyForPos(pos);
    return key !== null && this.collapsedHeadingKeys.has(key);
  }

  private isHeadingExpanded(pos: number): boolean {
    const key = this.headingKeyForPos(pos);
    return key !== null && this.expandedHeadingKeys.has(key);
  }

  private applySidebarWidth(width = this.sidebarWidth, max: number = TableOfContents.TOC_WIDTH_MAX): void {
    this.sidebarWidth = Math.max(
      TableOfContents.TOC_WIDTH_MIN,
      Math.min(max, Math.round(width)),
    );
    if (!this.sidebar || this.sidebar.classList.contains('hidden')) return;
    this.sidebar.style.width = `${this.sidebarWidth}px`;
    this.sidebar.style.minWidth = `${this.sidebarWidth}px`;
  }

  private readonly dom: EditorDomContext;

  constructor(view: EditorView, private readonly options: TableOfContentsOptions = {}) {
    this.view = view;
    this.dom = options.dom ?? createEditorDomContext();
    this.tableMode = this.loadTableMode();
    this.sidebarWidth = this.loadSidebarWidth();
    this.scrollAreaEl = this.dom.getById('editor-scroll-area');
    this.ensureStyles();
    this.createSidebar();
    this.createMiniMap();
    this.attachScrollListener();
    this.dom.root.addEventListener('mousedown', this.onRootMouseDown as EventListener);
    this.dom.root.addEventListener('keydown', this.onRootKeyDown as EventListener);
  }

  private showHeadingContextMenu(event: MouseEvent, headingPos: number): void {
    event.preventDefault();
    event.stopPropagation();
    this.hideContextMenu();
    const menu = this.dom.document.createElement('div');
    menu.className = 'context-menu toc-context-menu visible';
    menu.setAttribute('role', 'menu');
    const actions = [
      { label: tHeading('pathAction.clipboard'), icon: headingPathActionIcons.clipboard, run: this.options.onCopyOutlinePath },
      { label: tHeading('pathAction.cursorChat'), icon: headingPathActionIcons.cursorChat, run: this.options.onSendHeadingToChat },
      { label: tHeading('pathAction.iTerm2'), icon: headingPathActionIcons.iTerm2, run: this.options.onInsertIntoITerm },
    ];
    for (const action of actions) {
      if (!action.run) continue;
      const item = this.dom.document.createElement('div');
      item.className = 'context-menu-item';
      item.setAttribute('role', 'menuitem');
      item.tabIndex = 0;
      const icon = this.dom.document.createElement('span');
      icon.className = 'toc-context-menu-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = action.icon;
      const label = this.dom.document.createElement('span');
      label.className = 'context-menu-label';
      label.textContent = action.label;
      item.append(icon, label);
      const activate = (): void => {
        this.hideContextMenu();
        action.run?.(headingPos);
      };
      item.addEventListener('mousedown', (mouseEvent) => {
        mouseEvent.preventDefault();
        mouseEvent.stopPropagation();
        if (mouseEvent.button === 0) activate();
      });
      item.addEventListener('keydown', (keyEvent) => {
        if (keyEvent.key !== 'Enter' && keyEvent.key !== ' ') return;
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        activate();
      });
      menu.appendChild(item);
    }
    if (!menu.childElementCount) return;
    this.dom.overlayRoot.appendChild(menu);
    this.contextMenu = menu;
    const rect = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(0, Math.min(event.clientX, this.dom.window.innerWidth - rect.width - 8))}px`;
    menu.style.top = `${Math.max(0, Math.min(event.clientY, this.dom.window.innerHeight - rect.height - 8))}px`;
  }

  getHeadings(): Array<{ level: number; text: string; pos: number }> {
    return this.headings.map(({ level, text, pos }) => ({ level, text, pos }));
  }

  private ensureStyles(): void {
    if (this.dom.document.getElementById('easyview-toc-tree-styles')) return;
    const style = this.dom.document.createElement('style');
    style.id = 'easyview-toc-tree-styles';
    style.textContent = `
      .toc-sidebar {
        position: relative;
        transition:
          width 0.2s ease,
          min-width 0.2s ease,
          opacity 0.2s ease,
          padding 0.2s ease,
          border-color 0.2s ease;
      }

      .toc-sidebar.resizing {
        transition: none !important;
        user-select: none;
      }

      .toc-sidebar-resizer {
        position: absolute;
        top: 0;
        right: 0;
        width: 6px;
        height: 100%;
        cursor: col-resize;
        z-index: 6;
        touch-action: none;
      }
      .toc-sidebar-right .toc-sidebar-resizer { left: 0; right: auto; }

      .toc-sidebar-resizer::after {
        content: '';
        position: absolute;
        top: 0;
        bottom: 0;
        left: 2px;
        width: 2px;
        border-radius: 999px;
        background: transparent;
        transition: background 120ms ease;
      }

      .toc-sidebar-resizer:hover::after,
      .toc-sidebar.resizing .toc-sidebar-resizer::after {
        background: var(--mdpre-accent, var(--vscode-focusBorder, #409eff));
      }

      .toc-sidebar.hidden {
        width: 0 !important;
        min-width: 0 !important;
        margin-left: 0 !important;
        opacity: 0;
        pointer-events: none;
        padding-left: 0 !important;
        padding-right: 0 !important;
        border-right-color: transparent !important;
        overflow: hidden;
      }

      .toc-item {
        position: relative;
        display: flex;
        align-items: center;
        gap: 4px;
        min-height: 28px;
        padding: 2px 4px;
        border-radius: 8px;
        transition: background 120ms ease, color 120ms ease;
      }
      .toc-context-menu .context-menu-item {
        padding: 4px 12px;
        line-height: 18px;
        justify-content: flex-start;
        gap: 8px;
      }
      .toc-context-menu-icon { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 16px; width: 16px; height: 16px; }
      .toc-context-menu-icon svg { display: block; width: 16px; height: 16px; }
      .toc-item.active {
        border-left: none !important;
        box-shadow: none !important;
      }
      .toc-item.active::before {
        content: '';
        position: absolute;
        left: 0;
        top: 4px;
        bottom: 4px;
        width: 2px;
        border-radius: 999px;
        background: var(--mdpre-accent, var(--vscode-textLink-foreground, #4080d0));
      }
      .toc-item.drop-before {
        box-shadow: inset 0 2px 0 var(--mdpre-accent, var(--vscode-focusBorder, #409eff));
      }
      .toc-item.drop-after {
        box-shadow: inset 0 -2px 0 var(--mdpre-accent, var(--vscode-focusBorder, #409eff));
      }
      .toc-item.dragging {
        opacity: 0.45;
      }
      .toc-item-text {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        cursor: pointer;
      }
      .toc-item-level {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        min-width: 0;
        height: 12px;
        padding: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
        color: var(--vscode-descriptionForeground, #8a8a8a);
        font-family: var(--vscode-editor-font-family, monospace);
        font-size: 9px;
        font-weight: 600;
        letter-spacing: .02em;
        line-height: 1;
        pointer-events: none;
        user-select: none;
        opacity: 0;
        transition: opacity 120ms ease;
      }
      .toc-item:hover .toc-item-level,
      .toc-item:focus-within .toc-item-level {
        opacity: 1;
      }
      .toc-item-actions {
        display: none;
        align-items: center;
        gap: 2px;
      }
      .toc-item:hover .toc-item-actions,
      .toc-item:focus-within .toc-item-actions,
      .toc-item.active .toc-item-actions,
      .toc-item.dragging .toc-item-actions {
        display: inline-flex;
      }
      .toc-item-action {
        width: 20px;
        height: 20px;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: var(--vscode-descriptionForeground, var(--vscode-editor-foreground));
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
      }
      .toc-item-action:hover:not(:disabled) {
        background: color-mix(in srgb, var(--mdpre-accent, var(--vscode-focusBorder, #409eff)) 14%, transparent);
        color: var(--mdpre-accent, var(--vscode-focusBorder, #409eff));
      }
      .toc-item-action:disabled {
        opacity: 0.35;
        cursor: not-allowed;
      }
      .toc-item-drag-handle {
        cursor: grab;
      }
      .toc-item-drag-handle:active {
        cursor: grabbing;
      }
      .toc-table-controls { position:relative; display:flex; align-items:center; justify-content:center; padding:0 34px 2px; }
      .toc-table-controls > .toc-dock-grip { position:absolute; left:8px; }
      .toc-table-controls > .toc-sidebar-unpin { position:absolute; right:6px; }
      .toc-table-mode-group { display:grid; grid-template-columns:1fr 1fr; flex:0 1 200px; align-items:stretch; border:1px solid var(--vscode-input-border,rgba(128,128,128,.3)); border-radius:6px; overflow:hidden; background:var(--vscode-input-background,rgba(128,128,128,.12)); }
      .toc-table-mode-option { height:20px; min-width:0; padding:0 8px; border:0; border-right:1px solid var(--vscode-input-border,rgba(128,128,128,.3)); background:transparent; color:var(--vscode-editor-foreground,#ccc); cursor:pointer; font:inherit; font-size:11px; font-weight:600; }
      .toc-table-mode-option:last-child { border-right:0; }
      .toc-table-mode-option.active {
        background: var(--mdpre-accent, var(--vscode-button-background, #65aaf5));
        color: var(--vscode-button-foreground, #fff);
      }
      .toc-table-item {
        display: flex;
        align-items: center;
        gap: 2px;
        padding: 0 4px;
      }
      .toc-table-node {
        display: flex;
        align-items: center;
        gap: 4px;
        flex: 1;
        min-width: 0;
        padding: 4px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--vscode-foreground, #ccc);
        text-align: left;
        cursor: pointer;
        font: inherit;
        transition: background 120ms ease, color 120ms ease;
      }
      .toc-table-node:hover {
        background: var(--vscode-list-hoverBackground, rgba(128, 128, 128, .1));
      }
      .toc-table-node.active {
        background: var(--mdpre-accent-soft, var(--vscode-list-activeSelectionBackground, rgba(64, 128, 208, .14)));
        color: var(--mdpre-accent-text, var(--mdpre-accent, var(--vscode-list-activeSelectionForeground, var(--vscode-textLink-foreground, #4080d0))));
        font-weight: 600;
      }
      .toc-table-node.active .toc-table-node-count {
        color: inherit;
        opacity: 0.72;
      }
      .toc-table-node-toggle {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        flex-shrink: 0;
        padding: 0;
        border: 0;
        border-radius: 4px;
        background: transparent;
        color: var(--vscode-descriptionForeground, #888);
        cursor: pointer;
        font: inherit;
        font-size: 16px;
        line-height: 1;
      }
      .toc-table-node-toggle:hover:not(:disabled) {
        color: var(--mdpre-accent, var(--vscode-textLink-foreground, #4080d0));
        background: color-mix(in srgb, var(--mdpre-accent, var(--vscode-focusBorder, #409eff)) 14%, transparent);
      }
      .toc-table-node-toggle.empty {
        opacity: 0.35;
        cursor: default;
      }
      .toc-table-item[data-depth="2"] .toc-table-node-toggle { margin-left: 12px; }
      .toc-table-item[data-depth="3"] .toc-table-node-toggle { margin-left: 24px; }
      .toc-table-item[data-depth="4"] .toc-table-node-toggle { margin-left: 36px; }
      .toc-table-node-label { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1; } .toc-table-node-count { color:var(--vscode-descriptionForeground,#888); font-size:10px; }
      .toc-table-empty { padding:16px 12px; color:var(--vscode-descriptionForeground,#888); font-size:12px; }
      .toc-table-row-match { outline:2px solid var(--mdpre-accent,var(--vscode-focusBorder,#409eff)); outline-offset:-2px; }
      .toc-item-delete svg,
      .toc-item-drag-handle svg {
        width: 13px;
        height: 13px;
        stroke: currentColor;
        fill: none;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .toc-level-toggle-btn { display: inline-flex; align-items: center; justify-content: center; }
      .toc-level-toggle-btn svg {
        width: 14px;
        height: 14px;
        stroke: currentColor;
        fill: none;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
    `;
    this.dom.document.head.appendChild(style);
  }

  // ─── DOM Creation ────────────────────────────────────────────────────

  private createSidebar(): void {
    this.sidebar = this.dom.document.createElement('div');
    this.sidebar.className = `toc-sidebar hidden toc-sidebar-${this.options.position ?? 'left'}`;

    // Top controls: choose the outline data source.
    const tableControls = this.dom.document.createElement('div');
    tableControls.className = 'toc-table-controls';
    const modeGroup = this.dom.document.createElement('div');
    modeGroup.className = 'toc-table-mode-group';
    const detailModeBtn = this.dom.document.createElement('button');
    detailModeBtn.type = 'button';
    detailModeBtn.className = 'toc-table-mode-option';
    detailModeBtn.textContent = tHeading('toc.headingsMode');
    detailModeBtn.addEventListener('click', () => {
      this.setOutlineSource('headings');
    });
    this.tableModeToggleBtn = this.dom.document.createElement('button');
    this.tableModeToggleBtn.type = 'button';
    this.tableModeToggleBtn.className = 'toc-table-mode-option';
    this.tableModeToggleBtn.textContent = tHeading('toc.tableMode');
    this.tableModeToggleBtn.addEventListener('click', () => {
      this.setOutlineSource('table');
    });
    modeGroup.append(detailModeBtn, this.tableModeToggleBtn);
    if (this.options.dockGrip) {
      const grip = this.dom.document.createElement('span');
      grip.className = 'toc-dock-grip';
      grip.dataset.dockGrip = 'outline';
      grip.title = tHeading('toc.dragToDock');
      grip.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>';
      tableControls.append(grip);
    }
    tableControls.append(modeGroup);
    const miniMapOptions = this.options.miniMap;
    if (miniMapOptions) {
      const unpinBtn = this.dom.document.createElement('button');
      unpinBtn.type = 'button';
      unpinBtn.className = 'toc-sidebar-unpin';
      unpinBtn.title = tHeading('toc.collapseToMiniMap');
      unpinBtn.setAttribute('aria-label', unpinBtn.title);
      unpinBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.2"/><path d="M15 4.5v15"/><path d="m9 9 3 3-3 3"/></svg>';
      unpinBtn.addEventListener('click', () => miniMapOptions.onUnpin());
      tableControls.append(unpinBtn);
    }
    this.sidebar.appendChild(tableControls);
    this.refreshTableModeControl();

    const controls = this.dom.document.createElement('div');
    controls.className = 'toc-level-controls';
    this.levelToggleBtn = this.dom.document.createElement('button');
    this.levelToggleBtn.className = 'toc-level-btn toc-level-toggle-btn active';
    this.levelToggleBtn.addEventListener('click', () => {
      this.setVisibleLevel(this.maxVisibleLevel === null ? 1 : null);
    });
    controls.appendChild(this.levelToggleBtn);

    const levelOptions: Array<{ level: number; label: string; title: string }> = [
      { level: 1, label: 'H1', title: tHeading('toc.showLevel1') },
      { level: 2, label: 'H2', title: tHeading('toc.showLevels', { level: 2 }) },
      { level: 3, label: 'H3', title: tHeading('toc.showLevels', { level: 3 }) },
      { level: 4, label: 'H4', title: tHeading('toc.showLevels', { level: 4 }) },
      { level: 5, label: 'H5', title: tHeading('toc.showLevels', { level: 5 }) },
    ];
    levelOptions.forEach((option) => {
      const btn = this.dom.document.createElement('button');
      btn.className = 'toc-level-btn';
      if (option.level === this.maxVisibleLevel) {
        btn.classList.add('active');
      }
      btn.textContent = option.label;
      btn.title = option.title;
      btn.addEventListener('click', () => {
        this.setVisibleLevel(option.level);
      });
      controls.appendChild(btn);
      this.levelButtons.push({ level: option.level, el: btn });
    });

    this.sidebar.appendChild(controls);
    this.refreshLevelControls();

    // List
    this.tocList = this.dom.document.createElement('ul');
    this.tocList.className = 'toc-list';
    this.sidebar.appendChild(this.tocList);

    this.statusBar = this.dom.document.createElement('div');
    this.statusBar.className = 'toc-status-bar';

    this.statusTotalChars = this.dom.document.createElement('span');
    this.statusTotalChars.className = 'toc-status-item';
    this.statusBar.appendChild(this.statusTotalChars);

    this.statusLine = this.dom.document.createElement('span');
    this.statusLine.className = 'toc-status-item';
    this.statusBar.appendChild(this.statusLine);

    this.statusSelectedChars = this.dom.document.createElement('span');
    this.statusSelectedChars.className = 'toc-status-item';
    this.statusBar.appendChild(this.statusSelectedChars);

    this.sidebar.appendChild(this.statusBar);
    this.setStatus({
      totalChars: 0,
      line: 1,
      selectedChars: 0,
    });

    this.resizer = this.dom.document.createElement('div');
    this.resizer.className = 'toc-sidebar-resizer';
    this.resizer.title = tHeading('toc.resize');
    this.resizer.addEventListener('pointerdown', (event) => this.beginSidebarResize(event));
    this.sidebar.appendChild(this.resizer);
    this.applySidebarWidth();

    this.placeSidebar();
    this.attachSidebarTransitionListener();
  }

  /** Inserts the sidebar beside the editor scroll area in the configured position. */
  private placeSidebar(): void {
    const editorBody = this.dom.getById('editor-body');
    if (!this.sidebar || !editorBody || !this.scrollAreaEl) return;
    if (this.options.position === 'right') editorBody.appendChild(this.sidebar);
    else editorBody.insertBefore(this.sidebar, this.scrollAreaEl);
  }

  public setPosition(position: 'left' | 'right'): void {
    if ((this.options.position ?? 'left') === position) return;
    this.options.position = position;
    if (this.sidebar) {
      this.sidebar.classList.remove('toc-sidebar-left', 'toc-sidebar-right');
      this.sidebar.classList.add(`toc-sidebar-${position}`);
      this.placeSidebar();
    }
    this.miniMap?.classList.toggle('outline-minimap-left', position === 'left');
    this.scheduleLayoutChangeNotifications();
  }

  private beginSidebarResize(event: PointerEvent): void {
    if (!this.sidebar || !this.resizer || this.sidebar.classList.contains('hidden')) return;
    event.preventDefault();
    event.stopPropagation();

    const startX = event.clientX;
    const startWidth = this.sidebar.getBoundingClientRect().width;
    const maxWidth = maxPanelWidth(this.sidebar, TableOfContents.TOC_WIDTH_MIN, this.dom.document);
    this.isResizingSidebar = true;
    this.sidebar.classList.add('resizing');
    this.resizer.setPointerCapture(event.pointerId);

    const onMove = (moveEvent: PointerEvent) => {
      const direction = this.options.position === 'right' ? -1 : 1;
      const nextWidth = startWidth + direction * (moveEvent.clientX - startX);
      this.applySidebarWidth(nextWidth, maxWidth);
      this.notifyLayoutChange();
    };

    const onUp = (upEvent: PointerEvent) => {
      this.isResizingSidebar = false;
      this.sidebar?.classList.remove('resizing');
      try {
        this.resizer?.releasePointerCapture(upEvent.pointerId);
      } catch {
        // Pointer may already be released by the browser.
      }
      this.resizer?.removeEventListener('pointermove', onMove);
      this.resizer?.removeEventListener('pointerup', onUp);
      this.resizer?.removeEventListener('pointercancel', onUp);
      this.saveSidebarWidth();
      this.dom.eventTarget.dispatchEvent(new CustomEvent('easyview-toc-width-change', { detail: this.sidebarWidth }));
      this.scheduleLayoutChangeNotifications();
    };

    this.resizer.addEventListener('pointermove', onMove);
    this.resizer.addEventListener('pointerup', onUp);
    this.resizer.addEventListener('pointercancel', onUp);
  }

  private notifyLayoutChange(): void {
    this.dom.eventTarget.dispatchEvent(new CustomEvent('easyview-toc-layout-change'));
  }

  private scheduleLayoutChangeNotifications(): void {
    const notify = () => this.notifyLayoutChange();
    notify();
    requestAnimationFrame(notify);
    setTimeout(notify, 60);
    setTimeout(notify, 220);
  }

  private attachSidebarTransitionListener(): void {
    if (!this.sidebar || this.sidebar.dataset.easyviewLayoutBound === '1') return;
    this.sidebar.dataset.easyviewLayoutBound = '1';
    this.sidebar.addEventListener('transitionend', (event) => {
      const property = event.propertyName;
      if (
        property === 'width' ||
        property === 'min-width' ||
        property === 'margin-left' ||
        property === 'padding-left' ||
        property === 'padding-right'
      ) {
        this.notifyLayoutChange();
      }
    });
  }

  // ─── Mini Map ────────────────────────────────────────────────────────

  private createMiniMap(): void {
    const miniMapOptions = this.options.miniMap;
    const editorBody = this.dom.getById('editor-body');
    if (!miniMapOptions || !editorBody) return;

    const root = this.dom.document.createElement('div');
    root.className = 'outline-minimap';
    root.classList.toggle('outline-minimap-left', this.options.position === 'left');
    root.hidden = true;

    const rail = this.dom.document.createElement('div');
    rail.className = 'outline-minimap-rail';
    rail.setAttribute('aria-hidden', 'true');

    const panel = this.dom.document.createElement('nav');
    panel.className = 'outline-minimap-panel';
    panel.setAttribute('aria-label', tHeading('miniMap.label'));
    const header = this.dom.document.createElement('div');
    header.className = 'outline-minimap-header';
    const title = this.dom.document.createElement('span');
    title.textContent = tHeading('miniMap.title');
    const pinBtn = this.dom.document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'outline-minimap-pin';
    pinBtn.title = tHeading('miniMap.pin');
    pinBtn.setAttribute('aria-label', pinBtn.title);
    pinBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 5 3 3v2H7v-2l3-3-1-5Z"/><path d="M12 14v6"/></svg>';
    pinBtn.addEventListener('click', () => miniMapOptions.onPin());
    header.append(title, pinBtn);

    const list = this.dom.document.createElement('ul');
    list.className = 'outline-minimap-list';
    panel.append(header, list);
    root.append(rail, panel);
    // Center the active entry each time the panel opens; scrollIntoView would also scroll the document.
    root.addEventListener('mouseenter', () => {
      const active = list.querySelector<HTMLElement>('.outline-minimap-item.active');
      if (active) list.scrollTop = active.offsetTop - (list.clientHeight - active.offsetHeight) / 2;
    });
    editorBody.appendChild(root);

    this.miniMap = root;
    this.miniMapRail = rail;
    this.miniMapList = list;
  }

  /** Keeps the rail readable on long documents by dropping deep levels first, then sampling. */
  private pickMiniMapRailHeadings(minLevel: number): HeadingEntry[] {
    for (let depth = 3; depth >= 0; depth -= 1) {
      const candidates = this.headings.filter((heading) => heading.level - minLevel <= depth);
      if (candidates.length <= MINI_MAP_MAX_DASHES) return candidates;
      if (depth === 0) {
        return Array.from({ length: MINI_MAP_MAX_DASHES }, (_, index) =>
          candidates[Math.floor((index * candidates.length) / MINI_MAP_MAX_DASHES)]);
      }
    }
    return [];
  }

  private renderMiniMap(): void {
    if (!this.miniMap || !this.miniMapRail || !this.miniMapList) return;
    const show = !this.isVisible && this.headings.length > 0;
    this.miniMap.hidden = !show;
    this.miniMapActivePos = -1;
    this.miniMapRail.replaceChildren();
    this.miniMapList.replaceChildren();
    if (!show) return;

    const minLevel = this.headings.reduce((min, heading) => Math.min(min, heading.level), Infinity);
    for (const heading of this.pickMiniMapRailHeadings(minLevel)) {
      const dash = this.dom.document.createElement('span');
      dash.className = 'outline-minimap-dash';
      dash.dataset.pos = String(heading.pos);
      dash.dataset.depth = String(Math.min(3, heading.level - minLevel));
      this.miniMapRail.appendChild(dash);
    }
    for (const heading of this.headings) {
      const item = this.dom.document.createElement('li');
      const button = this.dom.document.createElement('button');
      button.type = 'button';
      button.className = 'outline-minimap-item';
      button.dataset.pos = String(heading.pos);
      button.dataset.depth = String(Math.min(4, heading.level - minLevel));
      button.textContent = heading.text || tHeading('toc.emptyHeading');
      button.title = heading.text;
      button.addEventListener('click', () => {
        const livePos = Number(button.dataset.pos);
        const liveHeading = this.headings.find((h) => h.pos === livePos) ?? heading;
        this.navigateToHeading(liveHeading);
        if (this.view?.dom.closest('.inlinemd-booting')) {
      requestAnimationFrame(() => this.highlightMiniMap());
      return;
    }
    this.highlightMiniMap();
      });
      item.appendChild(button);
      this.miniMapList.appendChild(item);
    }
    if (this.view?.dom.closest('.inlinemd-booting')) {
      requestAnimationFrame(() => this.highlightMiniMap());
      return;
    }
    this.highlightMiniMap();
  }

  private highlightMiniMap(): void {
    if (!this.miniMap || this.miniMap.hidden || !this.miniMapRail || !this.miniMapList) return;
    const resolvedPos = this.resolveActiveHeadingPos();
    if (resolvedPos === null) return;
    // Above the first heading, the rail still marks where the reader is.
    const activePos = resolvedPos < 0 ? (this.headings[0]?.pos ?? -1) : resolvedPos;
    if (activePos === this.miniMapActivePos) return;
    this.miniMapActivePos = activePos;
    this.miniMapList.querySelectorAll<HTMLElement>('.outline-minimap-item').forEach((item) => {
      item.classList.toggle('active', Number(item.dataset.pos) === activePos);
    });
    // The active dash is the nearest rail heading at or before the active heading.
    let activeDash: HTMLElement | null = null;
    this.miniMapRail.querySelectorAll<HTMLElement>('.outline-minimap-dash').forEach((dash) => {
      dash.classList.remove('active');
      if (activePos >= 0 && Number(dash.dataset.pos) <= activePos) activeDash = dash;
    });
    (activeDash as HTMLElement | null)?.classList.add('active');
  }

  private updateMiniMap(transaction?: { docChanged?: boolean; selectionSet?: boolean }): void {
    if (transaction?.docChanged || !transaction) {
      const newHeadings = this.extractHeadings(this.view.state.doc);
      if (this.headingsStructureChanged(this.headings, newHeadings) || (this.miniMap?.hidden && newHeadings.length > 0)) {
        this.headings = newHeadings;
        this.renderMiniMap();
        return;
      }
      if (this.headingsPositionsChanged(this.headings, newHeadings)) {
        const shiftMap = this.buildHeadingPosShiftMap(this.headings, newHeadings);
        this.headings = newHeadings;
        this.remapHeadingPositionsInState(shiftMap);
        this.remapMiniMapDomPositions(shiftMap);
      }
    }
    if (this.view?.dom.closest('.inlinemd-booting')) {
      requestAnimationFrame(() => this.highlightMiniMap());
      return;
    }
    this.highlightMiniMap();
  }

  // ─── Heading Extraction ──────────────────────────────────────────────

  /**
   * Extract headings from document root level (level 1-5 only).
   * Based on Outline's ProsemirrorHelper.getHeadings()
   */
  private extractHeadings(doc: ProsemirrorNode): HeadingEntry[] {
    const headings: HeadingEntry[] = [];

    doc.forEach((node, offset) => {
      if (node.type.name === 'heading' && node.attrs.level <= 5) {
        headings.push({
          level: node.attrs.level,
          text: node.textContent || '',
          pos: offset,
        });
      }
    });

    return headings;
  }

  // ─── Rendering ───────────────────────────────────────────────────────

  /**
   * Rebuild the TOC list from current headings.
   * Outline normalizes levels: min heading becomes level 1.
   */
  private renderList(): void {
    if (!this.tocList) return;
    this.hideContextMenu();
    this.activeClassAppliedPos = null;

    this.tocList.innerHTML = '';
    if (this.tableMode) {
      this.renderTableTree();
      return;
    }

    if (this.headings.length === 0) {
      this.headings = this.extractHeadings(this.view.state.doc);
    }

    this.rebuildHeadingKeyMap();
    // Only prune after real headings exist. An empty tree (e.g. mid file-switch)
    // must not wipe freshly restored expand keys.
    if (this.headings.length > 0) {
      const headingKeySet = new Set(this.headingPosToKey.values());
      this.collapsedHeadingKeys.forEach((key) => {
        if (!headingKeySet.has(key)) this.collapsedHeadingKeys.delete(key);
      });
      this.expandedHeadingKeys.forEach((key) => {
        if (!headingKeySet.has(key)) this.expandedHeadingKeys.delete(key);
      });
    }

    const visibleByTree = this.computeVisibleHeadings();
    this.visibleHeadingPosSet = new Set(visibleByTree.map((h) => h.pos));
    // Filter headings by search text
    const filtered = this.filterText
      ? visibleByTree.filter((h) => h.text.toLowerCase().includes(this.filterText))
      : visibleByTree;

    if (filtered.length === 0) {
      const empty = this.dom.document.createElement('li');
      empty.className = 'toc-empty';
      empty.textContent = this.filterText ? tHeading('toc.noMatches') : tHeading('toc.noHeadings');
      this.tocList.appendChild(empty);
      return;
    }

    // Outline: normalize heading levels (min becomes 1)
    const minLevel = filtered.reduce(
      (min, h) => (h.level < min ? h.level : min),
      Infinity
    );
    const adjustment = minLevel - 1;

    const hasChildrenMap = new Map<number, boolean>();
    const hasChildrenBeyondMaxMap = new Map<number, boolean>();
    // Child existence is computed from the full extracted heading tree, not current level filter,
    // so H1/H2 still show toggle buttons even when their children are currently hidden by H1/H2 mode.
    for (let i = 0; i < this.headings.length; i++) {
      const current = this.headings[i];
      let hasChildren = false;
      let hasChildrenBeyondMax = false;
      // The first deeper heading is the next-level child. Only that level is
      // revealed by expanding this node; deeper descendants belong to the
      // child node and must be expanded separately.
      for (let j = i + 1; j < this.headings.length; j++) {
        const next = this.headings[j];
        if (next.level <= current.level) break;
        hasChildren = true;
        hasChildrenBeyondMax = this.maxVisibleLevel !== null && next.level > this.maxVisibleLevel;
        break;
      }
      hasChildrenMap.set(current.pos, hasChildren);
      hasChildrenBeyondMaxMap.set(current.pos, hasChildrenBeyondMax);
    }

    filtered.forEach((heading) => {
      const navigationHandler = this.sourceClickHandler ?? this.changeViewClickHandler;
      const actionsDisabled = !!navigationHandler;
      const hasChildren = hasChildrenMap.get(heading.pos) ?? false;
      const hasChildrenBeyondMax = hasChildrenBeyondMaxMap.get(heading.pos) ?? false;

      const item = this.dom.document.createElement('li');
      item.className = 'toc-item';
      item.setAttribute('data-level', String(heading.level - adjustment));
      item.setAttribute('data-pos', String(heading.pos));
      item.title = heading.text;
      const getHeadingPos = (): number => {
        const raw = item.getAttribute('data-pos');
        const parsed = raw !== null ? Number(raw) : NaN;
        return Number.isFinite(parsed) ? parsed : heading.pos;
      };
      item.addEventListener('contextmenu', (event) => this.showHeadingContextMenu(event, getHeadingPos()));

      const toggleBtn = this.dom.document.createElement('button');
      toggleBtn.className = 'toc-item-toggle';
      if (!hasChildren) {
        toggleBtn.classList.add('empty');
        toggleBtn.disabled = true;
        toggleBtn.textContent = '';
        toggleBtn.title = tHeading('toc.noChildHeadings');
      } else {
        const explicitCollapsed = this.isHeadingCollapsed(heading.pos);
        const levelCollapsed = this.maxVisibleLevel !== null
          && hasChildrenBeyondMax
          && !this.isHeadingExpanded(heading.pos);
        const isCollapsed = explicitCollapsed || levelCollapsed;
        toggleBtn.textContent = isCollapsed ? '▸' : '▾';
        toggleBtn.title = isCollapsed ? tHeading('toc.expandChildren') : tHeading('toc.collapseChildren');
        toggleBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.toggleHeadingCollapse(getHeadingPos(), hasChildrenBeyondMax);
        });
      }

      const text = this.dom.document.createElement('span');
      text.className = 'toc-item-text';
      text.textContent = heading.text || tHeading('toc.emptyHeading');
      text.title = heading.text;

      const levelTag = this.dom.document.createElement('span');
      levelTag.className = 'toc-item-level';
      levelTag.textContent = `H${heading.level}`;
      levelTag.setAttribute('aria-hidden', 'true');

      const actions = this.dom.document.createElement('span');
      actions.className = 'toc-item-actions';

      const dragBtn = this.dom.document.createElement('button');
      dragBtn.type = 'button';
      dragBtn.className = 'toc-item-action toc-item-drag-handle';
      dragBtn.title = actionsDisabled ? tHeading('toc.moveUnavailable') : tHeading('toc.dragSection');
      dragBtn.draggable = !actionsDisabled;
      dragBtn.disabled = actionsDisabled;
      dragBtn.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.25"/><circle cx="15" cy="6" r="1.25"/><circle cx="9" cy="12" r="1.25"/><circle cx="15" cy="12" r="1.25"/><circle cx="9" cy="18" r="1.25"/><circle cx="15" cy="18" r="1.25"/></svg>';
      dragBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      dragBtn.addEventListener('dragstart', (event) => {
        if (actionsDisabled) {
          event.preventDefault();
          return;
        }
        const livePos = getHeadingPos();
        this.draggedHeadingPos = livePos;
        item.classList.add('dragging');
        if (event.dataTransfer) {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', String(livePos));
        }
      });
      dragBtn.addEventListener('dragend', () => {
        this.clearDropIndicators();
      });

      const deleteBtn = this.dom.document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'toc-item-action toc-item-delete';
      deleteBtn.title = actionsDisabled ? tHeading('toc.deleteUnavailable') : tHeading('toc.deleteSection');
      deleteBtn.disabled = actionsDisabled;
      deleteBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';
      deleteBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (actionsDisabled) return;
        this.deleteHeadingSection(getHeadingPos());
      });

      actions.appendChild(levelTag);
      actions.appendChild(dragBtn);
      actions.appendChild(deleteBtn);

      item.appendChild(toggleBtn);
      item.appendChild(text);
      item.appendChild(actions);

      item.addEventListener('click', (e) => {
        e.preventDefault();
        const livePos = getHeadingPos();
        // Clicking a visible heading must also be able to expand its hidden
        // descendants when any H-level mode limits the rendered depth. Keep this
        // behavior consistent with the table-mode tree, while preserving the
        // existing click-to-navigate behavior.
        if (hasChildren) {
          this.toggleHeadingCollapse(livePos, hasChildrenBeyondMax);
        }
        const liveHeading = this.headings.find((h) => h.pos === livePos) ?? { ...heading, pos: livePos };
        this.navigateToHeading(liveHeading);
      });

      if (!actionsDisabled) {
        item.addEventListener('dragover', (event) => {
          const livePos = getHeadingPos();
          if (this.draggedHeadingPos === null || this.draggedHeadingPos === livePos) return;
          event.preventDefault();
          const rect = item.getBoundingClientRect();
          const placement: TocDropPlacement = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
          this.setDropIndicator(livePos, placement);
          if (event.dataTransfer) {
            event.dataTransfer.dropEffect = 'move';
          }
        });

        item.addEventListener('dragleave', (event) => {
          const related = event.relatedTarget as Node | null;
          if (related && item.contains(related)) return;
          if (this.dragOverHeadingPos === getHeadingPos()) {
            this.clearDropIndicators();
          }
        });

        item.addEventListener('drop', (event) => {
          event.preventDefault();
          event.stopPropagation();
          const livePos = getHeadingPos();
          const sourcePos = this.draggedHeadingPos;
          const placement = this.dragPlacement;
          this.clearDropIndicators();
          if (sourcePos === null || placement === null || sourcePos === livePos) return;
          this.moveHeadingSection(sourcePos, livePos, placement);
        });
      }

      this.tocList!.appendChild(item);
    });

    // Rebuild wipes `.active`. Prefer the cursor chapter while editing so a
    // mid-reflow scroll sample cannot flash the first heading.
    if (!this.syncActiveHeadingFromSelection()) {
      this.highlightActiveHeading();
    }
  }

  private setOutlineSource(source: 'headings' | 'table'): void {
    this.tableMode = source === 'table';
    this.refreshTableModeControl();
    this.headings = this.extractHeadings(this.view.state.doc);
    this.renderList();
  }

  private refreshTableModeControl(): void {
    if (!this.tableModeToggleBtn) return;
    this.saveTableMode();
    this.tableModeToggleBtn.textContent = tHeading('toc.tableMode');
    this.tableModeToggleBtn.setAttribute('role', 'switch');
    this.tableModeToggleBtn.setAttribute('aria-checked', String(this.tableMode));
    this.tableModeToggleBtn.classList.toggle('active', this.tableMode);
    const detailModeBtn = this.tableModeToggleBtn.parentElement?.firstElementChild as HTMLButtonElement | null;
    if (detailModeBtn) detailModeBtn.textContent = tHeading('toc.headingsMode');
    detailModeBtn?.classList.toggle('active', !this.tableMode);
    this.tableModeToggleBtn.title = this.tableMode ? tHeading('toc.showHeadings') : tHeading('toc.showFirstTable');
  }

  private renderTableTree(): void {
    if (!this.tocList) return;
    this.activeTablePathKey = null;
    const table = (this.view.dom.matches('table') ? this.view.dom : this.view.dom.querySelector('table'))
      ?? this.dom.query('#editor .ProseMirror table')
      ?? this.dom.query('.ProseMirror table');
    const tableElement = table as HTMLTableElement | null;
    if (!tableElement) {
      const empty = this.dom.document.createElement('li');
      empty.className = 'toc-table-empty';
      empty.textContent = tHeading('toc.loadingTable');
      this.tocList.appendChild(empty);
      // NodeViews can mount after the editor transaction that opens the sidebar.
      // Retry once after layout without changing the existing document model.
      setTimeout(() => { if (this.isVisible && this.tableMode) this.renderList(); }, 120);
      return;
    }
    const rows = Array.from(tableElement.rows).slice(1);
    const headers = Array.from(tableElement.rows[0]?.cells ?? []).map(cell => cell.textContent?.trim() ?? '');
    const logicalColumnCount = Math.max(
      headers.length,
      ...rows.map(row => Array.from(row.cells).reduce((total, cell) => total + Math.max(1, cell.colSpan || 1), 0)),
    );
    const depth = Math.min(4, logicalColumnCount);
    const tree = new Map<string, { path: string[]; childCount: number; itemCount: number }>();
    this.tableTreeRows = [];
    // Reconstruct the logical grid so rowspan cells continue to label every
    // following data row instead of shifting later columns to the left.
    const occupied: Array<Array<string | undefined>> = [];
    rows.forEach((row, rowIndex) => {
      const logical: string[] = [];
      let column = 0;
      Array.from(row.cells).forEach(cell => {
        while (occupied[rowIndex]?.[column] !== undefined) column += 1;
        const text = cell.textContent?.trim() ?? '';
        const colspan = Math.max(1, cell.colSpan || 1);
        const rowspan = Math.max(1, cell.rowSpan || 1);
        for (let r = 0; r < rowspan; r++) {
          const targetRow = rowIndex + r;
          if (!occupied[targetRow]) occupied[targetRow] = [];
          for (let c = 0; c < colspan; c++) occupied[targetRow][column + c] = text;
        }
        column += colspan;
      });
      for (let i = 0; i < depth; i++) logical.push(occupied[rowIndex]?.[i] ?? '');
      while (logical.length && !logical[logical.length - 1]) logical.pop();
      if (!logical.length) return;
      this.tableTreeRows.push({ path: logical, row });
      logical.forEach((_, index) => {
        const key = logical.slice(0, index + 1).join('\u0001');
        if (!tree.has(key)) tree.set(key, { path: logical.slice(0, index + 1), childCount: 0, itemCount: 0 });
      });
    });
    tree.forEach((node, key) => {
      node.itemCount = this.tableTreeRows.filter(({ path }) => node.path.every((value, index) => path[index] === value)).length;
      const childKeys = new Set<string>();
      tree.forEach((_, candidateKey) => {
        if (candidateKey.startsWith(`${key}\u0001`)) {
          const remainder = candidateKey.slice(key.length + 1);
          if (!remainder.includes('\u0001')) childKeys.add(candidateKey);
        }
      });
      node.childCount = childKeys.size;
    });
    if (!tree.size) { const empty = this.dom.document.createElement('li'); empty.className = 'toc-table-empty'; empty.textContent = tHeading('toc.emptyTable'); this.tocList.appendChild(empty); return; }
    // Drop collapse/expand overrides for nodes that no longer exist after table edits.
    this.collapsedTablePathKeys.forEach((key) => {
      if (!tree.has(key)) this.collapsedTablePathKeys.delete(key);
    });
    this.expandedTablePathKeys.forEach((key) => {
      if (!tree.has(key)) this.expandedTablePathKeys.delete(key);
    });
    const maxDepth = this.maxVisibleLevel ?? Number.POSITIVE_INFINITY;
    tree.forEach(node => {
      if (!this.isTablePathVisible(node.path, maxDepth)) return;
      const item = this.dom.document.createElement('li');
      item.className = 'toc-table-item';
      item.dataset.depth = String(node.path.length);
      const pathKey = node.path.join('\u0001');
      // Icon must match reality: ▾ only when at least one direct child is currently listed.
      const hasVisibleChild = this.hasVisibleDirectTableChild(tree, pathKey, maxDepth);
      const isCollapsed = node.childCount > 0 && !hasVisibleChild;

      const toggleBtn = this.dom.document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'toc-table-node-toggle';
      if (node.childCount <= 0) {
        toggleBtn.classList.add('empty');
        toggleBtn.disabled = true;
        toggleBtn.textContent = '';
        toggleBtn.title = tHeading('toc.noChildNodes');
      } else {
        toggleBtn.textContent = isCollapsed ? '▸' : '▾';
        toggleBtn.title = isCollapsed ? tHeading('toc.expandChildren') : tHeading('toc.collapseChildren');
        toggleBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.toggleTablePathCollapse(pathKey, tree, maxDepth);
        });
      }

      const btn = this.dom.document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-table-node';
      btn.dataset.depth = String(node.path.length);
      btn.dataset.path = pathKey;
      const label = this.dom.document.createElement('span');
      label.className = 'toc-table-node-label';
      label.textContent = node.path[node.path.length - 1];
      label.title = node.path.join(' / ');
      const count = this.dom.document.createElement('span');
      count.className = 'toc-table-node-count';
      count.textContent = node.childCount ? `${node.childCount} · ${node.itemCount}` : `${node.itemCount}`;
      btn.append(label, count);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        if (node.childCount > 0) {
          this.toggleTablePathCollapse(pathKey, tree, maxDepth);
        }
        this.clickedTablePathKey = pathKey;
        this.programmaticScroll = true;
        this.applyActiveTableClass(pathKey);
        this.revealTableRows(node.path);
        setTimeout(() => { this.programmaticScroll = false; }, 600);
      });
      item.append(toggleBtn, btn);
      this.tocList!.appendChild(item);
    });
    this.highlightActiveTableNode();
  }

  /** True when any strict ancestor of this path is collapsed. */
  private isTablePathHiddenByCollapse(path: string[]): boolean {
    for (let i = 1; i < path.length; i += 1) {
      if (this.collapsedTablePathKeys.has(path.slice(0, i).join('\u0001'))) return true;
    }
    return false;
  }

  private isDirectTableChildKey(parentKey: string, candidateKey: string): boolean {
    if (!candidateKey.startsWith(`${parentKey}\u0001`)) return false;
    return !candidateKey.slice(parentKey.length + 1).includes('\u0001');
  }

  private tableNodeHasDescendantBeyondMax(
    tree: Map<string, { path: string[]; childCount: number; itemCount: number }>,
    pathKey: string,
    maxDepth: number,
  ): boolean {
    if (!Number.isFinite(maxDepth)) return false;
    for (const [key, node] of tree) {
      if (key.startsWith(`${pathKey}\u0001`) && node.path.length > maxDepth) return true;
    }
    return false;
  }

  private hasVisibleDirectTableChild(
    tree: Map<string, { path: string[]; childCount: number; itemCount: number }>,
    pathKey: string,
    maxDepth: number,
  ): boolean {
    for (const [key, node] of tree) {
      if (!this.isDirectTableChildKey(pathKey, key)) continue;
      if (this.isTablePathVisible(node.path, maxDepth)) return true;
    }
    return false;
  }

  /** Expanding a node must not restore nested expand state on descendants. */
  private collapseTablePathDescendants(
    pathKey: string,
    tree: Map<string, { path: string[]; childCount: number; itemCount: number }>,
    maxDepth: number,
  ): void {
    tree.forEach((_, candidateKey) => {
      if (!candidateKey.startsWith(`${pathKey}\u0001`)) return;
      this.expandedTablePathKeys.delete(candidateKey);
      if (!Number.isFinite(maxDepth)) this.collapsedTablePathKeys.add(candidateKey);
    });
  }

  private toggleTablePathCollapse(
    pathKey: string,
    tree: Map<string, { path: string[]; childCount: number; itemCount: number }>,
    maxDepth: number,
  ): void {
    const hasVisibleChild = this.hasVisibleDirectTableChild(tree, pathKey, maxDepth);
    if (hasVisibleChild) {
      this.collapsedTablePathKeys.add(pathKey);
      this.expandedTablePathKeys.delete(pathKey);
    } else {
      this.collapsedTablePathKeys.delete(pathKey);
      if (this.tableNodeHasDescendantBeyondMax(tree, pathKey, maxDepth)) {
        this.expandedTablePathKeys.add(pathKey);
      }
      this.collapseTablePathDescendants(pathKey, tree, maxDepth);
    }
    this.renderList();
    this.saveExpandState();
  }

  /**
   * H1–H5 filters limit the default depth. A deeper node becomes visible only
   * when its immediate parent is expanded, so one click never reveals
   * grandchildren.
   */
  private isTablePathVisible(path: string[], maxDepth: number): boolean {
    if (this.isTablePathHiddenByCollapse(path)) return false;
    if (path.length <= maxDepth) return true;
    if (path.length <= 1) return false;
    return this.expandedTablePathKeys.has(path.slice(0, -1).join('\u0001'));
  }

  private revealTableRows(path: string[]): void {
    const matches = this.tableTreeRows.filter(({ path: rowPath }) => path.every((value, i) => rowPath[i] === value));
    this.tableTreeRows.forEach(({ row }) => row.classList.remove('toc-table-row-match'));
    matches.forEach(({ row }) => row.classList.add('toc-table-row-match'));
    matches[0]?.row.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (matches.length) setTimeout(() => matches.forEach(({ row }) => row.classList.remove('toc-table-row-match')), 1600);
  }

  /** Highlight the TOC node matching the table row currently near the viewport top. */
  private highlightActiveTableNode(): void {
    if (!this.tocList || !this.tableMode || this.tableTreeRows.length === 0) return;

    if (this.clickedTablePathKey !== null) {
      if (this.clickedTablePathKey === this.activeTablePathKey) return;
      this.applyActiveTableClass(this.clickedTablePathKey);
      return;
    }

    if (!this.scrollAreaEl) return;
    const scrollRect = this.scrollAreaEl.getBoundingClientRect();
    const offset = 96;

    let activePath: string[] | null = null;
    for (const { path, row } of this.tableTreeRows) {
      const top = row.getBoundingClientRect().top - scrollRect.top;
      if (top <= offset) activePath = path;
      else if (activePath) break;
    }

    if (!activePath) {
      for (const { path, row } of this.tableTreeRows) {
        const rect = row.getBoundingClientRect();
        if (rect.bottom > scrollRect.top && rect.top < scrollRect.bottom) {
          activePath = path;
          break;
        }
      }
    }
    if (!activePath) return;

    const maxDepth = this.maxVisibleLevel ?? Number.POSITIVE_INFINITY;
    let pathKey: string | null = null;
    for (let d = activePath.length; d >= 1; d -= 1) {
      const candidate = activePath.slice(0, d).join('\u0001');
      if (d > maxDepth && !this.isTablePathVisible(activePath.slice(0, d), maxDepth)) continue;
      let found = false;
      this.tocList.querySelectorAll('.toc-table-node').forEach((node) => {
        if ((node as HTMLElement).dataset.path === candidate) found = true;
      });
      if (found) {
        pathKey = candidate;
        break;
      }
    }
    if (!pathKey) {
      const depth = Math.min(activePath.length, maxDepth);
      pathKey = activePath.slice(0, depth).join('\u0001');
    }    if (pathKey === this.activeTablePathKey) return;
    this.applyActiveTableClass(pathKey);
  }

  private applyActiveTableClass(pathKey: string): void {
    if (!this.tocList) return;
    this.activeTablePathKey = pathKey;
    let activeNode: HTMLElement | null = null;
    this.tocList.querySelectorAll('.toc-table-node').forEach((node) => {
      const isActive = (node as HTMLElement).dataset.path === pathKey;
      node.classList.toggle('active', isActive);
      if (isActive) activeNode = node as HTMLElement;
    });
    const nodeToScroll = activeNode as HTMLElement | null;
    nodeToScroll?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // ─── Active Heading Detection ────────────────────────────────────────

  /**
   * Determine active heading based on scroll position.
   * Copied from Outline Contents.tsx:
   *   for each heading, get bounding rect
   *   if bounding.top > HEADING_OFFSET → break
   *   else → activeId = heading.id
   */
  private highlightActiveHeading(): void {
    if (!this.tocList || this.headings.length === 0) return;

    // If user recently clicked a TOC item, respect their choice
    if (this.clickedPos !== null) {
      const activePos = this.clickedPos;
      if (activePos === this.activeIndex) return;
      this.activeIndex = activePos;
      this.applyActiveClass(activePos, { smooth: true });
      return;
    }

    // Typing / focused editing: stay on the cursor chapter. Scroll-based
    // samples during caret scroll-into-view or layout reflow briefly resolve
    // to the first heading and cause first↔cursor flicker.
    if (this.shouldPreferSelectionActive()) {
      this.syncActiveHeadingFromSelection();
      return;
    }

    const resolvedPos = this.resolveActiveHeadingPos();
    if (resolvedPos === null) return;
    // Keep the previous highlight when scroll cannot resolve a heading
    // (transient layout). Falling through with -1 clears / jumps wrongly.
    if (resolvedPos < 0) return;
    const activePos = this.findVisibleAncestorPos(resolvedPos);
    if (activePos < 0 || activePos === this.activeIndex) return;
    this.activeIndex = activePos;
    this.applyActiveClass(activePos);
  }

  /** Active heading pos from click lock, source-mode provider, or scroll position; null when unknown. */
  private resolveActiveHeadingPos(): number | null {
    if (this.headings.length === 0) return -1;
    if (this.clickedPos !== null) return this.clickedPos;
    if (this.sourceGetActivePos) return this.sourceGetActivePos();
    if (!this.scrollAreaEl) return null;

    const scrollEl = this.scrollAreaEl!;
    const scrollAreaRect = scrollEl.getBoundingClientRect();

    // Determine active heading from ALL headings (not filtered)
    let activePos = -1;
    let lastVisiblePos = -1;

    for (let i = 0; i < this.headings.length; i++) {
      try {
        const pos = this.headings[i].pos + 1; // +1 to get inside heading
        const domPos = this.view.domAtPos(pos);
        if (!domPos || !domPos.node) continue;

        const el = domPos.node instanceof HTMLElement
          ? domPos.node
          : domPos.node.parentElement;

        if (!el) continue;

        const bounding = el.getBoundingClientRect();
        const relativeTop = bounding.top - scrollAreaRect.top;

        // Track the last heading visible within the viewport
        if (bounding.top < scrollAreaRect.bottom && bounding.bottom > scrollAreaRect.top) {
          lastVisiblePos = this.headings[i].pos;
        }

        if (relativeTop > HEADING_OFFSET) {
          break;
        }
        activePos = this.headings[i].pos;
      } catch {
        // Position might be invalid
      }
    }

    // When near the bottom (can't scroll a full viewport further), use last visible heading
    if (lastVisiblePos !== -1 && scrollEl.scrollTop > 0) {
      const remainingScroll = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight;
      if (remainingScroll < scrollEl.clientHeight * 0.5) {
        activePos = lastVisiblePos;
      }
    }
    return activePos;
  }

  private findVisibleAncestorPos(pos: number): number {
    if (pos < 0 || this.headings.length === 0) return -1;
    let candidate = -1;
    for (const heading of this.headings) {
      if (heading.pos > pos) break;
      if (this.visibleHeadingPosSet.has(heading.pos)) {
        candidate = heading.pos;
      }
    }
    return candidate;
  }

  private clearDropIndicators(): void {
    this.draggedHeadingPos = null;
    this.dragOverHeadingPos = null;
    this.dragPlacement = null;
    this.tocList?.querySelectorAll('.toc-item.dragging, .toc-item.drop-before, .toc-item.drop-after').forEach((el) => {
      el.classList.remove('dragging', 'drop-before', 'drop-after');
    });
  }

  private setDropIndicator(targetPos: number, placement: TocDropPlacement): void {
    this.dragOverHeadingPos = targetPos;
    this.dragPlacement = placement;
    this.tocList?.querySelectorAll('.toc-item').forEach((el) => {
      const pos = Number((el as HTMLElement).dataset.pos ?? '-1');
      el.classList.toggle('drop-before', pos === targetPos && placement === 'before');
      el.classList.toggle('drop-after', pos === targetPos && placement === 'after');
    });
  }

  private deleteHeadingSection(headingPos: number): void {
    const heading = this.headings.find((entry) => entry.pos === headingPos);
    if (!heading) return;
    const to = getHeadingSectionEnd(this.view.state.doc, heading.pos, heading.level);
    if (to <= heading.pos) return;

    const tr = this.view.state.tr.delete(heading.pos, to).scrollIntoView();
    const key = this.headingKeyForPos(heading.pos);
    if (key) {
      this.collapsedHeadingKeys.delete(key);
      this.expandedHeadingKeys.delete(key);
    }
    this.clickedPos = null;
    this.view.dispatch(tr);
    this.view.focus();
    this.saveExpandState();
  }

  private moveHeadingSection(sourcePos: number, targetPos: number, placement: TocDropPlacement): void {
    const sourceHeading = this.headings.find((entry) => entry.pos === sourcePos);
    const targetHeading = this.headings.find((entry) => entry.pos === targetPos);
    if (!sourceHeading || !targetHeading) return;

    const doc = this.view.state.doc;
    const dragFrom = sourceHeading.pos;
    const dragTo = getHeadingSectionEnd(doc, sourceHeading.pos, sourceHeading.level);
    if (dragTo <= dragFrom) return;

    const dropPos = placement === 'before'
      ? targetHeading.pos
      : getHeadingSectionEnd(doc, targetHeading.pos, targetHeading.level);

    if (dropPos >= dragFrom && dropPos <= dragTo) return;

    const slice = doc.slice(dragFrom, dragTo);
    let tr = this.view.state.tr;
    let nextHeadingPos = placement === 'before' ? targetHeading.pos : getHeadingSectionEnd(doc, targetHeading.pos, targetHeading.level);

    if (dropPos <= dragFrom) {
      tr = tr.replaceRange(dropPos, dropPos, slice);
      nextHeadingPos = dropPos;
      tr = tr.delete(tr.mapping.map(dragFrom), tr.mapping.map(dragTo));
    } else {
      tr = tr.delete(dragFrom, dragTo);
      const mappedDropPos = tr.mapping.map(dropPos);
      nextHeadingPos = mappedDropPos;
      tr = tr.replaceRange(mappedDropPos, mappedDropPos, slice);
    }

    this.clickedPos = nextHeadingPos;
    this.view.dispatch(tr.scrollIntoView());
    this.view.focus();
  }

  /** Expanding a heading reveals only its next level, never descendants of children. */
  private collapseHeadingDescendants(headingPos: number): void {
    const heading = this.headings.find((entry) => entry.pos === headingPos);
    if (!heading) return;
    for (const child of this.headings) {
      if (child.pos <= headingPos) continue;
      if (child.level <= heading.level) break;
      const childKey = this.headingKeyForPos(child.pos);
      if (!childKey) continue;
      this.expandedHeadingKeys.delete(childKey);
      if (this.maxVisibleLevel === null) this.collapsedHeadingKeys.add(childKey);
    }
  }

  private toggleHeadingCollapse(headingPos: number, hasChildrenBeyondMax: boolean): void {
    const key = this.headingKeyForPos(headingPos);
    if (!key) return;
    const explicitCollapsedNow = this.collapsedHeadingKeys.has(key);
    const expandedOverrideNow = this.expandedHeadingKeys.has(key);
    const levelCollapsedNow = this.maxVisibleLevel !== null
      && hasChildrenBeyondMax
      && !expandedOverrideNow;

    if (explicitCollapsedNow) {
      this.collapsedHeadingKeys.delete(key);
      if (hasChildrenBeyondMax) this.expandedHeadingKeys.add(key);
      this.collapseHeadingDescendants(headingPos);
    } else if (levelCollapsedNow) {
      this.expandedHeadingKeys.add(key);
      this.collapsedHeadingKeys.delete(key);
      this.collapseHeadingDescendants(headingPos);
    } else if (expandedOverrideNow) {
      this.expandedHeadingKeys.delete(key);
    } else {
      this.collapsedHeadingKeys.add(key);
      this.expandedHeadingKeys.delete(key);
    }
    this.renderList();
    this.saveExpandState();
  }

  private computeVisibleHeadings(): HeadingEntry[] {
    if (this.headings.length === 0) return [];
    const result: HeadingEntry[] = [];
    const maxVisible = this.maxVisibleLevel ?? Number.POSITIVE_INFINITY;
    const parentIndices: Array<number | null> = [];
    const stack: number[] = [];

    for (let index = 0; index < this.headings.length; index += 1) {
      const heading = this.headings[index];
      while (stack.length > 0 && this.headings[stack[stack.length - 1]].level >= heading.level) {
        stack.pop();
      }
      parentIndices[index] = stack.length > 0 ? stack[stack.length - 1] : null;
      stack.push(index);
    }

    const visibilityCache = new Map<number, boolean>();
    const isVisible = (index: number): boolean => {
      const cached = visibilityCache.get(index);
      if (cached !== undefined) return cached;

      const heading = this.headings[index];
      const parentIndex = parentIndices[index];
      if (parentIndex !== null && !isVisible(parentIndex)) {
        visibilityCache.set(index, false);
        return false;
      }
      if (parentIndex !== null && this.isHeadingCollapsed(this.headings[parentIndex].pos)) {
        visibilityCache.set(index, false);
        return false;
      }

      let visible = heading.level <= maxVisible;
      if (!visible && parentIndex !== null) {
        // A filtered-out heading becomes visible only when its immediate
        // parent is expanded. This prevents one click from revealing every
        // deeper descendant at once.
        visible = this.isHeadingExpanded(this.headings[parentIndex].pos);
      }
      visibilityCache.set(index, visible);
      return visible;
    };

    for (let index = 0; index < this.headings.length; index += 1) {
      if (isVisible(index)) result.push(this.headings[index]);
    }
    return result;
  }

  private setVisibleLevel(level: number | null): void {
    this.clearExpandStateInMemory();
    this.maxVisibleLevel = level;
    this.refreshLevelControls();
    this.renderList();
    this.saveExpandState();
  }

  private refreshLevelControls(): void {
    if (this.levelToggleBtn) {
      const isAll = this.maxVisibleLevel === null;
      this.levelToggleBtn.innerHTML = isAll
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 20 5-5 5 5"/><path d="m7 4 5 5 5-5"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>';
      this.levelToggleBtn.title = isAll
        ? tHeading('toc.collapseToLevel1')
        : tHeading('toc.expandAllLevels');
      this.levelToggleBtn.setAttribute('aria-label', this.levelToggleBtn.title);
      this.levelToggleBtn.classList.toggle('active', isAll);
    }
    this.levelButtons.forEach((entry) => {
      entry.el.classList.toggle('active', this.maxVisibleLevel === entry.level);
    });
  }

  private applyActiveClass(activePos: number, options?: { smooth?: boolean }): void {
    if (!this.tocList) return;
    if (activePos === this.activeClassAppliedPos && !options?.smooth) return;
    this.activeClassAppliedPos = activePos;

    // Update active class on TOC items (match by data-pos)
    const items = this.tocList.querySelectorAll('.toc-item');
    let activeItem: HTMLElement | null = null;
    items.forEach((item) => {
      const itemPos = parseInt(item.getAttribute('data-pos') || '-1', 10);
      const isActive = itemPos === activePos;
      item.classList.toggle('active', isActive);
      if (isActive) activeItem = item as HTMLElement;
    });

    // Keep the active row visible, but never smooth-scroll during edit sync —
    // smooth animation between first↔cursor chapter is the visible "jump".
    const activeElement = activeItem as HTMLElement | null;
    if (activeElement && typeof activeElement.scrollIntoView === 'function') {
      const list = this.tocList;
      const listRect = list.getBoundingClientRect();
      const itemRect = activeElement.getBoundingClientRect();
      const fullyVisible = itemRect.top >= listRect.top && itemRect.bottom <= listRect.bottom;
      if (!fullyVisible) {
        activeElement.scrollIntoView({
          block: 'nearest',
          behavior: options?.smooth ? 'smooth' : 'auto',
        });
      }
    }
  }

  private markSelectionActiveDriving(): void {
    this.selectionActiveUntil = Date.now() + TableOfContents.SELECTION_ACTIVE_HOLD_MS;
  }

  private shouldPreferSelectionActive(): boolean {
    if (this.clickedPos !== null) return false;
    if (Date.now() < this.selectionActiveUntil) return true;
    try {
      return this.view.hasFocus();
    } catch {
      return false;
    }
  }

  /**
   * Highlight the heading that owns the current cursor. Returns false when no
   * heading maps to the selection (caller may fall back to scroll detection).
   */
  private syncActiveHeadingFromSelection(forceApply = false): boolean {
    if (!this.tocList || this.headings.length === 0) return false;
    const activePos = this.findActiveHeadingPosBySelectionPos(this.view.state.selection.from);
    if (activePos < 0) return false;
    this.markSelectionActiveDriving();
    if (!forceApply && activePos === this.activeIndex && this.activeClassAppliedPos === activePos) {
      return true;
    }
    this.activeIndex = activePos;
    this.applyActiveClass(activePos);
    return true;
  }

  private findActiveHeadingPosBySelectionPos(selectionPos: number): number {
    if (this.headings.length === 0) return -1;
    let candidate = -1;
    for (const heading of this.headings) {
      if (heading.pos > selectionPos) break;
      candidate = heading.pos;
    }
    return this.findVisibleAncestorPos(candidate);
  }

  // ─── Scroll to Heading ───────────────────────────────────────────────

  private navigateToHeading(heading: HeadingEntry): void {
    const navigationHandler = this.sourceClickHandler ?? this.changeViewClickHandler;
    if (!navigationHandler) {
      this.scrollToHeading(heading.pos);
      return;
    }
    // Lock active heading to clicked one (same as scrollToHeading does for WYSIWYG)
    this.clickedPos = heading.pos;
    this.programmaticScroll = true;
    setTimeout(() => { this.programmaticScroll = false; }, 600);
    this.activeIndex = heading.pos;
    this.applyActiveClass(heading.pos, { smooth: true });
    navigationHandler({ level: heading.level, text: heading.text });
  }

  private scrollToHeading(pos: number): void {
    this.view.focus();

    // Lock active heading to the clicked one until next manual scroll
    this.clickedPos = pos;
    this.programmaticScroll = true;
    // After smooth scroll animation finishes, start listening for manual scroll
    setTimeout(() => { this.programmaticScroll = false; }, 600);

    // Immediately show clicked heading as active
    this.activeIndex = pos;
    this.applyActiveClass(pos, { smooth: true });

    try {
      const resolvedPos = this.view.state.doc.resolve(pos + 1);
      const tr = this.view.state.tr.setSelection(
        TextSelection.create(this.view.state.doc, resolvedPos.pos)
      );
      tr.scrollIntoView();
      this.view.dispatch(tr);

      // DOM-level smooth scroll for precise positioning
      setTimeout(() => {
        try {
          const domPos = this.view.domAtPos(pos + 1);
          if (domPos && domPos.node) {
            const el = domPos.node instanceof HTMLElement
              ? domPos.node
              : domPos.node.parentElement;
            if (el) {
              scrollIntoView(el, {
                scrollMode: 'always',
                block: 'start',
                behavior: 'smooth',
              });
            }
          }
        } catch {
          // Fallback: ProseMirror scrollIntoView already handled it
        }
      }, 50);
    } catch {
      // Invalid position
    }
  }

  // ─── Scroll Listener ─────────────────────────────────────────────────

  /**
   * Throttled scroll listener (Outline: 100ms throttle)
   */
  private attachScrollListener(): void {
    if (!this.scrollAreaEl) return;

    this.scrollHandler = () => {
      if (!this.isVisible && !this.miniMap) return;

      // Manual scroll detected — unlock click lock
      if (!this.programmaticScroll) {
        if (this.clickedPos !== null) this.clickedPos = null;
        if (this.clickedTablePathKey !== null) this.clickedTablePathKey = null;
      }

      if (this.throttleTimer) return;
      this.throttleTimer = setTimeout(() => {
        this.throttleTimer = null;
        if (!this.isVisible) this.highlightMiniMap();
        else if (this.tableMode) this.highlightActiveTableNode();
        else this.highlightActiveHeading();
      }, 100);
    };

    this.scrollAreaEl.addEventListener('scroll', this.scrollHandler, { passive: true });
  }

  // ─── Comparison ──────────────────────────────────────────────────────

  private headingsStructureChanged(a: HeadingEntry[], b: HeadingEntry[]): boolean {
    if (a.length !== b.length) return true;
    for (let i = 0; i < a.length; i++) {
      if (a[i].level !== b[i].level || a[i].text !== b[i].text) {
        return true;
      }
    }
    return false;
  }

  private headingsPositionsChanged(a: HeadingEntry[], b: HeadingEntry[]): boolean {
    if (a.length !== b.length) return true;
    for (let i = 0; i < a.length; i++) {
      if (a[i].pos !== b[i].pos) return true;
    }
    return false;
  }

  private buildHeadingPosShiftMap(oldHeadings: HeadingEntry[], newHeadings: HeadingEntry[]): Map<number, number> {
    const map = new Map<number, number>();
    for (let i = 0; i < oldHeadings.length; i++) {
      map.set(oldHeadings[i].pos, newHeadings[i].pos);
    }
    return map;
  }

  private remapHeadingPositionsInState(shiftMap: Map<number, number>): void {
    this.rebuildHeadingKeyMap();
    const nextVisible = new Set<number>();
    this.visibleHeadingPosSet.forEach((oldPos) => {
      nextVisible.add(shiftMap.get(oldPos) ?? oldPos);
    });
    this.visibleHeadingPosSet = nextVisible;
    if (this.activeClassAppliedPos !== null && this.activeClassAppliedPos >= 0) {
      this.activeClassAppliedPos = shiftMap.get(this.activeClassAppliedPos) ?? this.activeClassAppliedPos;
    }
    if (this.miniMapActivePos >= 0) {
      this.miniMapActivePos = shiftMap.get(this.miniMapActivePos) ?? this.miniMapActivePos;
    }
  }

  private remapListDomPositions(shiftMap: Map<number, number>): void {
    if (!this.tocList) return;
    this.tocList.querySelectorAll<HTMLElement>('.toc-item[data-pos]').forEach((item) => {
      const oldPos = Number(item.getAttribute('data-pos'));
      const newPos = shiftMap.get(oldPos);
      if (newPos !== undefined && newPos !== oldPos) {
        item.setAttribute('data-pos', String(newPos));
      }
    });
  }

  private remapMiniMapDomPositions(shiftMap: Map<number, number>): void {
    if (this.miniMapList) {
      this.miniMapList.querySelectorAll<HTMLElement>('.outline-minimap-item[data-pos]').forEach((item) => {
        const oldPos = Number(item.dataset.pos);
        const newPos = shiftMap.get(oldPos);
        if (newPos !== undefined && newPos !== oldPos) {
          item.dataset.pos = String(newPos);
        }
      });
    }
    if (this.miniMapRail) {
      this.miniMapRail.querySelectorAll<HTMLElement>('.outline-minimap-dash[data-pos]').forEach((dash) => {
        const oldPos = Number(dash.dataset.pos);
        const newPos = shiftMap.get(oldPos);
        if (newPos !== undefined && newPos !== oldPos) {
          dash.dataset.pos = String(newPos);
        }
      });
    }
  }

  // ─── Public API ──────────────────────────────────────────────────────

  /** Persist expand/collapse state per markdown file path (absolute). */
  public setFilePath(filePath: string): void {
    if (filePath === this.currentFilePath) return;
    this.saveExpandState();
    this.currentFilePath = filePath;
    this.loadExpandState();
    this.headings = [];
    this.headingPosToKey.clear();
    this.refreshLevelControls();
    // Do not renderList here: empty headings would prune restored keys.
    // update()/open() will render after the new document content is applied.
  }

  /** Called from dispatchTransaction on every state change */
  public update(view: EditorView, transaction?: { docChanged?: boolean; selectionSet?: boolean }): void {
    this.view = view;
    if (!this.isVisible) {
      if (this.miniMap) this.updateMiniMap(transaction);
      return;
    }

    // Keep the heading cache current even while the table tree is showing.
    // Init uses view.updateState (no dispatch); table-mode used to skip that
    // scan, so switching back to 全文目录 rendered an empty list until the
    // next window/visibility refresh called update() without a transaction.
    const shouldScan = transaction?.docChanged || !transaction;
    let headingsDirty = false;
    if (shouldScan) {
      const newHeadings = this.extractHeadings(view.state.doc);
      if (this.headingsStructureChanged(this.headings, newHeadings)) {
        this.headings = newHeadings;
        headingsDirty = true;
      } else if (this.headingsPositionsChanged(this.headings, newHeadings)) {
        // Heading text/levels are unchanged (only document offsets shifted from edits elsewhere):
        // update cached/DOM data-pos in place without rebuilding every TOC list item.
        const shiftMap = this.buildHeadingPosShiftMap(this.headings, newHeadings);
        this.headings = newHeadings;
        this.remapHeadingPositionsInState(shiftMap);
        if (!this.tableMode) {
          this.remapListDomPositions(shiftMap);
        }
      }
    }

    if (this.tableMode) {
      if (transaction?.docChanged || !transaction) {
        this.renderList();
      } else if (transaction?.selectionSet) {
        this.highlightActiveTableNode();
      }
      return;
    }

    if (headingsDirty) {
      // renderList already syncs from selection when possible.
      this.renderList();
      if (transaction?.selectionSet || transaction?.docChanged) {
        this.syncActiveHeadingFromSelection(true);
      }
      return;
    }

    // Fast path for large documents: when only cursor/selection moves,
    // compute active heading from the cached heading index instead of scanning.
    if (transaction?.selectionSet || transaction?.docChanged) {
      this.syncActiveHeadingFromSelection(true);
    } else {
      this.highlightActiveHeading();
    }
  }

  public toggle(): void {
    if (this.isVisible) {
      this.close();
    } else {
      this.open();
    }
  }

  public open(): void {
    if (this.isVisible) return;
    this.isVisible = true;
    this.sidebar?.classList.remove('hidden');
    this.applySidebarWidth();
    this.dom.themeRoot.classList.add('toc-visible');

    // Reset filter
    this.filterText = '';
    if (this.filterInput) this.filterInput.value = '';

    this.headings = this.extractHeadings(this.view.state.doc);
    this.refreshTableModeControl();
    this.activeIndex = -1;
    this.renderList();
    this.renderMiniMap();
    this.scheduleLayoutChangeNotifications();
  }

  public close(): void {
    if (!this.isVisible) return;
    this.hideContextMenu();
    this.isVisible = false;
    this.isResizingSidebar = false;
    this.sidebar?.classList.remove('resizing');
    this.sidebar?.classList.add('hidden');
    this.dom.themeRoot.classList.remove('toc-visible');
    if (this.miniMap) {
      this.headings = this.extractHeadings(this.view.state.doc);
      this.renderMiniMap();
    }
    this.scheduleLayoutChangeNotifications();
  }

  /**
   * Enter source mode: listen to CodeMirror scroll and use callback for active heading.
   * @param getActivePos Returns the ProseMirror pos of the currently active heading, or -1.
   * @param scrollEl The CodeMirror scroll DOM element (.cm-scroller).
   */
  public enterSourceMode(getActivePos: () => number, scrollEl: HTMLElement): void {
    if (this.sourceScrollHandler && this.sourceScrollEl) {
      this.sourceScrollEl.removeEventListener('scroll', this.sourceScrollHandler);
    }
    this.sourceGetActivePos = getActivePos;
    this.sourceScrollEl = scrollEl;

    this.sourceScrollHandler = () => {
      if (!this.isVisible && !this.miniMap) return;

      if (this.clickedPos !== null && !this.programmaticScroll) {
        this.clickedPos = null;
      }

      if (this.throttleTimer) return;
      this.throttleTimer = setTimeout(() => {
        this.throttleTimer = null;
        if (this.isVisible) this.highlightActiveHeading();
        else this.highlightMiniMap();
      }, 100);
    };

    scrollEl.addEventListener('scroll', this.sourceScrollHandler, { passive: true });
    if (this.isVisible) this.renderList();
    this.highlightActiveHeading();
    if (this.view?.dom.closest('.inlinemd-booting')) {
      requestAnimationFrame(() => this.highlightMiniMap());
      return;
    }
    this.highlightMiniMap();
  }

  public exitSourceMode(): void {
    if (this.sourceScrollHandler && this.sourceScrollEl) {
      this.sourceScrollEl.removeEventListener('scroll', this.sourceScrollHandler);
    }
    this.sourceScrollEl = null;
    this.sourceScrollHandler = null;
    this.sourceGetActivePos = null;
    if (this.isVisible) this.renderList();
    if (this.view?.dom.closest('.inlinemd-booting')) {
      requestAnimationFrame(() => this.highlightMiniMap());
      return;
    }
    this.highlightMiniMap();
  }

  public get visible(): boolean {
    return this.isVisible;
  }

  public setWidth(width: number): void {
    this.applySidebarWidth(width);
    this.saveSidebarWidth();
  }

  public setStatus(stats: { totalChars: number; line: number; selectedChars: number }): void {
    if (!this.statusTotalChars || !this.statusLine || !this.statusSelectedChars) return;
    const totalChars = Math.max(0, Number.isFinite(stats.totalChars) ? Math.floor(stats.totalChars) : 0);
    const line = Math.max(1, Number.isFinite(stats.line) ? Math.floor(stats.line) : 1);
    const selectedChars = Math.max(0, Number.isFinite(stats.selectedChars) ? Math.floor(stats.selectedChars) : 0);
    this.statusTotalChars.textContent = tHeading('toc.status.chars', { count: totalChars });
    this.statusLine.textContent = tHeading('toc.status.line', { line });
    this.statusSelectedChars.textContent = tHeading('toc.status.selected', { count: selectedChars });
  }

  public destroy(): void {
    this.hideContextMenu();
    this.dom.root.removeEventListener('mousedown', this.onRootMouseDown as EventListener);
    this.dom.root.removeEventListener('keydown', this.onRootKeyDown as EventListener);
    this.exitSourceMode();
    this.clearDropIndicators();
    if (this.scrollHandler && this.scrollAreaEl) {
      this.scrollAreaEl.removeEventListener('scroll', this.scrollHandler);
    }
    if (this.throttleTimer) {
      clearTimeout(this.throttleTimer);
    }
    this.sidebar?.remove();
    this.miniMap?.remove();
  }
}
