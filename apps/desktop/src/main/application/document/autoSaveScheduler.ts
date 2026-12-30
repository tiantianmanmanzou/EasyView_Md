export interface AutoSaveTask {
  run: () => Promise<void>;
}

/**
 * Per-session debounced auto-save scheduler modeled after VS Code's `afterDelay` mode.
 */
export class AutoSaveScheduler {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly tasks = new Map<string, () => Promise<void>>();

  constructor(private readonly delayMs: number) {}

  schedule(key: string, run: () => Promise<void>): void {
    this.cancel(key);
    this.tasks.set(key, run);
    const timer = setTimeout(() => {
      this.timers.delete(key);
      const task = this.tasks.get(key);
      this.tasks.delete(key);
      if (task) void task().catch(() => undefined);
    }, this.delayMs);
    this.timers.set(key, timer);
  }

  cancel(key: string): void {
    const timer = this.timers.get(key);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(key);
    }
    this.tasks.delete(key);
  }

  async flush(key: string): Promise<void> {
    const timer = this.timers.get(key);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(key);
    }
    const task = this.tasks.get(key);
    this.tasks.delete(key);
    if (task) await task().catch(() => undefined);
  }

  async flushAll(): Promise<void> {
    const keys = [...this.tasks.keys()];
    await Promise.all(keys.map((key) => this.flush(key)));
  }

  clear(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.tasks.clear();
  }

  hasPending(key: string): boolean {
    return this.tasks.has(key);
  }
}
