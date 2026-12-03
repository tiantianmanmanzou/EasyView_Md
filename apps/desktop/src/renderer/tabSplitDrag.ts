import type { DesktopSplitDirection, DesktopTabMoveTarget } from '../contracts';
import { tDesktop } from './desktopRenderer.i18n';

const DRAG_THRESHOLD_PX = 4;
const EDGE_MAX_PX = 120;

export interface TabMoveDragOptions {
  tabId: string;
  label: string;
  /** Live tab element used to build a VS Code-like ghost (icon + label + action). */
  sourceTab?: HTMLElement;
  sourceGroupId: string;
  /** True when the source group has only this tab (own-group edge splits are no-ops). */
  sourceIsSoleTab: boolean;
  originX: number;
  originY: number;
  /**
   * Captured only after the drag threshold is crossed. Capturing on pointerdown
   * retargets pointerup away from the activate button and swallows the click that
   * should switch tabs.
   */
  pointerId?: number;
  captureTarget?: Element;
  onMove(target: DesktopTabMoveTarget): void;
}

type TearOffPreviewApi = {
  showTearOffPreview?(label: string): void;
  hideTearOffPreview?(): void;
};

function tearOffPreviewApi(): TearOffPreviewApi | undefined {
  return (window as Window & { easyViewDesktop?: { tabs?: TearOffPreviewApi } }).easyViewDesktop?.tabs;
}

type DropTarget =
  | { kind: 'group'; groupId: string; beforeTabId?: string | null; pinned?: boolean }
  | { kind: 'split'; direction: DesktopSplitDirection; anchorGroupId: string }
  | { kind: 'newWindow' };

/** Pointer left the BrowserWindow — VS Code tears the tab into a new window. */
export function isOutsideWindow(x: number, y: number, width = window.innerWidth, height = window.innerHeight): boolean {
  return x < 0 || y < 0 || x > width || y > height;
}

interface PaintedZone {
  target: DropTarget;
  rect: DOMRect;
  element: HTMLElement;
}

interface TabStripHit {
  groupId: string;
  rect: DOMRect;
  group: HTMLElement;
}

export interface TabStripDrop {
  beforeTabId: string | null;
  pinned: boolean;
  /** Row used to size the insert bar. */
  row: HTMLElement;
}

function edgeSize(total: number): number {
  return Math.max(48, Math.min(EDGE_MAX_PX, Math.floor(total / 3)));
}

function contains(rect: DOMRect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

function groupElements(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('.desktop-editor-group')];
}

function groupAtPoint(x: number, y: number): HTMLElement | null {
  return groupElements().find((group) => contains(group.getBoundingClientRect(), x, y)) ?? null;
}

function tabsInRow(row: HTMLElement, excludeTabId?: string): HTMLElement[] {
  return [...row.querySelectorAll<HTMLElement>(':scope > .desktop-tab')].filter((tab) => {
    const id = tab.dataset.tabId;
    return !!id && id !== excludeTabId;
  });
}

/** Left half → before this tab; right half → before next; empty trailing space → null (append). */
function beforeTabIdInRow(row: HTMLElement, x: number, excludeTabId?: string): string | null {
  const tabs = tabsInRow(row, excludeTabId);
  for (const tab of tabs) {
    const rect = tab.getBoundingClientRect();
    if (x < rect.left || x > rect.right) continue;
    if (x < rect.left + rect.width / 2) return tab.dataset.tabId ?? null;
    const index = tabs.indexOf(tab);
    return tabs[index + 1]?.dataset.tabId ?? null;
  }
  return null;
}

/**
 * Row-aware strip drop: pinned row pins; regular row unpins (VS Code).
 * Returns null when the pointer is not over the tab bar.
 */
export function tabStripDropAtPoint(
  group: HTMLElement,
  x: number,
  y: number,
  excludeTabId?: string,
): TabStripDrop | null {
  const bar = group.querySelector<HTMLElement>('.desktop-tab-bar');
  if (!bar || bar.hidden || !contains(bar.getBoundingClientRect(), x, y)) return null;

  const pinnedRow = group.querySelector<HTMLElement>('.desktop-tab-row-pinned');
  const regularRow = group.querySelector<HTMLElement>('.desktop-tab-row-regular');

  if (pinnedRow && contains(pinnedRow.getBoundingClientRect(), x, y)) {
    const beforeInRow = beforeTabIdInRow(pinnedRow, x, excludeTabId);
    if (beforeInRow) return { beforeTabId: beforeInRow, pinned: true, row: pinnedRow };
    // Append inside pinned section → insert before the first regular tab (or end).
    const firstRegular = tabsInRow(regularRow ?? bar, excludeTabId)[0];
    return {
      beforeTabId: firstRegular?.dataset.tabId ?? null,
      pinned: true,
      row: pinnedRow,
    };
  }

  if (regularRow && contains(regularRow.getBoundingClientRect(), x, y)) {
    return {
      beforeTabId: beforeTabIdInRow(regularRow, x, excludeTabId),
      pinned: false,
      row: regularRow,
    };
  }

  // Single-row bar or padding: treat as regular unless only the pinned row exists.
  const fallbackRow = regularRow ?? pinnedRow ?? bar;
  const pinnedOnly = !!pinnedRow && !regularRow;
  return {
    beforeTabId: beforeTabIdInRow(fallbackRow, x, excludeTabId),
    pinned: pinnedOnly,
    row: fallbackRow,
  };
}

/** @deprecated Prefer tabStripDropAtPoint — kept for older call sites/tests. */
export function beforeTabIdAtPoint(
  group: HTMLElement,
  x: number,
  y: number,
  excludeTabId?: string,
): string | null {
  return tabStripDropAtPoint(group, x, y, excludeTabId)?.beforeTabId ?? null;
}

/** Pixel X for the vertical insertion bar given a beforeTabId (null = after last in row). */
export function insertionLineX(
  row: HTMLElement,
  beforeTabId: string | null,
  excludeTabId?: string,
): number | null {
  const tabs = tabsInRow(row, excludeTabId);
  if (beforeTabId) {
    const tab = tabs.find((candidate) => candidate.dataset.tabId === beforeTabId)
      ?? row.ownerDocument.querySelector<HTMLElement>(`.desktop-tab[data-tab-id="${CSS.escape(beforeTabId)}"]`);
    if (tab && row.contains(tab)) return tab.getBoundingClientRect().left;
    // beforeTabId may be the first regular tab while inserting at end of pinned row.
    if (tab && !row.contains(tab)) {
      const last = tabs[tabs.length - 1];
      return last ? last.getBoundingClientRect().right : row.getBoundingClientRect().left + 8;
    }
    return tab ? tab.getBoundingClientRect().left : null;
  }
  const last = tabs[tabs.length - 1];
  if (last) return last.getBoundingClientRect().right;
  return row.getBoundingClientRect().left + 8;
}

function collectZonesForGroup(
  group: HTMLElement,
  sourceGroupId: string,
  sourceIsSoleTab: boolean,
): {
  tabStrip: TabStripHit | null;
  zones: Array<{ target: DropTarget; rect: DOMRect; label: string }>;
} {
  const groupId = group.dataset.groupId;
  if (!groupId) return { tabStrip: null, zones: [] };
  const tabBar = group.querySelector<HTMLElement>('.desktop-tab-bar');
  const content = group.querySelector<HTMLElement>('.desktop-group-content') ?? group;
  const contentRect = content.getBoundingClientRect();
  const zones: Array<{ target: DropTarget; rect: DOMRect; label: string }> = [];
  const joinSame = groupId === sourceGroupId;
  const allowEdges = !(joinSame && sourceIsSoleTab);

  let tabStrip: TabStripHit | null = null;
  if (tabBar && !tabBar.hidden) {
    const barRect = tabBar.getBoundingClientRect();
    if (barRect.height > 0 && barRect.width > 0) {
      tabStrip = { groupId, rect: barRect, group };
    }
  }

  if (contentRect.width < 8 || contentRect.height < 8) return { tabStrip, zones };

  const leftW = edgeSize(contentRect.width);
  const topH = edgeSize(contentRect.height);
  const center = new DOMRect(
    contentRect.left + leftW,
    contentRect.top + topH,
    Math.max(0, contentRect.width - leftW * 2),
    Math.max(0, contentRect.height - topH * 2),
  );

  if (!joinSame && center.width > 0 && center.height > 0) {
    zones.push({
      target: { kind: 'group', groupId, beforeTabId: null },
      rect: center,
      label: tDesktop('tab.joinGroup'),
    });
  }

  if (!allowEdges) return { tabStrip, zones };

  const edges: Array<{ direction: DesktopSplitDirection; rect: DOMRect; label: string }> = [
    {
      direction: 'left',
      rect: new DOMRect(contentRect.left, contentRect.top, leftW, contentRect.height),
      label: tDesktop('tab.moveLeft'),
    },
    {
      direction: 'right',
      rect: new DOMRect(contentRect.right - leftW, contentRect.top, leftW, contentRect.height),
      label: tDesktop('tab.moveRight'),
    },
    {
      direction: 'up',
      rect: new DOMRect(contentRect.left + leftW, contentRect.top, Math.max(0, contentRect.width - leftW * 2), topH),
      label: tDesktop('tab.moveUp'),
    },
    {
      direction: 'down',
      rect: new DOMRect(
        contentRect.left + leftW,
        contentRect.bottom - topH,
        Math.max(0, contentRect.width - leftW * 2),
        topH,
      ),
      label: tDesktop('tab.moveDown'),
    },
  ];
  for (const edge of edges) {
    if (edge.rect.width <= 0 || edge.rect.height <= 0) continue;
    zones.push({
      target: { kind: 'split', direction: edge.direction, anchorGroupId: groupId },
      rect: edge.rect,
      label: edge.label,
    });
  }
  return { tabStrip, zones };
}

function buildTabGhost(label: string, sourceTab?: HTMLElement): HTMLElement {
  const ghost = document.createElement('div');
  ghost.className = 'dock-ghost dock-ghost-tab';
  ghost.setAttribute('aria-hidden', 'true');
  if (sourceTab) {
    const clone = sourceTab.cloneNode(true) as HTMLElement;
    clone.removeAttribute('id');
    clone.classList.remove('active');
    clone.classList.add('dock-ghost-tab-inner');
    clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
    clone.querySelectorAll('button').forEach((button) => {
      button.disabled = true;
      button.tabIndex = -1;
    });
    ghost.appendChild(clone);
    return ghost;
  }
  ghost.textContent = label;
  return ghost;
}

/**
 * VS Code-style tab drag: reorder / pin via strip insert bar, join another group's
 * editor center, split beside the group under the pointer, or tear off into a new
 * window when dropped outside the current BrowserWindow.
 */
export function beginTabMoveDrag(options: TabMoveDragOptions): { moved: boolean } {
  const state = { moved: false, finished: false };
  let overlay: HTMLElement | null = null;
  let ghost: HTMLElement | null = null;
  let insertIndicator: HTMLElement | null = null;
  let zones: PaintedZone[] = [];
  let tabStrip: TabStripHit | null = null;
  let hovered: PaintedZone | null = null;
  let pending: DropTarget | null = null;
  let activeGroup: HTMLElement | null = null;
  let outsideWindow = false;
  let externalPreviewShown = false;

  const showExternalPreview = (): void => {
    if (externalPreviewShown) return;
    externalPreviewShown = true;
    if (ghost) ghost.style.visibility = 'hidden';
    tearOffPreviewApi()?.showTearOffPreview?.(options.label);
  };

  const hideExternalPreview = (): void => {
    if (!externalPreviewShown) return;
    externalPreviewShown = false;
    if (ghost) ghost.style.visibility = '';
    tearOffPreviewApi()?.hideTearOffPreview?.();
  };

  const clearZones = (): void => {
    for (const zone of zones) zone.element.remove();
    zones = [];
    hovered = null;
    tabStrip = null;
    if (insertIndicator) insertIndicator.hidden = true;
  };

  const paintZones = (group: HTMLElement): void => {
    if (!overlay) return;
    clearZones();
    activeGroup = group;
    const collected = collectZonesForGroup(group, options.sourceGroupId, options.sourceIsSoleTab);
    tabStrip = collected.tabStrip;
    for (const { target, rect, label } of collected.zones) {
      const element = document.createElement('div');
      element.className = 'dock-zone';
      element.dataset.kind = target.kind;
      if (target.kind === 'split') element.dataset.direction = target.direction;
      Object.assign(element.style, {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
      const text = document.createElement('span');
      text.className = 'dock-zone-label';
      text.textContent = label;
      element.appendChild(text);
      overlay.appendChild(element);
      zones.push({ target, rect, element });
    }
  };

  const showInsertBar = (drop: TabStripDrop): void => {
    if (!overlay || !insertIndicator) return;
    const x = insertionLineX(drop.row, drop.beforeTabId, options.tabId);
    if (x === null) {
      insertIndicator.hidden = true;
      return;
    }
    const rowRect = drop.row.getBoundingClientRect();
    insertIndicator.hidden = false;
    insertIndicator.style.left = `${Math.round(x)}px`;
    insertIndicator.style.top = `${Math.round(rowRect.top + 2)}px`;
    insertIndicator.style.height = `${Math.max(18, Math.round(rowRect.height - 4))}px`;
  };

  const resolveOverTabStrip = (x: number, y: number): DropTarget | null => {
    if (!tabStrip || !contains(tabStrip.rect, x, y)) return null;
    const drop = tabStripDropAtPoint(tabStrip.group, x, y, options.tabId);
    if (!drop) return null;
    showInsertBar(drop);
    return {
      kind: 'group',
      groupId: tabStrip.groupId,
      beforeTabId: drop.beforeTabId,
      pinned: drop.pinned,
    };
  };

  const capturePointer = (): void => {
    if (!options.captureTarget || typeof options.pointerId !== 'number') return;
    try {
      options.captureTarget.setPointerCapture(options.pointerId);
    } catch {
      /* capture unsupported in some test environments */
    }
  };

  const startSession = (x: number, y: number): void => {
    // Capture only once dragging has begun so a plain click still activates the tab.
    capturePointer();
    overlay = document.createElement('div');
    overlay.className = 'dock-overlay tab-split-overlay';
    ghost = buildTabGhost(options.label, options.sourceTab);
    insertIndicator = document.createElement('div');
    insertIndicator.className = 'tab-insert-indicator';
    insertIndicator.hidden = true;
    overlay.append(ghost, insertIndicator);
    document.body.appendChild(overlay);
    document.body.classList.add('dock-dragging', 'tab-split-dragging');
    options.sourceTab?.classList.add('is-dragging-source');
    const initial = groupAtPoint(x, y)
      ?? document.querySelector<HTMLElement>(`.desktop-editor-group[data-group-id="${options.sourceGroupId}"]`)
      ?? groupElements()[0]
      ?? null;
    if (initial) paintZones(initial);
    update(x, y);
  };

  const update = (x: number, y: number): void => {
    if (ghost) {
      const width = ghost.offsetWidth || 160;
      ghost.style.transform = `translate(${Math.round(x - width / 2)}px, ${Math.round(y + 14)}px)`;
    }
    outsideWindow = isOutsideWindow(x, y);
    document.body.classList.toggle('tab-tear-off', outsideWindow);
    if (outsideWindow) {
      showExternalPreview();
      // Drop zones are in-window only — remove them while the pointer is outside.
      clearZones();
      activeGroup = null;
      pending = { kind: 'newWindow' };
      return;
    }

    hideExternalPreview();
    const under = groupAtPoint(x, y);
    if (under && under !== activeGroup) paintZones(under);
    else if (!under && !activeGroup) {
      const fallback = document.querySelector<HTMLElement>(`.desktop-editor-group[data-group-id="${options.sourceGroupId}"]`)
        ?? groupElements()[0]
        ?? null;
      if (fallback) paintZones(fallback);
    }

    const stripTarget = resolveOverTabStrip(x, y);
    if (stripTarget) {
      hovered?.element.classList.remove('is-active');
      hovered = null;
      pending = stripTarget;
      return;
    }
    if (insertIndicator) insertIndicator.hidden = true;

    const next = zones.find(({ rect }) => contains(rect, x, y)) ?? null;
    if (next !== hovered) {
      hovered?.element.classList.remove('is-active');
      next?.element.classList.add('is-active');
      hovered = next;
    }
    pending = next?.target ?? null;
  };

  let lastX = options.originX;
  let lastY = options.originY;

  const onMove = (event: PointerEvent): void => {
    lastX = event.clientX;
    lastY = event.clientY;
    if (!overlay) {
      if (Math.hypot(event.clientX - options.originX, event.clientY - options.originY) < DRAG_THRESHOLD_PX) return;
      state.moved = true;
      startSession(event.clientX, event.clientY);
      return;
    }
    update(event.clientX, event.clientY);
  };
  const onDocLeave = (event: MouseEvent): void => {
    // relatedTarget null ⇒ pointer left the BrowserWindow (VS Code tear-off).
    if (!overlay || event.relatedTarget) return;
    outsideWindow = true;
    pending = { kind: 'newWindow' };
    clearZones();
    activeGroup = null;
    document.body.classList.add('tab-tear-off');
    showExternalPreview();
  };
  const finish = (commit: boolean): void => {
    if (state.finished) return;
    state.finished = true;
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('pointercancel', onCancel, true);
    window.removeEventListener('keydown', onKeyDown, true);
    document.documentElement.removeEventListener('mouseleave', onDocLeave, true);
    if (
      options.captureTarget
      && typeof options.pointerId === 'number'
      && options.captureTarget.hasPointerCapture?.(options.pointerId)
    ) {
      try {
        options.captureTarget.releasePointerCapture(options.pointerId);
      } catch {
        /* already released */
      }
    }
    const committed = commit
      ? (pending ?? (outsideWindow ? { kind: 'newWindow' as const } : null))
      : null;
    hideExternalPreview();
    clearZones();
    overlay?.remove();
    overlay = null;
    ghost = null;
    insertIndicator = null;
    options.sourceTab?.classList.remove('is-dragging-source');
    document.body.classList.remove('dock-dragging', 'tab-split-dragging', 'tab-tear-off');
    if (committed) options.onMove(committed);
  };
  const onUp = (): void => {
    if (overlay && !outsideWindow) update(lastX, lastY);
    finish(true);
  };
  const onCancel = (): void => finish(false);
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    finish(false);
  };

  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('pointercancel', onCancel, true);
  window.addEventListener('keydown', onKeyDown, true);
  document.documentElement.addEventListener('mouseleave', onDocLeave, true);
  return state;
}

export function splitCommandFor(direction: DesktopSplitDirection): `split${'Up' | 'Down' | 'Left' | 'Right'}` {
  if (direction === 'up') return 'splitUp';
  if (direction === 'down') return 'splitDown';
  if (direction === 'left') return 'splitLeft';
  return 'splitRight';
}
