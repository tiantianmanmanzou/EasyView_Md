import { contextBridge, ipcRenderer } from 'electron';

export type BrowserFindOverlayAction =
  | { type: 'query'; query: string; findNext?: boolean; forward?: boolean }
  | { type: 'close' };

contextBridge.exposeInMainWorld('easyviewBrowserFind', {
  ready: () => ipcRenderer.send('browser.findOverlay.ready'),
  action: (payload: BrowserFindOverlayAction) => ipcRenderer.send('browser.findOverlay.action', payload),
  onState: (listener: (state: {
    query: string;
    placeholder: string;
    count: string;
    empty: boolean;
    previous: string;
    next: string;
    close: string;
  }) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      state: {
        query: string;
        placeholder: string;
        count: string;
        empty: boolean;
        previous: string;
        next: string;
        close: string;
      },
    ) => listener(state);
    ipcRenderer.on('browser.findOverlay.state', handler);
    return () => ipcRenderer.removeListener('browser.findOverlay.state', handler);
  },
});
