import { describe, expect, it } from 'vitest';
import {
  WORKSPACE_EXPAND_ALL_ENTRY_BUDGET,
  collectWorkspaceExpandAllPaths,
  collectWorkspaceExpandNextLevelPaths,
  type WorkspaceExpandAllEntry,
} from '../workspace/workspaceExpandAll';

function tree(map: Record<string, WorkspaceExpandAllEntry[]>) {
  return async (relativePath: string) => map[relativePath] ?? [];
}

describe('collectWorkspaceExpandAllPaths', () => {
  it('expands every folder when the tree is under the budget', async () => {
    const paths = await collectWorkspaceExpandAllPaths({
      listChildren: tree({
        '': [
          { relativePath: 'a', kind: 'directory' },
          { relativePath: 'b.txt', kind: 'file' },
        ],
        a: [
          { relativePath: 'a/c', kind: 'directory' },
          { relativePath: 'a/d.txt', kind: 'file' },
        ],
        'a/c': [{ relativePath: 'a/c/e.txt', kind: 'file' }],
      }),
    });
    expect(paths).toEqual(['a', 'a/c']);
  });

  it(`stops once revealing more entries would exceed ${WORKSPACE_EXPAND_ALL_ENTRY_BUDGET}`, async () => {
    const root: WorkspaceExpandAllEntry[] = Array.from({ length: 10 }, (_, index) => ({
      relativePath: `dir${index}`,
      kind: 'directory' as const,
    }));
    const children: WorkspaceExpandAllEntry[] = Array.from({ length: 50 }, (_, index) => ({
      relativePath: `file${index}.txt`,
      kind: 'file' as const,
    }));
    const map: Record<string, WorkspaceExpandAllEntry[]> = { '': root };
    for (const dir of root) map[dir.relativePath] = children.map((entry) => ({
      ...entry,
      relativePath: `${dir.relativePath}/${entry.relativePath}`,
    }));

    const paths = await collectWorkspaceExpandAllPaths({
      listChildren: tree(map),
      budget: 100,
    });
    // Root has 10 entries; each expand adds 50 → after 2 folders: 10+50+50=110 >= 100, stop after 2.
    expect(paths.length).toBe(2);
    expect(paths[0]).toBe('dir0');
    expect(paths[1]).toBe('dir1');
  });

  it('expands nothing further when the root alone fills the budget', async () => {
    const root = Array.from({ length: 20 }, (_, index) => ({
      relativePath: `f${index}`,
      kind: 'directory' as const,
    }));
    const paths = await collectWorkspaceExpandAllPaths({
      listChildren: tree({ '': root }),
      budget: 10,
    });
    expect(paths).toEqual([]);
  });
});

describe('collectWorkspaceExpandNextLevelPaths', () => {
  it('expands only the parent and collapses descendants so only 下一级 is visible', async () => {
    const listed: string[] = [];
    const paths = await collectWorkspaceExpandNextLevelPaths({
      parentRelativePath: 'a',
      alreadyExpanded: ['a', 'a/b', 'a/c', 'a/c/deep', 'other'],
      listChildren: async (relativePath) => {
        listed.push(relativePath);
        return tree({
          a: [
            { relativePath: 'a/b', kind: 'directory' },
            { relativePath: 'a/c', kind: 'directory' },
            { relativePath: 'a/f.txt', kind: 'file' },
          ],
        })(relativePath);
      },
    });
    expect(paths.sort()).toEqual(['a', 'other'].sort());
    expect(listed).toEqual(['a']);
  });

  it('keeps sibling expansions when collapsing under the parent', async () => {
    const paths = await collectWorkspaceExpandNextLevelPaths({
      parentRelativePath: 'docs',
      alreadyExpanded: ['docs', 'docs/api', 'docs/api/v1', 'src', 'src/lib'],
      listChildren: tree({
        docs: [
          { relativePath: 'docs/api', kind: 'directory' },
          { relativePath: 'docs/readme.md', kind: 'file' },
        ],
      }),
    });
    expect(paths.sort()).toEqual(['docs', 'src', 'src/lib'].sort());
  });
});
