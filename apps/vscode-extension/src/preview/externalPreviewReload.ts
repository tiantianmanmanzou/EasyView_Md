export interface ExternalPreviewStamp {
  size: number;
  mtime: number;
}

/**
 * Decide what to do when the file on disk no longer matches the open preview.
 * A dirty preview must not be replaced until the user picks reload.
 * `ignored` is the stamp the user already chose to keep editing over.
 */
export function decideExternalPreviewReload(input: {
  dirty: boolean;
  size: number;
  mtime: number;
  ignored: ExternalPreviewStamp | null;
}): 'reload' | 'ignore' | 'prompt' {
  if (!input.dirty) return 'reload';
  if (input.ignored && input.ignored.size === input.size && input.ignored.mtime === input.mtime) return 'ignore';
  return 'prompt';
}
