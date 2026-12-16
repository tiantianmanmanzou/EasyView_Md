import type { DesktopTab, TabPanelVisibility } from '../contracts';

export type { TabPanelVisibility };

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

export function isDocumentLikeTab(tab: DesktopTab): boolean {
  return tab.kind === 'editor' || tab.kind === 'preview' || tab.kind === 'history';
}

export function sameTabPanelVisibility(a: TabPanelVisibility, b: TabPanelVisibility): boolean {
  // AI chat is a global shell panel; per-tab aiChatVisible is ignored for layout equality.
  return (
    a.explorerVisible === b.explorerVisible
    && a.versionGuardVisible === b.versionGuardVisible
  );
}

/**
 * Stable key for panel-visibility cache.
 * Browser tabs use tab id so each browser tab keeps its own explorer/AI layout;
 * URL changes on the same tab must not invent a new key.
 */
export function tabPanelVisibilityKey(tab: DesktopTab, workspaceRoot: string | null): string {
  if (tab.kind === 'browser') return `browser:${tab.id}`;
  if (tab.kind === 'editor') {
    const relative = workspaceRelativePath(tab.filePath, workspaceRoot);
    return `editor:${relative ?? tab.documentKey ?? tab.filePath}`;
  }
  if (tab.kind === 'preview') return `preview:${tab.relativePath}`;
  return `history:${tab.comparisonKey}`;
}

function workspaceRelativePath(absolutePath: string, workspaceRoot: string | null): string | null {
  if (!workspaceRoot) return null;
  const root = workspaceRoot.replace(/\\/g, '/').replace(/\/+$/, '');
  const file = absolutePath.replace(/\\/g, '/');
  const rootCompare = processPlatformInsensitive() ? root.toLowerCase() : root;
  const fileCompare = processPlatformInsensitive() ? file.toLowerCase() : file;
  if (fileCompare === rootCompare) return '';
  if (!fileCompare.startsWith(`${rootCompare}/`)) return null;
  return file.slice(root.length + 1);
}

function processPlatformInsensitive(): boolean {
  return typeof navigator !== 'undefined'
    && /mac|win/i.test(navigator.platform);
}

/**
 * Resolve visibility for the tab about to become active.
 * Cached entry wins; browsers without a cache start all-off; document-like tabs
 * without a cache inherit the last document layout.
 */
export function resolveTabPanelVisibility(
  tab: DesktopTab,
  cached: TabPanelVisibility | null,
  lastDocumentVisibility: TabPanelVisibility,
): TabPanelVisibility {
  if (cached) return { ...cached };
  if (tab.kind === 'browser') return { ...BROWSER_TAB_PANEL_VISIBILITY };
  return { ...lastDocumentVisibility };
}
