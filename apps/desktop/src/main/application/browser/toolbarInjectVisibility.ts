/**
 * Visibility for VisBug/EasyClick-style floating toolbars (`localStorage.visbug_visible`).
 * `revealToolbar: true` — user clicked the extension icon to turn on (force show).
 * `revealToolbar: false` — navigation restore; keep collapsed/hidden if the page origin already stored that.
 */
export function buildToolbarVisibilityScript(revealToolbar: boolean): string {
  if (revealToolbar) {
    return [
      'try { localStorage.setItem("visbug_visible", "true"); } catch (e) {}',
      'if (node) node.style.setProperty("display", "block", "important");',
    ].join('\n  ');
  }
  return [
    'try { if (localStorage.getItem("visbug_visible") === null) localStorage.setItem("visbug_visible", "true"); } catch (e) {}',
    'const visible = (() => { try { return localStorage.getItem("visbug_visible") !== "false"; } catch (e) { return true; } })();',
    'if (node) node.style.setProperty("display", visible ? "block" : "none", "important");',
  ].join('\n  ');
}
