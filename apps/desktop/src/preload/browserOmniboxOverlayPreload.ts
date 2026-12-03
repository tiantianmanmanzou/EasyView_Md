import { contextBridge, ipcRenderer } from 'electron';

export interface BrowserOmniboxOverlayItem {
  url: string;
  title: string;
  source: string;
}

contextBridge.exposeInMainWorld('easyviewBrowserOmnibox', {
  ready: () => ipcRenderer.send('browser.omnibox.ready'),
  pick: (url: string) => ipcRenderer.send('browser.omnibox.pick', url),
  onState: (listener: (state: {
    items: BrowserOmniboxOverlayItem[];
    selectedIndex: number;
  }) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      state: { items: BrowserOmniboxOverlayItem[]; selectedIndex: number },
    ) => listener(state);
    ipcRenderer.on('browser.omnibox.state', handler);
    return () => ipcRenderer.removeListener('browser.omnibox.state', handler);
  },
});
