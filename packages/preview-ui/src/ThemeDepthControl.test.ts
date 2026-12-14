/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { themeDepthPanelHost } from './ThemeDepthControl';

describe('ThemeDepthControl', () => {
  it('hosts the depth slider on document.body so Word toolbar overflow cannot clip it', () => {
    expect(themeDepthPanelHost()).toBe(document.body);
  });
});
