import type { DesktopTab } from '../contracts';

/** Workbench panels that follow the focused tab (VS Code-style per-editor chrome). */
export interface TabPanelChrome {
  explorerVisible: boolean;
  versionGuardVisible: boolean;
  aiChatVisible: boolean;
}

export const BROWSER_TAB_PANEL_CHROME: TabPanelChrome = {
  explorerVisible: false,
  versionGuardVisible: false,
  aiChatVisible: false,
};

export const DOCUMENT_TAB_PANEL_CHROME: TabPanelChrome = {
  explorerVisible: true,
  versionGuardVisible: false,
  aiChatVisible: false,
};

/** Stable key so reopen / restore still finds the same chrome. */
export function tabPanelChromeKey(tab: DesktopTab): string {
  if (tab.kind === 'editor') return `editor:${tab.documentKey || tab.filePath}`;
  if (tab.kind === 'preview') return `preview:${tab.relativePath}`;
  if (tab.kind === 'browser') return `browser:${tab.relativePath || tab.url}`;
  return `history:${tab.comparisonKey}`;
}

export function isDocumentLikeTab(tab: DesktopTab): boolean {
  return tab.kind === 'editor' || tab.kind === 'preview' || tab.kind === 'history';
}

export function sameTabPanelChrome(a: TabPanelChrome, b: TabPanelChrome): boolean {
  return (
    a.explorerVisible === b.explorerVisible
    && a.versionGuardVisible === b.versionGuardVisible
    && a.aiChatVisible === b.aiChatVisible
  );
}

/**
 * In-memory chrome cache for the focused window. Document-like tabs without an
 * entry fall back to the last document chrome so new files inherit the user's
 * current writing layout; browser tabs default to a chrome-free surface.
 */
export class TabPanelChromeCache {
  private readonly byKey = new Map<string, TabPanelChrome>();
  private lastDocumentChrome: TabPanelChrome = { ...DOCUMENT_TAB_PANEL_CHROME };

  seedDocumentChrome(chrome: TabPanelChrome): void {
    this.lastDocumentChrome = { ...chrome };
  }

  remember(tab: DesktopTab, chrome: TabPanelChrome): void {
    const next = { ...chrome };
    this.byKey.set(tabPanelChromeKey(tab), next);
    if (isDocumentLikeTab(tab)) this.lastDocumentChrome = next;
  }

  resolve(tab: DesktopTab): TabPanelChrome {
    const cached = this.byKey.get(tabPanelChromeKey(tab));
    if (cached) return { ...cached };
    if (tab.kind === 'browser') return { ...BROWSER_TAB_PANEL_CHROME };
    return { ...this.lastDocumentChrome };
  }

  prune(liveKeys: Iterable<string>): void {
    const keep = new Set(liveKeys);
    for (const key of this.byKey.keys()) {
      if (!keep.has(key)) this.byKey.delete(key);
    }
  }
}
