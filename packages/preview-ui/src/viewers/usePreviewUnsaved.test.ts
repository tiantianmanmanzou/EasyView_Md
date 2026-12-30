/** @vitest-environment happy-dom */
import * as React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PreviewHost } from '../types';
import { usePreviewUnsaved } from './usePreviewUnsaved';

function Harness({
  host,
  dirty,
  save,
  autoSave,
  revision,
}: {
  host: PreviewHost;
  dirty: boolean;
  save: () => Promise<void>;
  autoSave?: boolean;
  revision?: number;
}): null {
  usePreviewUnsaved(host, dirty, save, { autoSave, revision });
  return null;
}

describe('usePreviewUnsaved', () => {
  const nodes: HTMLElement[] = [];
  afterEach(() => {
    for (const node of nodes) {
      node.remove();
    }
    nodes.length = 0;
  });

  it('reports dirty and registers a save handler', async () => {
    const setDirty = vi.fn();
    let registered: (() => Promise<void>) | null = null;
    const host: PreviewHost = {
      getState: () => ({ descriptor: null, status: 'idle', error: null }),
      subscribe: () => () => {},
      setDirty,
      registerSaveHandler: (save) => {
        registered = save;
        return () => { if (registered === save) registered = null; };
      },
    };
    const save = vi.fn(async () => {});
    const mount = document.createElement('div');
    document.body.append(mount);
    nodes.push(mount);
    const root = createRoot(mount);
    flushSync(() => {
      root.render(React.createElement(Harness, { host, dirty: true, save }));
    });
    expect(setDirty).toHaveBeenCalledWith(true);
    expect(registered).toBeTypeOf('function');
    await registered!();
    expect(save).toHaveBeenCalledOnce();
    expect(setDirty).toHaveBeenLastCalledWith(false);
    flushSync(() => {
      root.render(React.createElement(Harness, { host, dirty: false, save }));
    });
    expect(setDirty).toHaveBeenCalledWith(false);
    flushSync(() => root.unmount());
  });

  it('keeps host dirty when save rejects', async () => {
    const setDirty = vi.fn();
    let registered: (() => Promise<void>) | null = null;
    const host: PreviewHost = {
      getState: () => ({ descriptor: null, status: 'idle', error: null }),
      subscribe: () => () => {},
      setDirty,
      registerSaveHandler: (save) => {
        registered = save;
        return () => { if (registered === save) registered = null; };
      },
    };
    const save = vi.fn(async () => { throw new Error('disk full'); });
    const mount = document.createElement('div');
    document.body.append(mount);
    nodes.push(mount);
    const root = createRoot(mount);
    flushSync(() => {
      root.render(React.createElement(Harness, { host, dirty: true, save }));
    });
    expect(setDirty).toHaveBeenCalledWith(true);
    await expect(registered!()).rejects.toThrow('disk full');
    expect(setDirty).toHaveBeenLastCalledWith(true);
    flushSync(() => root.unmount());
  });

  it('notifies host on every revision when autoSave is enabled and preserves dirty on concurrent edit', async () => {
    const setDirty = vi.fn();
    const notifyEdit = vi.fn();
    let registered: (() => Promise<void>) | null = null;
    const host: PreviewHost = {
      getState: () => ({ descriptor: null, status: 'idle', error: null }),
      subscribe: () => () => {},
      setDirty,
      notifyEdit,
      registerSaveHandler: (save) => {
        registered = save;
        return () => { if (registered === save) registered = null; };
      },
    };
    let resolveSave!: () => void;
    const save = vi.fn(() => new Promise<void>((resolve) => { resolveSave = resolve; }));
    const mount = document.createElement('div');
    document.body.append(mount);
    nodes.push(mount);
    const root = createRoot(mount);

    flushSync(() => {
      root.render(React.createElement(Harness, { host, dirty: true, save, autoSave: true, revision: 1 }));
    });
    expect(notifyEdit).toHaveBeenCalledTimes(1);

    const pending = registered!();
    // User edits again while save is in flight
    flushSync(() => {
      root.render(React.createElement(Harness, { host, dirty: true, save, autoSave: true, revision: 2 }));
    });
    expect(notifyEdit).toHaveBeenCalledTimes(2);

    resolveSave();
    await pending;
    // Must not clear dirty because revision advanced during save, and should reschedule auto-save
    expect(setDirty).not.toHaveBeenCalledWith(false);
    expect(notifyEdit).toHaveBeenCalledTimes(3);
    flushSync(() => root.unmount());
  });
});
