/**
 * Chrome-level tabs/action/popup for the built-in browser session.
 * Import this module before app.whenReady so electron-chrome-extensions can
 * register the privileged `crx` scheme.
 */
import {
  ElectronChromeExtensions,
  type ChromeExtensionOptions,
} from 'electron-chrome-extensions';
import { session, type BaseWindow, type WebContents } from 'electron';
import { BROWSER_PARTITION } from './browserPolicy';

export type ChromeExtensionsCreateTabDetails = {
  url?: string;
  active?: boolean;
  windowId?: number;
};

export type ChromeExtensionsTabHooks = {
  createTab(details: ChromeExtensionsCreateTabDetails): Promise<[WebContents, BaseWindow]>;
  selectTab(tab: WebContents, window: BaseWindow): void;
  removeTab(tab: WebContents, window: BaseWindow): void;
};

type BrowserActionActivateClick = {
  activateClick(details: {
    extensionId: string;
    tabId: number;
    anchorRect: { x: number; y: number; width: number; height: number };
    alignment?: string;
  }): void;
};

let tabHooks: ChromeExtensionsTabHooks | undefined;
let instance: ElectronChromeExtensions | undefined;
/** Skip EasyView close while unregistering a tab that EasyView is already destroying. */
let suppressExtensionClose = false;

export function setChromeExtensionsTabHooks(hooks: ChromeExtensionsTabHooks): void {
  tabHooks = hooks;
}

export function withSuppressedExtensionTabClose<T>(operation: () => T): T {
  suppressExtensionClose = true;
  try {
    return operation();
  } finally {
    suppressExtensionClose = false;
  }
}

export function isExtensionTabCloseSuppressed(): boolean {
  return suppressExtensionClose;
}

function browserSession(): Electron.Session {
  return session.fromPartition(BROWSER_PARTITION);
}

export function ensureChromeExtensions(): ElectronChromeExtensions {
  if (instance) return instance;
  const existing = ElectronChromeExtensions.fromSession(browserSession());
  if (existing) {
    instance = existing;
    return existing;
  }

  const options: ChromeExtensionOptions = {
    session: browserSession(),
    createTab: async (details) => {
      if (!tabHooks) throw new Error('Chrome extension tab hooks are not ready');
      return tabHooks.createTab(details);
    },
    selectTab: (tab, window) => {
      tabHooks?.selectTab(tab, window);
    },
    removeTab: (tab, window) => {
      if (suppressExtensionClose) return;
      tabHooks?.removeTab(tab, window);
    },
  };
  instance = new ElectronChromeExtensions(options);
  ElectronChromeExtensions.handleCRXProtocol(browserSession());
  return instance;
}

export function chromeExtensionsOrUndefined(): ElectronChromeExtensions | undefined {
  return instance ?? ElectronChromeExtensions.fromSession(browserSession());
}

/** Activate toolbar action / popup the way Chrome does (library path, not a custom inject). */
export function activateChromeBrowserAction(
  extensionId: string,
  tab: WebContents,
  anchor?: { x: number; y: number },
): void {
  const extensions = ensureChromeExtensions();
  const browserAction = (extensions as unknown as { api: { browserAction: BrowserActionActivateClick } })
    .api.browserAction;
  browserAction.activateClick({
    extensionId,
    tabId: tab.id,
    anchorRect: {
      x: anchor && Number.isFinite(anchor.x) ? Math.round(anchor.x) : 0,
      y: anchor && Number.isFinite(anchor.y) ? Math.round(anchor.y) : 0,
      width: 28,
      height: 28,
    },
    alignment: 'bottom left',
  });
}
