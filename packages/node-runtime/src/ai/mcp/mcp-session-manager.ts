/**
 * Lazy stdio MCP client sessions for Agent @mentions.
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { jsonSchema, tool, type ToolSet } from 'ai';
import { z } from 'zod';
import type { EasyViewMcpServerConfig } from './mcp-config';
import { loadWorkspaceMcpServers } from './mcp-config';

const IDLE_MS = 5 * 60_000;

interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

interface McpSession {
  config: EasyViewMcpServerConfig;
  client: Client;
  transport: StdioClientTransport;
  tools: McpToolInfo[];
  lastUsedAt: number;
  idleTimer?: ReturnType<typeof setTimeout>;
}

function sanitizeToolSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'tool';
}

export function mcpToolName(serverId: string, toolName: string): string {
  return `mcp_${sanitizeToolSegment(serverId)}__${sanitizeToolSegment(toolName)}`;
}

function toolInputSchema(schema: Record<string, unknown> | undefined) {
  if (schema && typeof schema === 'object') {
    return jsonSchema(schema as Record<string, unknown>);
  }
  return z.object({}).passthrough();
}

function stringifyToolResult(result: unknown): string {
  if (result == null) return '';
  if (typeof result === 'string') return result;
  try {
    return JSON.stringify(result);
  } catch {
    return String(result);
  }
}

export class McpSessionManager {
  private readonly sessions = new Map<string, McpSession>();
  private configs = new Map<string, EasyViewMcpServerConfig>();
  private workspaceRoot: string | null = null;

  async refreshConfig(workspaceRootPath: string | null): Promise<void> {
    this.workspaceRoot = workspaceRootPath;
    const servers = await loadWorkspaceMcpServers(workspaceRootPath);
    this.configs = new Map(servers.map((server) => [server.id, server]));
    for (const id of [...this.sessions.keys()]) {
      if (!this.configs.has(id)) await this.closeSession(id);
    }
  }

  async ensureConnected(serverIds: readonly string[]): Promise<{ tools: ToolSet; errors: string[] }> {
    const tools: ToolSet = {};
    const errors: string[] = [];
    const unique = [...new Set(serverIds.map((id) => id.trim()).filter(Boolean))];
    for (const serverId of unique) {
      try {
        const session = await this.getOrCreateSession(serverId);
        Object.assign(tools, this.sessionToToolSet(session));
      } catch (error) {
        errors.push(`MCP @${serverId}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return { tools, errors };
  }

  async dispose(): Promise<void> {
    await Promise.all([...this.sessions.keys()].map((id) => this.closeSession(id)));
  }

  private async getOrCreateSession(serverId: string): Promise<McpSession> {
    const existing = this.sessions.get(serverId);
    if (existing) {
      this.touch(existing);
      return existing;
    }
    const config = this.configs.get(serverId);
    if (!config) throw new Error(`server "${serverId}" is not configured in .easyview/mcp.json`);

    const transport = new StdioClientTransport({
      command: config.command,
      args: config.args,
      env: { ...process.env, ...config.env } as Record<string, string>,
      cwd: config.cwd ?? this.workspaceRoot ?? undefined,
      stderr: 'pipe',
    });
    const client = new Client({ name: 'easyview-ai-chat', version: '1.0.0' });
    await client.connect(transport);
    const listed = await client.listTools();
    const session: McpSession = {
      config,
      client,
      transport,
      tools: (listed.tools ?? []).map((entry) => ({
        name: entry.name,
        description: entry.description,
        inputSchema: entry.inputSchema as Record<string, unknown> | undefined,
      })),
      lastUsedAt: Date.now(),
    };
    this.sessions.set(serverId, session);
    this.touch(session);
    return session;
  }

  private sessionToToolSet(session: McpSession): ToolSet {
    const tools: ToolSet = {};
    for (const mcpTool of session.tools) {
      const name = mcpToolName(session.config.id, mcpTool.name);
      tools[name] = tool({
        description: mcpTool.description?.trim() || `MCP tool ${mcpTool.name} from @${session.config.id}`,
        inputSchema: toolInputSchema(mcpTool.inputSchema),
        execute: async (input: unknown) => {
          this.touch(session);
          const result = await session.client.callTool({
            name: mcpTool.name,
            arguments: (input && typeof input === 'object' ? input : {}) as Record<string, unknown>,
          });
          const content = (result as { content?: unknown }).content;
          const isError = Boolean((result as { isError?: boolean }).isError);
          const text = Array.isArray(content)
            ? content.map((part) => {
              if (part && typeof part === 'object' && 'type' in part && (part as { type: string }).type === 'text') {
                return String((part as { text?: string }).text ?? '');
              }
              return stringifyToolResult(part);
            }).join('\n')
            : stringifyToolResult(result);
          if (isError) throw new Error(text || `MCP tool ${mcpTool.name} failed`);
          return text || '(empty)';
        },
      });
    }
    return tools;
  }

  private touch(session: McpSession): void {
    session.lastUsedAt = Date.now();
    if (session.idleTimer) clearTimeout(session.idleTimer);
    session.idleTimer = setTimeout(() => {
      void this.closeSession(session.config.id);
    }, IDLE_MS);
    session.idleTimer.unref?.();
  }

  private async closeSession(serverId: string): Promise<void> {
    const session = this.sessions.get(serverId);
    if (!session) return;
    this.sessions.delete(serverId);
    if (session.idleTimer) clearTimeout(session.idleTimer);
    try {
      await session.client.close();
    } catch { /* ignore */ }
    try {
      await session.transport.close();
    } catch { /* ignore */ }
  }
}
