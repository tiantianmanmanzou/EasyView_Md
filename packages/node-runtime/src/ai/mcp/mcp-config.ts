/**
 * Loads MCP server configs compatible with Cursor and Claude Code.
 *
 * Merge order (later overwrites earlier on same id):
 *   ~/.claude.json mcpServers
 *   ~/.claude.json projects[<workspace>].mcpServers
 *   ~/.cursor/mcp.json
 *   <workspace>/.mcp.json
 *   <workspace>/.cursor/mcp.json
 *   <workspace>/.easyview/mcp.json
 */

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AiChatMcpRef } from '@easyview/contracts';

export interface EasyViewMcpServerConfig {
  id: string;
  command: string;
  args: string[];
  env: Record<string, string>;
  cwd?: string;
}

export function mcpConfigPath(workspaceRootPath: string): string {
  return path.join(workspaceRootPath, '.easyview', 'mcp.json');
}

function asStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === 'string') out[key] = entry;
  }
  return out;
}

export function parseMcpServersConfig(raw: unknown): EasyViewMcpServerConfig[] {
  if (!raw || typeof raw !== 'object') return [];
  const servers = (raw as { mcpServers?: unknown }).mcpServers;
  if (!servers || typeof servers !== 'object') return [];
  const result: EasyViewMcpServerConfig[] = [];
  for (const [id, value] of Object.entries(servers as Record<string, unknown>)) {
    if (!id.trim() || !value || typeof value !== 'object') continue;
    const entry = value as Record<string, unknown>;
    // Skip disabled Cursor/Claude entries when present.
    if (entry.disabled === true) continue;
    if (typeof entry.command !== 'string' || !entry.command.trim()) continue;
    const args = Array.isArray(entry.args)
      ? entry.args.filter((item): item is string => typeof item === 'string')
      : [];
    result.push({
      id: id.trim(),
      command: entry.command.trim(),
      args,
      env: asStringRecord(entry.env),
      ...(typeof entry.cwd === 'string' && entry.cwd.trim() ? { cwd: entry.cwd.trim() } : {}),
    });
  }
  return result.sort((a, b) => a.id.localeCompare(b.id));
}

async function readMcpFile(filePath: string): Promise<EasyViewMcpServerConfig[]> {
  try {
    const text = await fs.readFile(filePath, 'utf8');
    return parseMcpServersConfig(JSON.parse(text) as unknown);
  } catch {
    return [];
  }
}

function mergeServerLayers(layers: EasyViewMcpServerConfig[][]): EasyViewMcpServerConfig[] {
  const byId = new Map<string, EasyViewMcpServerConfig>();
  for (const layer of layers) {
    for (const server of layer) byId.set(server.id, server);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

async function loadClaudeHomeServers(workspaceRootPath: string | null): Promise<EasyViewMcpServerConfig[]> {
  const claudeJsonPath = path.join(os.homedir(), '.claude.json');
  try {
    const raw = JSON.parse(await fs.readFile(claudeJsonPath, 'utf8')) as {
      mcpServers?: unknown;
      projects?: Record<string, { mcpServers?: unknown }>;
    };
    const layers: EasyViewMcpServerConfig[][] = [parseMcpServersConfig(raw)];
    if (workspaceRootPath && raw.projects) {
      const project = raw.projects[workspaceRootPath] ?? raw.projects[path.resolve(workspaceRootPath)];
      if (project) layers.push(parseMcpServersConfig(project));
    }
    return mergeServerLayers(layers);
  } catch {
    return [];
  }
}

export async function loadWorkspaceMcpServers(workspaceRootPath: string | null): Promise<EasyViewMcpServerConfig[]> {
  const home = os.homedir();
  const layers: EasyViewMcpServerConfig[][] = [];

  layers.push(await loadClaudeHomeServers(workspaceRootPath));
  layers.push(await readMcpFile(path.join(home, '.cursor', 'mcp.json')));

  if (workspaceRootPath) {
    layers.push(await readMcpFile(path.join(workspaceRootPath, '.mcp.json')));
    layers.push(await readMcpFile(path.join(workspaceRootPath, '.cursor', 'mcp.json')));
    layers.push(await readMcpFile(mcpConfigPath(workspaceRootPath)));
  }

  return mergeServerLayers(layers);
}

export async function listWorkspaceMcpRefs(
  workspaceRootPath: string | null,
  query = '',
): Promise<AiChatMcpRef[]> {
  const q = query.trim().toLowerCase();
  const servers = await loadWorkspaceMcpServers(workspaceRootPath);
  return servers
    .filter((server) => {
      if (!q) return true;
      return server.id.toLowerCase().includes(q) || server.command.toLowerCase().includes(q);
    })
    .map((server) => ({
      id: server.id,
      title: server.id,
      description: [server.command, ...server.args].join(' '),
    }));
}
