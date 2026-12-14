/** Detect drag pointer outside the IndexArea webview (Cursor Chat lives outside). */
export function isDragEndOutsideWebview(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
): boolean {
  // Chromium/Electron often reports (0,0) when the pointer is released outside the webview.
  if (clientX === 0 && clientY === 0) return true;
  return clientX < 0 || clientY < 0 || clientX >= viewportWidth || clientY >= viewportHeight;
}

/**
 * Electron often clamps the last in-webview sample to the border when the pointer leaves.
 * Treat a sticky edge sample as "left" only when we already saw an out-of-bounds sample,
 * or when used together with document dragleave.
 */
export function isDragPointerOnWebviewEdge(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number,
  edgeSlop = 2,
): boolean {
  return (
    clientX <= edgeSlop
    || clientY <= edgeSlop
    || clientX >= viewportWidth - edgeSlop
    || clientY >= viewportHeight - edgeSlop
  );
}

/** File paths eligible to attach when a tree drag escapes the webview. */
export function resolveExplorerDragAttachPaths(
  paths: readonly string[],
  resolveKind: (relativePath: string) => 'file' | 'directory' | 'symlink' | undefined,
): string[] {
  return paths.filter((relativePath) => {
    const kind = resolveKind(relativePath);
    return kind === undefined || kind === 'file' || kind === 'symlink';
  });
}
