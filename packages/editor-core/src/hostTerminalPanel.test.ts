// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import type { EditorHostTransport } from '@easyview/contracts';
import { createEasyViewEditor } from './index';

it('routes the file-header terminal button to the host panel instead of the modal', () => {
  document.body.innerHTML = '<div id="editor-body"><div id="editor-scroll-area"><div id="editor"></div></div></div>';
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const toggleTerminal = vi.fn();
  const host: EditorHostTransport = {
    capabilities: { sourceMode: 'embedded', git: false, terminal: true, aiCommitMessage: false, aiChat: false, documentConversion: false, shortcutPersistence: false },
    postMessage: vi.fn(),
    subscribe() { return { unsubscribe() {} }; },
  };
  const editor = createEasyViewEditor({ host, hostActions: { toggleTerminal } });
  try {
    const button = document.querySelector<HTMLButtonElement>('[data-action="toggleTerminal"]');
    expect(button).not.toBeNull();
    button!.click();
    editor.executeCommand('openTerminal');
    expect(toggleTerminal).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.easyview-terminal-modal')).toBeNull();

    editor.setTerminalVisible?.(true);
    expect(button!.classList.contains('active')).toBe(true);
    editor.setTerminalVisible?.(false);
    expect(button!.classList.contains('active')).toBe(false);
  } finally {
    editor.dispose();
  }
});
