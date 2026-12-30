import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoSaveScheduler } from './autoSaveScheduler';

describe('AutoSaveScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces rapid edits and saves once after the delay', async () => {
    const scheduler = new AutoSaveScheduler(1000);
    const save = vi.fn().mockResolvedValue(undefined);

    scheduler.schedule('tab-1', save);
    vi.advanceTimersByTime(600);
    scheduler.schedule('tab-1', save);
    vi.advanceTimersByTime(600);
    expect(save).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(save).toHaveBeenCalledTimes(1);
    expect(scheduler.hasPending('tab-1')).toBe(false);
  });

  it('cancels a pending save when cancel() is called', () => {
    const scheduler = new AutoSaveScheduler(1000);
    const save = vi.fn().mockResolvedValue(undefined);

    scheduler.schedule('tab-1', save);
    scheduler.cancel('tab-1');
    vi.advanceTimersByTime(1500);
    expect(save).not.toHaveBeenCalled();
  });

  it('runs pending saves immediately on flushAll() without duplicating after delay', async () => {
    const scheduler = new AutoSaveScheduler(1000);
    const saveA = vi.fn().mockResolvedValue(undefined);
    const saveB = vi.fn().mockResolvedValue(undefined);

    scheduler.schedule('tab-a', saveA);
    scheduler.schedule('tab-b', saveB);
    await scheduler.flushAll();

    expect(saveA).toHaveBeenCalledTimes(1);
    expect(saveB).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1500);
    expect(saveA).toHaveBeenCalledTimes(1);
    expect(saveB).toHaveBeenCalledTimes(1);
  });
});
