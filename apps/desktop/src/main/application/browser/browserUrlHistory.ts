import type { OperationResult } from '@easyview/contracts';
import { success } from '../host/desktopRuntime';
import {
  listBrowserBookmarks,
  type BrowserBookmarkNode,
} from './browserBookmarks';
import { suggestFromHistory, type BrowserHistoryEntry } from './browserUrlHistoryPolicy';
import { browserUrlHistoryStore } from './browserUrlHistoryStore';
import { loadLocalBrowserHistory } from './localBrowserHistory';

export async function recordBrowserUrlVisit(url: string, title = ''): Promise<void> {
  try {
    await browserUrlHistoryStore().recordVisit(url, title);
  } catch (error) {
    console.warn('[EasyView_Md] Failed to record browser URL history:', error);
  }
}

function collectBookmarkLinks(nodes: readonly BrowserBookmarkNode[], into: BrowserHistoryEntry[]): void {
  for (const node of nodes) {
    if (node.kind === 'link') {
      into.push({
        url: node.url,
        title: node.title,
        visitCount: 3,
        lastVisitAt: node.addedAt ?? 0,
        source: 'bookmark',
      });
      continue;
    }
    collectBookmarkLinks(node.children, into);
  }
}

export async function suggestBrowserUrls(query: string, limit = 12): Promise<OperationResult<BrowserHistoryEntry[]>> {
  const [local, imported, bookmarks] = await Promise.all([
    browserUrlHistoryStore().list(),
    loadLocalBrowserHistory().catch(() => [] as BrowserHistoryEntry[]),
    listBrowserBookmarks().catch(() => null),
  ]);
  const byUrl = new Map<string, BrowserHistoryEntry>();
  for (const entry of imported) byUrl.set(entry.url, entry);
  for (const entry of local) {
    const previous = byUrl.get(entry.url);
    byUrl.set(entry.url, previous
      ? {
          ...entry,
          visitCount: entry.visitCount + previous.visitCount,
          lastVisitAt: Math.max(entry.lastVisitAt, previous.lastVisitAt),
          title: entry.title || previous.title,
          source: 'easyview',
        }
      : entry);
  }
  if (bookmarks?.ok) {
    const links: BrowserHistoryEntry[] = [];
    collectBookmarkLinks(bookmarks.value.items, links);
    collectBookmarkLinks(bookmarks.value.otherItems, links);
    for (const entry of links) {
      const previous = byUrl.get(entry.url);
      if (!previous) {
        byUrl.set(entry.url, entry);
        continue;
      }
      // Prefer bookmark label when history title is empty; keep visit signals from history.
      byUrl.set(entry.url, {
        ...previous,
        title: previous.title || entry.title,
        source: previous.source === 'easyview' ? previous.source : 'bookmark',
        visitCount: Math.max(previous.visitCount, entry.visitCount),
        lastVisitAt: Math.max(previous.lastVisitAt, entry.lastVisitAt),
      });
    }
  }
  return success(suggestFromHistory([...byUrl.values()], query, limit));
}

export async function refreshLocalBrowserHistory(): Promise<OperationResult<number>> {
  const entries = await loadLocalBrowserHistory(true);
  return success(entries.length);
}
