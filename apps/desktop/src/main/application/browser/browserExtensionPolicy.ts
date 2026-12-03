import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export interface BrowserExtensionManifestInfo {
  root: string;
  name: string;
  version: string;
  manifestVersion: number;
  /** Absolute path to a toolbar/action icon, if present. */
  iconPath?: string;
  /** Lit/active toolbar icon (e.g. EasyClick visbug-active-32.png), if present. */
  activeIconPath?: string;
  /**
   * Relative scripts used only for toolbar-click simulation (e.g. EasyClick).
   * Must not fall back to content_scripts — those run on navigation, not on icon click.
   */
  actionInjectScripts: string[];
  /** Relative popup HTML from action.default_popup / browser_action.default_popup. */
  actionPopup?: string;
  hasAction: boolean;
}

/** Derive the common “*-active-N.png” companion from a default toolbar icon path. */
export function resolveActiveIconPath(iconPath: string | undefined): string | undefined {
  if (!iconPath) return undefined;
  const dir = path.dirname(iconPath);
  const base = path.basename(iconPath);
  const sized = base.replace(/-(\d+)(\.[A-Za-z0-9]+)$/, '-active-$1$2');
  if (sized !== base) {
    const candidate = path.join(dir, sized);
    if (existsSync(candidate)) return candidate;
  }
  const ext = path.extname(base);
  const stem = path.basename(base, ext);
  const companion = path.join(dir, `${stem}-active${ext}`);
  return existsSync(companion) ? companion : undefined;
}

/** Prefer a folder that already has manifest.json; otherwise accept `<dir>/extension`. */
export function resolveExtensionRoot(candidate: string): string | null {
  const root = path.resolve(candidate);
  if (existsSync(path.join(root, 'manifest.json'))) return root;
  const nested = path.join(root, 'extension');
  if (existsSync(path.join(nested, 'manifest.json'))) return nested;
  return null;
}

function pickIconRelative(icons: unknown): string | undefined {
  if (!icons || typeof icons !== 'object' || Array.isArray(icons)) return undefined;
  const map = icons as Record<string, unknown>;
  for (const size of ['32', '48', '16', '64', '128']) {
    const value = map[size];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  for (const value of Object.values(map)) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

/** Toolbar-click inject only — never treat content_scripts as an action click. */
function collectActionInjectScripts(root: string): string[] {
  for (const relative of ['toolbar/inject.js', 'toolbar/bundle.js']) {
    if (existsSync(path.join(root, relative))) return [relative];
  }
  return [];
}

function readActionPopup(root: string, action: Record<string, unknown> | undefined): string | undefined {
  const popup = action?.default_popup;
  if (typeof popup !== 'string' || !popup.trim()) return undefined;
  const relative = popup.trim().replace(/^\//, '');
  return existsSync(path.join(root, relative)) ? relative : undefined;
}

export function readExtensionManifest(root: string): BrowserExtensionManifestInfo | null {
  const resolved = resolveExtensionRoot(root);
  if (!resolved) return null;
  try {
    const raw = JSON.parse(readFileSync(path.join(resolved, 'manifest.json'), 'utf8')) as Record<string, unknown>;
    if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
    if (typeof raw.version !== 'string' || !raw.version.trim()) return null;
    if (typeof raw.manifest_version !== 'number' || raw.manifest_version < 2) return null;
    const action = raw.action && typeof raw.action === 'object' ? raw.action as Record<string, unknown> : undefined;
    const browserAction = raw.browser_action && typeof raw.browser_action === 'object'
      ? raw.browser_action as Record<string, unknown>
      : undefined;
    const iconRelative = pickIconRelative(action?.default_icon)
      ?? pickIconRelative(browserAction?.default_icon)
      ?? pickIconRelative(raw.icons);
    const iconPath = iconRelative && existsSync(path.join(resolved, iconRelative))
      ? path.join(resolved, iconRelative)
      : undefined;
    const actionPopup = readActionPopup(resolved, action) ?? readActionPopup(resolved, browserAction);
    const actionInjectScripts = collectActionInjectScripts(resolved);
    return {
      root: resolved,
      name: raw.name.trim(),
      version: raw.version.trim(),
      manifestVersion: raw.manifest_version,
      iconPath,
      activeIconPath: resolveActiveIconPath(iconPath),
      actionInjectScripts,
      actionPopup,
      hasAction: !!(action || browserAction) || actionInjectScripts.length > 0 || !!actionPopup,
    };
  } catch {
    return null;
  }
}
