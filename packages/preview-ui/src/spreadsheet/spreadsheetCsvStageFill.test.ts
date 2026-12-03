import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

/**
 * Mirrors packages/preview-ui/esbuild-spreadsheet.mjs withStageFillHost.
 * Keep in sync: CSV autofit columns must not shrink stageWidth (scrollbar mid-sheet).
 */
const STAGE_FILL_MARKER = '/* easyview-stage-fill */';

function withStageFillHost(source: string): string {
  if (source.includes(STAGE_FILL_MARKER)) return source;
  const bundled = `this.resizeNum > 0 ? this.ctx.stageWidth = Math.floor(a.width) : this.ctx.stageWidth = Math.min(
      Math.floor(this.width + i),
      Math.floor(a.width)
    )`;
  if (source.includes(bundled)) {
    return source.replace(
      bundled,
      `${STAGE_FILL_MARKER} this.ctx.stageWidth = Math.floor(a.width)`,
    );
  }
  const lib = `if (this.resizeNum > 0) {
            this.ctx.stageWidth = Math.floor(containerElement.width);
        }
        else {
            this.ctx.stageWidth = Math.min(Math.floor(this.width + layoutScrollerTrackSize), Math.floor(containerElement.width));
        }`;
  if (source.includes(lib)) {
    return source.replace(
      lib,
      `${STAGE_FILL_MARKER}
        this.ctx.stageWidth = Math.floor(containerElement.width);`,
    );
  }
  throw new Error('CSV stage-width patch needs review: stageWidth assignment missing from e-virt-table Header');
}

describe('CSV e-virt-table stage fill patch', () => {
  it('forces stageWidth to the host on the shipped e-virt-table ESM bundle', () => {
    const require = createRequire(import.meta.url);
    const source = readFileSync(require.resolve('e-virt-table/dist/index.es.js'), 'utf8');
    const patched = withStageFillHost(source);
    expect(patched).toContain(STAGE_FILL_MARKER);
    expect(patched).toContain('this.ctx.stageWidth = Math.floor(a.width)');
    expect(patched).not.toContain('this.resizeNum > 0 ? this.ctx.stageWidth');
  });
});
