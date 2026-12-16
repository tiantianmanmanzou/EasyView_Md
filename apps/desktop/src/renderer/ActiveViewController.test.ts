// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DesktopTabSnapshot } from '../contracts';
import { ActiveViewController } from './ActiveViewController';

function snapshot(overrides: Partial<DesktopTabSnapshot> = {}): DesktopTabSnapshot {
  return {
    windowId: 'main',
    groups: [
      {
        id: 'group-1',
        activeTabId: 'a',
        tabs: [{ id: 'a', kind: 'editor', filePath: '/tmp/a.md', fileName: 'a.md', dirty: false, documentKey: '/tmp/a.md' }],
      },
      {
        id: 'group-b',
        activeTabId: 'b',
        tabs: [{ id: 'b', kind: 'editor', filePath: '/tmp/b.md', fileName: 'b.md', dirty: false, documentKey: '/tmp/b.md' }],
      },
    ],
    activeGroupId: 'group-b',
    layout: {
      kind: 'split',
      orientation: 'horizontal',
      first: { kind: 'group', groupId: 'group-1' },
      second: { kind: 'group', groupId: 'group-b' },
    },
    tabs: [{ id: 'b', kind: 'editor', filePath: '/tmp/b.md', fileName: 'b.md', dirty: false, documentKey: '/tmp/b.md' }],
    activeTabId: 'b',
    splitRenderingAvailable: true,
    ...overrides,
  };
}

describe('ActiveViewController split panes', () => {
  const nodes: HTMLElement[] = [];

  afterEach(() => {
    for (const node of nodes.splice(0)) node.remove();
  });

  function createController() {
    const splitRoot = document.createElement('div');
    splitRoot.id = 'desktop-split-root';
    const group = document.createElement('section');
    group.className = 'desktop-editor-group';
    group.dataset.groupId = 'group-1';
    const tabBar = document.createElement('div');
    tabBar.id = 'desktop-tab-bar';
    tabBar.className = 'desktop-tab-bar';
    const editorBody = document.createElement('div');
    editorBody.id = 'desktop-editor-mount';
    const previewBody = document.createElement('div');
    previewBody.id = 'file-preview-root';
    group.append(tabBar, editorBody, previewBody);
    splitRoot.append(group);
    document.body.append(splitRoot);
    nodes.push(splitRoot);
    const activate = vi.fn();
    const executeContextCommand = vi.fn();
    const move = vi.fn();
    const controller = new ActiveViewController({
      api: {
        tabs: {
          activate,
          close: vi.fn(),
          showContextMenu: vi.fn(),
          executeContextCommand,
          move,
        },
      } as never,
      splitRoot,
      editorBody,
      previewBody,
      tabBar,
      onViewChanged: vi.fn(),
    });
    return { controller, splitRoot, activate, executeContextCommand };
  }

  it('renders two editor groups side by side and keeps both mounts available', async () => {
    const { controller, splitRoot } = createController();
    await controller.showSnapshot(snapshot());
    expect(splitRoot.querySelector('.desktop-split')?.getAttribute('data-orientation')).toBe('horizontal');
    expect(splitRoot.querySelectorAll('.desktop-editor-group')).toHaveLength(2);
    expect(controller.editorMounts().size).toBe(2);
    expect([...controller.editorMounts().values()].every((mount) => !mount.hidden)).toBe(true);
    expect(splitRoot.querySelectorAll('.desktop-tab')).toHaveLength(2);
    expect(controller.getState()).toMatchObject({ kind: 'editor', tabId: 'b' });
  });

  it('lets the sash drag update pane flex ratios and keeps them across tab-only refreshes', async () => {
    const { controller, splitRoot } = createController();
    await controller.showSnapshot(snapshot());
    const split = splitRoot.querySelector<HTMLElement>('.desktop-split')!;
    const sash = split.querySelector<HTMLElement>('.desktop-split-sash')!;
    const [first, , second] = [...split.children] as HTMLElement[];
    Object.defineProperty(split, 'getBoundingClientRect', { value: () => ({ width: 800, height: 400, top: 0, left: 0, right: 800, bottom: 400, x: 0, y: 0, toJSON() {} }) });
    Object.defineProperty(sash, 'getBoundingClientRect', { value: () => ({ width: 6, height: 400, top: 0, left: 397, right: 403, bottom: 400, x: 397, y: 0, toJSON() {} }) });
    Object.defineProperty(first, 'getBoundingClientRect', { value: () => ({ width: 397, height: 400, top: 0, left: 0, right: 397, bottom: 400, x: 0, y: 0, toJSON() {} }) });
    sash.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 400, clientY: 200, pointerId: 1, bubbles: true }));
    sash.dispatchEvent(new PointerEvent('pointermove', { clientX: 250, clientY: 200, pointerId: 1, bubbles: true }));
    sash.dispatchEvent(new PointerEvent('pointerup', { clientX: 250, clientY: 200, pointerId: 1, bubbles: true }));
    expect(first.style.flex.startsWith('0.')).toBe(true);
    expect(second.style.flex).not.toBe(first.style.flex);
    const keptFirst = first.style.flex;
    const dirty = snapshot();
    Object.assign(dirty.groups[1].tabs[0], { dirty: true });
    await controller.showSnapshot(dirty);
    expect(splitRoot.querySelector<HTMLElement>('.desktop-split-pane')!.style.flex).toBe(keptFirst);
  });

  it('activates the other pane when it is clicked', async () => {
    const { controller, splitRoot, activate } = createController();
    await controller.showSnapshot(snapshot());
    const left = splitRoot.querySelector<HTMLElement>('[data-group-id="group-1"]');
    left?.dispatchEvent(new Event('mousedown', { bubbles: true }));
    expect(activate).toHaveBeenCalledWith('a');
  });

  it('keeps pane nodes (and editor focus) in place when only tab state changes', async () => {
    const { controller, splitRoot } = createController();
    await controller.showSnapshot(snapshot());
    const editable = document.createElement('div');
    editable.tabIndex = 0;
    controller.editorMounts().get('group-b')?.append(editable);
    editable.focus();
    const split = splitRoot.firstElementChild;
    const dirty = snapshot();
    Object.assign(dirty.groups[1].tabs[0], { dirty: true });
    await controller.showSnapshot(dirty);
    expect(splitRoot.firstElementChild).toBe(split);
    expect(document.activeElement).toBe(editable);
    await controller.showSnapshot(snapshot({ layout: { ...snapshot().layout, orientation: 'vertical' } as DesktopTabSnapshot['layout'] }));
    expect(splitRoot.querySelector('.desktop-split')?.getAttribute('data-orientation')).toBe('vertical');
  });

  it('releases a historical view when its adopted pane is reassigned to another group', async () => {
    const { controller } = createController();
    await controller.showSnapshot(snapshot());
    const views = (controller as unknown as { historyViews: Map<string, unknown> }).historyViews;
    const dispose = vi.fn();
    views.set('group-1', { tabId: 'history-a', view: { dispose } });
    const group = { ...snapshot().groups[0], id: 'group-new' };
    await controller.showSnapshot(snapshot({ groups: [group], activeGroupId: group.id, layout: { kind: 'group', groupId: group.id } }));
    expect(dispose).toHaveBeenCalledOnce();
    expect(views.size).toBe(0);
  });

  describe('preview tabs', () => {
    const previewTab = { id: 'p', kind: 'preview', relativePath: 'docs/report.xlsx', fileName: 'report.xlsx' };
    const editorTab = snapshot().groups[0].tabs[0];
    function previewSnapshot(activeTabId = 'p', extra: Record<string, unknown> = {}): DesktopTabSnapshot {
      const tabs = [{ ...previewTab, ...extra }, editorTab] as DesktopTabSnapshot['tabs'];
      return snapshot({
        groups: [{ id: 'group-1', activeTabId, tabs }],
        activeGroupId: 'group-1',
        layout: { kind: 'group', groupId: 'group-1' },
        tabs,
        activeTabId,
      });
    }
    function withIsland(controller: ActiveViewController) {
      // close must resolve true — undefined is treated as a cancelled dirty leave.
      const island = { open: vi.fn(async () => true), close: vi.fn(async () => true), dispose: vi.fn() };
      (controller as unknown as { islands: Map<string, unknown> }).islands.set('group-1', island);
      return island;
    }

    it('does not re-open a preview that is already shown', async () => {
      const { controller } = createController();
      const island = withIsland(controller);
      await controller.showSnapshot(previewSnapshot());
      await controller.showSnapshot(previewSnapshot());
      await controller.showSnapshot(previewSnapshot('p', { pinned: true }));
      expect(island.open).toHaveBeenCalledOnce();
    });

    it('re-opens the preview after switching away and back', async () => {
      const { controller } = createController();
      const island = withIsland(controller);
      await controller.showSnapshot(previewSnapshot());
      await controller.showSnapshot(previewSnapshot('a'));
      await controller.showSnapshot(previewSnapshot());
      expect(island.close).toHaveBeenCalledOnce();
      expect(island.open).toHaveBeenCalledTimes(2);
    });

    it('restores the preview tab when leaving a dirty preview is cancelled', async () => {
      const { controller, activate } = createController();
      const island = withIsland(controller);
      island.close.mockResolvedValue(false);
      await controller.showSnapshot(previewSnapshot());
      await controller.showSnapshot(previewSnapshot('a'));
      expect(activate).toHaveBeenCalledWith('p');
      const pane = (controller as unknown as { panes: Map<string, { previewRoot: HTMLElement; editorMount: HTMLElement }> }).panes.get('group-1');
      expect(pane?.previewRoot.hidden).toBe(false);
      expect(pane?.editorMount.hidden).toBe(true);
    });

    it('retries a preview that failed to open', async () => {
      const { controller } = createController();
      const island = withIsland(controller);
      island.open.mockResolvedValueOnce(false);
      await controller.showSnapshot(previewSnapshot());
      await controller.showSnapshot(previewSnapshot());
      expect(island.open).toHaveBeenCalledTimes(2);
    });

    it('forces a reload of matching visible previews', async () => {
      const { controller } = createController();
      const island = withIsland(controller);
      await controller.showSnapshot(previewSnapshot());
      await controller.reloadPreviewMatching('docs/other.xlsx');
      await controller.reloadPreviewMatching('docs/report.xlsx');
      await controller.showSnapshot(previewSnapshot());
      expect(island.open).toHaveBeenCalledTimes(2);
    });
  });
});
