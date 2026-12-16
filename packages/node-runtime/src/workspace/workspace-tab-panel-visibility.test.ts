import { expect, it } from 'vitest';
import {
  BROWSER_TAB_PANEL_VISIBILITY,
  DOCUMENT_TAB_PANEL_VISIBILITY,
  parseWorkspaceTabPanelVisibilityConfig,
  serializeWorkspaceTabPanelVisibilityConfig,
  sameTabPanelVisibility,
} from './workspace-tab-panel-visibility';
import { WorkspaceTabPanelVisibilityState } from './workspace-tab-panel-visibility-state';

it('parses and serializes tab panel visibility config', () => {
  const parsed = parseWorkspaceTabPanelVisibilityConfig({
    version: 1,
    entries: {
      'editor:notes.md': {
        explorerVisible: true,
        versionGuardVisible: false,
        aiChatVisible: true,
      },
    },
  });
  expect(parsed.entries['editor:notes.md']).toEqual({
    explorerVisible: true,
    versionGuardVisible: false,
    aiChatVisible: true,
  });
  const roundTrip = parseWorkspaceTabPanelVisibilityConfig(
    JSON.parse(serializeWorkspaceTabPanelVisibilityConfig(parsed)) as unknown,
  );
  expect(roundTrip).toEqual(parsed);
});

it('stores entries and skips no-op writes', () => {
  const state = new WorkspaceTabPanelVisibilityState();
  expect(state.setEntry('browser:https://a', BROWSER_TAB_PANEL_VISIBILITY)).toBe(true);
  expect(state.setEntry('browser:https://a', { ...BROWSER_TAB_PANEL_VISIBILITY })).toBe(false);
  expect(state.getEntry('browser:https://a')).toEqual(BROWSER_TAB_PANEL_VISIBILITY);
  expect(sameTabPanelVisibility(DOCUMENT_TAB_PANEL_VISIBILITY, BROWSER_TAB_PANEL_VISIBILITY)).toBe(false);
  expect(sameTabPanelVisibility(
    { ...DOCUMENT_TAB_PANEL_VISIBILITY, aiChatVisible: true },
    { ...DOCUMENT_TAB_PANEL_VISIBILITY, aiChatVisible: false },
  )).toBe(true);
});
