import { describe, expect, it } from 'vitest';
import { sourceModeShortcutTarget } from './SourceModeController';

describe('sourceModeShortcutTarget', () => {
  it('opens the IDE document for native hosts and toggles the embedded editor otherwise', () => {
    expect(sourceModeShortcutTarget('native')).toBe('native-document');
    expect(sourceModeShortcutTarget('embedded')).toBe('embedded-editor');
  });
});
