import { promises as fs } from 'node:fs';
import path from 'node:path';
import { writeFileAtomically } from '@easyview/node-runtime';
import { normalizeHistoryUrl } from './browserUrlHistoryPolicy';

export interface BrowserBookmark {
  url: string;
  title: string;
  /** Epoch ms */
  addedAt: number;
  source: 'easyview' | 'chrome' | 'edge' | 'brave' | 'chromium';
}

export type BookmarksBarVisibility = 'always' | 'never' | 'new-tab';

interface BookmarkStoreFile {
  entries?: unknown;
  hiddenUrls?: unknown;
  titleByUrl?: unknown;
  hiddenFolders?: unknown;
  folderTitleById?: unknown;
  barVisibility?: unknown;
}

const MAX_ENTRIES = 2_000;

export class BrowserBookmarkStore {
  private readonly filePath: string;
  private byUrl = new Map<string, BrowserBookmark>();
  private hiddenUrls = new Set<string>();
  private titleByUrl = new Map<string, string>();
  private hiddenFolders = new Set<string>();
  private folderTitleById = new Map<string, string>();
  private barVisibility: BookmarksBarVisibility = 'always';
  private loaded: Promise<void> | undefined;

  constructor(userDataPath: string) {
    this.filePath = path.join(userDataPath, 'browser-bookmarks.json');
  }

  load(): Promise<void> {
    this.loaded ??= fs.readFile(this.filePath, 'utf8')
      .then((raw) => {
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        const file = parsed as BookmarkStoreFile;
        const entries = file.entries;
        if (Array.isArray(entries)) {
          for (const item of entries) {
            if (!item || typeof item !== 'object') continue;
            const row = item as Partial<BrowserBookmark>;
            const url = typeof row.url === 'string' ? normalizeHistoryUrl(row.url) : null;
            if (!url) continue;
            this.byUrl.set(url, {
              url,
              title: typeof row.title === 'string' ? row.title : '',
              addedAt: typeof row.addedAt === 'number' ? row.addedAt : Date.now(),
              source: row.source === 'chrome' || row.source === 'edge' || row.source === 'brave' || row.source === 'chromium'
                ? row.source
                : 'easyview',
            });
          }
        }
        if (Array.isArray(file.hiddenUrls)) {
          for (const item of file.hiddenUrls) {
            if (typeof item !== 'string') continue;
            const url = normalizeHistoryUrl(item);
            if (url) this.hiddenUrls.add(url);
          }
        }
        if (file.titleByUrl && typeof file.titleByUrl === 'object' && !Array.isArray(file.titleByUrl)) {
          for (const [key, value] of Object.entries(file.titleByUrl as Record<string, unknown>)) {
            const url = normalizeHistoryUrl(key);
            if (url && typeof value === 'string' && value.trim()) this.titleByUrl.set(url, value.trim());
          }
        }
        if (Array.isArray(file.hiddenFolders)) {
          for (const item of file.hiddenFolders) {
            if (typeof item === 'string' && item) this.hiddenFolders.add(item);
          }
        }
        if (file.folderTitleById && typeof file.folderTitleById === 'object' && !Array.isArray(file.folderTitleById)) {
          for (const [key, value] of Object.entries(file.folderTitleById as Record<string, unknown>)) {
            if (key && typeof value === 'string' && value.trim()) this.folderTitleById.set(key, value.trim());
          }
        }
        if (file.barVisibility === 'always' || file.barVisibility === 'never' || file.barVisibility === 'new-tab') {
          this.barVisibility = file.barVisibility;
        }
      })
      .catch(() => {
        this.byUrl = new Map();
        this.hiddenUrls = new Set();
        this.titleByUrl = new Map();
        this.hiddenFolders = new Set();
        this.folderTitleById = new Map();
        this.barVisibility = 'always';
      });
    return this.loaded;
  }

  async getBarVisibility(): Promise<BookmarksBarVisibility> {
    await this.load();
    return this.barVisibility;
  }

  async setBarVisibility(visibility: BookmarksBarVisibility): Promise<BookmarksBarVisibility> {
    await this.load();
    this.barVisibility = visibility;
    await this.persist();
    return this.barVisibility;
  }

  async list(): Promise<BrowserBookmark[]> {
    await this.load();
    return [...this.byUrl.values()].sort((a, b) => a.addedAt - b.addedAt);
  }

  async has(url: string): Promise<boolean> {
    await this.load();
    const normalized = normalizeHistoryUrl(url);
    return !!normalized && this.byUrl.has(normalized);
  }

  async isUrlHidden(url: string): Promise<boolean> {
    await this.load();
    const normalized = normalizeHistoryUrl(url);
    return !!normalized && this.hiddenUrls.has(normalized);
  }

  async titleOverride(url: string): Promise<string | undefined> {
    await this.load();
    const normalized = normalizeHistoryUrl(url);
    return normalized ? this.titleByUrl.get(normalized) : undefined;
  }

  async isFolderHidden(folderId: string): Promise<boolean> {
    await this.load();
    return this.hiddenFolders.has(folderId);
  }

  async folderTitleOverride(folderId: string): Promise<string | undefined> {
    await this.load();
    return this.folderTitleById.get(folderId);
  }

  async add(url: string, title = '', source: BrowserBookmark['source'] = 'easyview'): Promise<BrowserBookmark | null> {
    await this.load();
    const normalized = normalizeHistoryUrl(url);
    if (!normalized) return null;
    const existing = this.byUrl.get(normalized);
    const next: BrowserBookmark = {
      url: normalized,
      title: title.trim() || existing?.title || this.titleByUrl.get(normalized) || normalized,
      addedAt: existing?.addedAt ?? Date.now(),
      source: existing?.source === 'easyview' ? 'easyview' : source,
    };
    if (source === 'easyview') next.source = 'easyview';
    this.byUrl.set(normalized, next);
    this.hiddenUrls.delete(normalized);
    if (title.trim()) this.titleByUrl.set(normalized, title.trim());
    await this.trimAndPersist();
    return next;
  }

  async update(
    oldUrl: string,
    next: { url: string; title: string },
  ): Promise<BrowserBookmark | null> {
    await this.load();
    const previous = normalizeHistoryUrl(oldUrl);
    const normalized = normalizeHistoryUrl(next.url);
    if (!previous || !normalized) return null;
    const title = next.title.trim() || normalized;
    const existing = this.byUrl.get(previous);
    if (existing) {
      this.byUrl.delete(previous);
      this.titleByUrl.delete(previous);
      this.hiddenUrls.delete(previous);
      const bookmark: BrowserBookmark = {
        url: normalized,
        title,
        addedAt: existing.addedAt,
        source: 'easyview',
      };
      this.byUrl.set(normalized, bookmark);
      this.titleByUrl.set(normalized, title);
      this.hiddenUrls.delete(normalized);
      await this.persist();
      return bookmark;
    }
    // Imported link: hide original URL and keep an EasyView-owned copy.
    this.hiddenUrls.add(previous);
    this.titleByUrl.delete(previous);
    const bookmark: BrowserBookmark = {
      url: normalized,
      title,
      addedAt: Date.now(),
      source: 'easyview',
    };
    this.byUrl.set(normalized, bookmark);
    this.titleByUrl.set(normalized, title);
    this.hiddenUrls.delete(normalized);
    await this.persist();
    return bookmark;
  }

  async remove(url: string): Promise<boolean> {
    await this.load();
    const normalized = normalizeHistoryUrl(url);
    if (!normalized) return false;
    let changed = false;
    if (this.byUrl.has(normalized)) {
      this.byUrl.delete(normalized);
      changed = true;
    }
    if (this.titleByUrl.has(normalized)) {
      this.titleByUrl.delete(normalized);
      changed = true;
    }
    // Hide imported copies so they leave the bar.
    if (!this.hiddenUrls.has(normalized)) {
      this.hiddenUrls.add(normalized);
      changed = true;
    }
    if (!changed) return false;
    await this.persist();
    return true;
  }

  async renameFolder(folderId: string, title: string): Promise<boolean> {
    await this.load();
    const next = title.trim();
    if (!folderId || !next) return false;
    this.folderTitleById.set(folderId, next);
    await this.persist();
    return true;
  }

  async hideFolder(folderId: string): Promise<boolean> {
    await this.load();
    if (!folderId || this.hiddenFolders.has(folderId)) return false;
    this.hiddenFolders.add(folderId);
    await this.persist();
    return true;
  }

  async clearAll(): Promise<void> {
    await this.load();
    this.byUrl = new Map();
    this.hiddenUrls = new Set();
    this.titleByUrl = new Map();
    this.hiddenFolders = new Set();
    this.folderTitleById = new Map();
    await this.persist();
  }

  private async trimAndPersist(): Promise<void> {
    if (this.byUrl.size > MAX_ENTRIES) {
      const ranked = [...this.byUrl.values()].sort((a, b) => a.addedAt - b.addedAt);
      for (const stale of ranked.slice(0, this.byUrl.size - MAX_ENTRIES)) this.byUrl.delete(stale.url);
    }
    await this.persist();
  }

  private async persist(): Promise<void> {
    const entries = [...this.byUrl.values()].sort((a, b) => a.addedAt - b.addedAt);
    const payload = {
      entries,
      hiddenUrls: [...this.hiddenUrls].sort(),
      titleByUrl: Object.fromEntries([...this.titleByUrl.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
      hiddenFolders: [...this.hiddenFolders].sort(),
      folderTitleById: Object.fromEntries([...this.folderTitleById.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
      barVisibility: this.barVisibility,
    };
    await writeFileAtomically(this.filePath, `${JSON.stringify(payload, null, 2)}\n`);
  }
}

let sharedStore: BrowserBookmarkStore | undefined;

export function initBrowserBookmarkStore(userDataPath: string): BrowserBookmarkStore {
  sharedStore = new BrowserBookmarkStore(userDataPath);
  return sharedStore;
}

export function browserBookmarkStore(): BrowserBookmarkStore {
  if (!sharedStore) throw new Error('BrowserBookmarkStore is not initialized');
  return sharedStore;
}
