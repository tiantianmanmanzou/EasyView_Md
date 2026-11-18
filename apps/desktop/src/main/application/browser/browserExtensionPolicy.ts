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
  /** Relative script paths useful for simulating an action click (e.g. toolbar/inject.js). */
  actionInjectScripts: string[];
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

/** Prefer a dedicated toolbar inject script; otherwise the first content_scripts entry. */
function collectActionInjectScripts(root: string, raw: Record<string, unknown>): string[] {
  for (const relative of ['toolbar/inject.js', 'inject.js', 'content.js', 'content_script.js']) {
    if (existsSync(path.join(root, relative))) return [relative];
  }
  const contentScripts = raw.content_scripts;
  if (Array.isArray(contentScripts)) {
    for (const entry of contentScripts) {
      if (!entry || typeof entry !== 'object') continue;
      const js = (entry as { js?: unknown }).js;
      if (!Array.isArray(js)) continue;
      for (const file of js) {
        if (typeof file === 'string' && file.trim() && existsSync(path.join(root, file))) {
          return [file.trim()];
        }
      }
    }
  }
  return [];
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
    return {
      root: resolved,
      name: raw.name.trim(),
      version: raw.version.trim(),
      manifestVersion: raw.manifest_version,
      iconPath,
      activeIconPath: resolveActiveIconPath(iconPath),
      actionInjectScripts: collectActionInjectScripts(resolved, raw),
      hasAction: !!(action || browserAction),
    };
  } catch {
    return null;
  }
}
