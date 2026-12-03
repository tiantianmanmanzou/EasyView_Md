import { describe, expect, it } from 'vitest';
import { previewThemeCssVars } from './theme';

describe('preview syntax colors', () => {
  it('uses dark text on light and gray, and the existing light text on dark', () => {
    const light = previewThemeCssVars('light');
    const gray = previewThemeCssVars('gray');
    const dark = previewThemeCssVars('dark');
    expect(light['--easyview-syntax-keyword']).toBe('#af00db');
    expect(gray['--easyview-syntax-keyword']).toBe(light['--easyview-syntax-keyword']);
    expect(dark['--easyview-syntax-keyword']).toBe('#c586c0');
    expect(dark['--easyview-syntax-keyword']).not.toBe(light['--easyview-syntax-keyword']);
    expect(light['--easyview-syntax-comment']).toBe('#008000');
    expect(dark['--easyview-syntax-comment']).toBe('#6a9955');
  });
});
