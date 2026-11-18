import { promises as fs } from 'node:fs';
import path from 'node:path';
import { dialog, shell, type BrowserWindow } from 'electron';
import { writeFileAtomically } from '@easyview/node-runtime';
import { getMainWindow } from '../host/desktopRuntime';
import { tBrowser } from './browser.i18n';

interface BookmarkSourcesState {
  paths: string[];
}

let filePath: string | undefined;
let cached: BookmarkSourcesState | undefined;

export function initBrowserBookmarkSources(userDataPath: string): void {
  filePath = path.join(userDataPath, 'browser-bookmark-sources.json');
}

async function load(): Promise<BookmarkSourcesState> {
  if (cached) return cached;
  if (!filePath) return { paths: [] };
  try {
    const parsed = JSON.parse(await fs.readFile(filePath, 'utf8')) as BookmarkSourcesState;
    cached = {
      paths: Array.isArray(parsed.paths) ? parsed.paths.filter((item) => typeof item === 'string') : [],
    };
  } catch {
    cached = { paths: [] };
  }
  return cached;
}

async function save(state: BookmarkSourcesState): Promise<void> {
  cached = state;
  if (!filePath) return;
  await writeFileAtomically(filePath, `${JSON.stringify(state, null, 2)}\n`);
}

export async function grantedBookmarkFiles(): Promise<string[]> {
  return (await load()).paths;
}

export async function rememberBookmarkFiles(paths: string[]): Promise<void> {
  const state = await load();
  await save({ paths: [...new Set([...state.paths, ...paths])] });
}

function parentWindow(): BrowserWindow | undefined {
  return getMainWindow() ?? undefined;
}

/** Open macOS Full Disk Access settings for EasyView. */
export async function openBookmarkPrivacySettings(): Promise<void> {
  await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles');
}

/** Let the user pick one or more Chromium Bookmarks files (grants read access). */
export async function pickBookmarkFiles(): Promise<string[]> {
  const parent = parentWindow();
  const options = {
    title: tBrowser('bookmarks.pickFileTitle'),
    message: tBrowser('bookmarks.pickFileMessage'),
    defaultPath: path.join(
      process.env.HOME ?? '',
      'Library',
      'Application Support',
      'Google',
      'Chrome',
      'Default',
    ),
    properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>,
  };
  const picked = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  if (picked.canceled || picked.filePaths.length === 0) return [];
  await rememberBookmarkFiles(picked.filePaths);
  return picked.filePaths;
}

/** Ask how to grant access, then open settings or a file picker. */
export async function promptForBookmarkFilesIfNeeded(): Promise<string[]> {
  const existing = await grantedBookmarkFiles();
  if (existing.length > 0) return existing;

  const parent = parentWindow();
  const box = {
    type: 'info' as const,
    title: tBrowser('bookmarks.accessTitle'),
    message: tBrowser('bookmarks.accessMessage'),
    detail: tBrowser('bookmarks.accessDetail'),
    buttons: [
      tBrowser('bookmarks.openPrivacySettings'),
      tBrowser('bookmarks.pickFile'),
      tBrowser('bookmarks.later'),
    ],
    defaultId: 1,
    cancelId: 2,
  };
  const response = parent
    ? await dialog.showMessageBox(parent, box)
    : await dialog.showMessageBox(box);
  if (response.response === 0) {
    await openBookmarkPrivacySettings();
    return [];
  }
  if (response.response === 2) return [];
  return pickBookmarkFiles();
}
