import path from 'node:path';

/**
 * Bundled main.js lives in `dist/main/`, so assets are resolved like the shell window
 * (`../preload`, `../browser`) — not as if this file still lived under application/browser/.
 */
export function resolveFindOverlayAssets(mainDir: string): {
  preload: string;
  htmlCandidates: string[];
} {
  return {
    preload: path.join(mainDir, '../preload/browserFindOverlayPreload.js'),
    htmlCandidates: [
      path.join(mainDir, '../browser/find-overlay.html'),
      path.join(mainDir, 'application/browser/find-overlay.html'),
    ],
  };
}
