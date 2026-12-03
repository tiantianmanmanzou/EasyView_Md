/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import {
  pruneNestedWorkspaceRelativePaths,
  resolveWorkspaceDeleteRelativePaths,
} from './workspaceDeletePaths';

describe('workspace delete path helpers', () => {
  it('keeps only the outermost selected paths when a folder and its children are both selected', () => {
    expect(pruneNestedWorkspaceRelativePaths([
      'docs/guide.md',
      'docs',
      'notes.md',
      'docs/deep/a.md',
      'notes.md',
    ])).toEqual(['docs', 'notes.md']);
  });

  it('prefers relativePaths over a single relativePath for batch deletes', () => {
    expect(resolveWorkspaceDeleteRelativePaths({
      relativePath: 'ignored.md',
      relativePaths: ['a.md', 'b.md', 'a.md'],
    })).toEqual(['a.md', 'b.md']);
  });

  it('falls back to relativePath when relativePaths is empty', () => {
    expect(resolveWorkspaceDeleteRelativePaths({ relativePath: 'solo.md', relativePaths: [] }))
      .toEqual(['solo.md']);
  });
});
