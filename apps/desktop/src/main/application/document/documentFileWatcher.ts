import { watch, type FSWatcher } from 'node:fs';
import path from 'node:path';

export interface DocumentFileWatcher {
  close(): void;
}

function normalizeFileName(name: string): string {
  const normalized = name.normalize('NFC');
  return process.platform === 'win32' || process.platform === 'darwin'
    ? normalized.toLocaleLowerCase()
    : normalized;
}

/**
 * Watches a single file by observing its parent directory and matching on basename.
 *
 * Watching the file path directly binds to its current inode on macOS/Linux;
 * atomic writes (temp file + rename, used by AI agents such as Claude Code and
 * editors) replace the inode and silently detach a file-level FSWatcher after
 * the first replacement. Watching the parent directory stays attached across
 * any number of atomic replacements, delete-and-recreate cycles, and in-place writes.
 */
export function watchDocumentFile(
  filePath: string,
  onChange: () => void,
  onError?: (error: Error) => void,
): DocumentFileWatcher {
  const directory = path.dirname(filePath);
  const targetName = normalizeFileName(path.basename(filePath));
  let closed = false;

  const watcher: FSWatcher = watch(directory, { persistent: false }, (_eventType, changedName) => {
    if (closed) return;
    if (!changedName) {
      onChange();
      return;
    }
    const candidate = normalizeFileName(path.basename(String(changedName)));
    if (candidate === targetName) {
      onChange();
    }
  });

  watcher.on('error', (error) => {
    if (closed) return;
    onError?.(error);
  });

  return {
    close() {
      if (closed) return;
      closed = true;
      watcher.close();
    },
  };
}
