/**
 * Clear cache / site data for the built-in browser partition.
 */

import { dialog, session } from 'electron';
import type { OperationResult } from '@easyview/contracts';
import { failure, getMainWindow, success } from '../host/desktopRuntime';
import { tBrowser } from './browser.i18n';
import { BROWSER_PARTITION } from './browserPolicy';
import { browserUrlHistoryStore } from './browserUrlHistoryStore';

export async function clearBrowserBrowsingData(): Promise<OperationResult<boolean>> {
  const owner = getMainWindow();
  const options: Electron.MessageBoxOptions = {
    type: 'warning',
    buttons: [tBrowser('clearData.confirm'), tBrowser('clearData.cancel')],
    defaultId: 1,
    cancelId: 1,
    title: tBrowser('clearData.title'),
    message: tBrowser('clearData.message'),
    detail: tBrowser('clearData.detail'),
  };
  const prompt = owner && !owner.isDestroyed()
    ? await dialog.showMessageBox(owner, options)
    : await dialog.showMessageBox(options);
  if (prompt.response !== 0) return success(false);

  try {
    const ses = session.fromPartition(BROWSER_PARTITION);
    await Promise.all([
      ses.clearCache(),
      ses.clearStorageData(),
      browserUrlHistoryStore().clear(),
    ]);
    return success(true);
  } catch (error) {
    return failure('UNKNOWN', error instanceof Error ? error.message : String(error));
  }
}
