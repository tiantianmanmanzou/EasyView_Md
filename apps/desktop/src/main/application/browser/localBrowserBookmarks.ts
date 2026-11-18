/**
 * Read-only import of bookmarks from local Chromium browsers (Bookmarks JSON).
 * Preserves bookmark_bar folder tree for the bookmarks bar.
 * macOS may block reading Chrome dirs (EPERM) until Full Disk Access
 * or a user-selected Bookmarks file is granted.
 */

import { access, readFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { normalizeHistoryUrl } from './browserUrlHistoryPolicy';
import type { BrowserBookmark } from './browserBookmarkStore';
import { grantedBookmarkFiles, promptForBookmarkFilesIfNeeded } from './browserBookmarkSources';

const CACHE_TTL_MS = 5 * 60_000;
const MAX_FOLDER_DEPTH = 8;
const MAX_CHILDREN_PER_FOLDER = 200;

export type BookmarkSource = BrowserBookmark['source'];

export type ImportedBookmarkNode =
  | { kind: 'link'; url: string; title: string; source: BookmarkSource }
  | { kind: 'folder'; title: string; source: BookmarkSource; children: ImportedBookmarkNode[] };

interface CachedImport {
  at: number;
  /** Top-level items from Chromium bookmark_bar (folders preserved). */
  bar: ImportedBookmarkNode[];
  /** Top-level items from Chromium other_bookmarks. */
  other: ImportedBookmarkNode[];
  /** Flat URL index for isBookmarked checks. */
  urls: Set<string>;
}

export interface ImportedBookmarkTrees {
  bar: ImportedBookmarkNode[];
  other: ImportedBookmarkNode[];
}

let cache: CachedImport | null = null;

function chromiumRoots(): Array<{ source: BookmarkSource; root: string }> {
  const support = path.join(homedir(), 'Library', 'Application Support');
  return [
    { source: 'chrome', root: path.join(support, 'Google', 'Chrome') },
    { source: 'edge', root: path.join(support, 'Microsoft Edge') },
    { source: 'brave', root: path.join(support, 'BraveSoftware', 'Brave-Browser') },
    { source: 'chromium', root: path.join(support, 'Chromium') },
  ];
}

function guessSource(bookmarksPath: string): BookmarkSource {
  const lower = bookmarksPath.toLowerCase();
  if (lower.includes(`${path.sep}microsoft edge${path.sep}`)) return 'edge';
  if (lower.includes(`${path.sep}brave-browser${path.sep}`) || lower.includes(`${path.sep}bravesoftware${path.sep}`)) return 'brave';
  if (lower.includes(`${path.sep}chromium${path.sep}`)) return 'chromium';
  return 'chrome';
}

/** Probe known profile paths without listing the browser root (avoids scandir EPERM). */
async function listKnownBookmarkFiles(browserRoot: string): Promise<string[]> {
  const candidates = ['Default', ...Array.from({ length: 12 }, (_, index) => `Profile ${index + 1}`)];
  const files: string[] = [];
  for (const name of candidates) {
    const bookmarksPath = path.join(browserRoot, name, 'Bookmarks');
    try {
      await access(bookmarksPath, fsConstants.R_OK);
      files.push(bookmarksPath);
    } catch {
      // missing or blocked
    }
  }
  return files;
}

function parseBookmarkNode(
  node: unknown,
  source: BookmarkSource,
  depth: number,
): ImportedBookmarkNode | null {
  if (!node || typeof node !== 'object' || depth > MAX_FOLDER_DEPTH) return null;
  const record = node as { type?: unknown; name?: unknown; url?: unknown; children?: unknown };
  if (record.type === 'url' && typeof record.url === 'string') {
    const url = normalizeHistoryUrl(record.url);
    if (!url) return null;
    return {
      kind: 'link',
      url,
      title: typeof record.name === 'string' ? record.name : '',
      source,
    };
  }
  if (record.type === 'folder' || Array.isArray(record.children)) {
    const children: ImportedBookmarkNode[] = [];
    if (Array.isArray(record.children)) {
      for (const child of record.children) {
        if (children.length >= MAX_CHILDREN_PER_FOLDER) break;
        const parsed = parseBookmarkNode(child, source, depth + 1);
        if (parsed) children.push(parsed);
      }
    }
    return {
      kind: 'folder',
      title: typeof record.name === 'string' && record.name.trim() ? record.name : 'Folder',
      source,
      children,
    };
  }
  return null;
}

/** Top-level children of a Chromium bookmarks root folder (keeps folders). */
function parseBookmarkRoot(
  roots: Record<string, unknown>,
  rootKey: 'bookmark_bar' | 'other',
  source: BookmarkSource,
): ImportedBookmarkNode[] {
  const root = roots[rootKey];
  if (!root || typeof root !== 'object') return [];
  const children = (root as { children?: unknown }).children;
  if (!Array.isArray(children)) return [];
  const items: ImportedBookmarkNode[] = [];
  for (const child of children) {
    if (items.length >= MAX_CHILDREN_PER_FOLDER) break;
    const parsed = parseBookmarkNode(child, source, 0);
    if (!parsed) continue;
    // Top-level folder wrapper from Chrome root itself is skipped; children are real items.
    if (parsed.kind === 'folder' && (parsed.title === 'Bookmarks bar' || parsed.title === 'Other bookmarks')) {
      items.push(...parsed.children);
      continue;
    }
    items.push(parsed);
  }
  return items;
}

function collectUrls(nodes: ImportedBookmarkNode[], into: Set<string>): void {
  for (const node of nodes) {
    if (node.kind === 'link') into.add(node.url);
    else collectUrls(node.children, into);
  }
}

async function importChromiumBookmarkTrees(
  bookmarksPath: string,
  source: BookmarkSource,
): Promise<ImportedBookmarkTrees> {
  try {
    const raw = JSON.parse(await readFile(bookmarksPath, 'utf8')) as {
      roots?: Record<string, unknown>;
    };
    const roots = raw.roots ?? {};
    return {
      bar: parseBookmarkRoot(roots, 'bookmark_bar', source),
      other: parseBookmarkRoot(roots, 'other', source),
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[EasyView_Md] Failed to read bookmarks ${bookmarksPath}:`, error);
    }
    return { bar: [], other: [] };
  }
}

export function clearLocalBrowserBookmarkCache(): void {
  cache = null;
}

export async function localBrowserBookmarksBlocked(): Promise<boolean> {
  for (const browser of chromiumRoots()) {
    const found = await listKnownBookmarkFiles(browser.root);
    if (found.length > 0) return false;
    try {
      await access(path.join(browser.root, 'Default', 'Bookmarks'), fsConstants.R_OK);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EPERM') return true;
    }
  }
  return false;
}

export async function importLocalBrowserBookmarkTrees(force = false): Promise<ImportedBookmarkTrees> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return { bar: cache.bar, other: cache.other };
  }

  const bar: ImportedBookmarkNode[] = [];
  const other: ImportedBookmarkNode[] = [];
  const seenBar = new Set<string>();
  const seenOther = new Set<string>();
  const files: Array<{ path: string; source: BookmarkSource }> = [];

  for (const browser of chromiumRoots()) {
    for (const file of await listKnownBookmarkFiles(browser.root)) {
      files.push({ path: file, source: browser.source });
    }
  }
  for (const file of await grantedBookmarkFiles()) {
    if (files.some((item) => item.path === file)) continue;
    files.push({ path: file, source: guessSource(file) });
  }

  // Prefer the first readable profile (usually Chrome Default); merge unique top-level titles.
  for (const file of files) {
    const trees = await importChromiumBookmarkTrees(file.path, file.source);
    for (const item of trees.bar) {
      const key = `${item.kind}:${item.title}`;
      if (seenBar.has(key)) continue;
      seenBar.add(key);
      bar.push(item);
    }
    for (const item of trees.other) {
      const key = `${item.kind}:${item.title}`;
      if (seenOther.has(key)) continue;
      seenOther.add(key);
      other.push(item);
    }
    // One successful Chromium profile is enough.
    if (bar.length > 0 || other.length > 0) break;
  }

  const urls = new Set<string>();
  collectUrls(bar, urls);
  collectUrls(other, urls);
  cache = { at: Date.now(), bar, other, urls };
  return { bar, other };
}

export async function importLocalBrowserBookmarkBar(force = false): Promise<ImportedBookmarkNode[]> {
  return (await importLocalBrowserBookmarkTrees(force)).bar;
}

/** Flat URL set from the imported bookmark trees. */
export async function importedBookmarkUrls(force = false): Promise<Set<string>> {
  if (!force && cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.urls;
  await importLocalBrowserBookmarkTrees(force);
  return cache?.urls ?? new Set();
}

/** @deprecated Use importLocalBrowserBookmarkBar; kept for call-site clarity during transition. */
export async function importLocalBrowserBookmarks(force = false): Promise<ImportedBookmarkNode[]> {
  return importLocalBrowserBookmarkBar(force);
}

/** Prompt for FDA / file picker, then re-import. */
export async function importLocalBrowserBookmarksWithPrompt(): Promise<ImportedBookmarkNode[]> {
  clearLocalBrowserBookmarkCache();
  await promptForBookmarkFilesIfNeeded();
  clearLocalBrowserBookmarkCache();
  return importLocalBrowserBookmarkBar(true);
}
