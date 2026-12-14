import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveUpdateDialogPreload } from './updateProgressDialogPaths';

describe('resolveUpdateDialogPreload', () => {
  it('resolves from dist/main the same way as the shell window preload', () => {
    const mainDir = path.join(path.sep, 'app', 'dist', 'main');
    expect(resolveUpdateDialogPreload(mainDir)).toBe(
      path.join(path.sep, 'app', 'dist', 'preload', 'updateDialogPreload.js'),
    );
  });
});
