import { describe, expect, it } from 'vitest';
import { resolveRightPanelDisplay } from './rightPanelDisplay';

describe('resolveRightPanelDisplay', () => {
  it('shows the terminal when AI chat is closed', () => {
    expect(resolveRightPanelDisplay({
      aiChatVisible: false,
      terminalVisible: true,
      mode: 'terminal',
    })).toEqual({
      hostVisible: true,
      showAi: false,
      showTerminal: true,
      mode: 'terminal',
    });
  });

  it('keeps the terminal visible after AI chat is closed', () => {
    expect(resolveRightPanelDisplay({
      aiChatVisible: false,
      terminalVisible: true,
      mode: 'ai',
    }).showTerminal).toBe(true);
  });

  it('keeps AI chat visible after the terminal panel is closed', () => {
    expect(resolveRightPanelDisplay({
      aiChatVisible: true,
      terminalVisible: false,
      mode: 'terminal',
    })).toEqual({
      hostVisible: true,
      showAi: true,
      showTerminal: false,
      mode: 'ai',
    });
  });

  it('hides the host only when both panels are closed', () => {
    expect(resolveRightPanelDisplay({
      aiChatVisible: false,
      terminalVisible: false,
      mode: 'terminal',
    }).hostVisible).toBe(false);
  });

  it('closing only the terminal leaves AI chat in the dock slot', () => {
    expect(resolveRightPanelDisplay({
      aiChatVisible: true,
      terminalVisible: false,
      mode: 'terminal',
    }).hostVisible).toBe(true);
  });

  it('lets the mode switcher choose which open panel occupies the dock slot', () => {
    expect(resolveRightPanelDisplay({
      aiChatVisible: true,
      terminalVisible: true,
      mode: 'ai',
    })).toMatchObject({ showAi: true, showTerminal: false, mode: 'ai' });
    expect(resolveRightPanelDisplay({
      aiChatVisible: true,
      terminalVisible: true,
      mode: 'terminal',
    })).toMatchObject({ showAi: false, showTerminal: true, mode: 'terminal' });
  });
});
