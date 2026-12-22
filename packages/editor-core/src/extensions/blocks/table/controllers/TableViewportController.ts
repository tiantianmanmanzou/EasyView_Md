export interface ViewportManagedTable {
  readonly dom: HTMLElement;
  activateFromViewport(initialMount: boolean): void;
  deferOffscreenFromViewport(): void;
}

const TABLE_PRELOAD_PIXELS = 1400;

class ScrollAreaViewportTracker {
  private readonly tables = new Set<ViewportManagedTable>();
  private evaluateFrame: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private listenersAttached = false;

  constructor(private readonly scrollArea: HTMLElement) {}

  add(table: ViewportManagedTable): void {
    this.tables.add(table);
    this.ensureListeners();
  }

  remove(table: ViewportManagedTable): void {
    this.tables.delete(table);
    if (this.tables.size === 0) {
      this.teardown();
    }
  }

  scheduleEvaluate = (): void => {
    if (this.evaluateFrame !== null || this.tables.size === 0) return;
    this.evaluateFrame = requestAnimationFrame(() => {
      this.evaluateFrame = null;
      this.evaluateVisibility(false);
    });
  };

  evaluateVisibility(initialMount: boolean): void {
    if (this.tables.size === 0) {
      this.teardown();
      return;
    }
    if (!this.scrollArea.isConnected || this.scrollArea.closest('[hidden]')) {
      return;
    }

    const scrollRect = this.scrollArea.getBoundingClientRect();
    if (scrollRect.height < 1 || scrollRect.width < 1) {
      // Headless / test environments without full box geometry must remain eager.
      const eagerTables = Array.from(this.tables);
      this.tables.clear();
      this.teardown();
      for (const table of eagerTables) {
        if (table.dom.isConnected) table.activateFromViewport(initialMount);
      }
      return;
    }

    const minY = scrollRect.top - TABLE_PRELOAD_PIXELS;
    const maxY = scrollRect.bottom + TABLE_PRELOAD_PIXELS;
    const toActivate: ViewportManagedTable[] = [];
    const toDefer: ViewportManagedTable[] = [];
    const toRemove: ViewportManagedTable[] = [];

    // Pass 1: pure geometry reads so activating one table never forces
    // synchronous layout reads on later tables in the same pass.
    for (const table of this.tables) {
      if (!table.dom.isConnected) {
        toRemove.push(table);
        continue;
      }
      const rect = table.dom.getBoundingClientRect();
      if (rect.bottom >= minY && rect.top <= maxY) {
        toActivate.push(table);
      } else if (initialMount) {
        toDefer.push(table);
      }
    }

    // Pass 2: batched DOM/layout state transitions.
    for (const table of toRemove) {
      this.tables.delete(table);
    }
    for (const table of toDefer) {
      table.deferOffscreenFromViewport();
    }
    for (const table of toActivate) {
      this.tables.delete(table);
      table.activateFromViewport(initialMount);
    }

    if (this.tables.size === 0) {
      this.teardown();
    }
  }

  private ensureListeners(): void {
    if (this.listenersAttached) return;
    this.listenersAttached = true;
    this.scrollArea.addEventListener('scroll', this.scheduleEvaluate, { passive: true });
    window.addEventListener('resize', this.scheduleEvaluate);
    window.addEventListener('easyview-editor-layout-change', this.scheduleEvaluate);
    window.addEventListener('easyview-table-wrap-layout-change', this.scheduleEvaluate);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.scheduleEvaluate);
      this.resizeObserver.observe(this.scrollArea);
    }
  }

  private teardown(): void {
    if (this.evaluateFrame !== null) {
      cancelAnimationFrame(this.evaluateFrame);
      this.evaluateFrame = null;
    }
    if (this.listenersAttached) {
      this.scrollArea.removeEventListener('scroll', this.scheduleEvaluate);
      window.removeEventListener('resize', this.scheduleEvaluate);
      window.removeEventListener('easyview-editor-layout-change', this.scheduleEvaluate);
      window.removeEventListener('easyview-table-wrap-layout-change', this.scheduleEvaluate);
      this.listenersAttached = false;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }
}

const trackersByScrollArea = new WeakMap<HTMLElement, ScrollAreaViewportTracker>();
const trackerByTable = new WeakMap<ViewportManagedTable, ScrollAreaViewportTracker>();
const pendingMountTables = new Set<ViewportManagedTable>();
let mountCheckFrame1: number | null = null;
let mountCheckFrame2: number | null = null;

function flushPendingMountTables(): void {
  const pending = Array.from(pendingMountTables);
  pendingMountTables.clear();
  if (pending.length === 0) return;

  const touchedTrackers = new Set<ScrollAreaViewportTracker>();
  for (const table of pending) {
    if (!table.dom.isConnected) continue;
    const scrollArea = table.dom.closest('#editor-scroll-area') as HTMLElement | null;
    if (!scrollArea) {
      table.activateFromViewport(true);
      continue;
    }
    let tracker = trackersByScrollArea.get(scrollArea);
    if (!tracker) {
      tracker = new ScrollAreaViewportTracker(scrollArea);
      trackersByScrollArea.set(scrollArea, tracker);
    }
    tracker.add(table);
    trackerByTable.set(table, tracker);
    touchedTrackers.add(tracker);
  }

  for (const tracker of touchedTrackers) {
    tracker.evaluateVisibility(true);
  }
}

function schedulePendingMountCheck(): void {
  if (mountCheckFrame1 !== null || mountCheckFrame2 !== null) return;
  mountCheckFrame1 = requestAnimationFrame(() => {
    mountCheckFrame1 = null;
    mountCheckFrame2 = requestAnimationFrame(() => {
      mountCheckFrame2 = null;
      flushPendingMountTables();
    });
  });
}

export function registerViewportTable(table: ViewportManagedTable): void {
  pendingMountTables.add(table);
  schedulePendingMountCheck();
}

export function unregisterViewportTable(table: ViewportManagedTable): void {
  pendingMountTables.delete(table);
  const tracker = trackerByTable.get(table);
  if (tracker) {
    tracker.remove(table);
    trackerByTable.delete(table);
  }
}
