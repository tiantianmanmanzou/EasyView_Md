import {
  clampThemeDepth,
  EASYVIEW_THEME_DEPTH_DEFAULT,
  EASYVIEW_THEME_DEPTH_LEGACY_STORAGE_KEY,
  nextEasyViewThemeMode,
  readLocalProductTheme,
  resolveThemeDepthColors,
  themeDepthStorageKey,
  writeLocalProductTheme,
  type EasyViewThemeMode as ThemeModeName,
} from '@easyview/contracts';

export type EasyViewAccentTheme = 'default' | 'blue' | 'orangeRed' | 'green' | 'purple' | 'cherryRed';

export interface EditorAppearanceState {
  mode: ThemeModeName;
  depth: number;
  accent: EasyViewAccentTheme;
}

type AppearanceStorage = Pick<Storage, 'getItem' | 'setItem'>;
const ACCENT_STORAGE_KEY = 'mdpre-zalman-accent-theme';
const ACCENT_THEMES: readonly EasyViewAccentTheme[] = ['default', 'blue', 'orangeRed', 'green', 'purple', 'cherryRed'];

/** In-memory store for page-local Markdown theme when the Desktop shell owns product appearance. */
export function createMemoryAppearanceStorage(): AppearanceStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

const THEME_MODES: readonly ThemeModeName[] = ['light', 'gray', 'dark'];

function applyThemeDepthColors(mode: ThemeModeName, depth: number, themeRoot: HTMLElement): void {
  const colors = resolveThemeDepthColors(mode, depth);
  const body = themeRoot;
  body.style.setProperty('--vscode-editor-background', colors.background);
  body.style.setProperty('--vscode-editor-foreground', colors.foreground);
  body.style.setProperty('--vscode-foreground', colors.foreground);
  body.style.setProperty('--vscode-icon-foreground', colors.icon);
  body.style.setProperty('--vscode-descriptionForeground', colors.muted);
  body.style.setProperty('--vscode-input-background', colors.inputBackground);
  body.style.setProperty('--vscode-input-foreground', colors.foreground);
  body.style.setProperty('--vscode-input-border', colors.border);
  body.style.setProperty('--vscode-input-placeholderForeground', colors.placeholder);
  body.style.setProperty('--vscode-editorWidget-background', colors.panelBackground);
  body.style.setProperty('--vscode-editorWidget-foreground', colors.foreground);
  body.style.setProperty('--vscode-editorWidget-border', colors.border);
  body.style.setProperty('--vscode-menu-background', colors.inputBackground);
  body.style.setProperty('--vscode-menu-foreground', colors.foreground);
  body.style.setProperty('--vscode-menu-border', colors.border);
  body.style.setProperty('--vscode-menu-selectionBackground', colors.selection);
  body.style.setProperty('--vscode-menu-selectionForeground', colors.foreground);
  body.style.setProperty('--vscode-list-hoverBackground', colors.hoverBackground);
  body.style.setProperty('--vscode-list-activeSelectionBackground', colors.listActive);
  body.style.setProperty('--vscode-list-activeSelectionForeground', colors.foreground);
  body.style.setProperty('--vscode-textCodeBlock-background', colors.codeBlock);
  body.style.setProperty('--vscode-textBlockQuote-border', colors.border);
  body.style.setProperty('--vscode-textBlockQuote-background', colors.panelBackground);
  body.style.setProperty('--vscode-dropdown-background', colors.inputBackground);
  body.style.setProperty('--vscode-dropdown-foreground', colors.foreground);
  body.style.setProperty('--vscode-dropdown-border', colors.border);
  body.style.setProperty('--vscode-toolbar-hoverBackground', colors.hoverBackground);
  body.style.setProperty('--vscode-scrollbarSlider-background', colors.scrollbar);
  body.style.setProperty('--vscode-scrollbarSlider-hoverBackground', colors.scrollbarHover);
  body.style.setProperty('--vscode-scrollbarSlider-activeBackground', colors.scrollbarActive);
}

/** One owner for persisted product appearance; editor instances subscribe as views. */
export class EditorAppearanceStore {
  private value: EditorAppearanceState;
  private readonly depths: Record<ThemeModeName, number> = {
    light: EASYVIEW_THEME_DEPTH_DEFAULT,
    gray: EASYVIEW_THEME_DEPTH_DEFAULT,
    dark: EASYVIEW_THEME_DEPTH_DEFAULT,
  };
  private readonly listeners = new Set<(state: Readonly<EditorAppearanceState>) => void>();

  constructor(private readonly storage: AppearanceStorage, defaultMode: ThemeModeName = 'light') {
    const mode = readLocalProductTheme(storage, defaultMode);
    let accent: EasyViewAccentTheme = 'default';
    try {
      const parse = (raw: string | null): number | undefined =>
        raw !== null && raw.trim() !== '' && Number.isFinite(Number(raw)) ? clampThemeDepth(Number(raw)) : undefined;
      for (const each of THEME_MODES) {
        const stored = parse(storage.getItem(themeDepthStorageKey(each)));
        if (stored !== undefined) this.depths[each] = stored;
      }
      const legacy = parse(storage.getItem(EASYVIEW_THEME_DEPTH_LEGACY_STORAGE_KEY));
      if (legacy !== undefined && storage.getItem(themeDepthStorageKey(mode)) === null) {
        this.depths[mode] = legacy;
        storage.setItem(themeDepthStorageKey(mode), String(legacy));
      }
      const storedAccent = storage.getItem(ACCENT_STORAGE_KEY) as EasyViewAccentTheme | null;
      if (storedAccent && ACCENT_THEMES.includes(storedAccent)) accent = storedAccent;
    } catch {
      // Webview storage can be unavailable in restricted contexts.
    }
    this.value = { mode, depth: this.depths[mode], accent };
    writeLocalProductTheme(storage, this.value.mode);
  }

  get state(): Readonly<EditorAppearanceState> { return this.value; }

  subscribe(listener: (state: Readonly<EditorAppearanceState>) => void): { unsubscribe(): void } {
    this.listeners.add(listener);
    return { unsubscribe: () => { this.listeners.delete(listener); } };
  }

  cycleMode(): void { this.setMode(nextEasyViewThemeMode(this.value.mode)); }
  setMode(mode: ThemeModeName, persist = true): void { this.update({ ...this.value, mode, depth: this.depths[mode] }, persist); }
  setDepth(depth: number, persist = true): void {
    const next = clampThemeDepth(depth);
    if (this.value.depth === next) {
      if (persist) {
        try {
          this.storage.setItem(themeDepthStorageKey(this.value.mode), String(next));
        } catch {
          // Webview storage can be unavailable in restricted contexts.
        }
      }
      return;
    }
    this.update({ ...this.value, depth: next }, persist);
  }
  setAccent(accent: EasyViewAccentTheme): void { this.update({ ...this.value, accent }); }

  private update(next: EditorAppearanceState, persist = true): void {
    const previous = this.value;
    if (previous.mode === next.mode && previous.depth === next.depth && previous.accent === next.accent) return;
    this.value = next;
    const depthChanged = this.depths[next.mode] !== next.depth;
    this.depths[next.mode] = next.depth;
    if (persist) {
      try {
        if (previous.mode !== next.mode) writeLocalProductTheme(this.storage, next.mode);
        if (depthChanged) this.storage.setItem(themeDepthStorageKey(next.mode), String(next.depth));
        if (previous.accent !== next.accent) this.storage.setItem(ACCENT_STORAGE_KEY, next.accent);
      } catch {
        // Webview storage can be unavailable in restricted contexts.
      }
    }
    this.listeners.forEach((listener) => listener(this.value));
  }
}

export function applyEditorAppearance(root: HTMLElement, state: Readonly<EditorAppearanceState>): void {
  // Embedded editors may use a different theme from the desktop/IDE that owns their native scrollbars.
  root.style.colorScheme = state.mode === 'dark' ? 'dark' : 'light';
  root.classList.toggle('mdpre-light', state.mode === 'light');
  root.classList.toggle('mdpre-gray', state.mode === 'gray');
  root.classList.toggle('mdpre-dark', state.mode === 'dark');
  root.dataset.easyviewTheme = state.mode;
  root.dataset.mdpreAccent = state.accent;
  applyThemeDepthColors(state.mode, state.depth, root);
}
