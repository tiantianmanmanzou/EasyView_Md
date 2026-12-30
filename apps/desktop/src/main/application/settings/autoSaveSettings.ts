import { readFileSync } from 'node:fs';
import path from 'node:path';
import { writeFileAtomically } from '@easyview/node-runtime';

const PREFERENCES_FILE = 'preferences.json';

interface AutoSavePreferences {
  autoSave?: boolean;
  [key: string]: unknown;
}

/** Match VS Code's default `files.autoSaveDelay` (1000ms). */
export const AUTO_SAVE_DELAY_MS = 1000;

let autoSaveEnabled = true;

function preferencesPath(userDataPath: string): string {
  return path.join(userDataPath, PREFERENCES_FILE);
}

function readPreferences(userDataPath: string): AutoSavePreferences {
  try {
    const parsed: unknown = JSON.parse(readFileSync(preferencesPath(userDataPath), 'utf8'));
    return typeof parsed === 'object' && parsed !== null ? parsed as AutoSavePreferences : {};
  } catch {
    return {};
  }
}

export function loadAutoSavePreference(userDataPath: string): boolean {
  const stored = readPreferences(userDataPath).autoSave;
  autoSaveEnabled = typeof stored === 'boolean' ? stored : true;
  return autoSaveEnabled;
}

export function isAutoSaveEnabled(): boolean {
  return autoSaveEnabled;
}

export async function saveAutoSavePreference(userDataPath: string, enabled: boolean): Promise<void> {
  const next: AutoSavePreferences = { ...readPreferences(userDataPath), autoSave: enabled };
  await writeFileAtomically(preferencesPath(userDataPath), `${JSON.stringify(next, null, 2)}\n`);
  autoSaveEnabled = enabled;
}
