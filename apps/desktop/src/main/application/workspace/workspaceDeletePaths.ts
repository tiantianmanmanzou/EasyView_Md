import type { WorkspaceDeleteRequest } from '../../../contracts';

/** Drop descendants already covered by a selected ancestor so one delete pass is enough. */
export function pruneNestedWorkspaceRelativePaths(relativePaths: readonly string[]): string[] {
  const unique = [...new Set(relativePaths.filter(Boolean))].sort();
  const kept: string[] = [];
  for (const relativePath of unique) {
    if (kept.some((parent) => relativePath === parent || relativePath.startsWith(`${parent}/`))) continue;
    kept.push(relativePath);
  }
  return kept;
}

export function resolveWorkspaceDeleteRelativePaths(request: WorkspaceDeleteRequest): string[] {
  const fromBatch = Array.isArray(request.relativePaths) ? request.relativePaths : [];
  const candidates = fromBatch.length > 0
    ? fromBatch
    : typeof request.relativePath === 'string' ? [request.relativePath] : [];
  return pruneNestedWorkspaceRelativePaths(candidates);
}
