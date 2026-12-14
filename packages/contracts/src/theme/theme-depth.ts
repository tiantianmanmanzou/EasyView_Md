import type { EasyViewThemeMode } from './product-theme';

export const EASYVIEW_THEME_DEPTH_DEFAULT = 0.5;

/** Product / MD shared depth key (one value per light|gray|dark). */
export const themeDepthStorageKey = (mode: EasyViewThemeMode): string => `mdpre-zalman-theme-depth-${mode}`;

export const EASYVIEW_THEME_DEPTH_LEGACY_STORAGE_KEY = 'mdpre-zalman-theme-depth';

export const EASYVIEW_PREVIEW_FILE_THEME_DEPTH_PREFIX = 'easyview.preview.fileThemeDepth:';

export function previewFileThemeDepthStorageKey(relativePath: string, mode: EasyViewThemeMode): string {
  return `${EASYVIEW_PREVIEW_FILE_THEME_DEPTH_PREFIX}${mode}:${relativePath}`;
}

export function clampThemeDepth(value: number): number {
  return Math.max(0, Math.min(1, value));
}

type RgbTuple = [number, number, number];

/** Per-mode bg/fg anchors at depth 0 (top), 0.5 (default), 1 (deep). */
const THEME_DEPTH_AXIS: Record<EasyViewThemeMode, { bg: [string, string, string]; fg: [string, string, string] }> = {
  light: {
    bg: ['#ffffff', '#ffffff', '#8b929e'],
    fg: ['#050608', '#1f2328', '#f3f5f7'],
  },
  gray: {
    bg: ['#e4e7ec', '#b0b6c0', '#5c6470'],
    fg: ['#020304', '#050608', '#f5f6f8'],
  },
  dark: {
    bg: ['#3c3c3c', '#1e1e1e', '#0a0a0a'],
    fg: ['#9a9a9a', '#d4d4d4', '#ffffff'],
  },
};

function parseHexColor(hex: string): RgbTuple {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHex([r, g, b]: RgbTuple): string {
  return `#${[r, g, b]
    .map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'))
    .join('')}`;
}

function lerpRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function lerpHex(a: string, b: string, t: number): string {
  return rgbToHex(lerpRgb(parseHexColor(a), parseHexColor(b), t));
}

function axisLerp(low: string, mid: string, high: string, depth: number): string {
  if (depth <= 0.5) return lerpHex(low, mid, depth / 0.5);
  return lerpHex(mid, high, (depth - 0.5) / 0.5);
}

function mixHex(a: string, b: string, amountTowardB: number): string {
  return lerpHex(a, b, amountTowardB);
}

export interface ThemeDepthColors {
  background: string;
  foreground: string;
  panelBackground: string;
  inputBackground: string;
  border: string;
  hoverBackground: string;
  muted: string;
  icon: string;
  selection: string;
  placeholder: string;
  codeBlock: string;
  scrollbar: string;
  scrollbarHover: string;
  scrollbarActive: string;
  listActive: string;
}

/** Resolve light/gray/dark surface colors for a theme-depth slider position. */
export function resolveThemeDepthColors(mode: EasyViewThemeMode, depth: number): ThemeDepthColors {
  const axis = THEME_DEPTH_AXIS[mode];
  const t = clampThemeDepth(depth);
  const background = axisLerp(axis.bg[0], axis.bg[1], axis.bg[2], t);
  const foreground = axisLerp(axis.fg[0], axis.fg[1], axis.fg[2], t);
  return {
    background,
    foreground,
    panelBackground: mixHex(background, foreground, 0.1),
    inputBackground: mixHex(background, foreground, 0.06),
    border: mixHex(background, foreground, 0.28),
    hoverBackground: mixHex(background, foreground, 0.12),
    muted: mixHex(foreground, background, 0.38),
    icon: mixHex(foreground, background, 0.22),
    selection: mixHex(background, foreground, 0.18),
    placeholder: mixHex(mixHex(foreground, background, 0.38), background, 0.15),
    codeBlock: mixHex(background, foreground, 0.1),
    scrollbar: `${mixHex(foreground, background, 0.55)}66`,
    scrollbarHover: `${mixHex(foreground, background, 0.45)}99`,
    scrollbarActive: `${mixHex(foreground, background, 0.35)}b3`,
    listActive: mixHex(background, '#0969da', 0.35),
  };
}

export function readLocalThemeDepth(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  mode: EasyViewThemeMode,
  fallback = EASYVIEW_THEME_DEPTH_DEFAULT,
): number {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(themeDepthStorageKey(mode));
    if (raw !== null && raw.trim() !== '' && Number.isFinite(Number(raw))) return clampThemeDepth(Number(raw));
    const legacy = storage.getItem(EASYVIEW_THEME_DEPTH_LEGACY_STORAGE_KEY);
    if (legacy !== null && legacy.trim() !== '' && Number.isFinite(Number(legacy))) return clampThemeDepth(Number(legacy));
  } catch {
    // Storage may be unavailable.
  }
  return fallback;
}

export function writeLocalThemeDepth(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  mode: EasyViewThemeMode,
  depth: number,
): void {
  if (!storage) return;
  try {
    storage.setItem(themeDepthStorageKey(mode), String(clampThemeDepth(depth)));
  } catch {
    // Ignore quota / private-mode failures.
  }
}

export function readLocalFileThemeDepth(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  relativePath: string,
  mode: EasyViewThemeMode,
): number | null {
  if (!storage || !relativePath) return null;
  try {
    const raw = storage.getItem(previewFileThemeDepthStorageKey(relativePath, mode));
    if (raw !== null && raw.trim() !== '' && Number.isFinite(Number(raw))) return clampThemeDepth(Number(raw));
  } catch {
    // Storage may be unavailable.
  }
  return null;
}

export function writeLocalFileThemeDepth(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  relativePath: string,
  mode: EasyViewThemeMode,
  depth: number,
): void {
  if (!storage || !relativePath) return;
  try {
    storage.setItem(previewFileThemeDepthStorageKey(relativePath, mode), String(clampThemeDepth(depth)));
  } catch {
    // Ignore quota / private-mode failures.
  }
}

/** Normalize wheel/trackpad deltas into a small depth step (positive = deeper). */
export function themeDepthDeltaFromWheel(deltaY: number, deltaX = 0): number {
  const delta = deltaY !== 0 ? deltaY : deltaX;
  return Math.max(-0.1, Math.min(0.1, delta / 480));
}
