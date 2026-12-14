// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { stabilizeFileViewerToolbar } from './shared';

function makeToolbar(): { toolbar: HTMLElement; chrome: HTMLElement } {
  const toolbar = document.createElement('div');
  toolbar.className = 'file-viewer-web-toolbar';
  const chrome = document.createElement('div');
  chrome.setAttribute('data-easyview-toolbar-slot', 'chrome');
  chrome.className = 'preview-file-viewer-chrome-slot';
  toolbar.append(document.createElement('button'), chrome);
  document.body.appendChild(toolbar);
  return { toolbar, chrome };
}

describe('stabilizeFileViewerToolbar', () => {
  it('re-appends chrome after a non-empty replaceChildren wipe', () => {
    const { toolbar, chrome } = makeToolbar();
    stabilizeFileViewerToolbar(toolbar);

    const search = document.createElement('button');
    search.textContent = 'Search';
    const download = document.createElement('button');
    download.textContent = 'Download';
    toolbar.replaceChildren(search, download);

    expect(chrome.parentElement).toBe(toolbar);
    expect(toolbar.lastElementChild).toBe(chrome);
    expect(toolbar.children).toHaveLength(3);
  });

  it('keeps chrome trailing across an empty replaceChildren rebuild cycle', async () => {
    const { toolbar, chrome } = makeToolbar();
    stabilizeFileViewerToolbar(toolbar);

    toolbar.replaceChildren();
    toolbar.appendChild(Object.assign(document.createElement('button'), { textContent: 'A' }));
    toolbar.appendChild(Object.assign(document.createElement('button'), { textContent: 'B' }));
    await Promise.resolve();

    expect(chrome.parentElement).toBe(toolbar);
    expect(toolbar.lastElementChild).toBe(chrome);
  });
});
