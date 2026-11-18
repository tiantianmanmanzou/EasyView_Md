import { promises as fs } from 'node:fs';
import path from 'node:path';
import { writeFileAtomically } from '@easyview/node-runtime';
import {
  mergeHistoryEntries,
  normalizeHistoryUrl,
  type BrowserHistoryEntry,
} from './browserUrlHistoryPolicy';

const MAX_ENTRIES = 2_000;

export class BrowserUrlHistoryStore {
  private readonly filePath: string;
  private byUrl = new Map<string, BrowserHistoryEntry>();
  private loaded: Promise<void> | undefined;

  constructor(userDataPath: string) {
    this.filePath = path.join(userDataPath, 'browser-url-history.json');
  }

  load(): Promise<void> {
    this.loaded ??= fs.readFile(this.filePath, 'utf8')
      .then((raw) => {
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        const entries = (parsed as { entries?: unknown }).entries;
        if (!Array.isArray(entries)) return;
        for (const item of entries) {
          if (!item || typeof item !== 'object') continue;
          const row = item as Partial<BrowserHistoryEntry>;
          const url = typeof row.url === 'string' ? normalizeHistoryUrl(row.url) : null;
          if (!url) continue;
          this.byUrl.set(url, {
            url,
            title: typeof row.title === 'string' ? row.title : '',
            visitCount: typeof row.visitCount === 'number' && row.visitCount > 0 ? row.visitCount : 1,
            lastVisitAt: typeof row.lastVisitAt === 'number' ? row.lastVisitAt : Date.now(),
            source: row.source === 'easyview' ? 'easyview' : 'easyview',
          });
        }
      })
      .catch(() => { this.byUrl = new Map(); });
    return this.loaded;
  }

  async list(): Promise<BrowserHistoryEntry[]> {
    await this.load();
    return [...this.byUrl.values()];
  }

  async clear(): Promise<void> {
    await this.load();
    this.byUrl.clear();
    await this.persist();
  }

  async recordVisit(url: string, title = ''): Promise<BrowserHistoryEntry | null> {
    await this.load();
    const normalized = normalizeHistoryUrl(url);
    if (!normalized) return null;
    const next = mergeHistoryEntries(this.byUrl.get(normalized), {
      url: normalized,
      title,
      lastVisitAt: Date.now(),
      source: 'easyview',
      visitCount: 1,
    });
    this.byUrl.set(normalized, next);
    if (this.byUrl.size > MAX_ENTRIES) {
      const ranked = [...this.byUrl.values()].sort((a, b) => a.lastVisitAt - b.lastVisitAt);
      for (const stale of ranked.slice(0, this.byUrl.size - MAX_ENTRIES)) this.byUrl.delete(stale.url);
    }
    await this.persist();
    return next;
  }

  private async persist(): Promise<void> {
    const entries = [...this.byUrl.values()].sort((a, b) => b.lastVisitAt - a.lastVisitAt);
    await writeFileAtomically(this.filePath, `${JSON.stringify({ entries }, null, 2)}\n`);
  }
}

let sharedStore: BrowserUrlHistoryStore | undefined;

export function initBrowserUrlHistoryStore(userDataPath: string): BrowserUrlHistoryStore {
  sharedStore = new BrowserUrlHistoryStore(userDataPath);
  return sharedStore;
}

export function browserUrlHistoryStore(): BrowserUrlHistoryStore {
  if (!sharedStore) throw new Error('Browser URL history store is not initialized');
  return sharedStore;
}
