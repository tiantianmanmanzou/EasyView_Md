/** Stop expanding once this many tree entries (files + folders) would be revealed. */
export const WORKSPACE_EXPAND_ALL_ENTRY_BUDGET = 300;

export interface WorkspaceExpandAllEntry {
  relativePath: string;
  /** Only `directory` is expanded; files/symlinks still count toward the entry budget. */
  kind: string;
}

/**
 * BFS folders under the root until revealing more entries would exceed `budget`.
 * Returns the folder relative paths to mark expanded (root itself is always open).
 */
export async function collectWorkspaceExpandAllPaths(options: {
  listChildren(relativePath: string): Promise<readonly WorkspaceExpandAllEntry[]>;
  budget?: number;
  /** When set, expand only under this folder instead of the workspace root. */
  rootRelativePath?: string;
}): Promise<string[]> {
  const budget = options.budget ?? WORKSPACE_EXPAND_ALL_ENTRY_BUDGET;
  const root = options.rootRelativePath ?? '';
  const expanded: string[] = [];
  const queue: string[] = [];
  const seenDirs = new Set<string>();

  const rootEntries = await options.listChildren(root);
  let seenEntries = rootEntries.length;
  for (const entry of rootEntries) {
    if (entry.kind === 'directory' && !seenDirs.has(entry.relativePath)) {
      seenDirs.add(entry.relativePath);
      queue.push(entry.relativePath);
    }
  }

  while (queue.length > 0 && seenEntries < budget) {
    const dir = queue.shift()!;
    expanded.push(dir);
    const entries = await options.listChildren(dir);
    seenEntries += entries.length;
    if (seenEntries >= budget) break;
    for (const entry of entries) {
      if (entry.kind !== 'directory' || seenDirs.has(entry.relativePath)) continue;
      seenDirs.add(entry.relativePath);
      queue.push(entry.relativePath);
    }
  }

  return expanded;
}

/** True when `path` is strictly under `parent` (not equal). */
function isStrictDescendantOf(parentRelativePath: string, path: string): boolean {
  if (parentRelativePath === '') return path !== '';
  return path.startsWith(`${parentRelativePath}/`);
}

/**
 * Double-click / context-menu "expand next level":
 * - expand `parent` so its immediate children (下一级) are visible
 * - collapse every descendant under `parent` so 下二级 / 下三级 are hidden
 * - keep expansions elsewhere in the tree unchanged
 */
export async function collectWorkspaceExpandNextLevelPaths(options: {
  parentRelativePath: string;
  alreadyExpanded?: Iterable<string>;
  listChildren(relativePath: string): Promise<readonly WorkspaceExpandAllEntry[]>;
  budget?: number;
}): Promise<string[]> {
  const parent = options.parentRelativePath;
  const expanded = new Set<string>();
  for (const path of options.alreadyExpanded ?? []) {
    if (isStrictDescendantOf(parent, path)) continue;
    expanded.add(path);
  }
  expanded.add(parent);
  // Ensure 下一级 entries are loaded for the next render.
  await options.listChildren(parent);
  return [...expanded];
}
