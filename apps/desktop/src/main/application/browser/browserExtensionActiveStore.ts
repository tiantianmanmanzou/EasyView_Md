import { promises as fs } from 'node:fs';
import path from 'node:path';
import { writeFileAtomically } from '@easyview/node-runtime';

/**
 * Remembers whether the user left an extension "on" (toolbar lit / Dark Reader enabled).
 * Chromium chrome.storage alone is not enough: popup messaging may not commit, and
 * inject-style extensions (EasyClick) only keep state in memory.
 */
export class BrowserExtensionActiveStore {
  private readonly filePath: string;
  private activeByInstallId = new Map<string, boolean>();
  private loaded: Promise<void> | undefined;

  constructor(userDataPath: string) {
    this.filePath = path.join(userDataPath, 'browser-extension-active.json');
  }

  load(): Promise<void> {
    this.loaded ??= fs.readFile(this.filePath, 'utf8')
      .then((raw) => {
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        const record = parsed as { active?: unknown };
        if (!record.active || typeof record.active !== 'object' || Array.isArray(record.active)) return;
        for (const [installId, value] of Object.entries(record.active as Record<string, unknown>)) {
          if (/^[a-f0-9]{8,64}$/i.test(installId) && typeof value === 'boolean') {
            this.activeByInstallId.set(installId.toLowerCase(), value);
          }
        }
      })
      .catch(() => { this.activeByInstallId = new Map(); });
    return this.loaded;
  }

  async get(installId: string): Promise<boolean | undefined> {
    await this.load();
    return this.activeByInstallId.get(installId.toLowerCase());
  }

  async set(installId: string, active: boolean): Promise<void> {
    await this.load();
    this.activeByInstallId.set(installId.toLowerCase(), active);
    await this.persist();
  }

  async clear(installId: string): Promise<void> {
    await this.load();
    this.activeByInstallId.delete(installId.toLowerCase());
    await this.persist();
  }

  private async persist(): Promise<void> {
    const active: Record<string, boolean> = {};
    for (const [installId, value] of this.activeByInstallId) active[installId] = value;
    await writeFileAtomically(this.filePath, `${JSON.stringify({ active }, null, 2)}\n`);
  }
}

let shared: BrowserExtensionActiveStore | undefined;

export function initBrowserExtensionActiveStore(userDataPath: string): BrowserExtensionActiveStore {
  shared = new BrowserExtensionActiveStore(userDataPath);
  return shared;
}

export function browserExtensionActiveStore(): BrowserExtensionActiveStore {
  if (!shared) throw new Error('Browser extension active store is not initialized');
  return shared;
}

/** install dirs are named by installId (`userData/browser-extensions/<id>`). */
export function installIdFromExtensionPath(extensionPath: string): string | undefined {
  const base = path.basename(path.resolve(extensionPath));
  return /^[a-f0-9]{8,64}$/i.test(base) ? base.toLowerCase() : undefined;
}
