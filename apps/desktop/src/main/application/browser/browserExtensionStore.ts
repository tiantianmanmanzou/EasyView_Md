import { promises as fs } from 'node:fs';
import path from 'node:path';
import { writeFileAtomically } from '@easyview/node-runtime';
import { resolveExtensionRoot } from './browserExtensionPolicy';

const MAX_EXTENSIONS = 20;

/** Absolute paths of unpacked Chrome/Chromium extensions for the built-in browser. */
export class BrowserExtensionStore {
  private readonly filePath: string;
  private paths: string[] = [];
  private loaded: Promise<void> | undefined;

  constructor(userDataPath: string) {
    this.filePath = path.join(userDataPath, 'browser-extensions.json');
  }

  load(): Promise<void> {
    this.loaded ??= fs.readFile(this.filePath, 'utf8')
      .then((raw) => {
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        const list = (parsed as { paths?: unknown }).paths;
        if (!Array.isArray(list)) return;
        this.paths = list
          .filter((value): value is string => typeof value === 'string' && path.isAbsolute(value))
          .map((value) => resolveExtensionRoot(value) ?? value)
          .filter((value, index, all) => all.indexOf(value) === index)
          .slice(0, MAX_EXTENSIONS);
      })
      .catch(() => { this.paths = []; });
    return this.loaded;
  }

  async list(): Promise<string[]> {
    await this.load();
    return [...this.paths];
  }

  async remember(extensionRoot: string): Promise<string[]> {
    await this.load();
    const root = resolveExtensionRoot(extensionRoot) ?? path.resolve(extensionRoot);
    this.paths = [root, ...this.paths.filter((value) => value !== root)].slice(0, MAX_EXTENSIONS);
    await this.persist();
    return [...this.paths];
  }

  async forget(extensionRoot: string): Promise<string[]> {
    await this.load();
    const root = resolveExtensionRoot(extensionRoot) ?? path.resolve(extensionRoot);
    this.paths = this.paths.filter((value) => value !== root);
    await this.persist();
    return [...this.paths];
  }

  private async persist(): Promise<void> {
    await writeFileAtomically(this.filePath, `${JSON.stringify({ paths: this.paths }, null, 2)}\n`);
  }
}

let sharedStore: BrowserExtensionStore | undefined;

export function initBrowserExtensionStore(userDataPath: string): BrowserExtensionStore {
  sharedStore = new BrowserExtensionStore(userDataPath);
  return sharedStore;
}

export function browserExtensionStore(): BrowserExtensionStore {
  if (!sharedStore) throw new Error('Browser extension store is not initialized');
  return sharedStore;
}
