/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetLocale, setLocale } from '@easyview/contracts/i18n';
import { createFileHeader, type FileHeaderDeps } from './FileHeader';
import { EditorAppearanceStore } from './EditorAppearance';
import { createEditorDomContext } from '../runtime/editorDomContext';

const DEFAULT_CAPABILITIES = {
  sourceMode: 'native' as const,
  git: true,
  terminal: true,
  aiCommitMessage: true,
  aiChat: true,
  documentConversion: true,
  shortcutPersistence: true,
};

function createHeader(capabilities: Partial<typeof DEFAULT_CAPABILITIES> = {}, options: Pick<FileHeaderDeps, 'dom' | 'appearance' | 'toolbarOnly'> = {}) {
  return createFileHeader({
    postMessage: vi.fn(),
    getState: () => ({
      isFullWidth: true,
      isTocVisible: true,
      isTableWrap: false,
      currentContent: '',
    }),
    setState: vi.fn(),
    onSettingsChange: vi.fn(),
    capabilities: { ...DEFAULT_CAPABILITIES, ...capabilities },
    ...options,
  });
}

beforeEach(() => {
  setLocale('en');
});

afterEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
  resetLocale();
});

describe('FileHeader lifecycle', () => {
  it('keeps MD page theme local while accent stays on the shared product appearance', () => {
    const appearance = new EditorAppearanceStore(localStorage);
    const roots = [document.createElement('section'), document.createElement('section')];
    document.body.append(...roots);
    const first = createHeader({}, { dom: createEditorDomContext(roots[0]!), appearance });
    const second = createHeader({}, { dom: createEditorDomContext(roots[1]!), appearance });
    const productMode = appearance.state.mode;
    const productDepth = appearance.state.depth;

    first.setThemeMode('gray');
    first.setThemeDepth(0.7);
    expect(first.getThemeState()).toEqual({ mode: 'gray', depth: 0.7 });
    expect(second.getThemeState()).toEqual({ mode: productMode, depth: productDepth });
    expect(appearance.state).toMatchObject({ mode: productMode, depth: productDepth });
    expect(first.el.querySelector('.file-header-accent-select')).toBeNull();

    expect(roots[0]?.dataset.easyviewTheme).toBe('gray');
    first.setAccentTheme('green');
    expect(appearance.state.accent).toBe('green');
    expect(second.getAccentTheme()).toBe('green');
    expect(roots[1]?.dataset.mdpreAccent).toBe('green');

    first.destroy();
    appearance.setMode('dark');
    expect(second.getThemeState().mode).toBe('dark');
    const thirdRoot = document.createElement('section');
    document.body.append(thirdRoot);
    const third = createHeader({}, { dom: createEditorDomContext(thirdRoot), appearance });
    expect(third.getThemeState().mode).toBe('dark');
    expect(third.getAccentTheme()).toBe('green');
    expect(third.el.querySelector('.file-header-accent-select')).toBeNull();
    appearance.setMode('gray');
    expect(third.getThemeState().mode).toBe('gray');
    expect(new EditorAppearanceStore(localStorage).state).toEqual(appearance.state);
    second.destroy();
    third.destroy();
  });

  it('destroy removes the header, modal roots, and document listeners idempotently', () => {
    const header = createHeader();
    document.body.appendChild(header.el);

    header.openCommitModal();
    expect(document.querySelector('.file-header-commit-backdrop')).not.toBeNull();
    expect(document.querySelector('.file-header-shortcuts-backdrop')).not.toBeNull();

    header.destroy();
    header.destroy();

    expect(document.querySelector('.file-header-bar')).toBeNull();
    expect(document.querySelector('.file-header-commit-backdrop')).toBeNull();
    expect(document.querySelector('.file-header-shortcuts-backdrop')).toBeNull();
  });

  it('adjusts theme depth with trackpad wheel over the theme control', () => {
    const header = createHeader();
    document.body.appendChild(header.el);
    const wrap = header.el.querySelector('.file-header-theme-wrap') as HTMLElement;
    const before = header.getThemeState().depth;
    wrap.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 240, cancelable: true }));
    expect(header.getThemeState().depth).toBeGreaterThan(before);
    header.destroy();
  });

  it('removes active pointer listeners after a depth drag starts', () => {
    const removeListener = vi.spyOn(window, 'removeEventListener');
    const header = createHeader();
    document.body.appendChild(header.el);

    const depthTrack = document.querySelector('.file-header-theme-depth-track') as HTMLElement | null;
    expect(depthTrack).not.toBeNull();
    depthTrack?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientY: 0 }));

    header.destroy();

    expect(removeListener).toHaveBeenCalledWith('pointermove', expect.any(Function));
    expect(removeListener).toHaveBeenCalledWith('pointerup', expect.any(Function));
    expect(removeListener).toHaveBeenCalledWith('pointercancel', expect.any(Function));
    removeListener.mockRestore();
  });

  it('defers themeChanged until depth drag ends so listeners are not woken every move', async () => {
    const root = document.createElement('section');
    document.body.appendChild(root);
    const dom = createEditorDomContext(root);
    const header = createHeader({}, { dom });
    root.appendChild(header.el);

    const themeChanged = vi.fn();
    dom.eventTarget.addEventListener('inlinemd:themeChanged', themeChanged);

    const depthTrack = root.querySelector('.file-header-theme-depth-track') as HTMLElement;
    expect(depthTrack).not.toBeNull();
    // Stable geometry for depthFromClientY (jsdom defaults to 0x0).
    vi.spyOn(depthTrack, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 100,
      left: 0,
      right: 12,
      width: 12,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    themeChanged.mockClear();
    depthTrack.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientY: 20 }));
    window.dispatchEvent(new PointerEvent('pointermove', { clientY: 40 }));
    window.dispatchEvent(new PointerEvent('pointermove', { clientY: 60 }));
    expect(themeChanged).not.toHaveBeenCalled();

    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(themeChanged).not.toHaveBeenCalled();
    expect(header.getThemeState().depth).toBeCloseTo(0.6, 5);

    window.dispatchEvent(new PointerEvent('pointerup', { clientY: 60 }));
    expect(themeChanged).toHaveBeenCalledTimes(1);
    const detail = (themeChanged.mock.calls[0]?.[0] as CustomEvent).detail as { depth: number };
    expect(detail.depth).toBeCloseTo(0.6, 5);

    header.destroy();
  });

  it('hides Git and terminal controls when the host does not provide them', () => {
    const header = createHeader({ git: false, terminal: false });
    document.body.appendChild(header.el);

    expect(header.el.querySelector('[data-action="stageFile"]')).toBeNull();
    expect(header.el.querySelector('[data-action="commitFile"]')).toBeNull();
    expect(header.el.querySelector('[data-action="toggleViewChanges"]')).toBeNull();
    expect(header.el.querySelector('[data-action="toggleTerminal"]')).toBeNull();
  });

  it('opens a manual commit dialog without requesting AI generation when unavailable', () => {
    const commitHandler = vi.fn();
    const commitConfirmHandler = vi.fn();
    const header = createHeader({ aiCommitMessage: false });
    header.setCommitHandler(commitHandler);
    header.setCommitConfirmHandler(commitConfirmHandler);
    document.body.appendChild(header.el);

    (header.el.querySelector('[data-action="commitFile"]') as HTMLButtonElement).click();

    expect(commitHandler).not.toHaveBeenCalled();
    expect(document.querySelector('.file-header-commit-loading.open')).toBeNull();

    const textarea = document.querySelector('.file-header-commit-textarea') as HTMLTextAreaElement;
    textarea.value = 'Manual commit message';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    (document.querySelector('[data-action="commit"]') as HTMLButtonElement).click();

    expect(commitConfirmHandler).toHaveBeenCalledWith('Manual commit message');
  });

  it('keeps openWithEasyView independent and hides it without shortcut persistence', () => {
    const header = createHeader({ shortcutPersistence: false });
    document.body.appendChild(header.el);

    const settingsButton = Array.from(header.el.querySelectorAll('button'))
      .find((button) => button.title === 'Configure toolbar shortcuts') as HTMLButtonElement;
    settingsButton.click();

    expect(document.querySelector('[data-action="openWithEasyView"]')).toBeNull();
    expect(document.querySelector('[data-action="openSourceMode"]')).not.toBeNull();
  });

  it('toggles external-follow scroll on and off from the toolbar button', () => {
    const handler = vi.fn();
    const header = createHeader();
    header.setExternalFollowHandler(handler);
    document.body.appendChild(header.el);
    const toggle = header.el.querySelector('[data-action="toggleExternalFollow"]') as HTMLButtonElement;

    expect(toggle).not.toBeNull();
    const initiallyOn = toggle.getAttribute('aria-pressed') === 'true';
    expect(handler).toHaveBeenLastCalledWith(initiallyOn);

    toggle.click();
    expect(toggle.getAttribute('aria-pressed')).toBe(initiallyOn ? 'false' : 'true');
    expect(toggle.classList.contains('active')).toBe(!initiallyOn);
    expect(handler).toHaveBeenLastCalledWith(!initiallyOn);

    toggle.click();
    expect(toggle.getAttribute('aria-pressed')).toBe(initiallyOn ? 'true' : 'false');
    expect(toggle.classList.contains('active')).toBe(initiallyOn);
    expect(handler).toHaveBeenLastCalledWith(initiallyOn);
  });

  it('cycles change-marker visibility both → left → right → none → both', () => {
    localStorage.removeItem('easyview.md.changeMarkerVisibility');
    const header = createHeader();
    document.body.appendChild(header.el);
    const toggle = header.el.querySelector('[data-action="cycleChangeMarkers"]') as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.dataset.mode).toBe('both');
    expect(document.documentElement.dataset.easyviewChangeMarkers).toBe('both');

    toggle.click();
    expect(toggle.dataset.mode).toBe('left');
    expect(document.documentElement.dataset.easyviewChangeMarkers).toBe('left');
    expect(localStorage.getItem('easyview.md.changeMarkerVisibility')).toBe('left');

    toggle.click();
    expect(toggle.dataset.mode).toBe('right');
    toggle.click();
    expect(toggle.dataset.mode).toBe('none');
    toggle.click();
    expect(toggle.dataset.mode).toBe('both');
  });

  it('includes change view in toolbar shortcut settings', () => {
    const header = createHeader();
    document.body.appendChild(header.el);

    const settingsButton = Array.from(header.el.querySelectorAll('button'))
      .find((button) => button.title === 'Configure toolbar shortcuts') as HTMLButtonElement;
    settingsButton.click();

    const input = document.querySelector('[data-action="toggleViewChanges"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.value === 'Alt+V' || input.value === 'Option+V').toBe(true);
  });

  it('disables change view until git reports uncommitted changes', () => {
    const handler = vi.fn();
    const header = createHeader();
    header.setViewChangesHandler(handler);
    document.body.appendChild(header.el);
    const toggle = header.el.querySelector('[data-action="toggleViewChanges"]') as HTMLButtonElement;

    expect(toggle.disabled).toBe(true);
    toggle.click();
    expect(handler).not.toHaveBeenCalled();

    header.syncViewChangesState(false, true);
    expect(toggle.disabled).toBe(false);
    toggle.click();
    expect(handler).toHaveBeenCalledTimes(1);

    header.syncViewChangesState(true, false);
    expect(toggle.disabled).toBe(true);
    expect(toggle.classList.contains('active')).toBe(false);
    expect(toggle.title).toContain('no uncommitted changes');
    toggle.click();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('does not link openWithEasyView and openSourceMode shortcuts', () => {
    const header = createHeader();
    document.body.appendChild(header.el);

    const settingsButton = Array.from(header.el.querySelectorAll('button'))
      .find((button) => button.title === 'Configure toolbar shortcuts') as HTMLButtonElement;
    settingsButton.click();

    const openWithEasyView = document.querySelector('[data-action="openWithEasyView"]') as HTMLInputElement;
    const openSourceMode = document.querySelector('[data-action="openSourceMode"]') as HTMLInputElement;
    expect(openWithEasyView.value).not.toBe(openSourceMode.value);

    openWithEasyView.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true,
      key: 'Z',
      code: 'KeyZ',
      altKey: true,
    }));
    expect(openWithEasyView.value).toBe('Alt+Z');
    expect(openSourceMode.value).toBe('Alt+Q');
  });

  it('hides DOCX conversion when document conversion is unavailable', () => {
    const header = createHeader({ documentConversion: false });
    document.body.appendChild(header.el);

    const exportButton = Array.from(header.el.querySelectorAll('button'))
      .find((button) => button.title === 'Export') as HTMLButtonElement;
    exportButton.click();

    expect(document.querySelector('[data-action="exportDocx"]')).toBeNull();
    expect(document.querySelector('.file-header-dropdown')?.textContent).toContain('Export HTML');
    expect(document.querySelector('.file-header-dropdown')?.textContent).toContain('Export PDF');
  });

  it('disables the save button when clean, lights up when dirty, and shows saved feedback', () => {
    const saveHandler = vi.fn();
    const header = createHeader({}, { toolbarOnly: true });
    header.setSaveHandler(saveHandler);
    document.body.appendChild(header.el);

    const saveBtn = header.el.querySelector<HTMLButtonElement>('[data-group="save"] .file-header-save-btn');
    expect(saveBtn?.title).toMatch(/\(Ctrl\/⌘\+S\)$/);
    expect(saveBtn?.disabled).toBe(true);
    expect(saveBtn?.classList.contains('is-dirty')).toBe(false);

    header.syncSaveState(true);
    expect(saveBtn?.disabled).toBe(false);
    expect(saveBtn?.classList.contains('is-dirty')).toBe(true);

    saveBtn?.click();
    expect(saveHandler).toHaveBeenCalledTimes(1);

    header.syncSaveState(false);
    header.showSavedFeedback();
    expect(saveBtn?.classList.contains('is-saved')).toBe(true);
  });

  it('shows every toolbar action inline in ordered groups', () => {
    const header = createHeader({}, { toolbarOnly: true });
    document.body.appendChild(header.el);

    const groups = Array.from(header.el.querySelectorAll<HTMLElement>(':scope > .file-header-group'));
    expect(groups.map((group) => group.dataset.group)).toEqual(['view', 'zoom', 'navigate', 'git', 'save', 'tools', 'output', 'preferences', 'chrome']);
    const more = header.el.querySelector<HTMLElement>(':scope > .file-header-more');
    expect(more?.hidden).toBe(true);
    expect(more?.querySelector('.file-header-dropdown')?.children).toHaveLength(0);
    expect(header.el.querySelector('.file-header-chrome-trailing .file-header-theme-wrap')).not.toBeNull();
    for (const action of ['stageFile', 'commitFile', 'toggleViewChanges', 'toggleTerminal', 'toggleExternalFollow']) {
      expect(header.el.querySelector(`.file-header-group [data-action="${action}"]`)).not.toBeNull();
    }
    // Without a shared product appearance (Extension), accent stays in the MD toolbar.
    expect(header.el.querySelector('.file-header-group .file-header-accent-select')).not.toBeNull();
    header.destroy();
  });

  it('hides the MD accent control when Desktop injects the shared product appearance', () => {
    const appearance = new EditorAppearanceStore(localStorage);
    const header = createHeader({}, { toolbarOnly: true, appearance });
    document.body.appendChild(header.el);
    expect(header.el.querySelector('.file-header-accent-select')).toBeNull();
    header.destroy();
  });

  it('opens the accent theme dropdown below the toolbar without relying on hover', () => {
    const header = createHeader({}, { toolbarOnly: true });
    document.body.appendChild(header.el);
    const select = header.el.querySelector('.file-header-accent-select') as HTMLButtonElement;
    const menu = header.el.querySelector('.file-header-accent-menu') as HTMLElement;
    expect(menu.classList.contains('open')).toBe(false);

    select.click();
    expect(menu.classList.contains('open')).toBe(true);
    expect(menu.querySelectorAll('.file-header-accent-option').length).toBeGreaterThan(1);

    select.click();
    expect(menu.classList.contains('open')).toBe(false);
    header.destroy();
  });

  it('colours only the accent selector label with the selected accent, overriding toolbar colours', () => {
    const header = createHeader({}, { toolbarOnly: true });
    document.body.appendChild(header.el);
    const select = header.el.querySelector('.file-header-accent-select') as HTMLButtonElement;
    const label = select.querySelector('span') as HTMLSpanElement;

    header.setAccentTheme('cherryRed');
    expect(label.textContent).toBe('Cherry red');
    expect(label.style.getPropertyValue('color')).not.toBe('');
    expect(label.style.getPropertyPriority('color')).toBe('important');
    expect(select.style.getPropertyValue('color')).toBe('');

    header.setAccentTheme('default');
    expect(label.style.getPropertyValue('color')).toBe('');
    header.destroy();
  });

  it('omits empty toolbar groups when the host lacks Git', () => {
    const header = createHeader({ git: false }, { toolbarOnly: true });
    document.body.appendChild(header.el);

    expect(header.el.querySelector('.file-header-group[data-group="git"]')).toBeNull();
    header.destroy();
  });

});
