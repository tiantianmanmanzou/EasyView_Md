import { promises as fs } from 'node:fs';
import path from 'node:path';
import { writeFileAtomically } from '@easyview/node-runtime';
import { PRIMARY_WINDOW_CONTEXT_ID } from './windowIds';

export const WINDOW_SESSION_FILE = 'window-session.json';
export const WINDOW_SESSION_VERSION = 1;
export { PRIMARY_WINDOW_CONTEXT_ID };

export interface WindowSessionEntry {
  id: string;
  editorOnly?: boolean;
}

export interface WindowSessionState {
  version: number;
  windows: WindowSessionEntry[];
}

export const EMPTY_WINDOW_SESSION: WindowSessionState = {
  version: WINDOW_SESSION_VERSION,
  windows: [],
};

export function parseWindowSession(raw: unknown): WindowSessionState {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_WINDOW_SESSION, windows: [] };
  const value = raw as Record<string, unknown>;
  const windowsRaw = value.windows;
  const windows: WindowSessionEntry[] = [];
  if (Array.isArray(windowsRaw)) {
    for (const item of windowsRaw) {
      if (item == null || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Record<string, unknown>;
      if (typeof entry.id !== 'string' || !entry.id || entry.id === PRIMARY_WINDOW_CONTEXT_ID) continue;
      windows.push({
        id: entry.id,
        ...(entry.editorOnly === true ? { editorOnly: true } : {}),
      });
    }
  }
  return {
    version: typeof value.version === 'number' ? value.version : WINDOW_SESSION_VERSION,
    windows,
  };
}

export function serializeWindowSession(state: WindowSessionState): string {
  return `${JSON.stringify({
    version: state.version,
    windows: state.windows,
  }, null, 2)}\n`;
}

/** Whether a persisted workspace is worth reopening as its own window. */
export function shouldRestoreSessionWindow(input: {
  editorOnly?: boolean;
  rootPath?: string | null;
  openTabCount: number;
}): boolean {
  if (input.openTabCount > 0) return true;
  if (input.editorOnly) return false;
  return typeof input.rootPath === 'string' && input.rootPath.length > 0;
}

export function windowSessionPath(userDataPath: string): string {
  return path.join(userDataPath, WINDOW_SESSION_FILE);
}

export async function loadWindowSession(userDataPath: string): Promise<WindowSessionState> {
  try {
    const raw = JSON.parse(await fs.readFile(windowSessionPath(userDataPath), 'utf8')) as unknown;
    return parseWindowSession(raw);
  } catch {
    return { ...EMPTY_WINDOW_SESSION, windows: [] };
  }
}

export async function saveWindowSession(userDataPath: string, state: WindowSessionState): Promise<void> {
  await writeFileAtomically(windowSessionPath(userDataPath), serializeWindowSession({
    version: WINDOW_SESSION_VERSION,
    windows: state.windows,
  }));
}
