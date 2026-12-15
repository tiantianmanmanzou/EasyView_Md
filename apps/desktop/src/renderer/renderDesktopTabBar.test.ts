/** @vitest-environment happy-dom */
import { expect, it, vi } from 'vitest';
import { resolveWorkspaceTreeIcon } from '@easyview/contracts';
import type { DesktopTab } from '../contracts';
import { renderDesktopTabBar } from './renderDesktopTabBar';

it('uses file icons for editor/preview tabs and a globe for browser tabs', () => {
  const tabs = [
    { id: 'a', kind: 'editor', filePath: '/w/notes.md', fileName: 'notes.md', dirty: false, documentKey: 'a' },
    { id: 'b', kind: 'preview', relativePath: 'deck.pptx', fileName: 'deck.pptx' },
    { id: 'c', kind: 'preview', relativePath: 'photo.png', fileName: 'photo.png' },
    {
      id: 'd',
      kind: 'browser',
      url: 'https://sensara.example/',
      title: 'Sensara',
      fileName: 'Sensara',
      loading: false,
      canGoBack: false,
      canGoForward: false,
    },
  ] as unknown as DesktopTab[];
  const container = document.createElement('div');
  renderDesktopTabBar(container, tabs, 'a', { onActivate: vi.fn(), onClose: vi.fn(), onContextMenu: vi.fn(), onUnpin: vi.fn() });

  const icons = [...container.querySelectorAll<HTMLElement>('.desktop-tab-icon')];
  expect(icons.map((icon) => icon.dataset.icon)).toEqual(['seti:markdown', 'seti:powerpoint', 'seti:image', 'browser']);
  icons.slice(0, 3).forEach((icon, index) => {
    const expected = document.createElement('span');
    expected.innerHTML = resolveWorkspaceTreeIcon({ kind: 'file', name: tabs[index].fileName }).svg;
    expect(icon.innerHTML).toBe(expected.innerHTML);
  });
  expect(icons[3]?.innerHTML).toContain('circle');
});

it('activates a tab on click when move-drag is enabled but the pointer did not drag', () => {
  const tabs = [
    { id: 'a', kind: 'preview', relativePath: 'a.md', fileName: 'a.md' },
    { id: 'b', kind: 'preview', relativePath: 'b.md', fileName: 'b.md' },
  ] as unknown as DesktopTab[];
  const onMove = vi.fn();
  const onActivate = vi.fn();
  const handlers = { onActivate, onClose: vi.fn(), onContextMenu: vi.fn(), onUnpin: vi.fn(), onMove };
  const group = document.createElement('section');
  group.className = 'desktop-editor-group';
  group.dataset.groupId = 'group-1';
  const container = document.createElement('div');
  container.className = 'desktop-tab-bar';
  group.append(container);
  document.body.append(group);
  renderDesktopTabBar(container, tabs, 'a', handlers);

  const tab = container.querySelector<HTMLElement>('.desktop-tab[data-tab-id="b"]')!;
  const activate = tab.querySelector<HTMLButtonElement>('.desktop-tab-activate')!;
  tab.dispatchEvent(new PointerEvent('pointerdown', {
    button: 0, clientX: 80, clientY: 20, pointerId: 1, bubbles: true,
  }));
  window.dispatchEvent(new PointerEvent('pointerup', {
    clientX: 81, clientY: 20, pointerId: 1, bubbles: true,
  }));
  activate.click();

  expect(onActivate).toHaveBeenCalledWith('b');
  expect(onMove).not.toHaveBeenCalled();
  expect(document.querySelector('.tab-split-overlay')).toBeNull();
  group.remove();
});

it('starts a move drag from the tab and reports a split target', () => {
  const tabs = [
    { id: 'a', kind: 'preview', relativePath: 'a.md', fileName: 'a.md' },
    { id: 'b', kind: 'preview', relativePath: 'b.md', fileName: 'b.md' },
  ] as unknown as DesktopTab[];
  const onMove = vi.fn();
  const handlers = { onActivate: vi.fn(), onClose: vi.fn(), onContextMenu: vi.fn(), onUnpin: vi.fn(), onMove };
  const group = document.createElement('section');
  group.className = 'desktop-editor-group';
  group.dataset.groupId = 'group-1';
  const content = document.createElement('div');
  content.className = 'desktop-group-content';
  Object.defineProperty(group, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 0, right: 600, bottom: 440, width: 600, height: 440, x: 0, y: 0, toJSON() {} }),
  });
  Object.defineProperty(content, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 40, right: 600, bottom: 440, width: 600, height: 400, x: 0, y: 40, toJSON() {} }),
  });
  const container = document.createElement('div');
  container.className = 'desktop-tab-bar';
  Object.defineProperty(container, 'getBoundingClientRect', {
    value: () => ({ left: 0, top: 0, right: 600, bottom: 40, width: 600, height: 40, x: 0, y: 0, toJSON() {} }),
  });
  group.append(container, content);
  document.body.append(group);
  renderDesktopTabBar(container, tabs, 'a', handlers);

  const tab = container.querySelector<HTMLElement>('.desktop-tab[data-tab-id="b"]')!;
  tab.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 80, clientY: 20, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 120, clientY: 20, bubbles: true }));
  expect(document.querySelector('.tab-split-overlay')).toBeTruthy();
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: 560, clientY: 200, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointerup', { clientX: 560, clientY: 200, bubbles: true }));
  expect(onMove).toHaveBeenCalledWith('b', { kind: 'split', direction: 'right', anchorGroupId: 'group-1' });
  group.remove();
});

it('shows a pin button on pinned tabs that unpins instead of closing', () => {
  const tabs = [
    { id: 'a', kind: 'preview', relativePath: 'a.pdf', fileName: 'a.pdf', pinned: true },
    { id: 'b', kind: 'preview', relativePath: 'b.pdf', fileName: 'b.pdf' },
  ] as unknown as DesktopTab[];
  const handlers = { onActivate: vi.fn(), onClose: vi.fn(), onContextMenu: vi.fn(), onUnpin: vi.fn() };
  const container = document.createElement('div');
  renderDesktopTabBar(container, tabs, 'a', handlers);

  const [pinned, regular] = [...container.querySelectorAll<HTMLElement>('.desktop-tab')];
  expect(pinned.classList.contains('pinned')).toBe(true);
  expect(regular.classList.contains('pinned')).toBe(false);
  pinned.querySelector<HTMLButtonElement>('.desktop-tab-pin')!.click();
  regular.querySelector<HTMLButtonElement>('.desktop-tab-close')!.click();

  expect(handlers.onUnpin).toHaveBeenCalledWith('a');
  expect(handlers.onClose).toHaveBeenCalledTimes(1);
  expect(handlers.onClose).toHaveBeenCalledWith('b');
});

it('scrolls the active tab only when it is clipped by the row', () => {
  const tabs = [
    { id: 'a', kind: 'preview', relativePath: 'a.md', fileName: 'a.md' },
    { id: 'b', kind: 'preview', relativePath: 'b.md', fileName: 'b.md' },
    { id: 'c', kind: 'preview', relativePath: 'c.md', fileName: 'c.md' },
  ] as unknown as DesktopTab[];
  const handlers = { onActivate: vi.fn(), onClose: vi.fn(), onContextMenu: vi.fn(), onUnpin: vi.fn() };
  const container = document.createElement('div');
  document.body.append(container);
  const scrollIntoView = vi.fn();
  const proto = HTMLElement.prototype as HTMLElement & { scrollIntoView: typeof scrollIntoView };
  const previous = proto.scrollIntoView;
  proto.scrollIntoView = scrollIntoView;
  const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('desktop-tab-row')) {
      return { width: 300, height: 35, top: 0, left: 0, right: 300, bottom: 35, x: 0, y: 0, toJSON() {} } as DOMRect;
    }
    if (this.classList.contains('desktop-tab') && this.dataset.tabId === 'c') {
      return { width: 120, height: 35, top: 0, left: 280, right: 400, bottom: 35, x: 280, y: 0, toJSON() {} } as DOMRect;
    }
    if (this.classList.contains('desktop-tab')) {
      return { width: 120, height: 35, top: 0, left: 0, right: 120, bottom: 35, x: 0, y: 0, toJSON() {} } as DOMRect;
    }
    return { width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON() {} } as DOMRect;
  });
  try {
    renderDesktopTabBar(container, tabs, 'a', handlers);
    expect(scrollIntoView).not.toHaveBeenCalled();

    renderDesktopTabBar(container, tabs, 'c', handlers);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
  } finally {
    proto.scrollIntoView = previous;
    rectSpy.mockRestore();
    container.remove();
  }
});

it('scrolls overflowing tabs sideways with a vertical wheel and binds only once', () => {
  const tabs = [{ id: 'a', kind: 'preview', relativePath: 'a.pdf', fileName: 'a.pdf' }] as unknown as DesktopTab[];
  const handlers = { onActivate: vi.fn(), onClose: vi.fn(), onContextMenu: vi.fn(), onUnpin: vi.fn() };
  const container = document.createElement('div');
  renderDesktopTabBar(container, tabs, 'a', handlers);
  const row = container.querySelector<HTMLElement>('.desktop-tab-row-regular')!;
  Object.defineProperty(row, 'scrollWidth', { value: 800 });
  Object.defineProperty(row, 'clientWidth', { value: 300 });
  renderDesktopTabBar(container, tabs, 'a', handlers);
  expect(container.querySelector('.desktop-tab-row-regular')).toBe(row);

  const vertical = new WheelEvent('wheel', { deltaY: 40, cancelable: true });
  row.dispatchEvent(vertical);
  expect(row.scrollLeft).toBe(40);
  expect(vertical.defaultPrevented).toBe(true);

  const horizontal = new WheelEvent('wheel', { deltaX: 30, deltaY: 5, cancelable: true });
  row.dispatchEvent(horizontal);
  expect(row.scrollLeft).toBe(40);
  expect(horizontal.defaultPrevented).toBe(false);
});

it('puts pinned tabs on their own row above the regular tabs and moves them on pin changes', () => {
  const handlers = { onActivate: vi.fn(), onClose: vi.fn(), onContextMenu: vi.fn(), onUnpin: vi.fn() };
  const container = document.createElement('div');
  const tab = (id: string, pinned = false) => ({ id, kind: 'preview', relativePath: `${id}.md`, fileName: `${id}.md`, pinned });
  const ids = (selector: string) => [...container.querySelectorAll<HTMLElement>(`${selector} .desktop-tab`)].map((item) => item.dataset.tabId);
  const rows = () => [...container.children].map((row) => (row as HTMLElement).dataset.row);

  renderDesktopTabBar(container, [tab('a'), tab('b'), tab('c')] as unknown as DesktopTab[], 'b', handlers);
  expect(rows()).toEqual(['regular']);
  expect(container.classList.contains('has-pinned-row')).toBe(false);

  renderDesktopTabBar(container, [tab('b', true), tab('a'), tab('c')] as unknown as DesktopTab[], 'b', handlers);
  expect(rows()).toEqual(['pinned', 'regular']);
  expect(container.classList.contains('has-pinned-row')).toBe(true);
  expect(ids('.desktop-tab-row-pinned')).toEqual(['b']);
  expect(ids('.desktop-tab-row-regular')).toEqual(['a', 'c']);
  expect(container.querySelector('.desktop-tab-row-pinned .desktop-tab.active')).not.toBeNull();

  renderDesktopTabBar(container, [tab('a'), tab('b'), tab('c')] as unknown as DesktopTab[], 'b', handlers);
  expect(rows()).toEqual(['regular']);
  expect(ids('.desktop-tab-row-regular')).toEqual(['a', 'b', 'c']);

  renderDesktopTabBar(container, [tab('a', true)] as unknown as DesktopTab[], 'a', handlers);
  expect(rows()).toEqual(['pinned']);
});
