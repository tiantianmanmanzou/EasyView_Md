/** @vitest-environment happy-dom */
import { afterEach, expect, it, vi } from 'vitest';
import {
  beginTabMoveDrag,
  beforeTabIdAtPoint,
  insertionLineX,
  isOutsideWindow,
  splitCommandFor,
  tabStripDropAtPoint,
} from './tabSplitDrag';

afterEach(() => {
  document.body.replaceChildren();
  document.body.className = '';
});

function stubRect(element: Element, rect: Partial<DOMRect> & { left: number; top: number; width: number; height: number }): void {
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      x: rect.left,
      y: rect.top,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      toJSON() {},
      ...rect,
    }),
  });
}

it('maps split directions to tab context commands', () => {
  expect(splitCommandFor('up')).toBe('splitUp');
  expect(splitCommandFor('down')).toBe('splitDown');
  expect(splitCommandFor('left')).toBe('splitLeft');
  expect(splitCommandFor('right')).toBe('splitRight');
});

it('moves a tab into another group when dropped on the join zone', () => {
  const left = document.createElement('section');
  left.className = 'desktop-editor-group';
  left.dataset.groupId = 'group-1';
  left.innerHTML = '<div class="desktop-tab-bar"></div><div class="desktop-group-content"></div>';
  const right = document.createElement('section');
  right.className = 'desktop-editor-group';
  right.dataset.groupId = 'group-2';
  right.innerHTML = '<div class="desktop-tab-bar"></div><div class="desktop-group-content"></div>';
  document.body.append(left, right);

  stubRect(left, { left: 0, top: 0, width: 300, height: 400 });
  stubRect(right, { left: 300, top: 0, width: 300, height: 400 });
  stubRect(right.querySelector('.desktop-group-content')!, { left: 300, top: 40, width: 300, height: 360 });
  stubRect(right.querySelector('.desktop-tab-bar')!, { left: 300, top: 0, width: 300, height: 40 });

  const onMove = vi.fn();
  const drag = beginTabMoveDrag({
    tabId: 't1',
    label: 'notes.md',
    sourceGroupId: 'group-1',
    sourceIsSoleTab: true,
    originX: 100,
    originY: 20,
    onMove,
  });

  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 101, clientY: 20, bubbles: true }));
  expect(drag.moved).toBe(false);

  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 450, clientY: 200, bubbles: true }));
  expect(drag.moved).toBe(true);
  expect(document.querySelector('.tab-split-overlay')).toBeTruthy();
  expect(document.querySelector('.dock-zone.is-active')?.getAttribute('data-kind')).toBe('group');

  window.dispatchEvent(new PointerEvent('pointerup', { clientX: 450, clientY: 200, bubbles: true }));
  expect(onMove).toHaveBeenCalledWith({ kind: 'group', groupId: 'group-2', beforeTabId: null });
  expect(document.querySelector('.tab-split-overlay')).toBeNull();
});

it('moves a tab into a new split beside the hovered group', () => {
  const group = document.createElement('section');
  group.className = 'desktop-editor-group';
  group.dataset.groupId = 'group-1';
  group.innerHTML = `
    <div class="desktop-tab-bar">
      <div class="desktop-tab-row desktop-tab-row-regular">
        <div class="desktop-tab" data-tab-id="a"></div>
        <div class="desktop-tab" data-tab-id="b"></div>
      </div>
    </div>
    <div class="desktop-group-content"></div>
  `;
  document.body.append(group);
  stubRect(group, { left: 0, top: 0, width: 600, height: 400 });
  stubRect(group.querySelector('.desktop-group-content')!, { left: 0, top: 40, width: 600, height: 360 });
  stubRect(group.querySelector('.desktop-tab-bar')!, { left: 0, top: 0, width: 600, height: 40 });

  const onMove = vi.fn();
  beginTabMoveDrag({
    tabId: 'b',
    label: 'b.md',
    sourceGroupId: 'group-1',
    sourceIsSoleTab: false,
    originX: 200,
    originY: 20,
    onMove,
  });
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 560, clientY: 200, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointerup', { clientX: 560, clientY: 200, bubbles: true }));
  expect(onMove).toHaveBeenCalledWith({ kind: 'split', direction: 'right', anchorGroupId: 'group-1' });
});

it('reorders within the same tab strip using a vertical insert indicator', () => {
  const group = document.createElement('section');
  group.className = 'desktop-editor-group';
  group.dataset.groupId = 'group-1';
  group.innerHTML = `
    <div class="desktop-tab-bar">
      <div class="desktop-tab-row desktop-tab-row-regular">
        <div class="desktop-tab" data-tab-id="a"></div>
        <div class="desktop-tab" data-tab-id="b"></div>
        <div class="desktop-tab" data-tab-id="c"></div>
      </div>
    </div>
    <div class="desktop-group-content"></div>
  `;
  document.body.append(group);
  stubRect(group, { left: 0, top: 0, width: 600, height: 400 });
  stubRect(group.querySelector('.desktop-group-content')!, { left: 0, top: 40, width: 600, height: 360 });
  const bar = group.querySelector<HTMLElement>('.desktop-tab-bar')!;
  const row = group.querySelector<HTMLElement>('.desktop-tab-row-regular')!;
  stubRect(bar, { left: 0, top: 0, width: 600, height: 40 });
  stubRect(row, { left: 0, top: 0, width: 600, height: 40 });
  const [a, b, c] = group.querySelectorAll<HTMLElement>('.desktop-tab');
  stubRect(a!, { left: 0, top: 0, width: 100, height: 40 });
  stubRect(b!, { left: 100, top: 0, width: 100, height: 40 });
  stubRect(c!, { left: 200, top: 0, width: 100, height: 40 });

  expect(beforeTabIdAtPoint(group, 20, 20, 'c')).toBe('a');
  expect(beforeTabIdAtPoint(group, 80, 20, 'c')).toBe('b');
  expect(insertionLineX(row, 'a', 'c')).toBe(0);

  const onMove = vi.fn();
  beginTabMoveDrag({
    tabId: 'c',
    label: 'c.md',
    sourceGroupId: 'group-1',
    sourceIsSoleTab: false,
    originX: 220,
    originY: 20,
    onMove,
  });
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 20, clientY: 20, bubbles: true }));
  expect(document.querySelector('.tab-insert-indicator:not([hidden])')).toBeTruthy();
  expect(document.querySelector('.dock-zone.is-active')).toBeNull();
  window.dispatchEvent(new PointerEvent('pointerup', { clientX: 20, clientY: 20, bubbles: true }));
  expect(onMove).toHaveBeenCalledWith({
    kind: 'group',
    groupId: 'group-1',
    beforeTabId: 'a',
    pinned: false,
  });
});

it('pins a tab when dropped on the pinned strip beside a pinned tab', () => {
  const group = document.createElement('section');
  group.className = 'desktop-editor-group';
  group.dataset.groupId = 'group-1';
  group.innerHTML = `
    <div class="desktop-tab-bar">
      <div class="desktop-tab-row desktop-tab-row-pinned">
        <div class="desktop-tab pinned" data-tab-id="pin"></div>
      </div>
      <div class="desktop-tab-row desktop-tab-row-regular">
        <div class="desktop-tab" data-tab-id="a"></div>
        <div class="desktop-tab" data-tab-id="b"></div>
      </div>
    </div>
    <div class="desktop-group-content"></div>
  `;
  document.body.append(group);
  stubRect(group, { left: 0, top: 0, width: 600, height: 400 });
  stubRect(group.querySelector('.desktop-group-content')!, { left: 0, top: 80, width: 600, height: 320 });
  const bar = group.querySelector<HTMLElement>('.desktop-tab-bar')!;
  const pinnedRow = group.querySelector<HTMLElement>('.desktop-tab-row-pinned')!;
  const regularRow = group.querySelector<HTMLElement>('.desktop-tab-row-regular')!;
  stubRect(bar, { left: 0, top: 0, width: 600, height: 80 });
  stubRect(pinnedRow, { left: 0, top: 0, width: 600, height: 40 });
  stubRect(regularRow, { left: 0, top: 40, width: 600, height: 40 });
  stubRect(group.querySelector('[data-tab-id="pin"]')!, { left: 0, top: 0, width: 100, height: 40 });
  stubRect(group.querySelector('[data-tab-id="a"]')!, { left: 0, top: 40, width: 100, height: 40 });
  stubRect(group.querySelector('[data-tab-id="b"]')!, { left: 100, top: 40, width: 100, height: 40 });

  // Drop on the right half of the pinned tab → append in pinned section (before first regular).
  expect(tabStripDropAtPoint(group, 80, 20, 'b')).toEqual({
    beforeTabId: 'a',
    pinned: true,
    row: pinnedRow,
  });

  const onMove = vi.fn();
  beginTabMoveDrag({
    tabId: 'b',
    label: 'b.md',
    sourceGroupId: 'group-1',
    sourceIsSoleTab: false,
    originX: 120,
    originY: 60,
    onMove,
  });
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 80, clientY: 20, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointerup', { clientX: 80, clientY: 20, bubbles: true }));
  expect(onMove).toHaveBeenCalledWith({
    kind: 'group',
    groupId: 'group-1',
    beforeTabId: 'a',
    pinned: true,
  });
});

it('detects pointer coordinates outside the window', () => {
  expect(isOutsideWindow(-1, 10, 800, 600)).toBe(true);
  expect(isOutsideWindow(10, -1, 800, 600)).toBe(true);
  expect(isOutsideWindow(801, 10, 800, 600)).toBe(true);
  expect(isOutsideWindow(10, 601, 800, 600)).toBe(true);
  expect(isOutsideWindow(10, 10, 800, 600)).toBe(false);
});

it('moves a tab into a new window when dropped outside the BrowserWindow', () => {
  const group = document.createElement('section');
  group.className = 'desktop-editor-group';
  group.dataset.groupId = 'group-1';
  group.innerHTML = `
    <div class="desktop-tab-bar">
      <div class="desktop-tab-row desktop-tab-row-regular">
        <div class="desktop-tab" data-tab-id="a"></div>
        <div class="desktop-tab" data-tab-id="b"></div>
      </div>
    </div>
    <div class="desktop-group-content"></div>
  `;
  document.body.append(group);
  stubRect(group, { left: 0, top: 0, width: 600, height: 400 });
  stubRect(group.querySelector('.desktop-group-content')!, { left: 0, top: 40, width: 600, height: 360 });
  stubRect(group.querySelector('.desktop-tab-bar')!, { left: 0, top: 0, width: 600, height: 40 });

  const showTearOffPreview = vi.fn();
  const hideTearOffPreview = vi.fn();
  Object.defineProperty(window, 'easyViewDesktop', {
    configurable: true,
    value: { tabs: { showTearOffPreview, hideTearOffPreview } },
  });

  const onMove = vi.fn();
  beginTabMoveDrag({
    tabId: 'b',
    label: 'b.md',
    sourceGroupId: 'group-1',
    sourceIsSoleTab: false,
    originX: 120,
    originY: 20,
    onMove,
  });
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 130, clientY: 20, bubbles: true }));
  expect(document.querySelector('.tab-split-overlay')).toBeTruthy();

  expect(document.querySelectorAll('.dock-zone').length).toBeGreaterThan(0);
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: -20, clientY: 40, bubbles: true }));
  expect(document.body.classList.contains('tab-tear-off')).toBe(true);
  expect(document.querySelectorAll('.dock-zone').length).toBe(0);
  expect(showTearOffPreview).toHaveBeenCalledWith('b.md');
  expect(document.querySelector('.dock-ghost')?.getAttribute('style') ?? '').toMatch(/visibility:\s*hidden/);
  window.dispatchEvent(new PointerEvent('pointerup', { clientX: -20, clientY: 40, bubbles: true }));
  expect(onMove).toHaveBeenCalledWith({ kind: 'newWindow' });
  expect(hideTearOffPreview).toHaveBeenCalled();
  Reflect.deleteProperty(window, 'easyViewDesktop');
});
