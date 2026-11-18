/**
 * Read-only import of URL history from local Chromium browsers and Safari.
 * Copies the History DB first because Chrome locks the live file.
 * Does not import cookies/passwords (Keychain-encrypted; not attachable as a full profile).
 */

import { execFile } from 'node:child_process';
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  chromeTimeToEpochMs,
  normalizeHistoryUrl,
  type BrowserHistoryEntry,
} from './browserUrlHistoryPolicy';

const execFileAsync = promisify(execFile);
const CACHE_TTL_MS = 5 * 60_000;
const PER_BROWSER_LIMIT = 800;

interface CachedImport {
  at: number;
  entries: BrowserHistoryEntry[];
}

let cache: CachedImport | null = null;

function chromiumRoots(): Array<{ source: BrowserHistoryEntry['source']; root: string }> {
  const home = homedir();
  const support = path.join(home, 'Library', 'Application Support');
  return [
    { source: 'chrome', root: path.join(support, 'Google', 'Chrome') },
    { source: 'edge', root: path.join(support, 'Microsoft Edge') },
    { source: 'brave', root: path.join(support, 'BraveSoftware', 'Brave-Browser') },
    { source: 'chromium', root: path.join(support, 'Chromium') },
  ];
}

async function listChromiumProfiles(browserRoot: string): Promise<string[]> {
  try {
    const names = await readdir(browserRoot);
    return names
      .filter((name) => name === 'Default' || /^Profile \d+$/i.test(name))
      .map((name) => path.join(browserRoot, name, 'History'));
  } catch {
    return [];
  }
}

async function querySqliteJson(dbPath: string, sql: string): Promise<unknown[]> {
  try {
    const { stdout } = await execFileAsync('sqlite3', ['-json', dbPath, sql], {
      timeout: 8_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    if (!stdout.trim()) return [];
    const parsed = JSON.parse(stdout) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function importChromiumHistory(
  historyPath: string,
  source: BrowserHistoryEntry['source'],
): Promise<BrowserHistoryEntry[]> {
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'easyview-browser-history-'));
  const copyPath = path.join(tempRoot, 'History');
  try {
    await copyFile(historyPath, copyPath);
    // Chromium also uses -journal / -wal; best-effort copy sidecars.
    for (const suffix of ['-journal', '-wal', '-shm']) {
      try { await copyFile(`${historyPath}${suffix}`, `${copyPath}${suffix}`); } catch { /* optional */ }
    }
    const rows = await querySqliteJson(
      copyPath,
      `SELECT url, title, visit_count, last_visit_time FROM urls WHERE url LIKE 'http%' ORDER BY last_visit_time DESC LIMIT ${PER_BROWSER_LIMIT};`,
    );
    const out: BrowserHistoryEntry[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const record = row as Record<string, unknown>;
      const url = typeof record.url === 'string' ? normalizeHistoryUrl(record.url) : null;
      if (!url) continue;
      out.push({
        url,
        title: typeof record.title === 'string' ? record.title : '',
        visitCount: typeof record.visit_count === 'number' ? record.visit_count : 1,
        lastVisitAt: chromeTimeToEpochMs(typeof record.last_visit_time === 'number' ? record.last_visit_time : 0) || Date.now(),
        source,
      });
    }
    return out;
  } finally {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function importSafariHistory(): Promise<BrowserHistoryEntry[]> {
  const historyPath = path.join(homedir(), 'Library', 'Safari', 'History.db');
  const tempRoot = await mkdtemp(path.join(tmpdir(), 'easyview-safari-history-'));
  const copyPath = path.join(tempRoot, 'History.db');
  try {
    await copyFile(historyPath, copyPath);
    for (const suffix of ['-wal', '-shm']) {
      try { await copyFile(`${historyPath}${suffix}`, `${copyPath}${suffix}`); } catch { /* optional */ }
    }
    const rows = await querySqliteJson(
      copyPath,
      `SELECT history_items.url AS url,
              COALESCE(history_visits.title, '') AS title,
              COUNT(history_visits.id) AS visit_count,
              MAX(history_visits.visit_time) AS visit_time
       FROM history_items
       JOIN history_visits ON history_visits.history_item = history_items.id
       WHERE history_items.url LIKE 'http%'
       GROUP BY history_items.url
       ORDER BY visit_time DESC
       LIMIT ${PER_BROWSER_LIMIT};`,
    );
    const out: BrowserHistoryEntry[] = [];
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const record = row as Record<string, unknown>;
      const url = typeof record.url === 'string' ? normalizeHistoryUrl(record.url) : null;
      if (!url) continue;
      // Safari visit_time is CFAbsoluteTime (seconds since 2001-01-01).
      const safariSeconds = typeof record.visit_time === 'number' ? record.visit_time : Number(record.visit_time);
      const lastVisitAt = Number.isFinite(safariSeconds) && safariSeconds > 0
        ? Math.round((safariSeconds + 978_307_200) * 1000)
        : Date.now();
      out.push({
        url,
        title: typeof record.title === 'string' ? record.title : '',
        visitCount: typeof record.visit_count === 'number' ? record.visit_count : Number(record.visit_count) || 1,
        lastVisitAt,
        source: 'safari',
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function loadLocalBrowserHistory(force = false): Promise<BrowserHistoryEntry[]> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.entries;
  const collected: BrowserHistoryEntry[] = [];
  for (const browser of chromiumRoots()) {
    const histories = await listChromiumProfiles(browser.root);
    for (const historyPath of histories) {
      try {
        collected.push(...await importChromiumHistory(historyPath, browser.source));
      } catch {
        /* profile missing or locked */
      }
    }
  }
  collected.push(...await importSafariHistory());
  // Dedupe by URL keeping the richest visit.
  const byUrl = new Map<string, BrowserHistoryEntry>();
  for (const entry of collected) {
    const previous = byUrl.get(entry.url);
    if (!previous || entry.lastVisitAt > previous.lastVisitAt || entry.visitCount > previous.visitCount) {
      byUrl.set(entry.url, entry);
    }
  }
  const entries = [...byUrl.values()];
  cache = { at: Date.now(), entries };
  return entries;
}
