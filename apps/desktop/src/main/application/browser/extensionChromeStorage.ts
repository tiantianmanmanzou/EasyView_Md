import { BrowserWindow, session } from 'electron';
import { BROWSER_PARTITION } from './browserPolicy';

/**
 * Read/write chrome.storage.local for a loaded unpacked extension by running
 * script inside a hidden chrome-extension:// HTML page (needs a real document,
 * not manifest.json — MV3 service workers alone are not scriptable from here).
 */
export async function withExtensionStoragePage<T>(
  extensionId: string,
  pageRelative: string,
  run: string,
): Promise<T> {
  const popup = new BrowserWindow({
    width: 100,
    height: 100,
    show: false,
    webPreferences: {
      session: session.fromPartition(BROWSER_PARTITION),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  try {
    const url = `chrome-extension://${extensionId}/${pageRelative.replace(/^\//, '')}`;
    await popup.loadURL(url);
    return await popup.webContents.executeJavaScript(run, true) as T;
  } finally {
    if (!popup.isDestroyed()) popup.destroy();
  }
}

export async function readExtensionStorageFlag(
  extensionId: string,
  pageRelative: string,
  key: string,
): Promise<boolean | undefined> {
  try {
    return await withExtensionStoragePage<boolean | undefined>(
      extensionId,
      pageRelative,
      `new Promise((resolve) => {
        chrome.storage.local.get(${JSON.stringify(key)}, (data) => {
          const value = data && data[${JSON.stringify(key)}];
          resolve(typeof value === 'boolean' ? value : undefined);
        });
      })`,
    );
  } catch {
    return undefined;
  }
}

export async function writeExtensionStorageFlag(
  extensionId: string,
  pageRelative: string,
  key: string,
  value: boolean,
): Promise<boolean> {
  try {
    return await withExtensionStoragePage<boolean>(
      extensionId,
      pageRelative,
      `new Promise((resolve) => {
        chrome.storage.local.set({ ${JSON.stringify(key)}: ${value ? 'true' : 'false'} }, () => {
          try {
            chrome.runtime.sendMessage(
              { type: 'ui-bg-change-settings', data: { ${JSON.stringify(key)}: ${value ? 'true' : 'false'} } },
              () => resolve(true),
            );
          } catch (e) {
            resolve(true);
          }
        });
      })`,
    );
  } catch {
    return false;
  }
}
