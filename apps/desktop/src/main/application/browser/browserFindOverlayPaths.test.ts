import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveFindOverlayAssets } from './browserFindOverlayPaths';

describe('resolveFindOverlayAssets', () => {
  it('resolves from dist/main the same way as the shell window preload/html', () => {
    const mainDir = path.join(path.sep, 'app', 'dist', 'main');
    const assets = resolveFindOverlayAssets(mainDir);
    expect(assets.preload).toBe(path.join(path.sep, 'app', 'dist', 'preload', 'browserFindOverlayPreload.js'));
    expect(assets.htmlCandidates).toEqual([
      path.join(path.sep, 'app', 'dist', 'browser', 'find-overlay.html'),
      path.join(path.sep, 'app', 'dist', 'main', 'application', 'browser', 'find-overlay.html'),
    ]);
  });
});
