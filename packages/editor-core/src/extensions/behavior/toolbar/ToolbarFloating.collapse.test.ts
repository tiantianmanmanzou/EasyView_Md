/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FloatingToolbar } from './ToolbarFloating';
import { LinkEditPopup } from './ToolbarLinkPopup';
import { createToolbarButtons } from './ToolbarButtons';

const STORAGE_KEY = 'easyview-floating-toolbar-collapsed';

const created: Array<{ toolbar: FloatingToolbar; linkPopup: LinkEditPopup }> = [];

function createToolbar(): FloatingToolbar {
  const linkPopup = new LinkEditPopup();
  const toolbar = new FloatingToolbar(createToolbarButtons((view) => linkPopup.toggle(view)));
  created.push({ toolbar, linkPopup });
  return toolbar;
}

function toolbarEl(): HTMLElement {
  const el = document.querySelector<HTMLElement>('.floating-toolbar');
  if (!el) throw new Error('toolbar not rendered');
  return el;
}

function toggleButton(): HTMLButtonElement {
  const button = toolbarEl().querySelector<HTMLButtonElement>('.toolbar-toggle');
  if (!button) throw new Error('toggle button not rendered');
  return button;
}

function press(button: HTMLElement): void {
  button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  for (const { toolbar, linkPopup } of created.splice(0)) {
    toolbar.destroy();
    linkPopup.destroy();
  }
  document.body.innerHTML = '';
});

describe('FloatingToolbar mini mode', () => {
  it('starts expanded when there is no saved preference', () => {
    createToolbar();

    expect(toolbarEl().classList.contains('mini')).toBe(false);
    expect(toggleButton().getAttribute('aria-expanded')).toBe('true');
  });

  it('marks only the four inline buttons as kept in mini mode', () => {
    createToolbar();

    const kept = [...toolbarEl().querySelectorAll<HTMLElement>('.toolbar-button[data-mini]')]
      .map((el) => el.dataset.command);
    expect(kept).toEqual(['bold', 'italic', 'strikethrough', 'highlight']);
  });

  it('collapses on toggle, saves the choice and restores it for the next toolbar', () => {
    createToolbar();
    press(toggleButton());

    expect(toolbarEl().classList.contains('mini')).toBe(true);
    expect(toggleButton().getAttribute('aria-expanded')).toBe('false');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('true');

    created.splice(0).forEach(({ toolbar, linkPopup }) => {
      toolbar.destroy();
      linkPopup.destroy();
    });
    createToolbar();
    expect(toolbarEl().classList.contains('mini')).toBe(true);
  });

  it('expands again on a second toggle and saves the choice', () => {
    localStorage.setItem(STORAGE_KEY, 'true');
    createToolbar();
    expect(toolbarEl().classList.contains('mini')).toBe(true);

    press(toggleButton());

    expect(toolbarEl().classList.contains('mini')).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('false');
  });

  it('ignores mini mode while an image is selected and hides the toggle', () => {
    const toolbar = createToolbar();
    press(toggleButton());
    const setImageMode = (toolbar as unknown as { setImageMode: (isImage: boolean) => void }).setImageMode.bind(toolbar);

    setImageMode(true);
    expect(toolbarEl().classList.contains('mini')).toBe(false);
    expect(toggleButton().style.display).toBe('none');

    setImageMode(false);
    expect(toolbarEl().classList.contains('mini')).toBe(true);
    expect(toggleButton().style.display).toBe('');
  });
});
