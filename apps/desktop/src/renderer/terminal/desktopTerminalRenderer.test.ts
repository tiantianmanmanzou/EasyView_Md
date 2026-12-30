import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('desktop terminal renderer', () => {
  it('uses the default renderer so atlas page merges cannot garble glyphs after a resize', () => {
    const source = readFileSync(new URL('./DesktopTerminalPanel.ts', import.meta.url), 'utf8');
    expect(source, '桌面终端不要加载 @xterm/addon-webgl。0.19 在图集页合并后改宽度会画出错误字形和颜色，改用 xterm 默认渲染。').not.toMatch(/addon-webgl|WebglAddon/);
  });

  it('puts the terminal mode button in the window title bar, not in the panel header', () => {
    const panel = readFileSync(new URL('./DesktopTerminalPanel.ts', import.meta.url), 'utf8');
    const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const renderer = readFileSync(new URL('../renderer.ts', import.meta.url), 'utf8');
    expect(panel, '终端模式按钮放在窗口标题栏，面板标题里不要再放 AI/终端切换。').not.toMatch(/desktop-panel-mode-switcher|createRightPanelModeSwitcher/);
    expect(shell).toContain('id="terminal-toggle"');
    expect(renderer).toContain("getElementById('terminal-toggle')");
    expect(renderer).toContain('placeTerminalToggleBesideAiChat');
  });

  it('keeps an independent width key and a CJK monospace fallback chain', () => {
    const panel = readFileSync(new URL('./DesktopTerminalPanel.ts', import.meta.url), 'utf8');
    const width = readFileSync(new URL('./terminalPanelWidth.ts', import.meta.url), 'utf8');
    expect(panel).not.toContain('easyview-ai-chat-width');
    expect(width).toContain('easyview-desktop-terminal-width');
    expect(width).not.toContain('easyview-ai-chat-width');
    expect(panel).toContain("terminalFontFamily(fontId)");
    const fonts = readFileSync(new URL('./terminalFont.ts', import.meta.url), 'utf8');
    expect(fonts).toContain('"Sarasa Mono SC", "PingFang SC", "Hiragino Sans GB"');
    expect(panel.indexOf('desktop-terminal-font-select')).toBeLessThan(panel.indexOf('data-action="font-dec"'));
  });

  it('isolates xterm width measurement from global reflow and debounces PTY resize on font changes', () => {
    const css = readFileSync(new URL('../desktop.css', import.meta.url), 'utf8');
    const panel = readFileSync(new URL('./DesktopTerminalPanel.ts', import.meta.url), 'utf8');
    expect(css).toMatch(/\.xterm-width-cache-measure-container\s*\{[^}]*contain:\s*layout\s+style/);
    expect(panel).toContain('pendingFontSync');
    expect(panel).toContain('scheduleActiveFontFit');
    expect(panel).toContain('debouncePtyResize: true');
  });

  it('clears active PTY sessions via Ctrl+L instead of desyncing TUI cursor state with terminal.clear()', () => {
    const panel = readFileSync(new URL('./DesktopTerminalPanel.ts', import.meta.url), 'utf8');
    expect(panel).toContain("TERMINAL_CLEAR_CONTROL_CHAR = '\\x0c'");
    expect(panel).toContain('clearTab(getActiveTab())');
    expect(panel).not.toContain('getActiveTab()?.terminal.clear()');
  });
});
