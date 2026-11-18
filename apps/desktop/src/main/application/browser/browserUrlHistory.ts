import type { OperationResult } from '@easyview/contracts';
import { success } from '../host/desktopRuntime';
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

export async function suggestBrowserUrls(query: string, limit = 12): Promise<OperationResult<BrowserHistoryEntry[]>> {
  const [local, imported] = await Promise.all([
    browserUrlHistoryStore().list(),
    loadLocalBrowserHistory().catch(() => [] as BrowserHistoryEntry[]),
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
  return success(suggestFromHistory([...byUrl.values()], query, limit));
}

export async function refreshLocalBrowserHistory(): Promise<OperationResult<number>> {
  const entries = await loadLocalBrowserHistory(true);
  return success(entries.length);
}
