/** Chain preview saves so a later request waits and writes current content instead of no-oping. */
export function enqueuePreviewSave(
  chain: { current: Promise<void> },
  task: () => Promise<void>,
): Promise<void> {
  const run = chain.current.then(task, task);
  chain.current = run.then(() => undefined, () => undefined);
  return run;
}
