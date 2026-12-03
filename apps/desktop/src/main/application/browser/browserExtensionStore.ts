import { createHash } from 'node:crypto';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { writeFileAtomically } from '@easyview/node-runtime';
import { resolveExtensionRoot } from './browserExtensionPolicy';

const MAX_EXTENSIONS = 20;

interface StoredExtension {
  /** Stable folder name under userData/browser-extensions — never changes once assigned. */
  installId: string;
  /** Absolute path the user originally picked (for display / re-sync). */
  sourcePath: string;
}

/**
 * Remembers unpacked extensions and materializes each into a stable userData
 * folder so Chromium keeps the same extension id (and chrome.storage) across
 * launches even if the original Downloads path moves.
 */
export class BrowserExtensionStore {
  private readonly filePath: string;
  private readonly extensionsRoot: string;
  private extensions: StoredExtension[] = [];
  private loaded: Promise<void> | undefined;

  constructor(private readonly userDataPath: string) {
    this.filePath = path.join(userDataPath, 'browser-extensions.json');
    this.extensionsRoot = path.join(userDataPath, 'browser-extensions');
  }

  load(): Promise<void> {
    this.loaded ??= fs.readFile(this.filePath, 'utf8')
      .then(async (raw) => {
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        const record = parsed as { paths?: unknown; extensions?: unknown };
        if (Array.isArray(record.extensions)) {
          this.extensions = record.extensions
            .map((item) => normalizeStored(item))
            .filter((item): item is StoredExtension => item !== null)
            .filter((item, index, all) => all.findIndex((other) => other.installId === item.installId) === index)
            .slice(0, MAX_EXTENSIONS);
          return;
        }
        // Migrate legacy `{ paths: string[] }` into stable install directories.
        // Call materializeLoaded — not materialize — so we do not re-enter await this.load()
        // while this.loaded is still pending (that deadlocks startup before any window).
        if (Array.isArray(record.paths)) {
          for (const value of record.paths) {
            if (typeof value !== 'string' || !path.isAbsolute(value)) continue;
            await this.materializeLoaded(value, { refresh: false }).catch((error) => {
              console.warn('[EasyView_Md] Failed to migrate browser extension:', value, error);
            });
          }
          await this.persist();
        }
      })
      .catch(() => { this.extensions = []; });
    return this.loaded;
  }

  /** Absolute install directories currently on disk (what session.loadExtension should use). */
  async list(): Promise<string[]> {
    return (await this.listEntries()).map((entry) => entry.installPath);
  }

  /** Install path + original source path (needed to migrate chrome.storage across id changes). */
  async listEntries(): Promise<Array<{ installPath: string; sourcePath: string }>> {
    await this.load();
    return this.extensions
      .map((item) => ({
        installPath: this.installPath(item.installId),
        sourcePath: item.sourcePath,
      }))
      .filter((entry) => existsSync(path.join(entry.installPath, 'manifest.json')));
  }

  async remember(extensionRoot: string): Promise<string[]> {
    await this.load();
    await this.materializeLoaded(extensionRoot, { refresh: true });
    await this.persist();
    return this.list();
  }

  async forget(extensionRoot: string): Promise<string[]> {
    await this.load();
    const resolved = await resolveCanonicalRoot(extensionRoot);
    const installPath = path.resolve(extensionRoot);
    const next: StoredExtension[] = [];
    for (const item of this.extensions) {
      const installed = this.installPath(item.installId);
      const sameSource = resolved !== null && path.resolve(item.sourcePath) === resolved;
      const sameInstall = installed === installPath || (resolved !== null && installed === resolved);
      if (!sameSource && !sameInstall) {
        next.push(item);
        continue;
      }
      await fs.rm(installed, { recursive: true, force: true }).catch(() => undefined);
    }
    this.extensions = next;
    await this.persist();
    return this.list();
  }

  private installPath(installId: string): string {
    return path.join(this.extensionsRoot, installId);
  }

  /** Copy one unpacked extension into userData. Caller must already have awaited load(). */
  private async materializeLoaded(
    extensionRoot: string,
    options: { refresh: boolean },
  ): Promise<void> {
    const root = await resolveCanonicalRoot(extensionRoot);
    if (!root) return;
    const existing = this.extensions.find((item) => path.resolve(item.sourcePath) === root);
    const installId = existing?.installId ?? createHash('sha256').update(root).digest('hex').slice(0, 16);
    const destination = this.installPath(installId);
    await fs.mkdir(this.extensionsRoot, { recursive: true });
    const alreadyInstalled = existsSync(path.join(destination, 'manifest.json'));
    // Same destination path ⇒ same Chromium extension id ⇒ chrome.storage survives.
    // Skip wipe/copy on migration when already installed; explicit remember() may refresh files.
    if (!alreadyInstalled || options.refresh) {
      if (alreadyInstalled) {
        await fs.rm(destination, { recursive: true, force: true }).catch(() => undefined);
      }
      await fs.cp(root, destination, { recursive: true, dereference: true });
    }
    this.extensions = [
      { installId, sourcePath: root },
      ...this.extensions.filter((item) => item.installId !== installId),
    ].slice(0, MAX_EXTENSIONS);
  }

  private async persist(): Promise<void> {
    await writeFileAtomically(
      this.filePath,
      `${JSON.stringify({ extensions: this.extensions }, null, 2)}\n`,
    );
  }
}

function normalizeStored(value: unknown): StoredExtension | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as { installId?: unknown; sourcePath?: unknown };
  if (typeof record.installId !== 'string' || !/^[a-f0-9]{8,64}$/i.test(record.installId)) return null;
  if (typeof record.sourcePath !== 'string' || !path.isAbsolute(record.sourcePath)) return null;
  return { installId: record.installId.toLowerCase(), sourcePath: path.resolve(record.sourcePath) };
}

async function resolveCanonicalRoot(candidate: string): Promise<string | null> {
  const resolved = resolveExtensionRoot(candidate);
  if (!resolved) return null;
  try {
    return await fs.realpath(resolved);
  } catch {
    return path.resolve(resolved);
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
