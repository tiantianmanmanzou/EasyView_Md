import { WorkspaceOperationError } from '@easyview/contracts';

export const WORKSPACE_TAB_PANEL_VISIBILITY_RELATIVE_PATH = '.easyview/tab-panel-visibility.json';
export const WORKSPACE_TAB_PANEL_VISIBILITY_VERSION = 1;

export interface TabPanelVisibility {
  explorerVisible: boolean;
  versionGuardVisible: boolean;
  aiChatVisible: boolean;
}

export interface WorkspaceTabPanelVisibilityConfig {
  version: number;
  entries: Record<string, TabPanelVisibility>;
}

export const DEFAULT_WORKSPACE_TAB_PANEL_VISIBILITY_CONFIG: WorkspaceTabPanelVisibilityConfig = {
  version: WORKSPACE_TAB_PANEL_VISIBILITY_VERSION,
  entries: {},
};

export const BROWSER_TAB_PANEL_VISIBILITY: TabPanelVisibility = {
  explorerVisible: false,
  versionGuardVisible: false,
  aiChatVisible: false,
};

export const DOCUMENT_TAB_PANEL_VISIBILITY: TabPanelVisibility = {
  explorerVisible: true,
  versionGuardVisible: false,
  aiChatVisible: false,
};

function parseEntry(raw: unknown): TabPanelVisibility | null {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  return {
    explorerVisible: value.explorerVisible === true,
    versionGuardVisible: value.versionGuardVisible === true,
    aiChatVisible: value.aiChatVisible === true,
  };
}

export function parseWorkspaceTabPanelVisibilityConfig(raw: unknown): WorkspaceTabPanelVisibilityConfig {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new WorkspaceOperationError('INVALID_PATH', 'Workspace tab-panel-visibility config must be an object');
  }
  const value = raw as Record<string, unknown>;
  const entriesRaw = value.entries;
  const entries: Record<string, TabPanelVisibility> = {};
  if (entriesRaw != null) {
    if (typeof entriesRaw !== 'object' || Array.isArray(entriesRaw)) {
      throw new WorkspaceOperationError('INVALID_PATH', 'Workspace tab-panel-visibility entries must be an object');
    }
    for (const [key, entry] of Object.entries(entriesRaw as Record<string, unknown>)) {
      if (!key || typeof key !== 'string') continue;
      const parsed = parseEntry(entry);
      if (!parsed) {
        throw new WorkspaceOperationError('INVALID_PATH', `Workspace tab-panel-visibility entry is invalid for: ${key}`);
      }
      entries[key] = parsed;
    }
  }
  return {
    version: typeof value.version === 'number' ? value.version : WORKSPACE_TAB_PANEL_VISIBILITY_VERSION,
    entries,
  };
}

export function serializeWorkspaceTabPanelVisibilityConfig(config: WorkspaceTabPanelVisibilityConfig): string {
  return `${JSON.stringify({
    version: config.version,
    entries: config.entries,
  }, null, 2)}\n`;
}

export function sameTabPanelVisibility(a: TabPanelVisibility, b: TabPanelVisibility): boolean {
  // AI chat is global; ignore aiChatVisible so toggling AI alone does not dirty per-tab layout.
  return (
    a.explorerVisible === b.explorerVisible
    && a.versionGuardVisible === b.versionGuardVisible
  );
}
