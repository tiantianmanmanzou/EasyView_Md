import { expect, it } from 'vitest';
import { buildToolbarVisibilityScript } from './toolbarInjectVisibility';

it('forces the floating toolbar open when the user turns the extension on', () => {
  const script = buildToolbarVisibilityScript(true);
  expect(script).toContain('localStorage.setItem("visbug_visible", "true")');
  expect(script).toContain('"display", "block"');
  expect(script).not.toContain('!== "false"');
});

it('preserves a collapsed toolbar when restoring after navigation', () => {
  const script = buildToolbarVisibilityScript(false);
  expect(script).toContain('localStorage.getItem("visbug_visible") !== "false"');
  expect(script).toContain('visible ? "block" : "none"');
});
