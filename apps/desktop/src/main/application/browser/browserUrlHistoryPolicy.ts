export interface BrowserHistoryEntry {
  url: string;
  title: string;
  visitCount: number;
  /** Epoch ms */
  lastVisitAt: number;
  source: 'easyview' | 'chrome' | 'edge' | 'brave' | 'safari' | 'chromium' | 'bookmark';
}

export function normalizeHistoryUrl(url: string): string | null {
  const value = url.trim();
  if (!value || value === 'about:blank') return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'file:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function mergeHistoryEntries(
  existing: BrowserHistoryEntry | undefined,
  next: Omit<BrowserHistoryEntry, 'visitCount'> & { visitCount?: number },
): BrowserHistoryEntry {
  if (!existing) {
    return {
      url: next.url,
      title: next.title,
      visitCount: next.visitCount ?? 1,
      lastVisitAt: next.lastVisitAt,
      source: next.source,
    };
  }
  return {
    url: next.url,
    title: next.title.trim() || existing.title,
    visitCount: existing.visitCount + (next.visitCount ?? 1),
    lastVisitAt: Math.max(existing.lastVisitAt, next.lastVisitAt),
    source: existing.source === 'easyview' || next.source === 'easyview' ? 'easyview' : next.source,
  };
}

/** Rank suggestions: prefix matches first, then substring; prefer higher visits / fresher. */
export function suggestFromHistory(
  entries: readonly BrowserHistoryEntry[],
  query: string,
  limit = 12,
): BrowserHistoryEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return [...entries]
      .sort((a, b) => b.lastVisitAt - a.lastVisitAt || b.visitCount - a.visitCount)
      .slice(0, limit);
  }
  const scored: Array<{ entry: BrowserHistoryEntry; score: number }> = [];
  for (const entry of entries) {
    const hay = `${entry.url} ${entry.title}`.toLowerCase();
    const url = entry.url.toLowerCase();
    let score = 0;
    if (url.startsWith(needle) || url.includes(`://${needle}`) || url.includes(`www.${needle}`)) score = 300;
    else if (entry.title.toLowerCase().startsWith(needle)) score = 220;
    else if (hay.includes(needle)) score = 100;
    else continue;
    score += Math.min(80, entry.visitCount);
    score += Math.min(40, Math.floor((Date.now() - entry.lastVisitAt) / -86_400_000) + 40);
    if (entry.source === 'bookmark') score += 50;
    else if (entry.source === 'easyview') score += 15;
    scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || b.entry.lastVisitAt - a.entry.lastVisitAt)
    .slice(0, limit)
    .map((item) => item.entry);
}

/** Chrome/Edge store UTC microseconds since 1601-01-01. */
export function chromeTimeToEpochMs(chromeTime: number): number {
  if (!Number.isFinite(chromeTime) || chromeTime <= 0) return 0;
  return Math.round(chromeTime / 1000 - 11_644_473_600_000);
}
