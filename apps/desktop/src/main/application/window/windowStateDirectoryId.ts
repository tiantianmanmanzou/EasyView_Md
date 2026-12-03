import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';

/**
 * Stable id for a workspace-backed window so reopen restores the same
 * desktop-state (bounds / zoom). Blank windows keep a fresh UUID.
 */
export function windowStateDirectoryId(workspaceRoot?: string): string {
  if (!workspaceRoot) return randomUUID();
  const resolved = path.resolve(workspaceRoot);
  const normalized = process.platform === 'darwin' || process.platform === 'win32'
    ? resolved.toLowerCase()
    : resolved;
  return `ws-${createHash('sha256').update(normalized).digest('hex').slice(0, 24)}`;
}
