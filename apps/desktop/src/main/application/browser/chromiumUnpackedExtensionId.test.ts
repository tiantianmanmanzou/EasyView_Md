import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { chromiumUnpackedExtensionId } from './chromiumUnpackedExtensionId';

describe('chromiumUnpackedExtensionId', () => {
  it('matches Chromium ids for known absolute paths (storage key follows the path)', () => {
    // Observed under Partitions/easyview-browser/Local Extension Settings on macOS.
    expect(chromiumUnpackedExtensionId('/Users/zhangxy/Downloads/darkreader-chrome-mv3'))
      .toBe('lbcjpmaodfomenphfoaapbmleeiglnjn');
    expect(
      chromiumUnpackedExtensionId(
        '/Users/zhangxy/Library/Application Support/EasyView_Md/browser-extensions/b129fc0e35ec4df7',
      ),
    ).toBe('camldmfabgganmpekjbiepadfmmhifoi');
  });

  it('changes when the load path changes (chrome.storage key follows the id)', () => {
    const a = chromiumUnpackedExtensionId(path.join(path.sep, 'tmp', 'ext-a'));
    const b = chromiumUnpackedExtensionId(path.join(path.sep, 'tmp', 'ext-b'));
    expect(a).toMatch(/^[a-p]{32}$/);
    expect(a).not.toBe(b);
  });
});
