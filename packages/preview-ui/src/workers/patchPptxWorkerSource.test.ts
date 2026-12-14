import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  isPptxWorkerRoundRectPatched,
  patchPptxWorkerSource,
} from './patchPptxWorkerSource';

const require = createRequire(import.meta.url);

function loadBundledWorker(): string {
  const pkg = require.resolve('file-viewer-copy-assets/package.json');
  return readFileSync(
    path.join(path.dirname(pkg), 'viewer/vendor/pptx/pptx.worker.js'),
    'utf8',
  );
}

type T6 = (
  w: number,
  h: number,
  n: number,
  a: number,
  kind: string,
  corners: string,
) => string;

function evalT6(source: string): T6 {
  const match = source.match(/\/\* easyview-pptx-roundrect-ss \*\/function t6\([\s\S]*?return u\}/);
  if (!match) throw new Error('patched t6 not found');
  const sandbox: { t6?: T6 } = {};
  vm.runInNewContext(`${match[0]}; this.t6 = t6;`, sandbox);
  if (!sandbox.t6) throw new Error('patched t6 not bound');
  return sandbox.t6;
}

describe('patchPptxWorkerSource', () => {
  it('patches the shipped pptx.worker.js once and stays idempotent', () => {
    const raw = loadBundledWorker();
    expect(isPptxWorkerRoundRectPatched(raw)).toBe(false);

    const patched = patchPptxWorkerSource(raw);
    expect(isPptxWorkerRoundRectPatched(patched)).toBe(true);
    expect(patched).toContain('ce=="adj"||ce=="adj1"');
    expect(patchPptxWorkerSource(patched)).toBe(patched);
  });

  it('uses circular short-side radii instead of elliptical half-width/half-height', () => {
    const t6 = evalT6(patchPptxWorkerSource(loadBundledWorker()));
    // Default adj 16667 → n≈0.33334 → r = min(300,60)*n/2 ≈ 10.
    const path = t6(300, 60, 0.33334, 0, 'round', 'cornrAll');
    const expected = (60 * 0.33334) / 2;
    expect(path.startsWith(`M0,${60 - expected}`)).toBe(true);
    expect(path).toContain(`${expected},60`);
    expect(path).toContain(`L${300 - expected},60`);
    // Elliptical bug used horizontal inset n*(w/2) ≈ 50.
    expect(path).not.toContain('50,60');
  });

  it('clamps max adj to a stadium on the short side, not a full ellipse', () => {
    const t6 = evalT6(patchPptxWorkerSource(loadBundledWorker()));
    const path = t6(200, 40, 1, 0, 'round', 'cornrAll');
    expect(path.startsWith('M0,20')).toBe(true);
    expect(path).toContain('20,40');
    expect(path).toContain('L180,40');
    expect(path).toContain('Q200,0 180,0');
  });
});
