// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachSpreadsheetToolbarRtlOverflow,
  pickSpreadsheetToolbarOverflowIds,
} from './spreadsheetToolbarOverflow';

describe('pickSpreadsheetToolbarOverflowIds', () => {
  const groups = [
    { id: 'a', width: 100 },
    { id: 'b', width: 100 },
    { id: 'c', width: 100 },
    { id: 'chrome', width: 96 },
  ];

  it('hides nothing when everything fits', () => {
    expect(pickSpreadsheetToolbarOverflowIds(800, groups)).toEqual([]);
  });

  it('hides from the right first (chrome before format buttons)', () => {
    expect(pickSpreadsheetToolbarOverflowIds(340, groups)).toEqual(['chrome']);
    expect(pickSpreadsheetToolbarOverflowIds(230, groups)).toEqual(['chrome', 'c', 'b']);
  });

  it('can hide every group when the strip is tiny', () => {
    const ids = pickSpreadsheetToolbarOverflowIds(20, groups);
    expect(ids).toEqual(expect.arrayContaining(['a', 'b', 'c', 'chrome']));
    expect(ids).toHaveLength(4);
  });

  it('returns empty for non-positive width', () => {
    expect(pickSpreadsheetToolbarOverflowIds(0, groups)).toEqual([]);
  });
});

describe('attachSpreadsheetToolbarRtlOverflow', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function makeToolbar(formatCount: number): {
    toolbar: HTMLElement;
    btns: HTMLElement;
    chrome: HTMLElement;
    formats: HTMLElement[];
  } {
    const toolbar = document.createElement('div');
    toolbar.className = 'x-spreadsheet-toolbar';
    Object.defineProperty(toolbar, 'clientWidth', { configurable: true, value: 200 });
    toolbar.getBoundingClientRect = () => new DOMRect(0, 0, 200, 30);

    const btns = document.createElement('div');
    btns.className = 'x-spreadsheet-toolbar-btns';
    const formats: HTMLElement[] = [];
    for (let i = 0; i < formatCount; i += 1) {
      const btn = document.createElement('div');
      btn.className = 'x-spreadsheet-toolbar-btn';
      btn.getBoundingClientRect = () => new DOMRect(0, 0, 40, 24);
      btns.appendChild(btn);
      formats.push(btn);
    }
    const libraryMore = document.createElement('div');
    libraryMore.className = 'x-spreadsheet-toolbar-btn';
    const ellipsis = document.createElement('div');
    ellipsis.className = 'x-spreadsheet-icon-img ellipsis';
    libraryMore.appendChild(ellipsis);
    const moreInner = document.createElement('div');
    moreInner.className = 'x-spreadsheet-toolbar-more';
    libraryMore.appendChild(moreInner);
    btns.appendChild(libraryMore);

    const chrome = document.createElement('div');
    chrome.setAttribute('data-easyview-spreadsheet-chrome', '');
    chrome.getBoundingClientRect = () => new DOMRect(0, 0, 96, 24);

    toolbar.append(btns, chrome);
    document.body.appendChild(toolbar);
    return { toolbar, btns, chrome, formats };
  }

  it('starves library moreResize with a huge measured width', () => {
    const { toolbar, chrome } = makeToolbar(2);
    attachSpreadsheetToolbarRtlOverflow(toolbar, chrome);
    expect(toolbar.getBoundingClientRect().width).toBe(100_000);
  });

  it('moves trailing chrome into our ··· menu when the strip is narrow', async () => {
    vi.useFakeTimers();
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const { toolbar, chrome } = makeToolbar(4);
    // 4×40 + chrome 96 does not fit in 200 → chrome (and possibly formats) overflow.
    attachSpreadsheetToolbarRtlOverflow(toolbar, chrome);
    await vi.runAllTimersAsync();
    for (const cb of rafCallbacks.splice(0)) cb(0);

    const more = toolbar.querySelector('.preview-spreadsheet-toolbar-more') as HTMLElement | null;
    expect(more).toBeTruthy();
    expect(more?.hidden).toBe(false);
    const menu = more?.querySelector('.preview-spreadsheet-toolbar-more-menu') as HTMLElement;
    expect(menu.contains(chrome)).toBe(true);
  });

  it('portals the ··· menu to document.body while open so hits are not stolen', async () => {
    vi.useFakeTimers();
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const { toolbar, chrome } = makeToolbar(4);
    attachSpreadsheetToolbarRtlOverflow(toolbar, chrome);
    await vi.runAllTimersAsync();
    for (const cb of rafCallbacks.splice(0)) cb(0);

    const moreBtn = toolbar.querySelector('.preview-spreadsheet-toolbar-more-btn') as HTMLButtonElement;
    const menu = toolbar.querySelector('.preview-spreadsheet-toolbar-more-menu') as HTMLElement;
    moreBtn.click();
    for (const cb of rafCallbacks.splice(0)) cb(0);
    expect(menu.hidden).toBe(false);
    expect(menu.parentElement).toBe(document.body);
    expect(getComputedStyle(menu).position === 'fixed' || menu.style.position === 'fixed').toBe(true);

    document.body.click();
    expect(menu.hidden).toBe(true);
    expect(menu.parentElement?.classList.contains('preview-spreadsheet-toolbar-more')).toBe(true);
  });

  it('reclaims items from the library More dropdown before fitting', async () => {
    vi.useFakeTimers();
    const rafCallbacks: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const { toolbar, btns, chrome } = makeToolbar(1);
    const libraryMore = btns.querySelector('.x-spreadsheet-toolbar-btn:has(.x-spreadsheet-icon-img.ellipsis)')!;
    const moreInner = libraryMore.querySelector('.x-spreadsheet-toolbar-more')!;
    const parked = document.createElement('div');
    parked.className = 'x-spreadsheet-toolbar-btn';
    parked.id = 'parked-btn';
    parked.getBoundingClientRect = () => new DOMRect(0, 0, 40, 24);
    moreInner.appendChild(parked);

    attachSpreadsheetToolbarRtlOverflow(toolbar, chrome);
    await vi.runAllTimersAsync();
    for (const cb of rafCallbacks.splice(0)) cb(0);

    expect(moreInner.contains(parked)).toBe(false);
    expect(parked.isConnected).toBe(true);
  });

  it('dispose restores getBoundingClientRect and removes our ···', () => {
    const { toolbar, chrome } = makeToolbar(2);
    const dispose = attachSpreadsheetToolbarRtlOverflow(toolbar, chrome);
    expect(toolbar.querySelector('.preview-spreadsheet-toolbar-more')).toBeTruthy();
    dispose();
    expect(toolbar.querySelector('.preview-spreadsheet-toolbar-more')).toBeNull();
    expect(toolbar.getBoundingClientRect().width).toBe(200);
  });
});
