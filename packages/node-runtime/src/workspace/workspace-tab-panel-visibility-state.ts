import {
  DEFAULT_WORKSPACE_TAB_PANEL_VISIBILITY_CONFIG,
  parseWorkspaceTabPanelVisibilityConfig,
  serializeWorkspaceTabPanelVisibilityConfig,
  sameTabPanelVisibility,
  type TabPanelVisibility,
  type WorkspaceTabPanelVisibilityConfig,
} from './workspace-tab-panel-visibility';

/** In-memory tab panel visibility map for one bound workspace root. */
export class WorkspaceTabPanelVisibilityState {
  private config: WorkspaceTabPanelVisibilityConfig = {
    ...DEFAULT_WORKSPACE_TAB_PANEL_VISIBILITY_CONFIG,
    entries: {},
  };

  getConfig(): WorkspaceTabPanelVisibilityConfig {
    return {
      version: this.config.version,
      entries: { ...this.config.entries },
    };
  }

  getEntry(key: string): TabPanelVisibility | null {
    const entry = this.config.entries[key];
    return entry ? { ...entry } : null;
  }

  setEntry(key: string, visibility: TabPanelVisibility): boolean {
    const next = { ...visibility };
    const previous = this.config.entries[key];
    if (previous && sameTabPanelVisibility(previous, next)) return false;
    this.config = {
      ...this.config,
      entries: { ...this.config.entries, [key]: next },
    };
    return true;
  }

  replaceConfig(config: WorkspaceTabPanelVisibilityConfig): void {
    this.config = {
      version: config.version,
      entries: { ...config.entries },
    };
  }

  clear(): void {
    this.replaceConfig({ ...DEFAULT_WORKSPACE_TAB_PANEL_VISIBILITY_CONFIG, entries: {} });
  }

  loadFromJson(raw: string | null | undefined): void {
    if (!raw?.trim()) {
      this.clear();
      return;
    }
    this.replaceConfig(parseWorkspaceTabPanelVisibilityConfig(JSON.parse(raw) as unknown));
  }

  toJson(): string {
    return serializeWorkspaceTabPanelVisibilityConfig(this.getConfig());
  }
}
