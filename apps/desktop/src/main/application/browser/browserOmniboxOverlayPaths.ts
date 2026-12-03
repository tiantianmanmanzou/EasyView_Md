import path from 'node:path';

/** Resolve omnibox overlay assets the same way as the find overlay. */
export function resolveOmniboxOverlayAssets(mainDir: string): {
  preload: string;
  htmlCandidates: string[];
} {
  return {
    preload: path.join(mainDir, '../preload/browserOmniboxOverlayPreload.js'),
    htmlCandidates: [
      path.join(mainDir, '../browser/omnibox-overlay.html'),
      path.join(mainDir, 'application/browser/omnibox-overlay.html'),
    ],
  };
}
