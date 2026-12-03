import { describe, expect, it } from 'vitest';
import {
  chromeTimeToEpochMs,
  mergeHistoryEntries,
  normalizeHistoryUrl,
  suggestFromHistory,
} from './browserUrlHistoryPolicy';

describe('browser URL history policy', () => {
  it('keeps http(s)/file URLs and drops blank pages', () => {
    expect(normalizeHistoryUrl('https://Example.com/a')).toBe('https://example.com/a');
    expect(normalizeHistoryUrl('about:blank')).toBeNull();
    expect(normalizeHistoryUrl('javascript:alert(1)')).toBeNull();
  });

  it('merges visit counts and prefers newer timestamps', () => {
    const merged = mergeHistoryEntries(
      { url: 'https://a.test/', title: 'A', visitCount: 2, lastVisitAt: 10, source: 'chrome' },
      { url: 'https://a.test/', title: 'A2', lastVisitAt: 20, source: 'easyview', visitCount: 1 },
    );
    expect(merged).toMatchObject({ visitCount: 3, lastVisitAt: 20, source: 'easyview', title: 'A2' });
  });

  it('ranks prefix matches ahead of substring matches', () => {
    const suggestions = suggestFromHistory([
      { url: 'https://news.example/x', title: 'News', visitCount: 50, lastVisitAt: Date.now(), source: 'chrome' },
      { url: 'https://example.com/', title: 'Example', visitCount: 2, lastVisitAt: Date.now(), source: 'easyview' },
    ], 'example', 5);
    expect(suggestions[0]?.url).toBe('https://example.com/');
  });

  it('keeps bookmark matches competitive with history', () => {
    const suggestions = suggestFromHistory([
      { url: 'https://other.test/lo', title: 'Other', visitCount: 1, lastVisitAt: Date.now(), source: 'chrome' },
      { url: 'https://bookmark.test/lo', title: 'Local docs', visitCount: 3, lastVisitAt: Date.now(), source: 'bookmark' },
    ], 'lo', 5);
    expect(suggestions[0]?.source).toBe('bookmark');
  });

  it('converts Chrome time to epoch ms', () => {
    expect(chromeTimeToEpochMs(0)).toBe(0);
    expect(chromeTimeToEpochMs(13_292_899_861_000_000)).toBeGreaterThan(1_600_000_000_000);
  });
});
