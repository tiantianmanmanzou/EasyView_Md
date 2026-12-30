export const TERMINAL_PANEL_WIDTH_STORAGE_KEY = 'easyview-desktop-terminal-width';
export const TERMINAL_PANEL_MIN_WIDTH = 280;
export const TERMINAL_PANEL_DEFAULT_WIDTH = 360;
/** Persist only rejects corrupt values; the live drag/restore cap is the window-based max. */
export const TERMINAL_PANEL_WIDTH_SANITY_MAX = 8000;

export function terminalPanelMaxWidth(innerWidth: number, minWidth = TERMINAL_PANEL_MIN_WIDTH): number {
  return Math.max(minWidth, Math.floor(innerWidth * 0.7));
}

export function clampTerminalPanelWidth(width: number, innerWidth: number): number {
  return Math.max(TERMINAL_PANEL_MIN_WIDTH, Math.min(terminalPanelMaxWidth(innerWidth), Math.round(width)));
}

export function loadTerminalPanelWidth(
  storage: Pick<Storage, 'getItem'>,
  innerWidth: number,
  fallback = TERMINAL_PANEL_DEFAULT_WIDTH,
): number {
  try {
    const raw = storage.getItem(TERMINAL_PANEL_WIDTH_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed)) {
      const sane = Math.max(TERMINAL_PANEL_MIN_WIDTH, Math.min(TERMINAL_PANEL_WIDTH_SANITY_MAX, Math.round(parsed)));
      return clampTerminalPanelWidth(sane, innerWidth);
    }
  } catch {
    // Ignore storage read errors.
  }
  return clampTerminalPanelWidth(fallback, innerWidth);
}

export function saveTerminalPanelWidth(storage: Pick<Storage, 'setItem'>, width: number): void {
  try {
    const sane = Math.max(TERMINAL_PANEL_MIN_WIDTH, Math.min(TERMINAL_PANEL_WIDTH_SANITY_MAX, Math.round(width)));
    storage.setItem(TERMINAL_PANEL_WIDTH_STORAGE_KEY, String(sane));
  } catch {
    // Ignore storage write errors.
  }
}
