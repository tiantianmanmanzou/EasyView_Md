import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { listWorkspaceMcpRefs, loadWorkspaceMcpServers, parseMcpServersConfig } from './mcp-config';
import { mcpToolName } from './mcp-session-manager';

describe('mcp-config', () => {
  let root: string;

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('parses Cursor-compatible mcpServers and merges workspace over home', async () => {
    expect(parseMcpServersConfig({
      mcpServers: {
        playwright: { command: 'npx', args: ['-y', '@playwright/mcp'], env: { FOO: '1' } },
        broken: { args: ['x'] },
        blender: { command: 'blender-mcp' },
      },
    }).map((s) => s.id)).toEqual(['blender', 'playwright']);

    root = await mkdtemp(path.join(os.tmpdir(), 'easyview-mcp-'));
    await mkdir(path.join(root, '.easyview'), { recursive: true });
    const unique = `easyview-local-${Date.now()}`;
    await writeFile(path.join(root, '.easyview', 'mcp.json'), JSON.stringify({
      mcpServers: {
        [unique]: { command: 'node', args: ['server.js'] },
      },
    }), 'utf8');

    const servers = await loadWorkspaceMcpServers(root);
    expect(servers.some((s) => s.id === unique && s.command === 'node')).toBe(true);
    // Home Cursor/Claude configs are also visible.
    expect(servers.length).toBeGreaterThan(1);
    expect(await listWorkspaceMcpRefs(root, unique)).toEqual([
      { id: unique, title: unique, description: 'node server.js' },
    ]);
  });

  it('namespaces MCP tool names safely', () => {
    expect(mcpToolName('play wright', 'browser.open')).toBe('mcp_play_wright__browser_open');
  });

  it('lists home MCP servers even without a workspace', async () => {
    const servers = await loadWorkspaceMcpServers(null);
    expect(servers.length).toBeGreaterThan(0);
  });
});
