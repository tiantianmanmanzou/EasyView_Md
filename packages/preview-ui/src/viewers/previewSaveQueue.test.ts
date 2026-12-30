import { describe, expect, it, vi } from 'vitest';
import { enqueuePreviewSave } from './previewSaveQueue';

describe('enqueuePreviewSave', () => {
  it('runs a later save after an in-flight save instead of dropping it', async () => {
    const chain = { current: Promise.resolve() };
    const order: string[] = [];
    let releaseFirst!: () => void;
    const first = enqueuePreviewSave(chain, () => new Promise<void>((resolve) => {
      order.push('first-start');
      releaseFirst = () => {
        order.push('first-end');
        resolve();
      };
    }));
    const secondTask = vi.fn(async () => { order.push('second'); });
    const second = enqueuePreviewSave(chain, secondTask);

    await vi.waitFor(() => { expect(order).toEqual(['first-start']); });
    expect(secondTask).not.toHaveBeenCalled();
    releaseFirst();
    await Promise.all([first, second]);
    expect(order).toEqual(['first-start', 'first-end', 'second']);
    expect(secondTask).toHaveBeenCalledOnce();
  });

  it('still runs the next save after a failed save', async () => {
    const chain = { current: Promise.resolve() };
    const first = enqueuePreviewSave(chain, async () => { throw new Error('disk full'); });
    const second = enqueuePreviewSave(chain, async () => undefined);
    await expect(first).rejects.toThrow('disk full');
    await expect(second).resolves.toBeUndefined();
  });
});
