/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditorToHostMessage } from '@easyview/contracts';
import { createAiChatPanel, SETTINGS_SAVE_TIMEOUT_MS } from './AiChatPanel';

describe('AiChatPanel host and document context', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="editor-body"></div><aside id="global-ai-host"></aside>';
    window.localStorage.clear();
  });

  it('mounts in the supplied global host and keeps Agent selectable without a document', () => {
    const messages: EditorToHostMessage[] = [];
    const host = document.getElementById('global-ai-host')!;
    const panel = createAiChatPanel({
      container: host,
      postMessage: (message) => messages.push(message),
      getDocumentContent: () => '# Document',
      getFilePath: () => '/workspace/document.md',
      getFileName: () => 'document.md',
      applyDocumentEdit: () => undefined,
      copyText: () => undefined,
    });

    const root = host.querySelector<HTMLElement>('.ai-chat-panel');
    expect(root).not.toBeNull();
    const sheet = document.getElementById('easyview-ai-chat-panel-styles')?.textContent ?? '';
    expect(sheet).toContain('.ai-chat-msg.assistant .ai-chat-bubble');
    expect(sheet).toMatch(/\.ai-chat-msg\.assistant \.ai-chat-bubble\s*\{[^}]*background:\s*transparent/s);
    expect(sheet).toMatch(/\.ai-chat-panel\s*\{[^}]*--vscode-editorWidget-foreground/s);
    expect(sheet).toMatch(/\.ai-chat-composer-bar\s*\{[^}]*background:\s*var\(--vscode-input-background/s);
    expect(sheet).toContain('.ai-chat-composer-resize');
    panel.open();
    expect(root?.classList.contains('hidden')).toBe(false);
    expect(messages.some((message) => message.type === 'aiChat.getSettings')).toBe(true);

    panel.setDocumentContextAvailable(false);
    panel.setFilePath('');
    const agent = root?.querySelector<HTMLButtonElement>('[data-mode="agent"]');
    expect(agent?.disabled).toBe(false);
    expect(agent?.title).toContain('工作区工具');
    expect(agent?.title).toContain('MCP');
    expect(root?.querySelector('[data-mode="agent"]')?.classList.contains('active')).toBe(true);
    expect(root?.querySelector('.ai-chat-mode-label')?.textContent).toBe('Agent');

    root?.querySelector<HTMLButtonElement>('.ai-chat-mode-current')?.click();
    root?.querySelector<HTMLButtonElement>('[data-mode="chat"]')?.click();
    expect(root?.querySelector('[data-mode="chat"]')?.classList.contains('active')).toBe(true);
    expect(root?.querySelector('.ai-chat-mode-label')?.textContent).toBe('询问');
    root?.querySelector<HTMLButtonElement>('.ai-chat-mode-current')?.click();
    root?.querySelector<HTMLButtonElement>('[data-mode="agent"]')?.click();
    expect(root?.querySelector('[data-mode="agent"]')?.classList.contains('active')).toBe(true);

    panel.setDocumentContextAvailable(true);
    panel.setFilePath('/workspace/document.md');
    expect(agent?.disabled).toBe(false);
    panel.destroy();
    expect(host.querySelector('.ai-chat-panel')).toBeNull();
  });

  it('keeps the preferred Agent/Ask mode when document context appears or disappears', () => {
    const host = document.getElementById('global-ai-host')!;
    const panel = createAiChatPanel({
      container: host,
      postMessage: () => undefined,
      getDocumentContent: () => '# Document',
      getFilePath: () => '/workspace/document.md',
      getFileName: () => 'document.md',
      applyDocumentEdit: () => undefined,
      copyText: () => undefined,
    });
    const active = () => host.querySelector('.ai-chat-mode-btn.active')?.getAttribute('data-mode');
    expect(active()).toBe('agent');
    panel.setDocumentContextAvailable(false);
    expect(active()).toBe('agent');
    host.querySelector<HTMLButtonElement>('.ai-chat-mode-current')!.click();
    host.querySelector<HTMLButtonElement>('[data-mode="chat"]')!.click();
    expect(active()).toBe('chat');
    panel.setDocumentContextAvailable(true);
    expect(active()).toBe('chat');
    panel.destroy();
  });

  it('uses a two-row composer: input on top, + / model left and mode / send right, without annotation labels', () => {
    const host = document.getElementById('global-ai-host')!;
    const create = () => createAiChatPanel({
      container: host,
      postMessage: () => undefined,
      getDocumentContent: () => '# Document',
      getFilePath: () => '/workspace/document.md',
      getFileName: () => 'document.md',
      applyDocumentEdit: () => undefined,
      copyText: () => undefined,
    });
    let panel = create();
    const shell = host.querySelector('.ai-chat-composer-shell');
    expect(shell?.querySelector('.ai-chat-input')).not.toBeNull();
    expect(shell?.querySelector('.ai-chat-composer-resize')).not.toBeNull();
    expect(shell?.querySelector('.ai-chat-composer-bar .ai-chat-plus-btn')).not.toBeNull();
    expect(shell?.querySelector('.ai-chat-composer-bar .ai-chat-model-switcher')).not.toBeNull();
    expect(shell?.querySelector('.ai-chat-composer-bar .ai-chat-mode-picker')).not.toBeNull();
    expect(shell?.querySelector('.ai-chat-composer-bar .ai-chat-send-btn')).not.toBeNull();
    expect(host.querySelector('.ai-chat-composer-trailing')).toBeNull();
    expect(host.querySelector('.ai-chat-plus-search')).toBeNull();
    expect(host.querySelector('.ai-chat-composer-label')).toBeNull();
    expect(host.querySelector('.ai-chat-header .ai-chat-mode-btn')).toBeNull();
    expect(host.querySelector('.ai-chat-header .ai-chat-panel-icon')?.getAttribute('title')).toBe('AI 对话');
    expect([...host.querySelectorAll('.ai-chat-header .ai-chat-icon-btn')].map((btn) => btn.getAttribute('data-action')))
      .toEqual(['new-chat', 'history', 'clear', 'settings']);
    expect(host.querySelector('[data-action="history"]')).not.toBeNull();
    expect(host.querySelector('.ai-chat-mode-btn.active')?.getAttribute('data-mode')).toBe('agent');
    expect(host.querySelector('.ai-chat-mode-label')?.textContent).toBe('Agent');
    expect(host.querySelector<HTMLTextAreaElement>('.ai-chat-input')?.placeholder).toContain('@');

    host.querySelector<HTMLButtonElement>('.ai-chat-plus-btn')!.click();
    expect(host.querySelector('.ai-chat-plus-menu')?.classList.contains('open')).toBe(true);
    expect(host.querySelector('.ai-chat-plus-menu [data-action="attach"]')).not.toBeNull();
    expect(host.querySelector('.ai-chat-plus-menu [data-action="url"]')).not.toBeNull();
    expect(host.querySelector('.ai-chat-plus-menu [data-mode]')).toBeNull();

    host.querySelector<HTMLButtonElement>('.ai-chat-mode-current')!.click();
    expect(host.querySelector('.ai-chat-mode-menu')?.classList.contains('open')).toBe(true);
    host.querySelector<HTMLButtonElement>('.ai-chat-mode-btn[data-mode="chat"]')!.click();
    expect(host.querySelector('.ai-chat-mode-menu')?.classList.contains('open')).toBe(false);
    expect(host.querySelector('.ai-chat-mode-btn.active')?.getAttribute('data-mode')).toBe('chat');
    expect(host.querySelector('.ai-chat-mode-label')?.textContent).toBe('询问');
    panel.destroy();

    panel = create();
    expect(host.querySelector('.ai-chat-mode-btn.active')?.getAttribute('data-mode')).toBe('chat');
    panel.destroy();
  });

  it('keeps composer selection on the textarea layer so wrapped select-all cannot drift', () => {
    const host = document.getElementById('global-ai-host')!;
    const panel = createAiChatPanel({
      container: host,
      postMessage: () => undefined,
      getDocumentContent: () => '# Document',
      getFilePath: () => '/workspace/document.md',
      getFileName: () => 'document.md',
      applyDocumentEdit: () => undefined,
      copyText: () => undefined,
    });
    panel.open();
    const wrap = host.querySelector('.ai-chat-input-wrap')!;
    const input = host.querySelector<HTMLTextAreaElement>('.ai-chat-input')!;
    const highlight = host.querySelector('.ai-chat-input-highlight')!;
    input.value = 'line one\nline two\n';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(highlight.innerHTML.endsWith('<br>')).toBe(true);

    input.focus();
    input.setSelectionRange(0, input.value.length);
    input.dispatchEvent(new Event('select', { bubbles: true }));
    expect(wrap.classList.contains('is-selecting')).toBe(true);

    input.setSelectionRange(0, 0);
    input.dispatchEvent(new Event('select', { bubbles: true }));
    expect(wrap.classList.contains('is-selecting')).toBe(false);
    panel.destroy();
  });

  it('drags the composer top edge to change and persist input height', () => {
    const host = document.getElementById('global-ai-host')!;
    Object.defineProperty(host, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ top: 0, left: 0, bottom: 600, right: 360, width: 360, height: 600, x: 0, y: 0, toJSON: () => ({}) }),
    });
    const panel = createAiChatPanel({
      container: host,
      postMessage: () => undefined,
      getDocumentContent: () => '# Document',
      getFilePath: () => '/workspace/document.md',
      getFileName: () => 'document.md',
      applyDocumentEdit: () => undefined,
      copyText: () => undefined,
    });
    panel.open();
    const root = host.querySelector<HTMLElement>('.ai-chat-panel')!;
    Object.defineProperty(root, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ top: 0, left: 0, bottom: 600, right: 360, width: 360, height: 600, x: 0, y: 0, toJSON: () => ({}) }),
    });
    const input = host.querySelector<HTMLTextAreaElement>('.ai-chat-input')!;
    const resize = host.querySelector<HTMLElement>('.ai-chat-composer-resize')!;
    Object.defineProperty(input, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ top: 400, left: 0, bottom: 422, right: 360, width: 360, height: 22, x: 0, y: 400, toJSON: () => ({}) }),
    });

    resize.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientY: 400, pointerId: 1, bubbles: true }));
    resize.dispatchEvent(new PointerEvent('pointermove', { button: 0, clientY: 280, pointerId: 1, bubbles: true }));
    resize.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientY: 280, pointerId: 1, bubbles: true }));

    expect(input.style.height).toBe('142px');
    expect(window.localStorage.getItem('easyview-ai-chat-composer-height')).toBe('142');
    panel.destroy();
  });

  it('sends /skill and @mcp tokens parsed from the composer text', () => {
    const messages: EditorToHostMessage[] = [];
    const host = document.getElementById('global-ai-host')!;
    const panel = createAiChatPanel({
      container: host,
      postMessage: (message) => messages.push(message),
      getDocumentContent: () => '# Document',
      getFilePath: () => '/workspace/document.md',
      getFileName: () => 'document.md',
      applyDocumentEdit: () => undefined,
      copyText: () => undefined,
    });
    panel.open();
    const settingsReq = messages.find((message) => message.type === 'aiChat.getSettings') as { requestId: string };
    panel.handleMessage({
      type: 'aiChat.settingsResponse',
      requestId: settingsReq.requestId,
      settings: { baseUrl: 'https://api.example.com', models: ['m'], defaultModel: 'm', temperature: 1, topP: 1, maxTokens: 100, systemPrompt: '', stream: true },
      hasApiKey: true,
      hasWebSearchApiKey: false,
    });
    const input = host.querySelector<HTMLTextAreaElement>('.ai-chat-input')!;
    input.value = 'run /demo with @playwright';
    host.querySelector<HTMLButtonElement>('.ai-chat-send-btn')!.click();
    const send = messages.find((message) => message.type === 'aiChat.send') as Extract<EditorToHostMessage, { type: 'aiChat.send' }>;
    expect(send.skillIds).toEqual(['demo']);
    expect(send.mcpServerIds).toEqual(['playwright']);
    panel.destroy();
  });

  it('shows all tool calls of a reply on one line above the answer', () => {
    const messages: EditorToHostMessage[] = [];
    const host = document.getElementById('global-ai-host')!;
    const panel = createAiChatPanel({
      container: host,
      postMessage: (message) => messages.push(message),
      getDocumentContent: () => '# Document',
      getFilePath: () => '/workspace/document.md',
      getFileName: () => 'document.md',
      applyDocumentEdit: () => undefined,
      copyText: () => undefined,
    });
    panel.open();
    const settingsRequest = messages.find((message) => message.type === 'aiChat.getSettings') as { requestId: string };
    panel.handleMessage({
      type: 'aiChat.settingsResponse',
      requestId: settingsRequest.requestId,
      settings: { baseUrl: 'https://api.example.com', models: ['m'], defaultModel: 'm' } as never,
      hasApiKey: true,
      hasWebSearchApiKey: false,
    });
    host.querySelector<HTMLTextAreaElement>('.ai-chat-input')!.value = 'check the doc';
    host.querySelector<HTMLButtonElement>('.ai-chat-send-btn')!.click();
    const send = messages.find((message) => message.type === 'aiChat.send') as { requestId: string } | undefined;
    expect(send).toBeDefined();
    const tool = (phase: 'call' | 'result', toolName: string) => panel.handleMessage({ type: 'aiChat.tool', requestId: send!.requestId, phase, toolName, input: {} });
    tool('call', 'list_files');
    tool('result', 'list_files');
    tool('call', 'read_file');
    tool('result', 'read_file');
    tool('call', 'read_file');

    const reply = [...host.querySelectorAll('.ai-chat-msg.assistant')].at(-1)!;
    const line = reply.querySelector('.ai-chat-tool-line')!;
    expect(host.querySelectorAll('.ai-chat-tool-line')).toHaveLength(1);
    expect(line.textContent).toBe('工具调用 3 次：list_files · read_file ×2');
    expect(line.classList.contains('running')).toBe(true);
    expect(line.compareDocumentPosition(reply.querySelector('.ai-chat-bubble')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    tool('result', 'read_file');
    expect(host.querySelector('.ai-chat-tool-line')!.classList.contains('running')).toBe(false);
    panel.destroy();
  });

  describe('settings save', () => {
    afterEach(() => vi.useRealTimers());
    const setup = () => {
      const messages: EditorToHostMessage[] = [];
      const host = document.getElementById('global-ai-host')!;
      const panel = createAiChatPanel({
        container: host, postMessage: (message) => messages.push(message),
        getDocumentContent: () => '', getFilePath: () => '', getFileName: () => '', applyDocumentEdit: () => undefined, copyText: () => undefined,
      });
      panel.open();
      const getSettings = messages.find((message) => message.type === 'aiChat.getSettings') as { requestId: string };
      panel.handleMessage({
        type: 'aiChat.settingsResponse',
        requestId: getSettings.requestId,
        settings: {
          baseUrl: 'https://api.example.com',
          models: ['m'],
          defaultModel: 'm',
          temperature: 1,
          topP: 1,
          maxTokens: 100,
          systemPrompt: '',
          stream: true,
        },
        hasApiKey: true,
        hasWebSearchApiKey: false,
      });
      host.querySelector<HTMLButtonElement>('[data-action="settings"]')!.click();
      const dialog = document.querySelector<HTMLElement>('.easyview-settings-dialog')!;
      const [models] = dialog.querySelectorAll<HTMLTextAreaElement>('textarea');
      const [temperature, topP, maxTokens] = dialog.querySelectorAll<HTMLInputElement>('input[type="number"]');
      const [apiKey, webSearchKey] = dialog.querySelectorAll<HTMLInputElement>('input[type="password"]');
      models.value = 'deepseek-chat\ndeepseek-reasoner';
      temperature.value = '0.7'; topP.value = '1'; maxTokens.value = '4096';
      apiKey.value = 'test-key'; webSearchKey.value = '';
      return {
        messages, panel, dialog,
        error: () => dialog.querySelector<HTMLElement>('.easyview-settings-error')!,
        save: dialog.querySelector<HTMLButtonElement>('.easyview-settings-footer .is-primary')!,
      };
    };
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    it('opens the sectioned settings dialog without helper notes', () => {
      const { panel, dialog } = setup();
      expect([...dialog.querySelectorAll('.easyview-settings-section')].map((section) => section.textContent))
        .toEqual(['连接', '模型', '生成']);
      expect([...dialog.querySelectorAll('.easyview-settings-label')].map((label) => label.textContent))
        .toEqual(['API Key', 'Brave Search API Key', 'Base URL', '模型列表', '系统提示词']);
      expect(dialog.querySelector('.easyview-settings-param-group')).toBeTruthy();
      expect(dialog.querySelector('.easyview-settings-note')).toBeNull();
      expect(dialog.querySelector('.easyview-settings-hint.is-ok')?.textContent).toBe('已保存');
      expect(dialog.querySelector('.easyview-settings-check')?.textContent).toContain('流式输出');
      panel.destroy();
      document.querySelector('.easyview-settings-overlay')?.remove();
    });
    it('waits for settings and key replies, skips an empty optional key, and reports key errors', async () => {
      const { messages, panel, error, save } = setup();
      save.click();
      const saves = messages.filter((m) => m.type === 'aiChat.saveSettings' || m.type === 'aiChat.saveApiKey' || m.type === 'aiChat.saveWebSearchApiKey');
      expect(saves.map((m) => m.type)).toEqual(['aiChat.saveSettings', 'aiChat.saveApiKey']);
      expect(save.disabled).toBe(true);
      const id = (m: EditorToHostMessage) => (m as { requestId: string }).requestId;
      panel.handleMessage({ type: 'aiChat.settingsSaved', requestId: 'someone-else', ok: true });
      panel.handleMessage({ type: 'aiChat.settingsSaved', requestId: id(saves[0]), ok: true });
      await flush();
      expect(save.disabled).toBe(true);
      panel.handleMessage({ type: 'aiChat.settingsSaved', requestId: id(saves[1]), ok: false, message: 'Keychain denied' });
      await flush();
      expect(error().textContent).toBe('Keychain denied'); expect(save.disabled).toBe(false);
      panel.handleMessage({ type: 'aiChat.settingsSaved', requestId: 'x', ok: true });
      save.click();
      const retry = messages.filter((m) => m.type === 'aiChat.saveSettings' || m.type === 'aiChat.saveApiKey').slice(-2);
      for (const message of retry) panel.handleMessage({ type: 'aiChat.settingsSaved', requestId: id(message), ok: true });
      await flush();
      expect(document.querySelector('.easyview-settings-overlay')).toBeNull();
      panel.destroy();
    });
    it('keeps the dialog open with an error for invalid values', () => {
      const { messages, panel, dialog, error, save } = setup();
      dialog.querySelector<HTMLTextAreaElement>('textarea')!.value = '  ';
      save.click();
      expect(error().textContent).toBe('模型列表不能为空');
      expect(messages.some((m) => m.type === 'aiChat.saveSettings')).toBe(false);
      panel.destroy();
      document.querySelector('.easyview-settings-overlay')?.remove();
    });
    it('times out instead of staying at "Saving…" forever', async () => {
      vi.useFakeTimers();
      const { panel, error, save } = setup();
      save.click();
      vi.advanceTimersByTime(SETTINGS_SAVE_TIMEOUT_MS + 1);
      await vi.runAllTimersAsync();
      expect(error().textContent).toContain('保存超时');
      expect(save.disabled).toBe(false);
      panel.destroy();
      document.querySelector('.easyview-settings-overlay')?.remove();
    });
  });
});

describe('AI conversation lifetime', () => {
  function setup(applyDocumentEdit: (content: string) => void | Promise<void> = () => undefined) {
    document.body.innerHTML = '<div id="editor-body"></div>';
    window.localStorage.clear();
    const sent: EditorToHostMessage[] = [];
    const panel = createAiChatPanel({ postMessage: message => sent.push(message), getDocumentContent: () => 'original', getFilePath: () => '/audit.md', getFileName: () => 'audit.md', applyDocumentEdit, copyText: () => undefined });
    panel.open();
    const request = sent.find(message => message.type === 'aiChat.getSettings')! as { requestId: string };
    panel.handleMessage({ type: 'aiChat.settingsResponse', requestId: request.requestId, settings: { baseUrl: '', models: ['test'], defaultModel: 'test', temperature: 1, topP: 1, maxTokens: 100, systemPrompt: '', stream: true }, hasApiKey: true, hasWebSearchApiKey: false });
    return { panel, sent, send(text: string) {
      document.querySelector<HTMLTextAreaElement>('.ai-chat-input')!.value = text;
      document.querySelector<HTMLButtonElement>('.ai-chat-send-btn')!.click();
      return (sent.filter(message => message.type === 'aiChat.send').at(-1)! as { requestId: string }).requestId;
    } };
  }
  it('bounds retained messages, pages earlier rows, and reuses completed reply DOM', () => {
    const { panel, send } = setup();
    let id = send('first'); panel.handleMessage({ type: 'aiChat.done', requestId: id, content: 'answer', finishReason: 'stop' });
    const row = document.querySelector('.ai-chat-msg.assistant');
    id = send('second'); panel.handleMessage({ type: 'aiChat.done', requestId: id, content: 'answer 2', finishReason: 'stop' });
    expect(document.querySelector('.ai-chat-msg.assistant')).toBe(row);
    for (let i = 2; i < 105; i++) {
      id = send(`message ${i}`); panel.handleMessage({ type: 'aiChat.done', requestId: id, content: `answer ${i}`, finishReason: 'stop' });
    }
    expect(document.querySelectorAll('.ai-chat-msg')).toHaveLength(80);
    const activeId = localStorage.getItem('easyview-ai-chat-active-thread')!;
    expect(JSON.parse(localStorage.getItem(`easyview-ai-chat-thread:${activeId}`)!).messages).toHaveLength(200);
    document.querySelector<HTMLButtonElement>('.ai-chat-earlier')!.click();
    expect(document.querySelectorAll('.ai-chat-msg')).toHaveLength(160);
    panel.destroy();
  });

  it('keeps the conversation when the focused file changes, and history can jump back', () => {
    let path = '/a.md';
    document.body.innerHTML = '<div id="editor-body"></div>';
    window.localStorage.clear();
    const sent: EditorToHostMessage[] = [];
    const panel = createAiChatPanel({
      postMessage: (message) => sent.push(message),
      getDocumentContent: () => 'doc',
      getFilePath: () => path,
      getFileName: () => path.split('/').pop()!,
      applyDocumentEdit: () => undefined,
      copyText: () => undefined,
    });
    panel.open();
    const settingsReq = sent.find((message) => message.type === 'aiChat.getSettings')! as { requestId: string };
    panel.handleMessage({
      type: 'aiChat.settingsResponse',
      requestId: settingsReq.requestId,
      settings: { baseUrl: '', models: ['test'], defaultModel: 'test', temperature: 1, topP: 1, maxTokens: 100, systemPrompt: '', stream: true },
      hasApiKey: true,
      hasWebSearchApiKey: false,
    });
    document.querySelector<HTMLTextAreaElement>('.ai-chat-input')!.value = 'first thread';
    document.querySelector<HTMLButtonElement>('.ai-chat-send-btn')!.click();
    const firstId = (sent.filter((message) => message.type === 'aiChat.send').at(-1)! as { requestId: string }).requestId;
    panel.handleMessage({ type: 'aiChat.done', requestId: firstId, content: 'answer one', finishReason: 'stop' });
    expect(document.querySelector('.ai-chat-msg.user')!.textContent).toContain('first thread');

    path = '/b.md';
    panel.setFilePath('/b.md');
    expect(document.querySelector('.ai-chat-msg.user')!.textContent).toContain('first thread');

    document.querySelector<HTMLButtonElement>('[data-action="new-chat"]')!.click();
    expect(document.querySelector('.ai-chat-msg')).toBeNull();
    document.querySelector<HTMLTextAreaElement>('.ai-chat-input')!.value = 'second thread';
    document.querySelector<HTMLButtonElement>('.ai-chat-send-btn')!.click();
    const secondId = (sent.filter((message) => message.type === 'aiChat.send').at(-1)! as { requestId: string }).requestId;
    panel.handleMessage({ type: 'aiChat.done', requestId: secondId, content: 'answer two', finishReason: 'stop' });

    document.querySelector<HTMLButtonElement>('[data-action="history"]')!.click();
    expect(document.querySelector('[data-history-panel]')!.classList.contains('open')).toBe(true);
    document.querySelector<HTMLButtonElement>('[data-action="history"]')!.click();
    expect(document.querySelector('[data-history-panel]')!.classList.contains('open')).toBe(false);
    document.querySelector<HTMLButtonElement>('[data-action="history"]')!.click();
    expect(document.querySelector('.ai-chat-history-search')).not.toBeNull();
    expect(document.querySelector('.ai-chat-history-section-title')).not.toBeNull();
    const items = document.querySelectorAll<HTMLElement>('.ai-chat-history-item');
    expect(items.length).toBeGreaterThanOrEqual(2);
    items[items.length - 1]!.click(); // older first thread (list is newest-first)
    expect(document.querySelector('.ai-chat-msg.user')!.textContent).toContain('first thread');
    expect(document.querySelector('[data-history-panel]')!.classList.contains('open')).toBe(false);
    panel.destroy();
  });

  it('migrates legacy per-file history into unbound threads', () => {
    window.localStorage.clear();
    window.localStorage.setItem(
      'easyview-ai-chat-history:/workspace/old.md',
      JSON.stringify({ version: 1, mode: 'agent', messages: [{ role: 'user', content: 'legacy hello' }, { role: 'assistant', content: 'legacy reply' }] }),
    );
    document.body.innerHTML = '<div id="editor-body"></div>';
    const panel = createAiChatPanel({
      postMessage: () => undefined,
      getDocumentContent: () => '#',
      getFilePath: () => '/workspace/other.md',
      getFileName: () => 'other.md',
      applyDocumentEdit: () => undefined,
      copyText: () => undefined,
    });
    expect(window.localStorage.getItem('easyview-ai-chat-history:/workspace/old.md')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem('easyview-ai-chat-threads')!).length).toBe(1);
    expect(document.body.querySelector('.ai-chat-msg.user')?.textContent ?? '').toContain('legacy hello');
    panel.setFilePath('/workspace/another.md');
    expect(document.body.querySelector('.ai-chat-msg.user')?.textContent ?? '').toContain('legacy hello');
    panel.destroy();
  });
  it('acknowledges a background edit only after its document accepts it', async () => {
    let accept!: () => void;
    const applied = vi.fn(() => new Promise<void>(resolve => { accept = resolve; }));
    const { panel, sent, send } = setup(applied);
    const requestId = send('edit'); panel.setSuspended(true);
    panel.handleMessage({ type: 'aiChat.applyPatches', requestId, operationId: 'edit-1', path: '/audit.md', patches: [{ description: 'edit', expectedText: 'original', replacement: 'changed' }] });
    expect(applied).toHaveBeenCalledWith('changed');
    expect(sent.some(message => message.type === 'aiChat.patchesApplied')).toBe(false);
    accept(); await Promise.resolve(); await Promise.resolve();
    expect(sent).toContainEqual({ type: 'aiChat.patchesApplied', requestId, operationId: 'edit-1', error: undefined });
    panel.destroy();
  });
  it('reports a patch conflict instead of acknowledging a successful edit', async () => {
    const applied = vi.fn(); const { panel, sent, send } = setup(applied); const requestId = send('edit');
    panel.handleMessage({ type: 'aiChat.applyPatches', requestId, operationId: 'conflict', path: '/audit.md', patches: [{ description: 'edit', expectedText: 'missing anchor', replacement: 'changed' }] });
    await Promise.resolve(); await Promise.resolve();
    expect(applied).not.toHaveBeenCalled();
    expect(sent.find(message => message.type === 'aiChat.patchesApplied')).toMatchObject({ operationId: 'conflict', error: expect.any(String) });
    panel.destroy();
  });
  it('shows an xlsx cell diff, writes only on Apply, and offers Undo', () => {
    const { panel, sent, send } = setup();
    const requestId = send('把 B2 改成 7');
    panel.handleMessage({ type: 'aiChat.officeProposal', requestId, proposalId: 'p1', fileName: 'book.xlsx', changes: [{ sheet: 'Sales', ref: 'B2', before: 3, after: 7 }], total: 1, structural: [], truncated: false });
    const box = document.querySelector('.ai-chat-office-edit')!;
    expect(box.textContent).toContain('book.xlsx');
    expect(box.querySelector('td.before')!.textContent).toBe('3');
    expect(box.querySelector('td.after')!.textContent).toBe('7');
    expect(sent.some((m) => m.type === 'aiChat.officeDecision')).toBe(false);
    document.querySelector<HTMLButtonElement>('.ai-chat-office-btn.apply')!.click();
    expect(sent).toContainEqual({ type: 'aiChat.officeDecision', requestId, proposalId: 'p1', accepted: true });
    panel.handleMessage({ type: 'aiChat.officeCommitted', requestId, commitId: 'p1', filePath: '/ws/book.xlsx', backup: 'git show refs/easyview/ai-backups/x' });
    panel.handleMessage({ type: 'aiChat.done', requestId, content: 'B2 已改为 7', finishReason: 'stop' });
    document.querySelector<HTMLButtonElement>('.ai-chat-office-btn.undo')!.click();
    const undo = sent.find((m) => m.type === 'aiChat.officeUndo') as { requestId: string; commitId: string };
    expect(undo.commitId).toBe('p1');
    panel.handleMessage({ type: 'aiChat.officeUndone', requestId: undo.requestId, commitId: 'p1', filePath: '/ws/book.xlsx' });
    expect(document.querySelector('.ai-chat-office-edit')!.classList.contains('undone')).toBe(true);
    expect(document.querySelector('.ai-chat-office-btn')).toBeNull();
    panel.destroy();
  });
  it('rejecting a proposal sends a negative decision and keeps no buttons', () => {
    const { panel, sent, send } = setup();
    const requestId = send('改');
    panel.handleMessage({ type: 'aiChat.officeProposal', requestId, proposalId: 'p2', fileName: 'b.xlsx', changes: [{ sheet: 'S', ref: 'A1', before: null, after: 'x' }], total: 1, structural: ['S: +1 row(s) at 2'], truncated: false });
    document.querySelector<HTMLButtonElement>('.ai-chat-office-btn.reject')!.click();
    expect(sent).toContainEqual({ type: 'aiChat.officeDecision', requestId, proposalId: 'p2', accepted: false });
    expect(document.querySelector('.ai-chat-office-edit')!.classList.contains('rejected')).toBe(true);
    expect(document.querySelector('.ai-chat-office-btn')).toBeNull();
    panel.destroy();
  });
  it('summarizes a large proposal and renders only the first 50 rows', () => {
    const { panel, send } = setup();
    const requestId = send('全部单价上调 10%');
    const changes = Array.from({ length: 1000 }, (_, i) => ({ sheet: 'S', ref: `C${i + 2}`, before: i, after: i * 1.1 }));
    panel.handleMessage({ type: 'aiChat.officeProposal', requestId, proposalId: 'big', fileName: 'big.xlsx', changes, total: 30000, structural: [], truncated: true });
    const box = document.querySelector('.ai-chat-office-edit')!;
    expect(box.querySelectorAll('tbody tr')).toHaveLength(50);
    expect(box.querySelector('.ai-chat-office-title')!.textContent).toContain('共 30000 处');
    expect(box.querySelector('.ai-chat-office-more')!.textContent).toBe('共 30000 处修改，仅显示前 50 处');
    panel.destroy();
  });

  it('docx proposal: per-item exclude then apply writes body with accept-all resolution', () => {
    const { panel, sent, send } = setup();
    const requestId = send('改合同措辞');
    panel.handleMessage({
      type: 'aiChat.officeProposal',
      requestId,
      proposalId: 'd1',
      fileName: 'contract.docx',
      kind: 'docx',
      changes: [
        { sheet: '¶0', ref: '甲方', before: '甲方', after: '委托方' },
        { sheet: '¶1', ref: '乙方', before: '乙方', after: '受托方' },
      ],
      total: 2,
      structural: [],
      truncated: false,
      docxChanges: [
        { index: 0, paragraphIndex: 0, search: '甲方', replaceWith: '委托方', before: '甲方', after: '委托方' },
        { index: 1, paragraphIndex: 1, search: '乙方', replaceWith: '受托方', before: '乙方', after: '受托方' },
      ],
      docxComments: [{ paragraphIndex: 0, text: '请法务确认' }],
    });
    const box = document.querySelector('.ai-chat-office-edit')!;
    expect(box.querySelector('.ai-chat-office-title')!.textContent).toContain('contract.docx');
    expect(box.querySelector('.ai-chat-office-title')!.textContent).toContain('2 处正文');
    expect(box.querySelector('.ai-chat-office-title')!.textContent).toContain('1 条批注');
    expect(box.querySelector('.ai-chat-office-status')!.textContent).toContain('应用');
    expect(box.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(box.querySelector('.ai-chat-office-btn.accept-all')).toBeNull();
    expect(box.querySelector('.ai-chat-office-btn.apply')).not.toBeNull();

    const rejectButtons = box.querySelectorAll<HTMLButtonElement>('.ai-chat-office-item-actions button');
    // each row: Keep + Exclude
    expect(rejectButtons.length).toBe(4);
    rejectButtons[3]!.click(); // exclude second change
    expect(document.querySelectorAll('tr.ai-chat-office-row-rejected')).toHaveLength(1);

    document.querySelector<HTMLButtonElement>('.ai-chat-office-btn.apply')!.click();
    expect(sent).toContainEqual({
      type: 'aiChat.officeDecision',
      requestId,
      proposalId: 'd1',
      accepted: true,
      resolution: 'accept-all',
      itemDecisions: [
        { index: 0, accept: true },
        { index: 1, accept: false },
      ],
    });
    panel.destroy();
  });

  it('renders workspace file chips and sends fileRefs', () => {
    const { panel, sent } = setup();
    panel.addWorkspaceFileRefs(['docs/README.zh-CN.md', 'docs/README.zh-CN.md', '../escape.md']);
    expect(document.querySelectorAll('.ai-chat-pending-file')).toHaveLength(1);
    expect(document.querySelector('.ai-chat-pending-file-name')!.textContent).toBe('README.zh-CN.md');
    document.querySelector<HTMLTextAreaElement>('.ai-chat-input')!.value = '总结一下';
    document.querySelector<HTMLButtonElement>('.ai-chat-send-btn')!.click();
    const send = sent.find((message): message is Extract<EditorToHostMessage, { type: 'aiChat.send' }> => message.type === 'aiChat.send');
    expect(send?.fileRefs).toEqual([{ relativePath: 'docs/README.zh-CN.md', name: 'README.zh-CN.md' }]);
    expect(send?.userMessage).toBe('总结一下');
    const chip = document.querySelector<HTMLElement>('.ai-chat-msg-file-ref');
    expect(chip?.title).toBe('docs/README.zh-CN.md');
    expect(chip?.querySelector('.ai-chat-msg-file-ref-label')?.textContent).toBe('@README.zh-CN.md');
    expect(document.querySelector('.ai-chat-msg.user .ai-chat-bubble')?.textContent).toBe('总结一下');
    expect(document.querySelector('.ai-chat-msg.user .ai-chat-bubble')?.textContent).not.toContain('docs/');
    panel.destroy();
  });

  it('attaches a copied document image instead of pasting its Markdown text', async () => {
    const { panel } = setup();
    const input = document.querySelector<HTMLTextAreaElement>('.ai-chat-input')!;
    const data = new DataTransfer();
    data.setData('text/plain', '![shot](./shot.png)');
    data.setData('text/html', '<img src="data:image/png;base64,AA==">');
    const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    await expect.poll(() => document.querySelector('.ai-chat-pending-attachment img')?.getAttribute('src')).toBe('data:image/png;base64,AA==');
    expect(event.defaultPrevented).toBe(true);
    expect(input.value).toBe('');
    panel.destroy();
  });

  it('pastes a copied document image with Ctrl+V the same way as the paste event', async () => {
    const platform = Object.getOwnPropertyDescriptor(Navigator.prototype, 'platform')
      ?? Object.getOwnPropertyDescriptor(navigator, 'platform');
    Object.defineProperty(navigator, 'platform', { configurable: true, value: 'MacIntel' });
    const clipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        read: async () => [{
          types: ['text/plain', 'text/html'],
          getType: async (type: string) => new Blob(
            [type === 'text/html' ? '<img src="data:image/png;base64,AA==">' : '![shot](./shot.png)'],
            { type },
          ),
        }],
        readText: async () => '![shot](./shot.png)',
      },
    });
    const { panel } = setup();
    const input = document.querySelector<HTMLTextAreaElement>('.ai-chat-input')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', ctrlKey: true, bubbles: true, cancelable: true }));
    await expect.poll(() => document.querySelector('.ai-chat-pending-attachment img')?.getAttribute('src')).toBe('data:image/png;base64,AA==');
    expect(input.value).toBe('');
    panel.destroy();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
    if (platform) Object.defineProperty(navigator, 'platform', platform);
  });
});
