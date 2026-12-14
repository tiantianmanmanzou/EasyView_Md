import { describe, expect, it } from 'vitest';
import {
  isDragEndOutsideWebview,
  isDragPointerOnWebviewEdge,
  resolveExplorerDragAttachPaths,
} from './explorerDragToComposer';

describe('explorerDragToComposer', () => {
  it('treats out-of-bounds and 0,0 as outside the webview', () => {
    expect(isDragEndOutsideWebview(10, 10, 300, 600)).toBe(false);
    expect(isDragEndOutsideWebview(-1, 10, 300, 600)).toBe(true);
    expect(isDragEndOutsideWebview(10, 700, 300, 600)).toBe(true);
    expect(isDragEndOutsideWebview(0, 0, 300, 600)).toBe(true);
  });

  it('detects edge-clamped pointer samples', () => {
    expect(isDragPointerOnWebviewEdge(1, 100, 300, 600)).toBe(true);
    expect(isDragPointerOnWebviewEdge(298, 100, 300, 600)).toBe(true);
    expect(isDragPointerOnWebviewEdge(10, 10, 300, 600)).toBe(false);
  });

  it('keeps only file-like paths for composer attach', () => {
    const kind = (path: string) => {
      if (path === 'docs') return 'directory' as const;
      if (path === 'a.md') return 'file' as const;
      return undefined;
    };
    expect(resolveExplorerDragAttachPaths(['docs', 'a.md', 'unknown.txt'], kind)).toEqual([
      'a.md',
      'unknown.txt',
    ]);
  });
});
