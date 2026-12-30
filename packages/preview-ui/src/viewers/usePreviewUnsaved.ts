import * as React from 'react';
import type { PreviewHost } from '../types';

export interface UsePreviewUnsavedOptions {
  /** When true, notify the host on every content revision so host auto-save can schedule. */
  autoSave?: boolean;
  /** Monotonic edit counter incremented on each content change. */
  revision?: number;
}

/**
 * Keep the host informed of unsaved edits and register the viewer's save
 * callback so close/quit can persist before tearing the session down.
 */
export function usePreviewUnsaved(
  host: PreviewHost | null | undefined,
  dirty: boolean,
  save: () => Promise<void>,
  options?: UsePreviewUnsavedOptions,
): void {
  const saveRef = React.useRef(save);
  saveRef.current = save;
  const revision = options?.revision ?? 0;
  const revisionRef = React.useRef(revision);
  revisionRef.current = revision;
  const autoSave = options?.autoSave === true;

  React.useEffect(() => {
    host?.setDirty?.(dirty);
    return () => { host?.setDirty?.(false); };
  }, [host, dirty]);

  React.useEffect(() => {
    if (!autoSave || !dirty || revision <= 0) return;
    host?.notifyEdit?.();
  }, [host, autoSave, dirty, revision]);

  React.useEffect(() => {
    if (!host?.registerSaveHandler) return undefined;
    return host.registerSaveHandler(async () => {
      const startedRevision = revisionRef.current;
      await saveRef.current();
      if (revisionRef.current === startedRevision) {
        host.setDirty?.(false);
      } else if (autoSave) {
        host.notifyEdit?.();
      }
    });
  }, [host, autoSave]);
}
