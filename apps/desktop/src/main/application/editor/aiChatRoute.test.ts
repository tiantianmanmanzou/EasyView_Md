import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Guard: / and @ discovery messages must be forwarded to AiChatHost. */
describe('desktop aiChat message routing', () => {
  it('forwards listSkills and listMcpServers to AiChatHost', () => {
    const source = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), 'editorMessageHandler.ts'),
      'utf8',
    );
    const handleStart = source.indexOf('export async function handleEditorMessage');
    const handleBlock = source.slice(handleStart);
    expect(handleBlock).toContain("case 'aiChat.listSkills':");
    expect(handleBlock).toContain("case 'aiChat.listMcpServers':");
    expect(handleBlock).toContain('getAiChatHost().handle(message)');
  });

  it('validates listSkills and listMcpServers requestId', () => {
    const source = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), 'editorMessageHandler.ts'),
      'utf8',
    );
    const validateStart = source.indexOf('function validateEditorMessage');
    const validateBlock = source.slice(validateStart, source.indexOf('export async function handleEditorMessage'));
    expect(validateBlock).toContain("case 'aiChat.listSkills':");
    expect(validateBlock).toContain("case 'aiChat.listMcpServers':");
  });
});
