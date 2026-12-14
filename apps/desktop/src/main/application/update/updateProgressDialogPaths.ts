import path from 'node:path';

/**
 * Bundled main.js lives in `dist/main/`, so the dialog preload is
 * `../preload/…` — not `../../preload` as if this file still lived under
 * `application/update/`.
 */
export function resolveUpdateDialogPreload(mainDir: string): string {
  return path.join(mainDir, '../preload/updateDialogPreload.js');
}
