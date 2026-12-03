/**
 * Window ownership model (aligned with VS Code main + auxiliary windows):
 * - Primary (`main-window`) ↔ `userData/desktop-state.json` (workbench tabs + bounds).
 * - `editorOnly` tear-offs match VS Code auxiliary windows: owned by the primary,
 *   no startup welcome of their own, same-display restore; EasyView primary welcome
 *   gates when they reopen (「继续上次的工作」). Closing primary closes them (stores +
 *   roster kept); closing a tear-off alone discards that window (tabs do not merge back).
 * - Full Cmd+N workbench windows are independent (own `windows/<id>/` store).
 * - `window-session.json` is only the roster of non-primary windows open at last quit.
 * Tabs never share stores across windows; a moved tab leaves the source store.
 */
export const PRIMARY_WINDOW_CONTEXT_ID = 'main-window';
