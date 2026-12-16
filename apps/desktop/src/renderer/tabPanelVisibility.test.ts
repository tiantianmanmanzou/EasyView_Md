/** @vitest-environment happy-dom */
import { expect, it } from 'vitest';
import {
  BROWSER_TAB_PANEL_VISIBILITY,
  DOCUMENT_TAB_PANEL_VISIBILITY,
  resolveTabPanelVisibility,
  sameTabPanelVisibility,
  tabPanelVisibilityKey,
} from './tabPanelVisibility';
import type { DesktopTab } from '../contracts';

const editor = (filePath: string): DesktopTab => ({
  id: 'e1',
  kind: 'editor',
  filePath,
  fileName: 'notes.md',
  dirty: false,
  documentKey: filePath.toLowerCase(),
});

const browser = (id: string, url: string): DesktopTab => ({
  id,
  kind: 'browser',
  url,
  title: 'Page',
  fileName: 'Page',
  loading: false,
  canGoBack: false,
  canGoForward: false,
});

it('builds workspace-relative editor keys', () => {
  expect(tabPanelVisibilityKey(
    editor('/Users/me/proj/docs/notes.md'),
    '/Users/me/proj',
  )).toBe('editor:docs/notes.md');
});

it('keys browser tabs by id so URL changes keep the same cache entry', () => {
  expect(tabPanelVisibilityKey(browser('b1', 'https://example.com'), '/Users/me/proj')).toBe('browser:b1');
  expect(tabPanelVisibilityKey(browser('b1', 'https://example.com/other'), null)).toBe('browser:b1');
  expect(tabPanelVisibilityKey(browser('b2', 'https://example.com'), null)).toBe('browser:b2');
});

it('uses browser cache when present and falls back to all-off default', () => {
  const cached = { explorerVisible: true, versionGuardVisible: false, aiChatVisible: true };
  expect(resolveTabPanelVisibility(browser('b1', 'https://a'), cached, DOCUMENT_TAB_PANEL_VISIBILITY)).toEqual(cached);
  expect(resolveTabPanelVisibility(browser('b1', 'https://a'), null, DOCUMENT_TAB_PANEL_VISIBILITY))
    .toEqual(BROWSER_TAB_PANEL_VISIBILITY);
  expect(resolveTabPanelVisibility(editor('/a.md'), cached, DOCUMENT_TAB_PANEL_VISIBILITY)).toEqual(cached);
  const lastDoc = { explorerVisible: true, versionGuardVisible: false, aiChatVisible: true };
  expect(resolveTabPanelVisibility(editor('/b.md'), null, lastDoc)).toEqual(lastDoc);
});

it('ignores aiChatVisible when comparing tab panel layouts', () => {
  expect(sameTabPanelVisibility(
    { explorerVisible: true, versionGuardVisible: false, aiChatVisible: true },
    { explorerVisible: true, versionGuardVisible: false, aiChatVisible: false },
  )).toBe(true);
  expect(sameTabPanelVisibility(
    { explorerVisible: true, versionGuardVisible: false, aiChatVisible: true },
    { explorerVisible: false, versionGuardVisible: false, aiChatVisible: true },
  )).toBe(false);
});
