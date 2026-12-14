import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiChatHost } from './ai-chat-host';
import { DEFAULT_AI_CHAT_SETTINGS } from '@easyview/contracts';

function sseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('AiChatHost', () => {
  let tempDir = '';

  afterEach(async () => {
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
    tempDir = '';
  });

  it('loads default settings and reports missing api key', async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'easyview-ai-chat-'));
    const settingsPath = path.join(tempDir, 'settings.json');
    const posted: unknown[] = [];
    const host = new AiChatHost({
      settingsFilePath: settingsPath,
      secretStore: {
        getApiKey: async () => null,
        setApiKey: async () => undefined,
        getWebSearchApiKey: async () => null,
        setWebSearchApiKey: async () => undefined,
      },
      postMessage: (message) => {
        posted.push(message);
      },
    });

    await host.handle({ type: 'aiChat.getSettings', requestId: 'req-1' });
    expect(posted).toEqual([
      {
        type: 'aiChat.settingsResponse',
        requestId: 'req-1',
        settings: DEFAULT_AI_CHAT_SETTINGS,
        hasApiKey: false,
        hasWebSearchApiKey: false,
      },
    ]);
  });

  it('persists settings and api key', async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'easyview-ai-chat-'));
    const settingsPath = path.join(tempDir, 'settings.json');
    let apiKey = '';
    const posted: unknown[] = [];
    const host = new AiChatHost({
      settingsFilePath: settingsPath,
      secretStore: {
        getApiKey: async () => apiKey,
        setApiKey: async (value) => {
          apiKey = value;
        },
        getWebSearchApiKey: async () => null,
        setWebSearchApiKey: async () => undefined,
      },
      postMessage: (message) => {
        posted.push(message);
      },
    });

    await host.handle({
      type: 'aiChat.saveSettings',
      requestId: 'save-settings',
      settings: { ...DEFAULT_AI_CHAT_SETTINGS, temperature: 0.7 },
    });
    await host.handle({ type: 'aiChat.saveApiKey', requestId: 'save-key', apiKey: 'sk-test' });

    const saved = JSON.parse(await readFile(settingsPath, 'utf8')) as { temperature: number };
    expect(saved.temperature).toBe(0.7);
    expect(apiKey).toBe('sk-test');
    expect(posted).toContainEqual({
      type: 'aiChat.settingsSaved',
      requestId: 'save-settings',
      ok: true,
      message: '已保存',
    });
  });

  it('lists MCP servers and skills from workspace/home configs', async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'easyview-ai-chat-'));
    const settingsPath = path.join(tempDir, 'settings.json');
    const workspace = path.join(tempDir, 'workspace');
    const easyviewDir = path.join(workspace, '.easyview');
    const skillsDir = path.join(easyviewDir, 'skills', 'demo-skill');
    const { mkdir, writeFile } = await import('node:fs/promises');
    await mkdir(skillsDir, { recursive: true });
    await writeFile(path.join(easyviewDir, 'mcp.json'), JSON.stringify({
      mcpServers: {
        'fixture-mcp': { command: 'npx', args: ['-y', 'fixture-server'] },
      },
    }));
    await writeFile(path.join(skillsDir, 'SKILL.md'), '---\nname: demo-skill\ndescription: Fixture skill\n---\n# Demo\n');
    const posted: unknown[] = [];
    const host = new AiChatHost({
      settingsFilePath: settingsPath,
      secretStore: {
        getApiKey: async () => null,
        setApiKey: async () => undefined,
        getWebSearchApiKey: async () => null,
        setWebSearchApiKey: async () => undefined,
      },
      postMessage: (message) => {
        posted.push(message);
      },
      getToolContext: async () => ({ workspaceRootPath: workspace }),
    });

    await host.handle({ type: 'aiChat.listMcpServers', requestId: 'mcp-1', query: 'fixture' });
    await host.handle({ type: 'aiChat.listSkills', requestId: 'skill-1', query: 'demo' });

    expect(posted).toContainEqual({
      type: 'aiChat.mcpServers',
      requestId: 'mcp-1',
      servers: [{ id: 'fixture-mcp', title: 'fixture-mcp', description: 'npx -y fixture-server' }],
    });
    const skillsMsg = posted.find((m): m is { type: string; skills: Array<{ id: string }> } =>
      typeof m === 'object' && m !== null && (m as { type?: string }).type === 'aiChat.skills');
    expect(skillsMsg?.skills.some((s) => s.id === 'demo-skill')).toBe(true);
  });

  it('streams chat completion deltas and done', async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'easyview-ai-chat-'));
    const settingsPath = path.join(tempDir, 'settings.json');
    const fetchImpl = vi.fn(async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"content":"你"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"好"}}]}\n\n',
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
        'data: [DONE]\n\n',
      ]),
    );
    const posted: unknown[] = [];
    let finished: (() => void) | undefined;
    const donePromise = new Promise<void>((resolve) => {
      finished = resolve;
    });
    const host = new AiChatHost({
      settingsFilePath: settingsPath,
      secretStore: {
        getApiKey: async () => 'sk-test',
        setApiKey: async () => undefined,
        getWebSearchApiKey: async () => null,
        setWebSearchApiKey: async () => undefined,
      },
      postMessage: (message) => {
        posted.push(message);
        if (message.type === 'aiChat.done' || message.type === 'aiChat.error') {
          finished?.();
        }
      },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await host.handle({
      type: 'aiChat.send',
      requestId: 'chat-1',
      mode: 'chat',
      model: 'deepseek-chat',
      userMessage: 'hi',
      attachments: [],
      history: [],
    });
    await donePromise;

    expect(posted).toContainEqual({
      type: 'aiChat.delta',
      requestId: 'chat-1',
      text: '你',
      reasoning: undefined,
    });
    expect(posted).toContainEqual({
      type: 'aiChat.done',
      requestId: 'chat-1',
      content: '你好',
      reasoning: undefined,
      finishReason: 'stop',
    });
  });
});
