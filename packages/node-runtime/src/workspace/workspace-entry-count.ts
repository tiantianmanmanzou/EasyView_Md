import type { WorkspaceEntryChildCounts, WorkspaceGateway } from '@easyview/contracts';

/**
 * Count directory children: `immediate` is the current level; `total` walks every nested
 * file and folder. Symbolic links count as one item and are not followed.
 */
export async function workspaceEntryChildCount(
  gateway: WorkspaceGateway,
  rootId: string,
  relativePath: string,
  options?: { showDotEntries?: boolean },
): Promise<WorkspaceEntryChildCounts> {
  const showDotEntries = options?.showDotEntries !== false;
  async function walk(directoryRelativePath: string): Promise<WorkspaceEntryChildCounts> {
    const children = await gateway.listChildren(rootId, directoryRelativePath);
    const visible = children.filter((child) => showDotEntries || !child.name.startsWith('.'));
    let total = visible.length;
    for (const child of visible) {
      if (child.kind !== 'directory') continue;
      total += (await walk(child.relativePath)).total;
    }
    return { immediate: visible.length, total };
  }
  return walk(relativePath);
}
