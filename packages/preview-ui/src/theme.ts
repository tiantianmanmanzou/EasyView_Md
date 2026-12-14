import * as React from 'react';
import type { EasyViewThemeMode } from '@easyview/contracts';
import {
  EASYVIEW_THEME_DEPTH_DEFAULT,
  easyViewThemeToViewerTheme,
  nextEasyViewThemeMode,
  readLocalFileTheme,
  readLocalFileThemeDepth,
  readLocalProductTheme,
  readLocalThemeDepth,
  resolveThemeDepthColors,
  writeLocalFileTheme,
  writeLocalFileThemeDepth,
} from '@easyview/contracts';
import { tPreview } from './preview.i18n';

export type PreviewThemeMode = EasyViewThemeMode;

export interface PreviewThemeStorage {
  getProductTheme(): PreviewThemeMode;
  readFileTheme(relativePath: string): PreviewThemeMode | null;
  writeFileTheme(relativePath: string, mode: PreviewThemeMode): void;
  readFileThemeDepth(relativePath: string, mode: PreviewThemeMode): number;
  writeFileThemeDepth(relativePath: string, mode: PreviewThemeMode, depth: number): void;
}

export function createLocalPreviewThemeStorage(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined = typeof localStorage === 'undefined' ? null : localStorage,
  fallback: PreviewThemeMode = 'light',
): PreviewThemeStorage {
  return {
    getProductTheme: () => readLocalProductTheme(storage, fallback),
    readFileTheme: (relativePath) => readLocalFileTheme(storage, relativePath),
    writeFileTheme: (relativePath, mode) => writeLocalFileTheme(storage, relativePath, mode),
    readFileThemeDepth: (relativePath, mode) =>
      readLocalFileThemeDepth(storage, relativePath, mode)
      ?? readLocalThemeDepth(storage, mode, EASYVIEW_THEME_DEPTH_DEFAULT),
    writeFileThemeDepth: (relativePath, mode, depth) => writeLocalFileThemeDepth(storage, relativePath, mode, depth),
  };
}

export function resolvePreviewThemeMode(
  storage: PreviewThemeStorage,
  relativePath: string,
): PreviewThemeMode {
  return storage.readFileTheme(relativePath) ?? storage.getProductTheme();
}

export function cyclePreviewThemeMode(mode: PreviewThemeMode): PreviewThemeMode {
  return nextEasyViewThemeMode(mode);
}

/** Chrome tokens that must not leak the IDE theme into EasyView light/gray/dark. */
const PREVIEW_CHROME_BY_THEME: Record<PreviewThemeMode, {
  border: string;
  hoverBackground: string;
  inputBackground: string;
  groupBackground: string;
  muted: string;
}> = {
  light: {
    border: '#d0d7de',
    hoverBackground: '#eaeef2',
    inputBackground: '#ffffff',
    groupBackground: 'rgba(31, 35, 40, 0.04)',
    muted: '#656d76',
  },
  gray: {
    border: '#7a8290',
    hoverBackground: '#8b93a0',
    inputBackground: '#a8afb9',
    groupBackground: 'rgba(15, 23, 42, 0.12)',
    muted: '#4b5563',
  },
  dark: {
    border: '#3c3c3c',
    hoverBackground: '#2a2d2e',
    inputBackground: '#1e1e1e',
    groupBackground: 'rgba(148, 163, 184, 0.1)',
    muted: '#9da5b4',
  },
};

const SYNTAX_BY_VIEWER_THEME: Record<'light' | 'dark', Record<string, string>> = {
  light: {
    '--easyview-syntax-keyword': '#af00db',
    '--easyview-syntax-string': '#a31515',
    '--easyview-syntax-comment': '#008000',
    '--easyview-syntax-number': '#098658',
    '--easyview-syntax-atom': '#0000ff',
    '--easyview-syntax-property': '#001080',
    '--easyview-syntax-variable': '#001080',
    '--easyview-syntax-type': '#267f99',
    '--easyview-syntax-function': '#795e26',
    '--easyview-syntax-operator': '#24292f',
    '--easyview-syntax-meta': '#6e6e6e',
    '--easyview-syntax-tag': '#800000',
    '--easyview-syntax-attribute': '#001080',
    '--easyview-syntax-heading': '#000080',
  },
  dark: {
    '--easyview-syntax-keyword': '#c586c0',
    '--easyview-syntax-string': '#ce9178',
    '--easyview-syntax-comment': '#6a9955',
    '--easyview-syntax-number': '#b5cea8',
    '--easyview-syntax-atom': '#569cd6',
    '--easyview-syntax-property': '#9cdcfe',
    '--easyview-syntax-variable': '#9cdcfe',
    '--easyview-syntax-type': '#4ec9b0',
    '--easyview-syntax-function': '#dcdcaa',
    '--easyview-syntax-operator': '#d4d4d4',
    '--easyview-syntax-meta': '#7f848e',
    '--easyview-syntax-tag': '#569cd6',
    '--easyview-syntax-attribute': '#9cdcfe',
    '--easyview-syntax-heading': '#4fc1ff',
  },
};

export function previewThemeCssVars(
  mode: PreviewThemeMode,
  depth: number = EASYVIEW_THEME_DEPTH_DEFAULT,
): Record<string, string> {
  const colors = resolveThemeDepthColors(mode, depth);
  const chrome = PREVIEW_CHROME_BY_THEME[mode];
  const syntax = SYNTAX_BY_VIEWER_THEME[easyViewThemeToViewerTheme(mode)];
  const groupBackground = mode === 'dark'
    ? 'rgba(148, 163, 184, 0.1)'
    : mode === 'gray'
      ? 'rgba(15, 23, 42, 0.12)'
      : 'rgba(31, 35, 40, 0.04)';
  return {
    ...syntax,
    '--vscode-editor-background': colors.background,
    '--vscode-editor-foreground': colors.foreground,
    '--vscode-editorWidget-background': colors.panelBackground,
    '--vscode-editorWidget-foreground': colors.foreground,
    '--vscode-input-background': colors.inputBackground,
    '--vscode-input-foreground': colors.foreground,
    '--vscode-input-border': colors.border,
    '--vscode-panel-border': colors.border,
    '--vscode-toolbar-hoverBackground': colors.hoverBackground,
    '--easyview-preview-text-color': colors.foreground,
    '--easyview-preview-foreground': colors.foreground,
    '--easyview-preview-panel-bg': colors.panelBackground,
    '--easyview-preview-border': colors.border,
    '--easyview-preview-hover-bg': colors.hoverBackground,
    '--easyview-preview-muted': colors.muted,
    '--file-viewer-bg': colors.background,
    '--file-viewer-content-bg': colors.background,
    '--file-viewer-text': colors.foreground,
    '--file-viewer-muted': colors.muted,
    '--file-viewer-border': colors.border,
    '--file-viewer-toolbar-bg': colors.panelBackground,
    '--file-viewer-toolbar-border': colors.border,
    '--file-viewer-group-bg': groupBackground,
    '--file-viewer-group-border': colors.border,
    '--file-viewer-button-color': colors.foreground,
    '--file-viewer-button-hover-bg': colors.hoverBackground,
    '--file-viewer-button-hover-color': colors.foreground,
    '--file-viewer-button-disabled-color': colors.muted,
    '--file-viewer-input-bg': colors.inputBackground,
    '--file-viewer-input-color': colors.foreground,
    // Keep a fixed chrome fallback available for controls that still read PREVIEW_CHROME_BY_THEME.
    '--easyview-preview-chrome-border': chrome.border,
  };
}

export function previewThemeToViewerTheme(mode: PreviewThemeMode): 'light' | 'dark' {
  return easyViewThemeToViewerTheme(mode);
}

export const PREVIEW_THEME_ICONS: Record<PreviewThemeMode, string> = {
  light: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 1.2v1.8M8 13v1.8M1.2 8h1.8M13 8h1.8M3.1 3.1l1.3 1.3M11.6 11.6l1.3 1.3M12.9 3.1l-1.3 1.3M4.4 11.6l-1.3 1.3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  gray: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 2.5a5.5 5.5 0 0 1 0 11Z" fill="currentColor" stroke="none"/></svg>',
  dark: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.2 10.4A6 6 0 0 1 5.6 2.8 6 6 0 1 0 13.2 10.4Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
};

export function previewThemeTitle(mode: PreviewThemeMode): string {
  return tPreview(`theme.${mode}`);
}

/** Resolve which elements should receive preview theme tokens. */
export function resolvePreviewThemeLiftTargets(
  doc: Pick<Document, 'getElementById' | 'querySelector' | 'documentElement' | 'body'> = document,
): HTMLElement[] {
  const isolatedPreviewWebview = !doc.getElementById('desktop-root');
  const candidates = [
    ...(isolatedPreviewWebview ? [doc.documentElement, doc.body] : []),
    doc.getElementById('file-preview-root'),
    doc.querySelector('.preview-root'),
  ];
  const targets: HTMLElement[] = [];
  for (const node of candidates) {
    if (!node) continue;
    const el = node as HTMLElement;
    if (targets.includes(el)) continue;
    targets.push(el);
  }
  return targets;
}

/**
 * Scope preview theme tokens to the preview surface.
 *
 * - Extension preview webview is isolated → also paint html/body so IDE chrome
 *   cannot peek through as a left gutter strip.
 * - Desktop shares html/body with the app shell (`#desktop-root`) → never lift
 *   there; toolbar theme must stay file-preview-only.
 */
export function useLiftPreviewThemeSurface(
  themeMode: PreviewThemeMode,
  depth: number = EASYVIEW_THEME_DEPTH_DEFAULT,
): void {
  React.useEffect(() => {
    const vars = previewThemeCssVars(themeMode, depth);
    const bg = String(vars['--file-viewer-bg'] ?? '');
    const targets = resolvePreviewThemeLiftTargets();
    const previous = targets.map((el) => ({
      el,
      props: new Map(
        Object.keys(vars).map((key) => [key, el.style.getPropertyValue(key)] as const),
      ),
      background: el.style.background,
      backgroundColor: el.style.backgroundColor,
    }));
    for (const el of targets) {
      for (const [key, value] of Object.entries(vars)) {
        el.style.setProperty(key, String(value));
      }
      if (bg) {
        el.style.background = bg;
        el.style.backgroundColor = bg;
      }
    }
    return () => {
      for (const entry of previous) {
        for (const [key, value] of entry.props) {
          if (value) entry.el.style.setProperty(key, value);
          else entry.el.style.removeProperty(key);
        }
        entry.el.style.background = entry.background;
        entry.el.style.backgroundColor = entry.backgroundColor;
      }
    };
  }, [themeMode, depth]);
}
