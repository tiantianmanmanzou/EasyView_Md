import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { windowStateDirectoryId } from './windowStateDirectoryId';

describe('windowStateDirectoryId', () => {
  it('returns a fresh uuid when no workspace root is given', () => {
    const first = windowStateDirectoryId();
    const second = windowStateDirectoryId();
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(first).not.toBe(second);
  });

  it('is stable for the same project path so reopen reuses window bounds state', () => {
    const root = path.join(path.sep, 'Users', 'demo', 'Project');
    expect(windowStateDirectoryId(root)).toBe(windowStateDirectoryId(root));
    expect(windowStateDirectoryId(root)).toMatch(/^ws-[a-f0-9]{24}$/);
  });

  it('normalizes case on darwin/win32 so path casing does not fork state', () => {
    if (process.platform !== 'darwin' && process.platform !== 'win32') return;
    const lower = path.join(path.sep, 'Users', 'demo', 'project');
    const mixed = path.join(path.sep, 'Users', 'Demo', 'Project');
    expect(windowStateDirectoryId(lower)).toBe(windowStateDirectoryId(mixed));
  });
});
