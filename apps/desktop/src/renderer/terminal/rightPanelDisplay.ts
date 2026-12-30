import type { RightPanelMode } from './DesktopTerminalPanel';

export interface RightPanelDisplayInput {
  aiChatVisible: boolean;
  terminalVisible: boolean;
  mode: RightPanelMode;
}

export interface RightPanelDisplayState {
  hostVisible: boolean;
  showAi: boolean;
  showTerminal: boolean;
  mode: RightPanelMode;
}

/** AI and terminal share one dock slot, but each keeps its own open/closed lifecycle. */
export function resolveRightPanelDisplay(input: RightPanelDisplayInput): RightPanelDisplayState {
  const showTerminal = input.terminalVisible && (input.mode === 'terminal' || !input.aiChatVisible);
  const showAi = input.aiChatVisible && !showTerminal;
  return {
    hostVisible: showAi || showTerminal,
    showAi,
    showTerminal,
    mode: showTerminal ? 'terminal' : 'ai',
  };
}
