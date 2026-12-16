/**
 * Prompt assembly for the AI chat feature. Shared by both hosts so the
 * conversation behaves identically in VS Code and the desktop app.
 */

import type { AiChatAttachment, AiChatHistoryEntry } from '@easyview/contracts';
import type { OpenAiChatMessage, OpenAiChatContentPart } from './openai-chat-client';
import { tAi } from './ai.i18n';

export interface BuildAiChatMessagesOptions {
  systemPrompt: string;
  mode: 'chat' | 'agent';
  history: AiChatHistoryEntry[];
  userMessage: string;
  attachments: AiChatAttachment[];
  documentContent?: string;
  documentFileName?: string;
  /** Kind of the active document; Office kinds switch Agent mode to file-bound tools. */
  documentKind?: 'text' | 'xlsx' | 'docx' | 'pptx';
  /** Skill bodies already formatted for the system prompt. */
  skillsPrompt?: string;
}

const AGENT_SYSTEM_INSTRUCTION = `You are editing Markdown and text files inside an editor.
For a brand-new path, or an existing empty (0-byte) file that should receive its first content, use create_file with the full content.
For every modification to a non-empty existing file, first call inspect_file to establish the current content, Git working-tree state, and the exact section boundary. Then call apply_patch with one or more small, non-overlapping, semantic patches. Each expectedText must be an exact unique anchor from the inspected content. Never output or rewrite a complete document for a local change.
If inspect_file shows an empty file, either call create_file on that path, or call apply_patch once with expectedText set to "" and replacement set to the full content.
Use list_files before assuming a path. Do not claim that a file was changed unless the corresponding tool completed. After tool completion, reply with a concise summary only.`;

const CHAT_SYSTEM_INSTRUCTION = `You are a helpful assistant inside a Markdown editor. Reply in the same language the user writes in.`;

function buildUserContent(
  userMessage: string,
  attachments: AiChatAttachment[],
): string | OpenAiChatContentPart[] {
  if (attachments.length === 0) return userMessage;
  const parts: OpenAiChatContentPart[] = [];
  if (userMessage.length > 0) parts.push({ type: 'text', text: userMessage });
  for (const attachment of attachments) {
    parts.push({ type: 'image_url', image_url: { url: attachment.url } });
  }
  return parts;
}

/** Assembles the OpenAI-compatible message array for one chat turn. */
export function buildAiChatMessages(options: BuildAiChatMessagesOptions): OpenAiChatMessage[] {
  const {
    systemPrompt, mode, history, userMessage, attachments, documentContent, documentFileName, documentKind, skillsPrompt,
  } = options;
  const xlsxAgent = mode === 'agent' && documentKind === 'xlsx';
  const docxAgent = mode === 'agent' && documentKind === 'docx';
  const pptxAgent = mode === 'agent' && documentKind === 'pptx';
  const officeAgent = xlsxAgent || docxAgent || pptxAgent;

  const messages: OpenAiChatMessage[] = [];
  const systemParts: string[] = [];
  if (xlsxAgent) {
    systemParts.push(tAi('prompt.xlsxInstruction', { name: documentFileName ?? 'workbook.xlsx' }));
  } else if (docxAgent) {
    systemParts.push(tAi('prompt.docxInstruction', { name: documentFileName ?? 'document.docx' }));
  } else if (pptxAgent) {
    systemParts.push(tAi('prompt.pptxInstruction', { name: documentFileName ?? 'deck.pptx' }));
  } else if (mode === 'agent') {
    systemParts.push(AGENT_SYSTEM_INSTRUCTION);
  } else {
    systemParts.push(CHAT_SYSTEM_INSTRUCTION);
  }
  if (systemPrompt.trim().length > 0) {
    systemParts.push(systemPrompt.trim());
  }
  if (skillsPrompt?.trim()) {
    systemParts.push(skillsPrompt.trim());
  }
  if (mode === 'agent' && !officeAgent && documentContent !== undefined) {
    const label = documentFileName ? tAi('prompt.activeDocumentNamed', { name: documentFileName }) : tAi('prompt.activeDocument');
    systemParts.push(tAi('prompt.activeDocumentInstruction', { label }));
  }
  messages.push({ role: 'system', content: systemParts.join('\n\n') });

  for (const entry of history) {
    messages.push({ role: entry.role, content: entry.content });
  }

  messages.push({ role: 'user', content: buildUserContent(userMessage, attachments) });
  return messages;
}
