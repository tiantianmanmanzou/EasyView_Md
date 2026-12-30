/**
 * AI Chat Panel — right-side chat panel for conversing with an LLM and, in
 * agent mode, applying exact structured patches to the current markdown file.
 */

import type {
  AiOfficeCellChange,
  AiOfficeDocxChange,
  AiOfficeDocxComment,
  AiOfficeDocxItemDecision,
  AiChatAttachment,
  AiChatFileRef,
  AiChatMcpRef,
  AiChatSettings,
  AiChatSkillRef,
  EditorToHostMessage,
  HostToEditorMessage,
} from '@easyview/contracts';
import {
  applyAiTextPatches,
  DEFAULT_AI_CHAT_SETTINGS,
  AI_CHAT_MAX_FILE_REFS,
  AI_CHAT_MAX_IMAGE_BYTES,
  aiChatFileRefsWithinBudget,
  aiChatImagesWithinBudget,
  aiChatAttachmentBytes,
  EASYVIEW_WORKSPACE_PATHS_MIME,
  parseEasyViewWorkspacePaths,
} from '@easyview/contracts';
import { decorateRenderedMarkdown, renderAssistantMarkdown, createStreamingMarkdownRenderer } from './aiChatMarkdown';
import { tAiChat } from './aiChat.i18n';
import { escapeHtml } from './escapeHtml';
import {
  openSettingsDialog,
  settingsCheckbox,
  settingsFieldWithHint,
  settingsParamGroup,
  type SettingsDialogHandle,
} from './SettingsDialog';
import { maxPanelWidth, PANEL_WIDTH_SANITY_MAX } from '../runtime/panelWidth';
import { AI_CHAT_ICON_HTML } from './aiChatIcon';
import {
  detectActiveMention,
  extractMentionIds,
  formatMentionHighlightHtml,
  replaceActiveMention,
  type ActiveMentionQuery,
} from './aiChatMentions';
import { aiChatClipboardImages, isAiChatPasteShortcut, isApplePlatform, readAiChatClipboardData } from './aiChatClipboard';

const PANEL_WIDTH_STORAGE_KEY = 'easyview-ai-chat-width';
const COMPOSER_HEIGHT_STORAGE_KEY = 'easyview-ai-chat-composer-height';
const MODEL_STORAGE_KEY = 'easyview-ai-chat-model';
const MODE_STORAGE_KEY = 'easyview-ai-chat-mode';
/** @deprecated Migrated once into thread storage; kept for read/migrate only. */
const LEGACY_HISTORY_KEY_PREFIX = 'easyview-ai-chat-history:';
const THREAD_INDEX_KEY = 'easyview-ai-chat-threads';
const THREAD_ACTIVE_KEY = 'easyview-ai-chat-active-thread';
const THREAD_BODY_PREFIX = 'easyview-ai-chat-thread:';
const PANEL_MIN_WIDTH = 280;
const PANEL_DEFAULT_WIDTH = 360;
const INPUT_MIN_HEIGHT = 22;
const INPUT_DEFAULT_MAX_HEIGHT = 160;
const INPUT_ABS_MAX_HEIGHT = 480;
export const MAX_CHAT_MESSAGES = 200;
const MAX_CHAT_TEXT_CHARS = 1_000_000;
const MAX_REPLY_CHARS = 256_000;
const MAX_VISIBLE_MESSAGES = 80;
const MAX_ATTACHMENT_BYTES = AI_CHAT_MAX_IMAGE_BYTES;
const MAX_STORED_MESSAGES = MAX_CHAT_MESSAGES;
const MAX_THREADS = 50;
/** A settings save that gets no host reply within this time is reported as failed. */
export const SETTINGS_SAVE_TIMEOUT_MS = 15_000;
const MAX_STORED_MESSAGE_CHARS = 32_000;

type ChatMode = 'chat' | 'agent';

type MessageBadge = 'applied' | 'no-change' | 'no-doc' | 'stopped' | 'error';

/** Max diff rows rendered inline for one Office proposal. */
export const MAX_OFFICE_DIFF_ROWS = 50;

type OfficeEditStatus = 'pending' | 'applying' | 'applied' | 'rejected' | 'undoing' | 'undone' | 'error';

interface OfficeEditState {
  proposalId: string;
  fileName: string;
  kind: 'xlsx' | 'docx' | 'pptx';
  changes: AiOfficeCellChange[];
  total: number;
  structural: string[];
  truncated: boolean;
  docxChanges?: AiOfficeDocxChange[];
  docxComments?: AiOfficeDocxComment[];
  /** Per-revision toggles for docx; true = keep, false = exclude. */
  itemAccepted?: Record<number, boolean>;
  status: OfficeEditStatus;
  commitId?: string;
  error?: string;
}

interface ChatUiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  toolCalls?: Array<{ name: string; done: boolean }>;
  officeEdits?: OfficeEditState[];
  attachments?: AiChatAttachment[];
  /** Workspace file chips shown on the user bubble; hover title is the full relative path. */
  fileRefs?: AiChatFileRef[];
  badge?: MessageBadge;
  error?: string;
  streaming?: boolean;
}

interface ThreadIndexEntry {
  id: string;
  title: string;
  mode: ChatMode;
  fileLabel?: string;
  updatedAt: number;
  pinned?: boolean;
}

interface StoredThreadMessage {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  badge?: MessageBadge;
  error?: string;
  toolCalls?: Array<{ name: string; done: boolean }>;
  officeEdits?: OfficeEditState[];
  fileRefs?: AiChatFileRef[];
}

/** Persisted conversation thread — not bound to a document path. */
interface StoredAiChatThread {
  version: 2;
  mode: ChatMode;
  fileLabel?: string;
  updatedAt: number;
  messages: StoredThreadMessage[];
}

export interface AiChatPanelDeps {
  postMessage: (message: EditorToHostMessage) => void;
  getDocumentContent: () => string;
  getFilePath: () => string;
  getFileName: () => string;
  applyDocumentEdit: (content: string) => void | Promise<void>;
  copyText: (text: string, successMessage?: string) => void;
  onVisibilityChange?: (visible: boolean) => void;
  container?: HTMLElement | null;
}

export interface AiChatPanel {
  toggle: () => void;
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  setFilePath: (filePath: string) => void;
  setDocumentContextAvailable: (available: boolean) => void;
  /** Hides a docked panel while its document is in the background, without closing it or stopping a reply. */
  setSuspended: (suspended: boolean) => void;
  /** Attach workspace-relative files as composer chips (opens the panel). */
  addWorkspaceFileRefs: (relativePaths: string[]) => void;
  handleMessage: (message: HostToEditorMessage) => boolean;
  destroy: () => void;
}

function basenameFromRelativePath(relativePath: string): string {
  const cleaned = relativePath.replace(/\\/g, '/').replace(/\/+$/, '');
  const base = cleaned.split('/').pop()?.trim();
  return base || cleaned || relativePath;
}

function normalizeWorkspaceRelativePath(relativePath: string): string | null {
  const trimmed = relativePath.trim().replace(/\\/g, '/');
  if (!trimmed || trimmed.includes('\0')) return null;
  if (trimmed.startsWith('/') || /^[a-zA-Z]:\//.test(trimmed)) return null;
  const parts = trimmed.split('/').filter((part) => part.length > 0);
  if (parts.some((part) => part === '..')) return null;
  return parts.join('/');
}

function createRequestId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function fileLabelFromPath(filePath: string): string | undefined {
  if (!filePath) return undefined;
  const cleaned = filePath.replace(/^preview:/i, '');
  const base = cleaned.split(/[\\/]/).pop()?.trim();
  return base || undefined;
}

function threadTitleFromMessages(messages: Array<{ role: string; content: string; fileRefs?: AiChatFileRef[] }>): string {
  const first = messages.find((message) =>
    message.role === 'user' && (message.content.trim().length > 0 || (message.fileRefs?.length ?? 0) > 0));
  if (!first) return '';
  if (first.content.trim()) return first.content.trim().replace(/\s+/g, ' ').slice(0, 48);
  const name = first.fileRefs?.[0]?.name;
  return name ? `@${name}`.slice(0, 48) : '';
}

function sanitizeOfficeEditForStorage(edit: OfficeEditState): OfficeEditState {
  const terminal =
    edit.status === 'pending' || edit.status === 'applying' || edit.status === 'undoing'
      ? 'rejected'
      : edit.status;
  return {
    ...edit,
    status: terminal,
    commitId: undefined,
  };
}

function ensureAiChatPanelStyles(): void {
  const styleId = 'easyview-ai-chat-panel-styles';
  if (document.getElementById(styleId)) return;

  const style = document.createElement('style');
  style.id = styleId;
  style.textContent = `
    .ai-chat-office-edit { margin: 6px 0; padding: 8px; border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,0.3)); border-radius: 6px; font-size: 12px; }
    .ai-chat-office-title { font-weight: 600; margin-bottom: 4px; }
    .ai-chat-office-notes { color: var(--vscode-descriptionForeground, #94a3b8); margin: 4px 0; }
    .ai-chat-office-diff { width: 100%; border-collapse: collapse; margin: 4px 0; }
    .ai-chat-office-diff th, .ai-chat-office-diff td { text-align: left; padding: 2px 6px; border-bottom: 1px solid rgba(128,128,128,0.18); word-break: break-all; }
    .ai-chat-office-diff td.before { color: #dc2626; text-decoration: line-through; }
    .ai-chat-office-diff td.after { color: #16a34a; }
    .ai-chat-office-actions { display: flex; gap: 6px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
    .ai-chat-office-btn { padding: 2px 10px; border-radius: 4px; border: 1px solid rgba(128,128,128,0.4); background: transparent; color: inherit; cursor: pointer; }
    .ai-chat-office-btn.apply { background: #2563eb; border-color: #2563eb; color: #fff; }
    .ai-chat-office-btn.accept-all { background: #15803d; border-color: #15803d; color: #fff; }
    .ai-chat-office-item-actions { display: flex; gap: 4px; white-space: nowrap; }
    .ai-chat-office-item-actions button { padding: 0 6px; font-size: 11px; border-radius: 3px; border: 1px solid rgba(128,128,128,0.35); background: transparent; color: inherit; cursor: pointer; }
    .ai-chat-office-item-actions button.active-accept { border-color: #16a34a; color: #16a34a; }
    .ai-chat-office-item-actions button.active-reject { border-color: #dc2626; color: #dc2626; }
    .ai-chat-office-row-rejected td { opacity: 0.45; }
    .ai-chat-office-status { color: var(--vscode-descriptionForeground, #94a3b8); }
    .ai-chat-panel {
      display: flex;
      flex-direction: column;
      width: 360px;
      min-width: 280px;
      flex-shrink: 0;
      position: relative;
      overflow: hidden;
      border-left: 1px solid var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.2));
      /* Same surface/foreground tokens as the workspace tree (IndexArea). */
      color: var(--vscode-editorWidget-foreground, var(--vscode-editor-foreground, #e5e7eb));
      background: var(--vscode-editorWidget-background, var(--vscode-editor-background, #1e1e1e));
      transition: margin-right 0.2s ease, opacity 0.2s ease, width 0.2s ease, min-width 0.2s ease, border-color 0.2s ease;
    }
    .ai-chat-panel.hidden {
      margin-right: calc(-1 * var(--easyview-ai-chat-width, 360px));
      opacity: 0;
      pointer-events: none;
    }
    .ai-chat-panel.ai-chat-panel-docked.suspended {
      display: none;
    }
    /* Desktop docks the panel in #desktop-ai-chat-host; collapse host width fully. */
    .ai-chat-panel.ai-chat-panel-docked.hidden {
      width: 0 !important;
      min-width: 0 !important;
      margin-right: 0;
      border-left-color: transparent;
      opacity: 0;
      pointer-events: none;
    }
    .ai-chat-panel.resizing {
      transition: none;
    }
    .ai-chat-resizer {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: 5px;
      cursor: col-resize;
      z-index: 10;
    }
    .ai-chat-resizer:hover, .ai-chat-panel.resizing .ai-chat-resizer {
      background: var(--mdpre-accent, #4080d0);
      opacity: 0.5;
    }
    .ai-chat-header {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 10px;
      border-bottom: 1px solid var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.2));
      flex-shrink: 0;
    }
    .ai-chat-panel-icon {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      margin-right: auto;
      opacity: 0.85;
      cursor: default;
    }
    .ai-chat-history-panel {
      display: none;
      flex-direction: column;
      position: absolute;
      top: 34px;
      right: 6px;
      left: auto;
      width: min(240px, calc(100% - 12px));
      max-height: min(360px, calc(100% - 44px));
      z-index: 20;
      border: 1px solid var(--vscode-widget-border, rgba(128, 128, 128, 0.35));
      border-radius: 10px;
      background: var(--vscode-editorWidget-background, #252526);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
      overflow: hidden;
    }
    .ai-chat-history-panel.open { display: flex; }
    .ai-chat-history-toolbar {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 6px 6px 5px;
      flex-shrink: 0;
      border-bottom: 1px solid var(--vscode-widget-border, rgba(128, 128, 128, 0.22));
    }
    .ai-chat-history-search-wrap {
      flex: 1;
      min-width: 0;
      height: 26px;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: 5px;
      padding: 0 8px;
      border-radius: 6px;
      background: color-mix(in srgb, var(--vscode-input-background, rgba(128,128,128,.12)) 100%, transparent);
      border: 1px solid transparent;
    }
    .ai-chat-history-search-wrap:focus-within {
      border-color: var(--vscode-focusBorder, rgba(128,128,128,.45));
    }
    .ai-chat-history-search-wrap svg {
      flex: none;
      width: 12px;
      height: 12px;
      opacity: 0.7;
    }
    .ai-chat-history-search {
      flex: 1;
      min-width: 0;
      height: 100%;
      border: 0;
      outline: none;
      background: transparent;
      color: var(--vscode-input-foreground, #eee);
      font: inherit;
      font-size: 11px;
      line-height: 1.2;
      padding: 0;
    }
    .ai-chat-history-search::placeholder {
      color: var(--vscode-descriptionForeground, #888);
    }
    .ai-chat-history-list {
      flex: 1;
      overflow: auto;
      padding: 4px 8px 10px;
    }
    .ai-chat-history-empty {
      padding: 24px 10px;
      font-size: 12px;
      color: var(--vscode-descriptionForeground, #94a3b8);
      text-align: center;
    }
    .ai-chat-history-section {
      margin-top: 2px;
      padding-top: 4px;
      border-top: 1px solid var(--vscode-widget-border, rgba(128, 128, 128, 0.18));
    }
    .ai-chat-history-section:first-child {
      margin-top: 0;
      padding-top: 0;
      border-top: 0;
    }
    .ai-chat-history-section-title {
      padding: 6px 8px 2px;
      font-size: 11px;
      font-weight: 500;
      color: var(--vscode-descriptionForeground, #888);
    }
    .ai-chat-history-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      text-align: left;
      padding: 7px 8px;
      border: none;
      border-radius: 8px;
      background: transparent;
      color: inherit;
      cursor: pointer;
      font: inherit;
    }
    .ai-chat-history-item:hover,
    .ai-chat-history-item.active {
      background: color-mix(in srgb, var(--vscode-list-hoverBackground, rgba(128,128,128,.18)) 100%, transparent);
    }
    .ai-chat-history-item-icon {
      flex: none;
      width: 16px;
      height: 16px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      opacity: 0.85;
      color: var(--vscode-descriptionForeground, #9da0a4);
    }
    .ai-chat-history-item-icon svg { width: 14px; height: 14px; }
    .ai-chat-history-item-title {
      flex: 1;
      min-width: 0;
      font-size: 12px;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ai-chat-history-item-actions {
      display: none;
      align-items: center;
      gap: 2px;
      flex: none;
    }
    .ai-chat-history-item:hover .ai-chat-history-item-actions,
    .ai-chat-history-item:focus-within .ai-chat-history-item-actions {
      display: inline-flex;
    }
    .ai-chat-history-action {
      width: 22px;
      height: 22px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 5px;
      background: transparent;
      color: var(--vscode-icon-foreground, #c5c5c5);
      cursor: pointer;
      padding: 0;
    }
    .ai-chat-history-action:hover {
      background: color-mix(in srgb, var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.25)) 100%, transparent);
    }
    .ai-chat-history-action svg { width: 13px; height: 13px; }
    .ai-chat-panel-icon .ai-chat-icon {
      display: block;
      width: 16px;
      height: 16px;
    }
    .ai-chat-icon-btn {
      width: 24px;
      height: 24px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 6px;
      color: var(--vscode-icon-foreground, #c5c5c5);
      background: transparent;
      cursor: pointer;
      flex-shrink: 0;
    }
    .ai-chat-icon-btn:hover {
      background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.15));
    }
    .ai-chat-messages {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .ai-chat-empty {
      margin: auto;
      text-align: center;
      color: var(--vscode-descriptionForeground, #888);
      font-size: 12px;
      line-height: 1.8;
      padding: 20px;
    }
    .ai-chat-msg {
      max-width: 92%;
      font-size: 12px;
      line-height: 1.65;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .ai-chat-msg.user {
      align-self: flex-end;
      align-items: flex-end;
    }
    .ai-chat-msg.assistant {
      align-self: stretch;
      align-items: stretch;
      max-width: none;
      min-width: 0;
    }
    .ai-chat-bubble {
      padding: 8px 10px;
      border-radius: 10px;
      overflow-wrap: break-word;
      word-break: break-word;
    }
    .ai-chat-msg.user .ai-chat-bubble {
      background: color-mix(in srgb, var(--mdpre-accent, #4080d0) 22%, transparent);
      color: inherit;
      white-space: pre-wrap;
    }
    .ai-chat-mention-token {
      color: var(--mdpre-accent, #ff2d6a);
      font-weight: 600;
    }
    /* Input mirror must keep the same glyph metrics as the textarea or selection drifts on wrap. */
    .ai-chat-input-highlight .ai-chat-mention-token {
      font-weight: inherit;
    }
    /* No input-surface bubble: same fg/bg as the tree so dark mode text does not look washed out. */
    .ai-chat-msg.assistant .ai-chat-bubble {
      background: transparent;
      color: inherit;
      padding: 0;
      border-radius: 0;
    }
    .ai-chat-msg.assistant .ai-chat-bubble :where(p, li, td, th, h1, h2, h3, code, pre, blockquote) {
      color: inherit;
    }
    .ai-chat-bubble.streaming-text {
      white-space: pre-wrap;
    }
    .ai-chat-msg-attachments {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .ai-chat-msg-attachments img {
      max-width: 120px;
      max-height: 90px;
      border-radius: 6px;
      border: 1px solid var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.2));
      object-fit: cover;
    }
    .ai-chat-msg-file-refs {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .ai-chat-msg-file-ref {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 100%;
      padding: 4px 8px 4px 6px;
      border-radius: 8px;
      border: 1px solid var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.28));
      background: color-mix(in srgb, var(--mdpre-accent, #ff2d6a) 14%, var(--vscode-input-background, rgba(128, 128, 128, 0.12)));
      color: var(--vscode-editor-foreground, #e5e7eb);
      font-size: 12px;
      line-height: 1.2;
      cursor: default;
    }
    .ai-chat-msg-file-ref-icon {
      flex: none;
      width: 16px;
      height: 16px;
      border-radius: 3px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: color-mix(in srgb, var(--mdpre-accent, #ff2d6a) 55%, #5a1a2e);
      color: #fff;
      font-size: 9px;
      font-weight: 700;
    }
    .ai-chat-msg-file-ref-label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--mdpre-accent, #ff2d6a);
      font-weight: 600;
    }
    .ai-chat-tool-line {
      overflow: hidden;
      font-size: 11px;
      color: var(--vscode-descriptionForeground, #888);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ai-chat-tool-line.running::after { content: ' …'; }
    .ai-chat-reasoning {
      font-size: 11px;
      color: var(--vscode-descriptionForeground, #888);
    }
    .ai-chat-reasoning summary {
      cursor: pointer;
      user-select: none;
    }
    .ai-chat-badge {
      font-size: 10px;
      padding: 2px 8px;
      border-radius: 8px;
      align-self: flex-start;
    }
    .ai-chat-badge.applied { background: rgba(74, 222, 128, 0.18); color: #4ade80; }
    .ai-chat-badge.no-change, .ai-chat-badge.no-doc, .ai-chat-badge.stopped { background: rgba(148, 163, 184, 0.18); color: var(--vscode-descriptionForeground, #94a3b8); }
    .ai-chat-badge.error { background: rgba(248, 113, 113, 0.18); color: #f87171; }
    .ai-chat-error-text {
      font-size: 11px;
      color: #f87171;
      white-space: pre-wrap;
    }
    .ai-chat-bubble pre {
      position: relative;
      background: var(--vscode-textCodeBlock-background, rgba(0, 0, 0, 0.25));
      border-radius: 6px;
      padding: 8px;
      overflow-x: auto;
      margin: 6px 0;
    }
    .ai-chat-bubble pre code {
      font-family: var(--vscode-editor-font-family, Menlo, Monaco, monospace);
      font-size: 11px;
    }
    .ai-chat-bubble p { margin: 4px 0; }
    .ai-chat-bubble h1, .ai-chat-bubble h2, .ai-chat-bubble h3 { font-size: 13px; margin: 8px 0 4px; }
    .ai-chat-bubble ul, .ai-chat-bubble ol { padding-left: 18px; margin: 4px 0; }
    .ai-chat-bubble a { color: var(--mdpre-accent, #4080d0); }
    .ai-chat-bubble table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
    .ai-chat-bubble th, .ai-chat-bubble td { border: 1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.2)); padding: 2px 6px; }
    .ai-chat-code-copy {
      position: absolute;
      top: 4px;
      right: 4px;
      font-size: 10px;
      padding: 1px 6px;
      border: 1px solid var(--vscode-input-border, rgba(128,128,128,.35));
      border-radius: 4px;
      background: var(--vscode-editor-background, #1e1e1e);
      color: var(--vscode-editor-foreground, #ccc);
      cursor: pointer;
      opacity: 0;
    }
    .ai-chat-bubble pre:hover .ai-chat-code-copy { opacity: 1; }
    .ai-chat-composer {
      padding: 8px 10px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      flex-shrink: 0;
    }
    .ai-chat-pending-attachments {
      display: none;
      flex-wrap: wrap;
      gap: 6px;
      padding: 0 2px;
    }
    .ai-chat-pending-attachments.visible { display: flex; }
    .ai-chat-pending-attachment {
      position: relative;
      width: 72px;
      height: 54px;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.25));
      background: var(--vscode-input-background, rgba(128, 128, 128, 0.12));
    }
    .ai-chat-pending-attachment img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .ai-chat-pending-file {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 100%;
      padding: 4px 8px 4px 6px;
      border-radius: 8px;
      border: 1px solid var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.28));
      background: color-mix(in srgb, var(--mdpre-accent, #4080d0) 16%, var(--vscode-input-background, rgba(128, 128, 128, 0.12)));
      color: var(--vscode-editor-foreground, #e5e7eb);
      font-size: 12px;
      line-height: 1.2;
    }
    .ai-chat-pending-file-icon {
      flex: none;
      width: 16px;
      height: 16px;
      border-radius: 3px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: color-mix(in srgb, var(--mdpre-accent, #4080d0) 55%, #1e3a5f);
      color: #fff;
      font-size: 9px;
      font-weight: 700;
    }
    .ai-chat-pending-file-name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ai-chat-pending-remove {
      flex: none;
      width: 16px;
      height: 16px;
      margin: 0;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: rgba(0, 0, 0, 0.35);
      color: #fff;
      cursor: pointer;
      font: inherit;
      font-size: 11px;
      line-height: 1;
    }
    .ai-chat-pending-attachment .ai-chat-pending-remove {
      position: absolute;
      top: 2px;
      right: 2px;
    }
    .ai-chat-composer.is-file-drop-target .ai-chat-composer-shell {
      border-color: var(--mdpre-accent, #4080d0);
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--mdpre-accent, #4080d0) 45%, transparent);
    }
    .ai-chat-composer-shell {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 0;
      padding: 8px 10px 6px;
      border: 1px solid var(--vscode-input-border, rgba(128, 128, 128, 0.35));
      border-radius: 16px;
      background: var(--vscode-input-background, var(--vscode-editor-background, #1e1e1e));
    }
    .ai-chat-composer-shell:focus-within {
      border-color: var(--mdpre-accent, #4080d0);
    }
    .ai-chat-composer-shell.is-resizing {
      border-color: var(--mdpre-accent, #4080d0);
    }
    .ai-chat-composer-resize {
      position: absolute;
      left: 0;
      right: 0;
      top: 0;
      height: 8px;
      cursor: ns-resize;
      z-index: 6;
      touch-action: none;
    }
    .ai-chat-composer-resize::after {
      content: '';
      position: absolute;
      left: 50%;
      top: 3px;
      width: 36px;
      height: 3px;
      margin-left: -18px;
      border-radius: 2px;
      background: transparent;
      transition: background 120ms ease;
    }
    .ai-chat-composer-resize:hover::after,
    .ai-chat-composer-shell.is-resizing .ai-chat-composer-resize::after {
      background: var(--vscode-scrollbarSlider-hoverBackground, rgba(128, 128, 128, 0.5));
    }
    .ai-chat-mention-menu {
      display: none;
      position: absolute;
      left: 8px;
      right: 8px;
      bottom: calc(100% + 8px);
      max-height: 260px;
      overflow: auto;
      padding: 4px;
      border-radius: 10px;
      border: 1px solid var(--vscode-menu-border, rgba(128, 128, 128, 0.3));
      background: var(--vscode-menu-background, #252526);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
      z-index: 140;
    }
    .ai-chat-mention-menu.open { display: block; }
    .ai-chat-mention-empty {
      padding: 8px;
      font-size: 11px;
      color: var(--vscode-descriptionForeground, #888);
    }
    .ai-chat-mention-item {
      display: flex;
      flex-direction: column;
      gap: 1px;
      width: 100%;
      padding: 7px 8px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--vscode-menu-foreground, #ccc);
      cursor: pointer;
      font: inherit;
      text-align: left;
    }
    .ai-chat-mention-item:hover, .ai-chat-mention-item.active {
      background: var(--vscode-menu-selectionBackground, rgba(128, 128, 128, 0.2));
    }
    .ai-chat-mention-item-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--vscode-foreground, #ddd);
    }
    .ai-chat-mention-item-desc {
      font-size: 11px;
      color: var(--vscode-descriptionForeground, #888);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ai-chat-input-wrap {
      position: relative;
      width: 100%;
      min-width: 0;
      overflow: hidden;
    }
    .ai-chat-input-highlight,
    .ai-chat-input {
      box-sizing: border-box;
      margin: 0;
      border: 0;
      border-radius: 0;
      padding: 2px 2px 0;
      font: inherit;
      font-size: 12px;
      line-height: 18px;
      letter-spacing: normal;
      word-spacing: normal;
      text-indent: 0;
      text-transform: none;
      text-align: left;
      text-decoration: none;
      white-space: pre-wrap;
      overflow-wrap: break-word;
      word-wrap: break-word;
      word-break: normal;
      tab-size: 4;
      -moz-tab-size: 4;
    }
    .ai-chat-input-highlight {
      position: absolute;
      top: 0;
      left: 0;
      overflow: hidden;
      pointer-events: none;
      color: var(--vscode-input-foreground, #eee);
    }
    .ai-chat-input {
      position: relative;
      z-index: 1;
      width: 100%;
      resize: none;
      min-height: 22px;
      max-height: none;
      overflow-x: hidden;
      overflow-y: auto;
      background: transparent;
      color: transparent;
      caret-color: var(--vscode-input-foreground, #eee);
      -webkit-text-fill-color: transparent;
      outline: none;
    }
    .ai-chat-input::placeholder {
      color: var(--vscode-input-placeholderForeground, #888);
      -webkit-text-fill-color: var(--vscode-input-placeholderForeground, #888);
    }
    .ai-chat-input::selection {
      background: color-mix(in srgb, var(--mdpre-accent, #ff2d6a) 35%, transparent);
      color: transparent;
    }
    /* While selecting, paint text from the textarea itself so selection never drifts from glyphs. */
    .ai-chat-input-wrap.is-selecting .ai-chat-input {
      color: var(--vscode-input-foreground, #eee);
      -webkit-text-fill-color: var(--vscode-input-foreground, #eee);
    }
    .ai-chat-input-wrap.is-selecting .ai-chat-input::selection {
      color: var(--vscode-input-foreground, #eee);
      -webkit-text-fill-color: var(--vscode-input-foreground, #eee);
    }
    .ai-chat-input-wrap.is-selecting .ai-chat-input-highlight {
      visibility: hidden;
    }
    .ai-chat-composer-bar {
      position: relative;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 2px;
      min-height: 28px;
      margin: 0 -10px -6px;
      padding: 0 10px 6px;
      /* Match shell bottom corners so the opaque fill does not square out past the 16px radius. */
      border-radius: 0 0 15px 15px;
      background: var(--vscode-input-background, var(--vscode-editor-background, #1e1e1e));
    }
    .ai-chat-composer-bar-spacer { flex: 1 1 auto; min-width: 4px; }
    .ai-chat-plus {
      position: relative;
      flex: none;
    }
    .ai-chat-plus-btn {
      width: 26px;
      height: 26px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--vscode-icon-foreground, #c5c5c5);
      cursor: pointer;
    }
    .ai-chat-plus-btn:hover, .ai-chat-plus-btn[aria-expanded="true"] {
      background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.18));
    }
    .ai-chat-plus-menu {
      display: none;
      position: absolute;
      left: 0;
      bottom: calc(100% + 8px);
      width: min(220px, calc(100vw - 24px));
      padding: 4px;
      border-radius: 10px;
      border: 1px solid var(--vscode-menu-border, rgba(128, 128, 128, 0.3));
      background: var(--vscode-menu-background, #252526);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
      z-index: 130;
    }
    .ai-chat-plus-menu.open { display: block; }
    .ai-chat-plus-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 7px 8px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--vscode-menu-foreground, #ccc);
      cursor: pointer;
      font: inherit;
      font-size: 12px;
      text-align: left;
    }
    .ai-chat-plus-item:hover { background: var(--vscode-menu-selectionBackground, rgba(128, 128, 128, 0.2)); }
    .ai-chat-plus-item-icon {
      flex: none;
      width: 16px;
      height: 16px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .ai-chat-plus-item-icon svg { width: 14px; height: 14px; }
    .ai-chat-model-switcher, .ai-chat-mode-picker {
      position: relative;
      flex: none;
      max-width: 140px;
    }
    .ai-chat-model-btn, .ai-chat-mode-current {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      max-width: 100%;
      height: 26px;
      font-size: 11px;
      padding: 0 6px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--vscode-descriptionForeground, #888);
      cursor: pointer;
      font-family: inherit;
      overflow: hidden;
    }
    .ai-chat-model-btn:hover, .ai-chat-mode-current:hover {
      background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.15));
    }
    .ai-chat-model-btn .ai-chat-model-name,
    .ai-chat-mode-current .ai-chat-mode-label {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ai-chat-model-menu, .ai-chat-mode-menu {
      display: none;
      position: absolute;
      bottom: calc(100% + 8px);
      left: 0;
      min-width: 180px;
      background: var(--vscode-menu-background, #252526);
      border: 1px solid var(--vscode-menu-border, rgba(128, 128, 128, 0.3));
      border-radius: 8px;
      padding: 4px;
      z-index: 120;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    }
    .ai-chat-model-menu { left: 0; right: auto; }
    .ai-chat-mode-menu { left: auto; right: 0; min-width: 200px; }
    .ai-chat-model-menu.open, .ai-chat-mode-menu.open { display: block; }
    .ai-chat-model-option, .ai-chat-mode-option {
      display: block;
      width: 100%;
      text-align: left;
      font-size: 11px;
      padding: 5px 8px;
      border: none;
      border-radius: 4px;
      background: transparent;
      color: var(--vscode-menu-foreground, #ccc);
      cursor: pointer;
      font-family: inherit;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ai-chat-model-option:hover, .ai-chat-mode-option:hover:not(:disabled) {
      background: var(--vscode-menu-selectionBackground, rgba(128, 128, 128, 0.2));
    }
    .ai-chat-mode-option span { margin-left: 8px; color: var(--vscode-descriptionForeground, #888); font-weight: 400; }
    .ai-chat-mode-option.active, .ai-chat-model-option.selected {
      color: var(--mdpre-accent, #4080d0);
      font-weight: 600;
    }
    .ai-chat-mode-option:disabled { opacity: 0.45; cursor: default; }
    .ai-chat-model-menu-separator {
      height: 1px;
      margin: 4px 0;
      background: var(--vscode-menu-border, rgba(128, 128, 128, 0.2));
    }
    .ai-chat-send-btn {
      width: 28px;
      height: 28px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 0;
      border-radius: 50%;
      background: var(--mdpre-accent, #ff2d6a);
      color: #fff;
      cursor: pointer;
      flex-shrink: 0;
    }
    .ai-chat-send-btn:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .ai-chat-send-btn.stop {
      background: rgba(248, 113, 113, 0.9);
    }
  `;
  document.head.appendChild(style);
}

/** Agent unless the user last picked Chat; one choice for every document. */
function readStoredMode(): ChatMode {
  try {
    return window.localStorage.getItem(MODE_STORAGE_KEY) === 'chat' ? 'chat' : 'agent';
  } catch {
    return 'agent';
  }
}

export function createAiChatPanel(deps: AiChatPanelDeps): AiChatPanel {
  ensureAiChatPanelStyles();

  const root = document.createElement('div');
  root.className = 'ai-chat-panel hidden';
  const tHtml = (key: Parameters<typeof tAiChat>[0]): string => escapeHtml(tAiChat(key));
  root.innerHTML = `
    <div class="ai-chat-resizer" title="${tHtml('resize')}"></div>
    <div class="ai-chat-header">
      <span class="ai-chat-panel-icon" role="img" title="${tHtml('title')}" aria-label="${tHtml('title')}">${AI_CHAT_ICON_HTML}</span>
      <button class="ai-chat-icon-btn" data-action="new-chat" type="button" title="${tHtml('history.new')}">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
      </button>
      <button class="ai-chat-icon-btn" data-action="history" type="button" title="${tHtml('history')}">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 16 14"/></svg>
      </button>
      <button class="ai-chat-icon-btn" data-action="clear" type="button" title="${tHtml('clear')}">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="rotate(40 12 12)"><path d="M12 3v8M8.5 11h7l2.5 9H6l2.5-9Z"/><path d="m10 15-1 5m5-5 1 5"/></g></svg>
      </button>
      <button class="ai-chat-icon-btn" data-action="settings" type="button" title="${tHtml('settings')}">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
      </button>
    </div>
    <div class="ai-chat-history-panel" data-history-panel>
      <div class="ai-chat-history-toolbar">
        <div class="ai-chat-history-search-wrap">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input class="ai-chat-history-search" type="search" placeholder="${tHtml('history.search')}" aria-label="${tHtml('history.search')}" />
        </div>
      </div>
      <div class="ai-chat-history-list" data-history-list></div>
    </div>
    <div class="ai-chat-messages"></div>
    <div class="ai-chat-composer">
      <div class="ai-chat-pending-attachments"></div>
      <div class="ai-chat-composer-shell">
        <div class="ai-chat-composer-resize" title="${tHtml('composer.resize')}" role="separator" aria-orientation="horizontal" aria-label="${tHtml('composer.resize')}"></div>
        <div class="ai-chat-mention-menu" role="listbox" aria-label="mentions"></div>
        <div class="ai-chat-input-wrap">
          <div class="ai-chat-input-highlight" aria-hidden="true"></div>
          <textarea class="ai-chat-input" placeholder="${tHtml('input.placeholder')}" rows="1" spellcheck="false"></textarea>
        </div>
        <div class="ai-chat-composer-bar">
          <div class="ai-chat-plus">
            <button class="ai-chat-plus-btn" data-action="plus-toggle" type="button" title="${tHtml('plus.open')}" aria-haspopup="menu" aria-expanded="false">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
            </button>
            <div class="ai-chat-plus-menu" role="menu">
              <button class="ai-chat-plus-item" data-action="attach" type="button">
                <span class="ai-chat-plus-item-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg></span>
                <span>${tHtml('attach.local')}</span>
              </button>
              <button class="ai-chat-plus-item" data-action="url" type="button">
                <span class="ai-chat-plus-item-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></span>
                <span>${tHtml('attach.url')}</span>
              </button>
            </div>
          </div>
          <div class="ai-chat-model-switcher">
            <button class="ai-chat-model-btn" type="button">
              <span class="ai-chat-model-name">--</span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </button>
            <div class="ai-chat-model-menu">
              <div class="ai-chat-model-options"></div>
              <div class="ai-chat-model-menu-separator"></div>
              <button class="ai-chat-model-option" data-action="open-settings" type="button">${tHtml('model.settings')}</button>
            </div>
          </div>
          <div class="ai-chat-composer-bar-spacer"></div>
          <div class="ai-chat-mode-picker">
            <button class="ai-chat-mode-current" type="button" aria-haspopup="menu">
              <span class="ai-chat-mode-label">Agent</span>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </button>
            <div class="ai-chat-mode-menu" role="menu">
              <button class="ai-chat-mode-option ai-chat-mode-btn" data-mode="agent" type="button" role="menuitemradio">${tHtml('mode.agentLabel')}<span>${tHtml('mode.agentTitle')}</span></button>
              <button class="ai-chat-mode-option ai-chat-mode-btn" data-mode="chat" type="button" role="menuitemradio">${tHtml('mode.chatLabel')}<span>${tHtml('mode.chatTitle')}</span></button>
            </div>
          </div>
          <button class="ai-chat-send-btn" data-action="send" type="button" title="${tHtml('send')}">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
          </button>
        </div>
      </div>
    </div>
  `;

  const panelContainer = deps.container ?? document.getElementById('editor-body');
  panelContainer?.appendChild(root);
  if (deps.container) {
    root.classList.add('ai-chat-panel-docked');
    const grip = document.createElement('span');
    grip.className = 'ai-chat-dock-grip';
    grip.dataset.dockGrip = 'aiChat';
    grip.title = tAiChat('dragToDock');
    grip.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>';
    root.querySelector('.ai-chat-header')?.prepend(grip);
  }

  const messagesEl = root.querySelector('.ai-chat-messages') as HTMLElement;
  const historyPanelEl = root.querySelector('[data-history-panel]') as HTMLElement;
  const historyListEl = root.querySelector('[data-history-list]') as HTMLElement;
  const historySearchEl = root.querySelector('.ai-chat-history-search') as HTMLInputElement;
  const inputEl = root.querySelector('.ai-chat-input') as HTMLTextAreaElement;
  const inputWrapEl = root.querySelector('.ai-chat-input-wrap') as HTMLElement;
  const inputHighlightEl = root.querySelector('.ai-chat-input-highlight') as HTMLElement;
  const sendBtn = root.querySelector('.ai-chat-send-btn') as HTMLButtonElement;
  const modelBtn = root.querySelector('.ai-chat-model-btn') as HTMLButtonElement;
  const modelNameEl = root.querySelector('.ai-chat-model-name') as HTMLElement;
  const modelMenu = root.querySelector('.ai-chat-model-menu') as HTMLElement;
  const plusBtn = root.querySelector('.ai-chat-plus-btn') as HTMLButtonElement;
  const plusMenu = root.querySelector('.ai-chat-plus-menu') as HTMLElement;
  const modeCurrent = root.querySelector('.ai-chat-mode-current') as HTMLButtonElement;
  const modeLabel = root.querySelector('.ai-chat-mode-label') as HTMLElement;
  const modeMenu = root.querySelector('.ai-chat-mode-menu') as HTMLElement;
  const modelOptionsEl = root.querySelector('.ai-chat-model-options') as HTMLElement;
  const pendingAttachmentsEl = root.querySelector('.ai-chat-pending-attachments') as HTMLElement;
  const mentionMenu = root.querySelector('.ai-chat-mention-menu') as HTMLElement;
  const composerShellEl = root.querySelector('.ai-chat-composer-shell') as HTMLElement;
  const composerResizeEl = root.querySelector('.ai-chat-composer-resize') as HTMLElement;

  let openState = false;
  let disposed = false;
  let panelWidth = PANEL_DEFAULT_WIDTH;
  /** Manual composer input height from top-edge drag; null keeps content auto-grow up to the default max. */
  let manualInputHeight: number | null = null;
  /** Agent by default; falls back to chat only while no document is available, then returns to the chosen mode. */
  let preferredMode: ChatMode = readStoredMode();
  let mode: ChatMode = preferredMode;
  let documentContextAvailable = true;
  let messages: ChatUiMessage[] = [];
  let pendingAttachments: AiChatAttachment[] = [];
  let pendingFileRefs: AiChatFileRef[] = [];
  let settings: AiChatSettings = { ...DEFAULT_AI_CHAT_SETTINGS };
  let hasApiKey = false;
  let hasWebSearchApiKey = false;
  let selectedModel = '';
  let settingsLoaded = false;
  let activeRequestId: string | null = null;
  let streamingMessageId: string | null = null;
  /** Active document path for Agent tools only — does not select the chat thread. */
  let currentFilePath = '';
  let activeThreadId = '';
  let renderScheduled = false;
  let renderTimer: ReturnType<typeof setTimeout> | undefined;
  let renderFrame: number | undefined;
  let scrollFrame: number | undefined;
  let focusTimer: ReturnType<typeof setTimeout> | undefined;
  let suspendedState = false;
  const imageRequests = new Set<string>();
  let visibleMessageCount = MAX_VISIBLE_MESSAGES;
  let inputHistoryIndex: number | null = null;
  let inputHistoryDraft = '';

  // ---------------------------------------------------------------- layout

  const applyPanelWidth = (width?: number, max = PANEL_WIDTH_SANITY_MAX): void => {
    if (typeof width === 'number') {
      panelWidth = Math.max(PANEL_MIN_WIDTH, Math.min(max, Math.round(width)));
    }
    root.style.setProperty('--easyview-ai-chat-width', `${panelWidth}px`);
    if (openState || !root.classList.contains('ai-chat-panel-docked')) {
      root.style.width = `${panelWidth}px`;
      root.style.minWidth = `${panelWidth}px`;
    }
  };

  const savePanelWidth = (): void => {
    try {
      window.localStorage.setItem(PANEL_WIDTH_STORAGE_KEY, String(panelWidth));
    } catch { /* storage unavailable */ }
  };

  const loadPanelWidth = (): void => {
    try {
      const stored = window.localStorage.getItem(PANEL_WIDTH_STORAGE_KEY);
      const parsed = stored ? Number(stored) : NaN;
      if (Number.isFinite(parsed)) {
        panelWidth = Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_WIDTH_SANITY_MAX, parsed));
      }
    } catch { /* storage unavailable */ }
  };

  const notifyLayoutChange = (): void => {
    window.dispatchEvent(new CustomEvent('easyview-editor-layout-change'));
  };

  const beginPanelResize = (event: PointerEvent): void => {
    if (!openState) return;
    event.preventDefault();
    event.stopPropagation();
    const resizer = root.querySelector('.ai-chat-resizer') as HTMLElement;
    const startX = event.clientX;
    const startWidth = root.getBoundingClientRect().width;
    const maxWidth = maxPanelWidth(root, PANEL_MIN_WIDTH);
    // A host docking the panel on the left marks an ancestor with data-dock-side="left".
    const direction = root.closest('[data-dock-side="left"]') ? 1 : -1;
    root.classList.add('resizing');
    resizer.setPointerCapture(event.pointerId);

    const onMove = (moveEvent: PointerEvent): void => {
      applyPanelWidth(startWidth + direction * (moveEvent.clientX - startX), maxWidth);
      notifyLayoutChange();
    };
    const onUp = (upEvent: PointerEvent): void => {
      root.classList.remove('resizing');
      try {
        resizer.releasePointerCapture(upEvent.pointerId);
      } catch { /* pointer already released */ }
      resizer.removeEventListener('pointermove', onMove);
      resizer.removeEventListener('pointerup', onUp);
      resizer.removeEventListener('pointercancel', onUp);
      savePanelWidth();
      notifyLayoutChange();
    };
    resizer.addEventListener('pointermove', onMove);
    resizer.addEventListener('pointerup', onUp);
    resizer.addEventListener('pointercancel', onUp);
  };

  const clampInputHeight = (height: number): number => {
    const panelHeight = root.getBoundingClientRect().height;
    // Hidden/collapsed panels report ~0 height; skip the panel ratio cap until layout is real.
    const panelCap = panelHeight > 80 ? Math.floor(panelHeight * 0.55) : INPUT_ABS_MAX_HEIGHT;
    return Math.max(INPUT_MIN_HEIGHT, Math.min(INPUT_ABS_MAX_HEIGHT, panelCap, Math.round(height)));
  };

  const saveComposerHeight = (): void => {
    try {
      if (manualInputHeight == null) window.localStorage.removeItem(COMPOSER_HEIGHT_STORAGE_KEY);
      else window.localStorage.setItem(COMPOSER_HEIGHT_STORAGE_KEY, String(manualInputHeight));
    } catch { /* storage unavailable */ }
  };

  const loadComposerHeight = (): void => {
    try {
      const stored = window.localStorage.getItem(COMPOSER_HEIGHT_STORAGE_KEY);
      if (!stored) return;
      const parsed = Number(stored);
      if (Number.isFinite(parsed)) manualInputHeight = clampInputHeight(parsed);
    } catch { /* storage unavailable */ }
  };

  const applyInputHeight = (height: number): void => {
    const next = `${height}px`;
    inputEl.style.height = next;
    inputHighlightEl.style.height = next;
    syncInputMentionHighlight();
  };

  /** Keep the mirror the same content width as the textarea (excludes scrollbar) so wraps match. */
  const syncInputMirrorWidth = (): void => {
    inputHighlightEl.style.width = `${inputEl.clientWidth}px`;
  };

  const beginComposerResize = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const startY = event.clientY;
    const startHeight = Math.max(INPUT_MIN_HEIGHT, inputEl.getBoundingClientRect().height);
    composerShellEl.classList.add('is-resizing');
    composerResizeEl.setPointerCapture(event.pointerId);

    const onMove = (moveEvent: PointerEvent): void => {
      // Dragging the top edge upward grows the input.
      manualInputHeight = clampInputHeight(startHeight + (startY - moveEvent.clientY));
      applyInputHeight(manualInputHeight);
    };
    const onUp = (upEvent: PointerEvent): void => {
      composerShellEl.classList.remove('is-resizing');
      try {
        composerResizeEl.releasePointerCapture(upEvent.pointerId);
      } catch { /* pointer already released */ }
      composerResizeEl.removeEventListener('pointermove', onMove);
      composerResizeEl.removeEventListener('pointerup', onUp);
      composerResizeEl.removeEventListener('pointercancel', onUp);
      if (manualInputHeight != null && manualInputHeight <= INPUT_MIN_HEIGHT + 1) {
        manualInputHeight = null;
        autoResizeInput();
      }
      saveComposerHeight();
    };
    composerResizeEl.addEventListener('pointermove', onMove);
    composerResizeEl.addEventListener('pointerup', onUp);
    composerResizeEl.addEventListener('pointercancel', onUp);
  };

  // -------------------------------------------------------------- history (thread-based; not bound to files)

  const trimMessages = (): void => {
    let chars = messages.reduce((sum, message) => sum + message.content.length + (message.reasoning?.length ?? 0), 0);
    let attachmentBytes = messages.reduce((sum, message) => sum + (message.attachments ?? []).reduce((n, attachment) => n + aiChatAttachmentBytes(attachment), 0), 0);
    while (messages.length > 2 && (messages.length > MAX_CHAT_MESSAGES || chars > MAX_CHAT_TEXT_CHARS || attachmentBytes > MAX_ATTACHMENT_BYTES)) {
      const removed = messages.splice(0, Math.min(2, messages.length - 2));
      for (const message of removed) {
        chars -= message.content.length + (message.reasoning?.length ?? 0);
        attachmentBytes -= (message.attachments ?? []).reduce((sum, attachment) => sum + aiChatAttachmentBytes(attachment), 0);
      }
    }
  };

  const readThreadIndex = (): ThreadIndexEntry[] => {
    try {
      const raw = window.localStorage.getItem(THREAD_INDEX_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as ThreadIndexEntry[];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((entry) => entry && typeof entry.id === 'string' && entry.id);
    } catch {
      return [];
    }
  };

  const writeThreadIndex = (entries: ThreadIndexEntry[]): void => {
    try {
      window.localStorage.setItem(THREAD_INDEX_KEY, JSON.stringify(entries.slice(0, MAX_THREADS)));
    } catch { /* quota */ }
  };

  const setActiveThreadId = (id: string): void => {
    activeThreadId = id;
    try {
      window.localStorage.setItem(THREAD_ACTIVE_KEY, id);
    } catch { /* storage unavailable */ }
  };

  const threadBodyKey = (id: string): string => `${THREAD_BODY_PREFIX}${id}`;

  const deleteThreadBody = (id: string): void => {
    try {
      window.localStorage.removeItem(threadBodyKey(id));
    } catch { /* storage unavailable */ }
  };

  const closeHistoryPanel = (): void => {
    historyPanelEl.classList.remove('open');
  };

  const historyTimeBucket = (updatedAt: number, now: number): 'today' | 'week' | 'older' => {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    const todayStart = start.getTime();
    if (updatedAt >= todayStart) return 'today';
    if (updatedAt >= todayStart - 7 * 24 * 60 * 60 * 1000) return 'week';
    return 'older';
  };

  const historyItemIconSvg = (mode: ChatMode): string => mode === 'agent'
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 16.2A4.5 4.5 0 0 0 17.5 8h-1.1A6 6 0 1 0 5 13.5"/><path d="M16 16h6"/><path d="M19 13v6"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></svg>';

  const deleteHistoryThread = (id: string): void => {
    const wasActive = id === activeThreadId;
    removeIndexEntry(id);
    if (wasActive) startNewThread();
    else renderHistoryPanel();
  };

  const toggleHistoryPinned = (id: string): void => {
    const entries = readThreadIndex();
    const next = entries.map((entry) => (
      entry.id === id ? { ...entry, pinned: !entry.pinned } : entry
    ));
    writeThreadIndex(next);
    renderHistoryPanel();
  };

  const renderHistoryPanel = (): void => {
    const query = historySearchEl.value.trim().toLowerCase();
    const entries = readThreadIndex()
      .filter((entry) => {
        if (!query) return true;
        const haystack = `${entry.title} ${entry.fileLabel ?? ''} ${entry.mode}`.toLowerCase();
        return haystack.includes(query);
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
    historyListEl.replaceChildren();
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ai-chat-history-empty';
      empty.textContent = tAiChat('history.empty');
      historyListEl.appendChild(empty);
      return;
    }

    const now = Date.now();
    const sections: Array<{ key: string; title: string; items: ThreadIndexEntry[] }> = [
      { key: 'pinned', title: tAiChat('history.pinned'), items: [] },
      { key: 'today', title: tAiChat('history.today'), items: [] },
      { key: 'week', title: tAiChat('history.week'), items: [] },
      { key: 'older', title: tAiChat('history.older'), items: [] },
    ];
    for (const entry of entries) {
      if (entry.pinned) sections[0]!.items.push(entry);
      else sections.find((section) => section.key === historyTimeBucket(entry.updatedAt, now))!.items.push(entry);
    }

    const appendItem = (sectionEl: HTMLElement, entry: ThreadIndexEntry): void => {
      const row = document.createElement('div');
      row.className = `ai-chat-history-item${entry.id === activeThreadId ? ' active' : ''}`;
      row.dataset.threadId = entry.id;
      row.setAttribute('role', 'button');
      row.tabIndex = 0;
      row.innerHTML = `<span class="ai-chat-history-item-icon" aria-hidden="true">${historyItemIconSvg(entry.mode)}</span>`;
      const title = document.createElement('span');
      title.className = 'ai-chat-history-item-title';
      title.textContent = entry.title.trim() || tAiChat('history.untitled');
      const openThread = (): void => {
        switchToThread(entry.id);
        closeHistoryPanel();
      };
      row.addEventListener('click', openThread);
      row.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openThread();
        }
      });

      const actions = document.createElement('div');
      actions.className = 'ai-chat-history-item-actions';
      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'ai-chat-history-action';
      pinBtn.title = tAiChat(entry.pinned ? 'history.unpin' : 'history.pin');
      pinBtn.innerHTML = entry.pinned
        ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14.5 3.5 16 5l-1.2 3.6 3.1 3.1-1.4 1.4-3.1-3.1L10 13.5 8.5 12l3.5-3.5L9 5.5 10.5 4l3 3 1-3.5Z"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 4.5 4.5 4.5-3 1-4 4-1.5 3.5L6 12.5l3.5-1.5 4-4 1-3Z"/><path d="m9.5 14.5-5 5"/></svg>';
      pinBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleHistoryPinned(entry.id);
      });
      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'ai-chat-history-action';
      deleteBtn.title = tAiChat('history.delete');
      deleteBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h18"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 7v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7"/><path d="M10 11v6M14 11v6"/></svg>';
      deleteBtn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        deleteHistoryThread(entry.id);
      });
      actions.append(pinBtn, deleteBtn);
      row.append(title, actions);
      sectionEl.appendChild(row);
    };

    for (const section of sections) {
      if (section.items.length === 0) continue;
      const block = document.createElement('div');
      block.className = 'ai-chat-history-section';
      const heading = document.createElement('div');
      heading.className = 'ai-chat-history-section-title';
      heading.textContent = section.title;
      block.appendChild(heading);
      for (const entry of section.items) appendItem(block, entry);
      historyListEl.appendChild(block);
    }
  };

  const openHistoryPanel = (): void => {
    closeModelMenu();
    historySearchEl.value = '';
    renderHistoryPanel();
    historyPanelEl.classList.add('open');
    queueMicrotask(() => historySearchEl.focus());
  };

  historySearchEl.addEventListener('input', () => {
    if (historyPanelEl.classList.contains('open')) renderHistoryPanel();
  });
  historySearchEl.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeHistoryPanel();
    }
  });

  const serializeMessages = (): StoredThreadMessage[] =>
    messages.slice(-MAX_STORED_MESSAGES).map((message) => ({
      role: message.role,
      content: message.content.slice(0, MAX_STORED_MESSAGE_CHARS),
      reasoning: message.reasoning?.slice(0, MAX_STORED_MESSAGE_CHARS),
      badge: message.badge,
      error: message.error,
      toolCalls: message.toolCalls?.map((call) => ({ name: call.name, done: call.done })),
      officeEdits: message.officeEdits?.map(sanitizeOfficeEditForStorage),
      fileRefs: message.fileRefs?.map((ref) => ({
        relativePath: ref.relativePath,
        name: ref.name,
      })),
    }));

  const hydrateFileRefs = (value: unknown): AiChatFileRef[] | undefined => {
    if (!Array.isArray(value) || value.length === 0) return undefined;
    const refs: AiChatFileRef[] = [];
    for (const item of value) {
      if (!item || typeof item !== 'object') continue;
      const relativePath = typeof (item as AiChatFileRef).relativePath === 'string'
        ? normalizeWorkspaceRelativePath((item as AiChatFileRef).relativePath)
        : null;
      if (!relativePath) continue;
      const name = typeof (item as AiChatFileRef).name === 'string' && (item as AiChatFileRef).name.trim()
        ? (item as AiChatFileRef).name.trim()
        : basenameFromRelativePath(relativePath);
      refs.push({ relativePath, name });
    }
    return refs.length > 0 ? refs : undefined;
  };

  const hydrateMessages = (stored: StoredThreadMessage[]): ChatUiMessage[] =>
    stored
      .filter((message) => message && (message.role === 'user' || message.role === 'assistant'))
      .map((message) => ({
        id: createRequestId(),
        role: message.role,
        content: typeof message.content === 'string' ? message.content : '',
        reasoning: typeof message.reasoning === 'string' ? message.reasoning : undefined,
        badge: message.badge,
        error: message.error,
        toolCalls: Array.isArray(message.toolCalls)
          ? message.toolCalls.filter((call) => call && typeof call.name === 'string').map((call) => ({
            name: call.name,
            done: call.done !== false,
          }))
          : undefined,
        officeEdits: Array.isArray(message.officeEdits)
          ? message.officeEdits.map((edit) => sanitizeOfficeEditForStorage({
            ...edit,
            status: edit.status ?? 'rejected',
          }))
          : undefined,
        fileRefs: hydrateFileRefs(message.fileRefs),
      }));

  const upsertIndexEntry = (entry: ThreadIndexEntry): void => {
    const previous = readThreadIndex();
    const existing = previous.find((item) => item.id === entry.id);
    const merged: ThreadIndexEntry = {
      ...entry,
      pinned: entry.pinned ?? existing?.pinned,
    };
    const next = [merged, ...previous.filter((item) => item.id !== entry.id)]
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      })
      .slice(0, MAX_THREADS);
    const kept = new Set(next.map((item) => item.id));
    for (const item of previous) {
      if (!kept.has(item.id)) deleteThreadBody(item.id);
    }
    writeThreadIndex(next);
  };

  const removeIndexEntry = (id: string): void => {
    writeThreadIndex(readThreadIndex().filter((entry) => entry.id !== id));
    deleteThreadBody(id);
  };

  const persistSession = (): void => {
    trimMessages();
    if (!activeThreadId) activeThreadId = createRequestId();
    if (messages.length === 0) {
      removeIndexEntry(activeThreadId);
      try {
        window.localStorage.setItem(THREAD_ACTIVE_KEY, activeThreadId);
      } catch { /* storage unavailable */ }
      return;
    }
    const updatedAt = Date.now();
    const fileLabel = fileLabelFromPath(currentFilePath) ?? fileLabelFromPath(deps.getFilePath());
    const stored: StoredAiChatThread = {
      version: 2,
      mode,
      fileLabel,
      updatedAt,
      messages: serializeMessages(),
    };
    try {
      window.localStorage.setItem(threadBodyKey(activeThreadId), JSON.stringify(stored));
      upsertIndexEntry({
        id: activeThreadId,
        title: threadTitleFromMessages(stored.messages) || tAiChat('history.untitled'),
        mode: stored.mode,
        fileLabel: stored.fileLabel,
        updatedAt,
      });
      window.localStorage.setItem(THREAD_ACTIVE_KEY, activeThreadId);
    } catch { /* quota exceeded — keep in-memory session */ }
  };

  const loadThreadMessages = (id: string): StoredAiChatThread | null => {
    try {
      const raw = window.localStorage.getItem(threadBodyKey(id));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoredAiChatThread;
      if (!parsed || parsed.version !== 2 || !Array.isArray(parsed.messages)) return null;
      return parsed;
    } catch {
      return null;
    }
  };

  const applyThreadToUi = (thread: StoredAiChatThread | null): void => {
    messages = thread ? hydrateMessages(thread.messages) : [];
    visibleMessageCount = MAX_VISIBLE_MESSAGES;
    trimMessages();
    mode = preferredMode;
    updateModeButtons();
    renderMessages();
  };

  const ensureActiveThread = (): void => {
    let id = '';
    try {
      id = window.localStorage.getItem(THREAD_ACTIVE_KEY) ?? '';
    } catch { /* storage unavailable */ }
    if (!id) id = createRequestId();
    setActiveThreadId(id);
  };

  const restoreActiveThread = (): void => {
    ensureActiveThread();
    applyThreadToUi(loadThreadMessages(activeThreadId));
  };

  const switchToThread = (id: string): void => {
    if (id === activeThreadId) return;
    if (activeRequestId) {
      deps.postMessage({ type: 'aiChat.abort', requestId: activeRequestId });
      finishStreaming();
    }
    persistSession();
    setActiveThreadId(id);
    applyThreadToUi(loadThreadMessages(id));
    pendingAttachments = [];
    pendingFileRefs = [];
    updatePendingAttachments();
    inputEl.value = '';
    autoResizeInput();
  };

  const startNewThread = (): void => {
    if (activeRequestId) {
      deps.postMessage({ type: 'aiChat.abort', requestId: activeRequestId });
      finishStreaming();
    }
    persistSession();
    setActiveThreadId(createRequestId());
    messages = [];
    visibleMessageCount = MAX_VISIBLE_MESSAGES;
    pendingAttachments = [];
    pendingFileRefs = [];
    updatePendingAttachments();
    inputEl.value = '';
    autoResizeInput();
    mode = preferredMode;
    updateModeButtons();
    renderMessages();
    closeHistoryPanel();
  };

  const migrateLegacyFileSessions = (): void => {
    try {
      const legacyKeys: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const key = window.localStorage.key(i);
        if (key?.startsWith(LEGACY_HISTORY_KEY_PREFIX)) legacyKeys.push(key);
      }
      if (legacyKeys.length === 0) return;
      const existing = readThreadIndex();
      const migrated: ThreadIndexEntry[] = [];
      for (const key of legacyKeys) {
        try {
          const raw = window.localStorage.getItem(key);
          if (!raw) continue;
          const parsed = JSON.parse(raw) as { version?: number; mode?: ChatMode; messages?: StoredThreadMessage[] };
          if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.messages) || parsed.messages.length === 0) {
            window.localStorage.removeItem(key);
            continue;
          }
          const id = createRequestId();
          const fileLabel = fileLabelFromPath(key.slice(LEGACY_HISTORY_KEY_PREFIX.length));
          const updatedAt = Date.now();
          const modeValue: ChatMode = parsed.mode === 'chat' ? 'chat' : 'agent';
          const body: StoredAiChatThread = {
            version: 2,
            mode: modeValue,
            fileLabel,
            updatedAt,
            messages: parsed.messages.map((message) => ({
              role: message.role,
              content: String(message.content ?? '').slice(0, MAX_STORED_MESSAGE_CHARS),
              reasoning: message.reasoning,
              badge: message.badge,
              error: message.error,
            })),
          };
          window.localStorage.setItem(threadBodyKey(id), JSON.stringify(body));
          migrated.push({
            id,
            title: threadTitleFromMessages(body.messages) || tAiChat('history.untitled'),
            mode: modeValue,
            fileLabel,
            updatedAt,
          });
        } catch { /* skip corrupt */ }
        try {
          window.localStorage.removeItem(key);
        } catch { /* ignore */ }
      }
      if (migrated.length > 0) {
        writeThreadIndex([...migrated, ...existing].slice(0, MAX_THREADS));
        if (!window.localStorage.getItem(THREAD_ACTIVE_KEY)) {
          setActiveThreadId(migrated[0]!.id);
        }
      }
    } catch { /* storage unavailable */ }
  };

  // --------------------------------------------------------------- render

  const scrollMessagesToBottom = (): void => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  };

  const scheduleScroll = (): void => {
    if (scrollFrame !== undefined) window.cancelAnimationFrame(scrollFrame);
    scrollFrame = window.requestAnimationFrame(() => { scrollFrame = undefined; if (!disposed && !suspendedState) scrollMessagesToBottom(); });
  };

  const badgeText = (badge: MessageBadge): string => {
    switch (badge) {
      case 'applied': return tAiChat('badge.applied');
      case 'no-change': return tAiChat('badge.noChange');
      case 'no-doc': return tAiChat('badge.noDoc');
      case 'stopped': return tAiChat('badge.stopped');
      case 'error': return tAiChat('badge.error');
    }
  };

  /** One line for all tool calls of a reply, e.g. "list_files ×6 · read_file ×12", in first-call order. */
  const toolCallSummary = (calls: Array<{ name: string }>): string => {
    const counts = new Map<string, number>();
    for (const call of calls) counts.set(call.name, (counts.get(call.name) ?? 0) + 1);
    const tools = [...counts].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name)).join(' · ');
    return tAiChat('tool.summary', { count: String(calls.length), tools });
  };

  const rendered = new Map<string, { message: ChatUiMessage; element: HTMLElement }>();
  const formatCell = (value: AiOfficeCellChange['before']): string => (value === null || value === '' ? '∅' : String(value));

  const updateOfficeEdit = (messageId: string, proposalId: string, patch: Partial<OfficeEditState>): void => {
    const target = messages.find((item) => item.id === messageId);
    if (!target?.officeEdits) return;
    target.officeEdits = target.officeEdits.map((edit) => (edit.proposalId === proposalId ? { ...edit, ...patch } : edit));
    renderMessages();
  };

  const findOfficeEdit = (predicate: (edit: OfficeEditState) => boolean): { message: ChatUiMessage; edit: OfficeEditState } | null => {
    for (const message of messages) {
      const edit = message.officeEdits?.find(predicate);
      if (edit) return { message, edit };
    }
    return null;
  };

  const renderOfficeEdit = (edit: OfficeEditState, messageId: string): HTMLElement => {
    const box = document.createElement('div');
    box.className = `ai-chat-office-edit ${edit.status}`;
    box.dataset.proposalId = edit.proposalId;
    const isDocx = edit.kind === 'docx';
    const docxChanges = edit.docxChanges ?? [];
    const docxComments = edit.docxComments ?? [];
    const itemAccepted = edit.itemAccepted ?? Object.fromEntries(docxChanges.map((change) => [change.index, true]));
    const title = document.createElement('div');
    title.className = 'ai-chat-office-title';
    title.textContent = isDocx
      ? tAiChat('office.titleDocx', {
          name: edit.fileName,
          changes: edit.total,
          comments: docxComments.length,
        })
      : tAiChat('office.title', { name: edit.fileName, count: edit.total });
    box.appendChild(title);
    if (edit.structural.length > 0) {
      const notes = document.createElement('div');
      notes.className = 'ai-chat-office-notes';
      notes.textContent = edit.structural.join('；');
      box.appendChild(notes);
    }

    if (isDocx && docxChanges.length > 0) {
      const table = document.createElement('table');
      table.className = 'ai-chat-office-diff';
      const head = table.createTHead().insertRow();
      for (const label of [
        tAiChat('office.paragraph'),
        tAiChat('office.before'),
        tAiChat('office.after'),
        '',
      ]) {
        const th = document.createElement('th');
        th.textContent = label;
        head.appendChild(th);
      }
      const body = table.createTBody();
      for (const change of docxChanges.slice(0, MAX_OFFICE_DIFF_ROWS)) {
        const accepted = itemAccepted[change.index] !== false;
        const row = body.insertRow();
        if (!accepted) row.className = 'ai-chat-office-row-rejected';
        row.insertCell().textContent = `¶${change.paragraphIndex}`;
        const before = row.insertCell();
        before.className = 'before';
        before.textContent = change.before;
        const after = row.insertCell();
        after.className = 'after';
        after.textContent = change.after;
        const actionCell = row.insertCell();
        if (edit.status === 'pending') {
          const wrap = document.createElement('div');
          wrap.className = 'ai-chat-office-item-actions';
          const acceptBtn = document.createElement('button');
          acceptBtn.type = 'button';
          acceptBtn.textContent = tAiChat('office.itemAccept');
          acceptBtn.className = accepted ? 'active-accept' : '';
          acceptBtn.onclick = () => {
            updateOfficeEdit(messageId, edit.proposalId, {
              itemAccepted: { ...itemAccepted, [change.index]: true },
            });
          };
          const rejectBtn = document.createElement('button');
          rejectBtn.type = 'button';
          rejectBtn.textContent = tAiChat('office.itemReject');
          rejectBtn.className = accepted ? '' : 'active-reject';
          rejectBtn.onclick = () => {
            updateOfficeEdit(messageId, edit.proposalId, {
              itemAccepted: { ...itemAccepted, [change.index]: false },
            });
          };
          wrap.append(acceptBtn, rejectBtn);
          actionCell.appendChild(wrap);
        } else if (!accepted) {
          actionCell.textContent = tAiChat('office.itemRejected');
        }
      }
      box.appendChild(table);
    } else if (edit.changes.length > 0) {
      const table = document.createElement('table');
      table.className = 'ai-chat-office-diff';
      const head = table.createTHead().insertRow();
      for (const label of [tAiChat('office.cell'), tAiChat('office.before'), tAiChat('office.after')]) {
        const th = document.createElement('th'); th.textContent = label; head.appendChild(th);
      }
      const body = table.createTBody();
      for (const change of edit.changes.slice(0, MAX_OFFICE_DIFF_ROWS)) {
        const row = body.insertRow();
        row.insertCell().textContent = `${change.sheet}!${change.ref}`;
        const before = row.insertCell(); before.className = 'before'; before.textContent = formatCell(change.before);
        const after = row.insertCell(); after.className = 'after'; after.textContent = formatCell(change.after);
      }
      box.appendChild(table);
    }

    const shown = Math.min(isDocx ? docxChanges.length : edit.changes.length, MAX_OFFICE_DIFF_ROWS);
    if (edit.total > shown) {
      const more = document.createElement('div');
      more.className = 'ai-chat-office-notes ai-chat-office-more';
      more.textContent = tAiChat('office.more', { total: edit.total, shown });
      box.appendChild(more);
    }
    const actions = document.createElement('div');
    actions.className = 'ai-chat-office-actions';
    const button = (label: string, className: string, onClick: () => void): void => {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = `ai-chat-office-btn ${className}`;
      element.textContent = label;
      element.onclick = onClick;
      actions.appendChild(element);
    };
    const collectItemDecisions = (): AiOfficeDocxItemDecision[] =>
      docxChanges.map((change) => ({
        index: change.index,
        accept: itemAccepted[change.index] !== false,
      }));
    const decide = (accepted: boolean) => {
      if (!activeRequestId) return;
      const payload: Extract<EditorToHostMessage, { type: 'aiChat.officeDecision' }> = {
        type: 'aiChat.officeDecision',
        requestId: activeRequestId,
        proposalId: edit.proposalId,
        accepted,
      };
      if (accepted && isDocx) {
        // Body-only write path; resolution kept for older hosts.
        payload.resolution = 'accept-all';
        payload.itemDecisions = collectItemDecisions();
      }
      deps.postMessage(payload);
      updateOfficeEdit(messageId, edit.proposalId, { status: accepted ? 'applying' : 'rejected' });
    };
    if (edit.status === 'pending') {
      button(tAiChat('office.apply'), 'apply', () => decide(true));
      button(tAiChat('office.reject'), 'reject', () => decide(false));
    } else if (edit.status === 'applied' && edit.commitId) {
      const commitId = edit.commitId;
      button(tAiChat('office.undo'), 'undo', () => {
        deps.postMessage({ type: 'aiChat.officeUndo', requestId: createRequestId(), commitId });
        updateOfficeEdit(messageId, edit.proposalId, { status: 'undoing' });
      });
    }
    const status = document.createElement('span');
    status.className = 'ai-chat-office-status';
    status.textContent =
      edit.status === 'error' && edit.error
        ? edit.error
        : tAiChat(`office.status.${edit.status}`);
    actions.appendChild(status);
    box.appendChild(actions);
    return box;
  };

  const renderMessages = (): void => {
    if (disposed || suspendedState) return;
    trimMessages();
    const visible = messages.slice(-visibleMessageCount);
    const ids = new Set(visible.map(message => message.id));
    for (const [id, entry] of rendered) if (!ids.has(id)) { entry.element.remove(); rendered.delete(id); }
    messagesEl.querySelector('.ai-chat-empty')?.remove();
    messagesEl.querySelector('.ai-chat-earlier')?.remove();
    if (messages.length > visible.length) {
      const earlier = document.createElement('button');
      earlier.className = 'ai-chat-earlier'; earlier.textContent = tAiChat('message.showEarlier');
      earlier.onclick = () => { visibleMessageCount += MAX_VISIBLE_MESSAGES; renderMessages(); };
      messagesEl.prepend(earlier);
    }
    if (messages.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ai-chat-empty';
      empty.textContent = mode === 'agent'
        ? tAiChat('empty.agent')
        : tAiChat('empty.chat');
      empty.style.whiteSpace = 'pre-wrap';
      messagesEl.appendChild(empty);
      return;
    }
    for (const message of visible) {
      const cached = rendered.get(message.id);
      if (cached && (Object.keys(message) as Array<keyof ChatUiMessage>).every(key => cached.message[key] === message[key])) continue;
      const item = document.createElement('div');
      item.className = `ai-chat-msg ${message.role}`;
      item.dataset.messageId = message.id;

      if (message.attachments && message.attachments.length > 0) {
        const attachments = document.createElement('div');
        attachments.className = 'ai-chat-msg-attachments';
        for (const attachment of message.attachments) {
          const img = document.createElement('img');
          img.src = attachment.url;
          img.alt = attachment.name;
          attachments.appendChild(img);
        }
        item.appendChild(attachments);
      }

      if (message.fileRefs && message.fileRefs.length > 0) {
        const refs = document.createElement('div');
        refs.className = 'ai-chat-msg-file-refs';
        for (const fileRef of message.fileRefs) {
          const chip = document.createElement('span');
          chip.className = 'ai-chat-msg-file-ref';
          chip.title = fileRef.relativePath;
          const icon = document.createElement('span');
          icon.className = 'ai-chat-msg-file-ref-icon';
          icon.setAttribute('aria-hidden', 'true');
          const ext = fileRef.name.includes('.') ? fileRef.name.split('.').pop()!.slice(0, 3).toUpperCase() : 'FILE';
          icon.textContent = ext;
          const label = document.createElement('span');
          label.className = 'ai-chat-msg-file-ref-label';
          label.textContent = `@${fileRef.name}`;
          chip.append(icon, label);
          refs.appendChild(chip);
        }
        item.appendChild(refs);
      }

      if (message.toolCalls && message.toolCalls.length > 0) {
        const tools = document.createElement('div');
        tools.className = 'ai-chat-tool-line';
        tools.classList.toggle('running', message.toolCalls.some((call) => !call.done));
        tools.textContent = toolCallSummary(message.toolCalls);
        tools.title = message.toolCalls.map((call) => call.name).join(' → ');
        item.appendChild(tools);
      }

      for (const edit of message.officeEdits ?? []) item.appendChild(renderOfficeEdit(edit, message.id));

      if (message.reasoning) {
        const details = document.createElement('details');
        details.className = 'ai-chat-reasoning';
        const summary = document.createElement('summary');
        summary.textContent = tAiChat('reasoning');
        details.appendChild(summary);
        const body = document.createElement('div');
        body.style.whiteSpace = 'pre-wrap';
        body.textContent = message.reasoning;
        details.appendChild(body);
        item.appendChild(details);
      }

      const previousBubble = cached?.element.querySelector<HTMLElement>('.ai-chat-bubble');
      const bubble = previousBubble && streamRenderers.has(previousBubble) ? previousBubble : document.createElement('div');
      bubble.className = 'ai-chat-bubble';
      if (message.role === 'user') {
        if (message.content) {
          bubble.innerHTML = formatMentionHighlightHtml(message.content);
          item.appendChild(bubble);
        }
      } else if (message.streaming) {
        bubble.classList.add('streaming-markdown');
        renderStreamingBubble(bubble, message.content);
        item.appendChild(bubble);
      } else if (streamRenderers.has(bubble)) {
        renderStreamingBubble(bubble, message.content, true);
        item.appendChild(bubble);
      } else {
        bubble.innerHTML = renderAssistantMarkdown(message.content || tAiChat('message.empty'));
        decorateRenderedMarkdown(bubble, (code) => deps.copyText(code, tAiChat('code.copiedToast')));
        item.appendChild(bubble);
      }

      if (message.badge) {
        const badge = document.createElement('span');
        badge.className = `ai-chat-badge ${message.badge}`;
        badge.textContent = badgeText(message.badge);
        item.appendChild(badge);
      }

      if (message.error) {
        const errorText = document.createElement('div');
        errorText.className = 'ai-chat-error-text';
        errorText.textContent = message.error;
        item.appendChild(errorText);
      }

      if (cached) cached.element.replaceWith(item); else messagesEl.appendChild(item);
      rendered.set(message.id, { message: { ...message }, element: item });
    }
    let previous: Element | null = messagesEl.querySelector('.ai-chat-earlier');
    for (const message of visible) {
      const element = rendered.get(message.id)!.element;
      const next = previous ? previous.nextElementSibling : messagesEl.firstElementChild;
      if (element !== next) messagesEl.insertBefore(element, next);
      previous = element;
    }
    scheduleScroll();
  };

  /** Streaming replies render as Markdown on each animation frame (calls are rAF-throttled). */
  const streamRenderers = new WeakMap<HTMLElement, ReturnType<typeof createStreamingMarkdownRenderer>>();
  const renderStreamingBubble = (bubble: HTMLElement, content: string, final = false): void => {
    if (!content) { bubble.textContent = '…'; return; }
    let renderer = streamRenderers.get(bubble);
    if (!renderer) { renderer = createStreamingMarkdownRenderer(); streamRenderers.set(bubble, renderer); }
    renderer.render(bubble, content, node => decorateRenderedMarkdown(node, code => deps.copyText(code, tAiChat('code.copiedToast'))), final, true);
  };

  const renderStreamingMessage = (): void => {
    if (renderScheduled || !openState || suspendedState) return;
    renderScheduled = true;
    renderTimer = setTimeout(() => {
      renderFrame = window.requestAnimationFrame(() => {
        renderScheduled = false;
        if (disposed || suspendedState || !openState) return;
        if (streamingMessageId) {
          const item = messagesEl.querySelector(`[data-message-id="${streamingMessageId}"] .ai-chat-bubble`);
          if (item) {
            renderStreamingBubble(item as HTMLElement, messages.find((message) => message.id === streamingMessageId)?.content ?? '');
            scheduleScroll();
            return;
          }
        }
        renderMessages();
      });
    }, 100);
  };

  // ----------------------------------------------------------- model menu

  const updateModelButton = (): void => {
    modelNameEl.textContent = selectedModel || '--';
    modelBtn.title = selectedModel ? tAiChat('model.current', { model: selectedModel }) : tAiChat('model.select');
    for (const option of modelOptionsEl.querySelectorAll('.ai-chat-model-option')) {
      option.classList.toggle('selected', option.textContent === selectedModel);
    }
  };

  const rebuildModelMenu = (): void => {
    modelOptionsEl.innerHTML = '';
    for (const model of settings.models) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'ai-chat-model-option';
      option.textContent = model;
      option.addEventListener('click', () => {
        selectedModel = model;
        try {
          window.localStorage.setItem(MODEL_STORAGE_KEY, model);
        } catch { /* storage unavailable */ }
        updateModelButton();
        closeModelMenu();
      });
      modelOptionsEl.appendChild(option);
    }
    if (!selectedModel || !settings.models.includes(selectedModel)) {
      selectedModel = settings.defaultModel || settings.models[0] || '';
    }
    updateModelButton();
  };

  const closePlusMenu = (): void => {
    plusMenu.classList.remove('open');
    plusBtn.setAttribute('aria-expanded', 'false');
  };

  const closeModeMenu = (): void => {
    modeMenu.classList.remove('open');
    modeCurrent.setAttribute('aria-expanded', 'false');
  };

  const closeModelMenu = (): void => {
    modelMenu.classList.remove('open');
    closePlusMenu();
    closeModeMenu();
  };

  const openPlusMenu = (): void => {
    closeModelMenu();
    closeHistoryPanel();
    plusMenu.classList.add('open');
    plusBtn.setAttribute('aria-expanded', 'true');
  };

  const openModeMenu = (): void => {
    closePlusMenu();
    modelMenu.classList.remove('open');
    closeHistoryPanel();
    modeMenu.classList.add('open');
    modeCurrent.setAttribute('aria-expanded', 'true');
  };

  modelBtn.addEventListener('click', () => {
    closePlusMenu();
    closeModeMenu();
    closeHistoryPanel();
    modelMenu.classList.toggle('open');
  });
  modeCurrent.addEventListener('click', (event) => {
    event.stopPropagation();
    if (modeMenu.classList.contains('open')) closeModeMenu();
    else openModeMenu();
  });
  const onDocumentClick = (event: MouseEvent): void => {
    if (disposed) return;
    const target = event.target as HTMLElement;
    if (modelMenu.classList.contains('open') && !target.closest('.ai-chat-model-switcher')) modelMenu.classList.remove('open');
    if (plusMenu.classList.contains('open') && !target.closest('.ai-chat-plus')) closePlusMenu();
    if (modeMenu.classList.contains('open') && !target.closest('.ai-chat-mode-picker')) closeModeMenu();
    if (mentionMenu.classList.contains('open') && !target.closest('.ai-chat-mention-menu') && !target.closest('.ai-chat-input')) {
      closeMentionMenu();
    }
    if (historyPanelEl.classList.contains('open') && !target.closest('[data-history-panel]') && !target.closest('[data-action="history"]')) {
      closeHistoryPanel();
    }
  };
  document.addEventListener('click', onDocumentClick);

  // ------------------------------------------------------------- settings

  let settingsDialog: SettingsDialogHandle | null = null;

  const openSettings = (initialError?: string): void => {
    settingsDialog?.close();
    const input = (type: string, value: string, placeholder = '', wide = true): HTMLInputElement => {
      const element = document.createElement('input');
      element.type = type;
      element.className = wide ? 'easyview-settings-input is-wide' : 'easyview-settings-input';
      element.value = value;
      element.placeholder = placeholder;
      element.autocomplete = 'off';
      element.spellcheck = false;
      return element;
    };
    const textarea = (value: string, placeholder: string): HTMLTextAreaElement => {
      const element = document.createElement('textarea');
      element.className = 'easyview-settings-textarea';
      element.rows = 3;
      element.value = value;
      element.placeholder = placeholder;
      element.spellcheck = false;
      return element;
    };
    const numberInput = (value: number, min: number, step: number, max?: number): HTMLInputElement => {
      const element = input('number', String(value), '', false);
      element.min = String(min);
      element.step = String(step);
      if (max !== undefined) element.max = String(max);
      return element;
    };
    const keyField = (placeholder: string, saved: boolean): { control: HTMLElement; input: HTMLInputElement } => {
      const element = input('password', '', placeholder);
      if (!saved) return { control: element, input: element };
      const control = settingsFieldWithHint(element, tAiChat('settings.keySaved'));
      control.querySelector('.easyview-settings-hint')?.classList.add('is-ok');
      return { control, input: element };
    };

    const apiKey = keyField('sk-...', hasApiKey);
    const webSearchKey = keyField(tAiChat('settings.webSearchKeyPlaceholder'), hasWebSearchApiKey);
    const baseUrl = input('text', settings.baseUrl, 'https://api.deepseek.com');
    const models = textarea(settings.models.join('\n'), 'deepseek-flash\ndeepseek-v4-pro');
    const temperature = numberInput(settings.temperature, 0, 0.1, 2);
    const topP = numberInput(settings.topP, 0, 0.05, 1);
    const maxTokens = numberInput(settings.maxTokens, 1, 1);
    const systemPrompt = textarea(settings.systemPrompt, tAiChat('settings.systemPromptPlaceholder'));
    let stream = settings.stream;

    const dialog = openSettingsDialog({
      title: tAiChat('settings.title'),
      fields: [
        { section: tAiChat('settings.section.connection') },
        { label: 'API Key', control: apiKey.control, alignTop: true },
        { label: 'Brave Search API Key', control: webSearchKey.control, alignTop: true },
        { label: tAiChat('settings.baseUrl'), control: baseUrl, alignTop: true },
        { section: tAiChat('settings.section.models') },
        { label: tAiChat('settings.models'), control: models, alignTop: true },
        { section: tAiChat('settings.section.generation') },
        {
          label: '',
          fullWidth: true,
          control: settingsParamGroup([
            { label: 'Temperature', input: temperature },
            { label: 'Top P', input: topP },
            { label: 'Max Tokens', input: maxTokens },
          ]),
        },
        { label: tAiChat('settings.systemPrompt'), control: systemPrompt, alignTop: true },
        {
          label: '',
          fullWidth: true,
          control: settingsCheckbox(tAiChat('settings.stream'), stream, (checked) => { stream = checked; }),
        },
      ],
      onSave: () => {
        const modelList = models.value.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);
        const temperatureValue = Number(temperature.value);
        const topPValue = Number(topP.value);
        const maxTokensValue = Number(maxTokens.value);
        const invalid = modelList.length === 0 ? tAiChat('settings.modelsRequired')
          : !Number.isFinite(temperatureValue) || temperatureValue < 0 || temperatureValue > 2 ? tAiChat('settings.temperatureRange')
            : !Number.isFinite(topPValue) || topPValue < 0 || topPValue > 1 ? tAiChat('settings.topPRange')
              : !Number.isFinite(maxTokensValue) || maxTokensValue < 1 ? tAiChat('settings.maxTokensInvalid')
                : null;
        if (invalid) {
          dialog.setError(invalid);
          return false;
        }
        return saveSettings({
          baseUrl: baseUrl.value.trim(),
          models: modelList,
          defaultModel: modelList[0],
          temperature: temperatureValue,
          topP: topPValue,
          maxTokens: Math.round(maxTokensValue),
          systemPrompt: systemPrompt.value,
          stream,
        }, apiKey.input.value.trim(), webSearchKey.input.value.trim());
      },
      onClose: () => {
        if (settingsDialog === dialog) settingsDialog = null;
      },
    });
    settingsDialog = dialog;
    if (initialError) dialog.setError(initialError);
  };

  const closeSettings = (): void => {
    settingsDialog?.close();
  };

  const requestSettings = (): void => {
    const requestId = createRequestId();
    settingsRequests.set(requestId, 'get');
    deps.postMessage({ type: 'aiChat.getSettings', requestId });
  };

  const settingsRequests = new Map<string, 'get' | 'save'>();
  /** One Save posts up to three requests; it settles when all have answered. */
  let pendingSave: { ids: Set<string>; errors: string[]; timer: ReturnType<typeof setTimeout>; resolve(): void; reject(error: Error): void } | null = null;
  const finishSave = (): void => {
    if (!pendingSave) return;
    clearTimeout(pendingSave.timer);
    const { errors, resolve, reject } = pendingSave; pendingSave = null;
    if (errors.length) reject(new Error(errors.join('\n')));
    else resolve();
  };

  const saveSettings = (nextSettings: AiChatSettings, apiKey: string, webSearchApiKey: string): Promise<void> => {
    if (pendingSave) return Promise.reject(new Error(tAiChat('settings.saveFailed')));
    return new Promise<void>((resolve, reject) => {
      const requestId = createRequestId();
      const ids = new Set<string>([requestId]);
      // Optional keys left empty keep the stored key and send nothing.
      if (apiKey.length > 0) ids.add(`${requestId}-key`);
      if (webSearchApiKey.length > 0) ids.add(`${requestId}-web-search-key`);
      for (const id of ids) settingsRequests.set(id, 'save');
      pendingSave = {
        ids,
        errors: [],
        resolve,
        reject,
        timer: setTimeout(() => {
          if (!pendingSave) return;
          for (const id of pendingSave.ids) settingsRequests.delete(id);
          pendingSave.errors.push(tAiChat('settings.saveTimeout'));
          finishSave();
        }, SETTINGS_SAVE_TIMEOUT_MS),
      };
      try {
        deps.postMessage({ type: 'aiChat.saveSettings', requestId, settings: nextSettings });
        if (apiKey.length > 0) deps.postMessage({ type: 'aiChat.saveApiKey', requestId: `${requestId}-key`, apiKey });
        if (webSearchApiKey.length > 0) deps.postMessage({ type: 'aiChat.saveWebSearchApiKey', requestId: `${requestId}-web-search-key`, apiKey: webSearchApiKey });
      } catch (error) {
        for (const id of ids) settingsRequests.delete(id);
        pendingSave.errors.push(error instanceof Error ? error.message : String(error));
        finishSave();
      }
    });
  };

  // ------------------------------------------------------------ composer

  const updatePendingAttachments = (): void => {
    pendingAttachmentsEl.innerHTML = '';
    pendingAttachmentsEl.classList.toggle('visible', pendingAttachments.length > 0 || pendingFileRefs.length > 0);
    pendingFileRefs.forEach((fileRef, index) => {
      const item = document.createElement('div');
      item.className = 'ai-chat-pending-file';
      item.title = fileRef.relativePath;
      const icon = document.createElement('span');
      icon.className = 'ai-chat-pending-file-icon';
      const ext = fileRef.name.includes('.') ? fileRef.name.split('.').pop()!.slice(0, 3).toUpperCase() : 'FILE';
      icon.textContent = ext === 'MD' || ext === 'MDX' ? 'M↓' : ext.slice(0, 2);
      const name = document.createElement('span');
      name.className = 'ai-chat-pending-file-name';
      name.textContent = fileRef.name;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ai-chat-pending-remove';
      remove.textContent = '×';
      remove.title = tAiChat('attachment.remove');
      remove.addEventListener('click', () => {
        pendingFileRefs.splice(index, 1);
        updatePendingAttachments();
      });
      item.appendChild(icon);
      item.appendChild(name);
      item.appendChild(remove);
      pendingAttachmentsEl.appendChild(item);
    });
    pendingAttachments.forEach((attachment, index) => {
      const item = document.createElement('div');
      item.className = 'ai-chat-pending-attachment';
      const img = document.createElement('img');
      img.src = attachment.url;
      img.alt = attachment.name;
      item.appendChild(img);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ai-chat-pending-remove';
      remove.textContent = '×';
      remove.title = tAiChat('attachment.remove');
      remove.addEventListener('click', () => {
        pendingAttachments.splice(index, 1);
        updatePendingAttachments();
      });
      item.appendChild(remove);
      pendingAttachmentsEl.appendChild(item);
    });
  };

  const addAttachment = (attachment: AiChatAttachment): void => {
    const sizes = [...pendingAttachments, attachment].map(item => aiChatAttachmentBytes(item));
    if (!aiChatImagesWithinBudget(sizes)) {
      messages.push({ id: createRequestId(), role: 'assistant', content: '', error: tAiChat('attachment.tooLarge'), badge: 'error' });
      renderMessages(); return;
    }
    pendingAttachments.push(attachment);
    updatePendingAttachments();
  };

  const addWorkspaceFileRefs = (relativePaths: string[]): void => {
    const next = [...pendingFileRefs];
    let rejected = false;
    for (const raw of relativePaths) {
      const relativePath = normalizeWorkspaceRelativePath(raw);
      if (!relativePath) continue;
      if (next.some((item) => item.relativePath === relativePath)) continue;
      if (!aiChatFileRefsWithinBudget(next.length + 1)) {
        rejected = true;
        break;
      }
      next.push({ relativePath, name: basenameFromRelativePath(relativePath) });
    }
    if (rejected || next.length > AI_CHAT_MAX_FILE_REFS) {
      messages.push({ id: createRequestId(), role: 'assistant', content: '', error: tAiChat('fileRef.tooMany'), badge: 'error' });
      renderMessages();
    }
    pendingFileRefs = next.slice(0, AI_CHAT_MAX_FILE_REFS);
    updatePendingAttachments();
    open();
    queueMicrotask(() => inputEl.focus());
  };

  const readDroppedWorkspacePaths = (dataTransfer: DataTransfer | null): string[] => {
    if (!dataTransfer) return [];
    const fromMime = parseEasyViewWorkspacePaths(dataTransfer.getData(EASYVIEW_WORKSPACE_PATHS_MIME) || '');
    if (fromMime.length > 0) return fromMime;
    const plain = dataTransfer.getData('text/plain').trim();
    if (!plain || plain.includes('\n')) return [];
    const normalized = normalizeWorkspaceRelativePath(plain);
    return normalized ? [normalized] : [];
  };

  const composerEl = root.querySelector('.ai-chat-composer') as HTMLElement;
  composerEl.addEventListener('dragover', (event) => {
    if (!readDroppedWorkspacePaths(event.dataTransfer).length && !(event.dataTransfer?.types.includes(EASYVIEW_WORKSPACE_PATHS_MIME))) {
      // Still allow drop when MIME is present but getData is empty during dragover.
      if (!event.dataTransfer?.types.includes(EASYVIEW_WORKSPACE_PATHS_MIME) && !event.dataTransfer?.types.includes('text/plain')) return;
    }
    if (event.dataTransfer?.types.includes(EASYVIEW_WORKSPACE_PATHS_MIME) || event.dataTransfer?.types.includes('text/plain')) {
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      composerEl.classList.add('is-file-drop-target');
    }
  });
  composerEl.addEventListener('dragleave', (event) => {
    if (event.target === composerEl) composerEl.classList.remove('is-file-drop-target');
  });
  composerEl.addEventListener('drop', (event) => {
    composerEl.classList.remove('is-file-drop-target');
    const paths = readDroppedWorkspacePaths(event.dataTransfer);
    if (paths.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    addWorkspaceFileRefs(paths);
  });

  const openImageUrlDialog = (): void => {
    settingsDialog?.close();
    const urlField = document.createElement('input');
    urlField.type = 'url';
    urlField.className = 'easyview-settings-input is-wide';
    urlField.placeholder = tAiChat('url.placeholder');
    urlField.autocomplete = 'off';
    urlField.spellcheck = false;
    settingsDialog = openSettingsDialog({
      title: tAiChat('attach.url'),
      fields: [{ label: 'URL', control: urlField }],
      onSave: () => {
        const url = urlField.value.trim();
        if (!url) return false;
        addAttachment({ source: 'url', name: url, url });
        return undefined;
      },
      onClose: () => {
        settingsDialog = null;
      },
    });
    queueMicrotask(() => urlField.focus());
  };

  const updateSendButton = (): void => {
    if (activeRequestId) {
      sendBtn.classList.add('stop');
      sendBtn.title = tAiChat('stop');
      sendBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
    } else {
      sendBtn.classList.remove('stop');
      sendBtn.title = tAiChat('send');
      sendBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>';
    }
  };

  const syncInputMentionHighlight = (): void => {
    const value = inputEl.value;
    // A trailing newline is a full line in <textarea>, but a bare div collapses it unless padded.
    inputHighlightEl.innerHTML = `${formatMentionHighlightHtml(value)}${value.endsWith('\n') ? '<br>' : ''}`;
    syncInputMirrorWidth();
    inputHighlightEl.scrollTop = inputEl.scrollTop;
    inputHighlightEl.scrollLeft = inputEl.scrollLeft;
  };

  const autoResizeInput = (): void => {
    inputEl.style.height = 'auto';
    const contentHeight = inputEl.scrollHeight;
    // Manual drag sets a max height only; the box hugs content below that cap (no empty band above the toolbar).
    const maxHeight = clampInputHeight(manualInputHeight ?? INPUT_DEFAULT_MAX_HEIGHT);
    const height = Math.max(INPUT_MIN_HEIGHT, Math.min(maxHeight, contentHeight));
    applyInputHeight(height);
  };

  const finishStreaming = (): void => {
    const message = messages.find((item) => item.id === streamingMessageId);
    if (message) message.streaming = false;
    streamingMessageId = null;
    activeRequestId = null;
    updateSendButton();
  };

  const sendMessage = (): void => {
    if (activeRequestId) return;
    const text = inputEl.value.trim();
    if (text.length > MAX_REPLY_CHARS) {
      messages.push({ id: createRequestId(), role: 'assistant', content: '', error: tAiChat('input.tooLarge'), badge: 'error' });
      renderMessages(); return;
    }
    if (text.length === 0 && pendingAttachments.length === 0 && pendingFileRefs.length === 0) return;
    if (!hasApiKey) {
      openSettings(tAiChat('settings.apiKeyRequired'));
      return;
    }

    const userMessage: ChatUiMessage = {
      id: createRequestId(),
      role: 'user',
      content: text,
      attachments: pendingAttachments.length > 0 ? [...pendingAttachments] : undefined,
      fileRefs: pendingFileRefs.length > 0 ? [...pendingFileRefs] : undefined,
    };
    messages.push(userMessage);

    const assistantMessage: ChatUiMessage = {
      id: createRequestId(),
      role: 'assistant',
      content: '',
      streaming: true,
    };
    messages.push(assistantMessage);
    streamingMessageId = assistantMessage.id;
    activeRequestId = createRequestId();

    const mentions = extractMentionIds(text);
    const request: EditorToHostMessage = {
      type: 'aiChat.send',
      requestId: activeRequestId,
      mode,
      model: selectedModel,
      userMessage: text,
      attachments: [...pendingAttachments],
      history: messages.slice(0, -2).filter(message => !message.error && message.content).slice(-40).map(({ role, content }) => ({ role, content })),
      documentContent: mode === 'agent' && documentContextAvailable ? deps.getDocumentContent() : undefined,
      documentFileName: mode === 'agent' && documentContextAvailable ? deps.getFileName() : undefined,
      documentFilePath: mode === 'agent' && documentContextAvailable ? deps.getFilePath() : undefined,
      skillIds: mentions.skillIds,
      ...(mode === 'agent' && mentions.mcpServerIds.length > 0 ? { mcpServerIds: mentions.mcpServerIds } : {}),
      ...(pendingFileRefs.length > 0 ? { fileRefs: [...pendingFileRefs] } : {}),
    };
    deps.postMessage(request);
    closeMentionMenu();

    inputEl.value = '';
    inputHistoryIndex = null;
    inputHistoryDraft = '';
    autoResizeInput();
    pendingAttachments = [];
    pendingFileRefs = [];
    updatePendingAttachments();
    updateSendButton();
    renderMessages();
  };

  const stopGeneration = (): void => {
    if (!activeRequestId) return;
    deps.postMessage({ type: 'aiChat.abort', requestId: activeRequestId });
  };

  sendBtn.addEventListener('click', () => {
    if (activeRequestId) stopGeneration();
    else sendMessage();
  });

  const navigateSentMessageHistory = (direction: -1 | 1): boolean => {
    const sentMessages = messages
      .filter((message) => message.role === 'user' && message.content.trim().length > 0)
      .map((message) => message.content);
    if (sentMessages.length === 0) return false;

    if (inputHistoryIndex === null) {
      inputHistoryDraft = inputEl.value;
      inputHistoryIndex = direction === -1 ? sentMessages.length - 1 : null;
    } else {
      inputHistoryIndex += direction;
    }

    if (inputHistoryIndex === null || inputHistoryIndex >= sentMessages.length) {
      inputHistoryIndex = null;
      inputEl.value = inputHistoryDraft;
    } else {
      inputHistoryIndex = Math.max(0, inputHistoryIndex);
      inputEl.value = sentMessages[inputHistoryIndex];
    }
    inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
    autoResizeInput();
    return true;
  };

  let activeMention: ActiveMentionQuery | null = null;
  let mentionItems: Array<AiChatSkillRef | AiChatMcpRef> = [];
  let mentionActiveIndex = 0;
  let mentionRequestId: string | null = null;
  let mentionRequestKind: 'skill' | 'mcp' | null = null;

  const closeMentionMenu = (): void => {
    mentionMenu.classList.remove('open');
    mentionMenu.innerHTML = '';
    activeMention = null;
    mentionItems = [];
    mentionActiveIndex = 0;
    mentionRequestId = null;
    mentionRequestKind = null;
  };

  const renderMentionMenu = (): void => {
    mentionMenu.innerHTML = '';
    if (!activeMention) {
      mentionMenu.classList.remove('open');
      return;
    }
    if (mentionItems.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'ai-chat-mention-empty';
      empty.textContent = tAiChat(activeMention.kind === 'skill' ? 'mention.skillsEmpty' : 'mention.mcpEmpty');
      mentionMenu.appendChild(empty);
      mentionMenu.classList.add('open');
      return;
    }
    mentionItems.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `ai-chat-mention-item${index === mentionActiveIndex ? ' active' : ''}`;
      button.setAttribute('role', 'option');
      button.innerHTML = `<span class="ai-chat-mention-item-title">${escapeHtml(item.title)}</span><span class="ai-chat-mention-item-desc">${escapeHtml(item.description || item.id)}</span>`;
      button.addEventListener('mousedown', (event) => {
        event.preventDefault();
        applyMentionSelection(item.id);
      });
      mentionMenu.appendChild(button);
    });
    mentionMenu.classList.add('open');
  };

  const applyMentionSelection = (id: string): void => {
    if (!activeMention) return;
    const caret = inputEl.selectionStart ?? inputEl.value.length;
    const next = replaceActiveMention(inputEl.value, caret, activeMention, id);
    inputEl.value = next.value;
    inputEl.setSelectionRange(next.caret, next.caret);
    closeMentionMenu();
    autoResizeInput();
    inputEl.focus();
  };

  const requestMentions = (active: ActiveMentionQuery): void => {
    const requestId = createRequestId();
    mentionRequestId = requestId;
    mentionRequestKind = active.kind;
    if (active.kind === 'skill') {
      deps.postMessage({ type: 'aiChat.listSkills', requestId, query: active.query });
    } else {
      deps.postMessage({ type: 'aiChat.listMcpServers', requestId, query: active.query });
    }
  };

  const syncMentionFromInput = (): void => {
    const caret = inputEl.selectionStart ?? 0;
    const active = detectActiveMention(inputEl.value, caret);
    if (!active) {
      closeMentionMenu();
      return;
    }
    activeMention = active;
    mentionActiveIndex = 0;
    requestMentions(active);
    renderMentionMenu();
  };

  inputEl.addEventListener('keydown', (event) => {
    if (mentionMenu.classList.contains('open') && mentionItems.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        mentionActiveIndex = (mentionActiveIndex + 1) % mentionItems.length;
        renderMentionMenu();
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        mentionActiveIndex = (mentionActiveIndex - 1 + mentionItems.length) % mentionItems.length;
        renderMentionMenu();
        return;
      }
      if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
        event.preventDefault();
        const item = mentionItems[mentionActiveIndex];
        if (item) applyMentionSelection(item.id);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMentionMenu();
        return;
      }
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendMessage();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowUp' && inputEl.selectionStart === 0 && inputEl.selectionEnd === 0) {
      if (navigateSentMessageHistory(-1)) event.preventDefault();
      return;
    }
    if (event.key === 'ArrowDown' && inputEl.selectionStart === inputEl.value.length && inputEl.selectionEnd === inputEl.value.length) {
      if (navigateSentMessageHistory(1)) event.preventDefault();
    }
  });

  const syncInputSelectingState = (): void => {
    if (disposed) return;
    const selecting = document.activeElement === inputEl
      && inputEl.selectionStart !== inputEl.selectionEnd;
    inputWrapEl.classList.toggle('is-selecting', selecting);
  };

  inputEl.addEventListener('input', () => {
    inputHistoryIndex = null;
    autoResizeInput();
    syncMentionFromInput();
    syncInputSelectingState();
  });
  inputEl.addEventListener('scroll', () => {
    syncInputMirrorWidth();
    inputHighlightEl.scrollTop = inputEl.scrollTop;
    inputHighlightEl.scrollLeft = inputEl.scrollLeft;
  });
  inputEl.addEventListener('keyup', () => {
    syncInputMentionHighlight();
    syncInputSelectingState();
  });
  inputEl.addEventListener('click', () => {
    syncInputMentionHighlight();
    syncInputSelectingState();
  });
  inputEl.addEventListener('select', syncInputSelectingState);
  inputEl.addEventListener('blur', () => inputWrapEl.classList.remove('is-selecting'));
  document.addEventListener('selectionchange', syncInputSelectingState);

  const applyChatPaste = (data: DataTransfer | null): boolean => {
    const pasted = aiChatClipboardImages(data);
    if (pasted.files.length === 0 && !pasted.embedded) return false;
    if (pasted.files.length > 0) {
      if (!aiChatImagesWithinBudget([...pendingAttachments.map(aiChatAttachmentBytes), ...pasted.files.map(file => file.size)])) {
        messages.push({ id: createRequestId(), role: 'assistant', content: '', error: tAiChat('attachment.tooLarge'), badge: 'error' });
        renderMessages();
        return true;
      }
      for (const file of pasted.files) {
        const reader = new FileReader();
        reader.addEventListener('load', () => {
          if (disposed) return;
          addAttachment({ source: 'upload', name: file.name || 'image.png', url: String(reader.result) });
        });
        reader.readAsDataURL(file);
      }
      return true;
    }
    void pasted.embedded!.then((image) => {
      if (disposed) return;
      addAttachment({ source: 'upload', name: image.name || 'image.png', url: image.dataUrl });
    }).catch(() => undefined);
    return true;
  };

  const insertChatPasteText = (text: string): void => {
    if (!text) return;
    const start = inputEl.selectionStart ?? inputEl.value.length;
    const end = inputEl.selectionEnd ?? start;
    inputEl.setRangeText(text, start, end, 'end');
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
  };

  inputEl.addEventListener('paste', (event) => {
    if (!applyChatPaste(event.clipboardData)) return;
    event.preventDefault();
    event.stopPropagation();
  });

  // macOS does not turn Ctrl+V into a paste event. Cmd+V already does, so only
  // the Control chord is filled in, and only on Apple platforms.
  inputEl.addEventListener('keydown', (event) => {
    if (!isApplePlatform() || !event.ctrlKey || event.metaKey || !isAiChatPasteShortcut(event) || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    void readAiChatClipboardData().then((data) => {
      if (disposed) return;
      if (applyChatPaste(data)) return;
      insertChatPasteText(data.getData('text/plain'));
    }).catch(() => undefined);
  });

  // ------------------------------------------------------------- actions

  const updateModeButtons = (): void => {
    modeLabel.textContent = mode === 'agent' ? tAiChat('mode.agentLabel') : tAiChat('mode.chatLabel');
    modeCurrent.title = mode === 'agent'
      ? (documentContextAvailable ? tAiChat('mode.agentTitle') : tAiChat('mode.agentNoDocHint'))
      : tAiChat('mode.chatTitle');
    for (const button of root.querySelectorAll<HTMLButtonElement>('.ai-chat-mode-btn')) {
      const buttonMode = button.dataset.mode;
      button.classList.toggle('active', buttonMode === mode);
      button.disabled = false;
      if (buttonMode === 'agent') {
        button.title = documentContextAvailable
          ? tAiChat('mode.agentTitle')
          : tAiChat('mode.agentNoDocHint');
      } else if (buttonMode === 'chat') {
        button.title = tAiChat('mode.chatTitle');
      }
    }
  };

  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest('[data-action]') as HTMLElement | null;
    if (!button) return;
    const action = button.dataset.action;
    switch (action) {
      case 'clear':
        if (activeRequestId) {
          deps.postMessage({ type: 'aiChat.abort', requestId: activeRequestId });
          finishStreaming();
        }
        // Discard the current thread instead of keeping it in history.
        messages = [];
        persistSession();
        setActiveThreadId(createRequestId());
        pendingAttachments = [];
        pendingFileRefs = [];
        updatePendingAttachments();
        inputEl.value = '';
        autoResizeInput();
        closeHistoryPanel();
        renderMessages();
        break;
      case 'history':
        if (historyPanelEl.classList.contains('open')) closeHistoryPanel();
        else openHistoryPanel();
        break;
      case 'history-close':
        closeHistoryPanel();
        break;
      case 'new-chat':
        startNewThread();
        break;
      case 'settings':
      case 'open-settings':
        closeModelMenu();
        closeHistoryPanel();
        openSettings();
        break;
      case 'plus-toggle':
        event.stopPropagation();
        if (plusMenu.classList.contains('open')) closePlusMenu();
        else openPlusMenu();
        break;
      case 'attach': {
        const requestId = createRequestId();
        imageRequests.add(requestId);
        deps.postMessage({ type: 'aiChat.pickImage', requestId });
        closePlusMenu();
        break;
      }
      case 'url':
        closePlusMenu();
        openImageUrlDialog();
        break;
    }
  });

  for (const button of root.querySelectorAll<HTMLButtonElement>('.ai-chat-mode-btn')) {
    button.addEventListener('click', () => {
      const requestedMode = button.dataset.mode === 'agent' ? 'agent' : 'chat';
      preferredMode = requestedMode;
      mode = requestedMode;
      try {
        window.localStorage.setItem(MODE_STORAGE_KEY, requestedMode);
      } catch { /* storage unavailable */ }
      closeModeMenu();
      updateModeButtons();
      if (messages.length === 0) renderMessages();
    });
  }

  (root.querySelector('.ai-chat-resizer') as HTMLElement | null)?.addEventListener('pointerdown', beginPanelResize);
  composerResizeEl.addEventListener('pointerdown', beginComposerResize);
  loadComposerHeight();
  autoResizeInput();

  // --------------------------------------------------------- host messages

  const applyAgentPatches = async (patches: import('@easyview/contracts').AiTextPatch[], messageId: string): Promise<void> => {
    const message = messages.find((item) => item.id === messageId);
    if (!documentContextAvailable) throw new Error(tAiChat('badge.noDoc'));
    const nextContent = applyAiTextPatches(deps.getDocumentContent(), patches);
    if (nextContent === deps.getDocumentContent()) {
      if (message) message.badge = 'no-change';
      return;
    }
    await deps.applyDocumentEdit(nextContent);
    if (message) message.badge = 'applied';
  };

  const handleMessage = (message: HostToEditorMessage): boolean => {
    if (disposed || !message?.type.startsWith('aiChat.')) return false;
    switch (message.type) {
      case 'aiChat.delta': {
        if (message.requestId !== activeRequestId) return true;
        const target = messages.find((item) => item.id === streamingMessageId);
        if (!target) return true;
        if (message.text) target.content += message.text;
        if (message.reasoning) target.reasoning = (target.reasoning ?? '') + message.reasoning;
        if (target.content.length + (target.reasoning?.length ?? 0) > MAX_REPLY_CHARS) {
          deps.postMessage({ type: 'aiChat.abort', requestId: message.requestId });
          target.content = target.content.slice(0, MAX_REPLY_CHARS);
          target.reasoning = target.reasoning?.slice(0, Math.max(0, MAX_REPLY_CHARS - target.content.length));
          target.error = tAiChat('message.tooLarge');
          target.badge = 'stopped';
          finishStreaming(); renderMessages(); persistSession();
          return true;
        }
        renderStreamingMessage();
        return true;
      }
      case 'aiChat.tool': {
        if (message.requestId !== activeRequestId) return true;
        const target = messages.find((item) => item.id === streamingMessageId);
        if (!target) return true;
        const calls = target.toolCalls ?? [];
        if (message.phase === 'call') {
          target.toolCalls = [...calls, { name: message.toolName, done: false }];
        } else {
          const pending = calls.findIndex((call) => !call.done && call.name === message.toolName);
          target.toolCalls = calls.map((call, index) => (index === pending ? { ...call, done: true } : call));
        }
        renderMessages();
        return true;
      }
      case 'aiChat.applyPatches': {
        if (message.requestId !== activeRequestId) return false;
        const target = messages.find((item) => item.id === streamingMessageId);
        const acknowledge = (error?: string) => deps.postMessage({ type: 'aiChat.patchesApplied', requestId: message.requestId, operationId: message.operationId, error });
        if (!target || message.path !== deps.getFilePath()) {
          acknowledge(tAiChat('badge.noDoc'));
          return true;
        }
        void applyAgentPatches(message.patches, target.id).then(() => {
          acknowledge();
          renderMessages();
        }, error => {
          const detail = error instanceof Error ? error.message : String(error);
          target.badge = 'error'; target.error = detail;
          acknowledge(detail);
          renderMessages();
        });
        return true;
      }
      case 'aiChat.officeProposal': {
        if (message.requestId !== activeRequestId) return true;
        const target = messages.find((item) => item.id === streamingMessageId);
        if (!target) {
          deps.postMessage({ type: 'aiChat.officeDecision', requestId: message.requestId, proposalId: message.proposalId, accepted: false });
          return true;
        }
        const kind = message.kind === 'docx' ? 'docx' : message.kind === 'pptx' ? 'pptx' : 'xlsx';
        const docxChanges = message.docxChanges ?? [];
        target.officeEdits = [...(target.officeEdits ?? []), {
          proposalId: message.proposalId,
          fileName: message.fileName,
          kind,
          changes: message.changes,
          total: message.total,
          structural: message.structural,
          truncated: message.truncated,
          docxChanges,
          docxComments: message.docxComments ?? [],
          itemAccepted: Object.fromEntries(docxChanges.map((change) => [change.index, true])),
          status: 'pending',
        }];
        renderMessages();
        return true;
      }
      case 'aiChat.officeCommitted': {
        const found = findOfficeEdit((edit) => edit.proposalId === message.commitId);
        if (found) updateOfficeEdit(found.message.id, found.edit.proposalId, { status: 'applied', commitId: message.commitId });
        return true;
      }
      case 'aiChat.officeUndone': {
        const found = findOfficeEdit((edit) => edit.commitId === message.commitId);
        if (found) updateOfficeEdit(found.message.id, found.edit.proposalId, message.error ? { status: 'error', error: message.error } : { status: 'undone' });
        return true;
      }
      case 'aiChat.done': {
        if (message.requestId !== activeRequestId) return true;
        const target = messages.find((item) => item.id === streamingMessageId);
        if (target?.officeEdits?.some((edit) => edit.status === 'applying' || edit.status === 'pending')) {
          // A decision that never produced a commit was refused by the host (e.g. the file changed on disk).
          target.officeEdits = target.officeEdits.map((edit) => (edit.status === 'applying' ? { ...edit, status: 'error', error: tAiChat('office.notWritten') } : edit.status === 'pending' ? { ...edit, status: 'rejected' } : edit));
        }
        if (target) {
          target.content = message.content;
          target.reasoning = message.reasoning;
        }
        if (message.finishReason === 'length' && target) {
          target.error = tAiChat('truncated');
        }
        finishStreaming();
        renderMessages();
        persistSession();
        return true;
      }
      case 'aiChat.error': {
        if (message.requestId !== activeRequestId) return true;
        const target = messages.find((item) => item.id === streamingMessageId);
        if (target?.officeEdits?.some((edit) => edit.status === 'pending' || edit.status === 'applying')) {
          target.officeEdits = target.officeEdits.map((edit) => (edit.status === 'pending' || edit.status === 'applying' ? { ...edit, status: 'rejected' } : edit));
        }
        if (message.aborted) {
          if (target) {
            target.badge = 'stopped';
          }
        } else if (target) {
          if (target.content) {
            // Partial reply kept; error surfaced alongside.
            target.badge = 'error';
            target.error = message.message;
          } else {
            target.error = message.message;
            target.badge = 'error';
          }
        }
        finishStreaming();
        renderMessages();
        persistSession();
        return true;
      }
      case 'aiChat.settingsResponse': {
        if (settingsRequests.get(message.requestId) !== 'get') return false;
        settingsRequests.delete(message.requestId);
        settingsLoaded = true;
        settings = message.settings;
        hasApiKey = message.hasApiKey;
        hasWebSearchApiKey = message.hasWebSearchApiKey;
        rebuildModelMenu();
        return true;
      }
      case 'aiChat.settingsSaved': {
        const kind = settingsRequests.get(message.requestId);
        // Standalone and document panels accept only requests they own.
        if (!kind) return true;
        settingsRequests.delete(message.requestId);
        if (kind === 'save' && pendingSave?.ids.delete(message.requestId)) {
          if (!message.ok) pendingSave.errors.push(message.message ?? tAiChat('settings.saveFailed'));
          if (pendingSave.ids.size === 0) finishSave();
        }
        requestSettings();
        return true;
      }
      case 'aiChat.imagePicked': {
        if (!imageRequests.delete(message.requestId)) return false;
        if (message.error) {
          messages.push({ id: createRequestId(), role: 'assistant', content: '', error: message.error, badge: 'error' });
          renderMessages();
        }
        for (const image of message.images) {
          addAttachment({ source: 'upload', name: image.name, url: image.dataUrl });
        }
        return true;
      }
      case 'aiChat.skills': {
        if (message.requestId !== mentionRequestId || mentionRequestKind !== 'skill') return true;
        mentionItems = message.skills;
        mentionActiveIndex = 0;
        renderMentionMenu();
        return true;
      }
      case 'aiChat.mcpServers': {
        if (message.requestId !== mentionRequestId || mentionRequestKind !== 'mcp') return true;
        mentionItems = message.servers;
        mentionActiveIndex = 0;
        renderMentionMenu();
        return true;
      }
      default:
        return false;
    }
  };

  // ------------------------------------------------------- open / destroy

  const setVisible = (visible: boolean): void => {
    if (disposed || openState === visible) return;
    openState = visible;
    root.classList.toggle('hidden', !visible);
    if (visible) {
      applyPanelWidth();
    } else if (root.classList.contains('ai-chat-panel-docked')) {
      root.style.width = '0px';
      root.style.minWidth = '0px';
    }
    deps.onVisibilityChange?.(visible);
    if (visible) {
      renderMessages();
      if (!settingsLoaded) requestSettings();
      notifyLayoutChange();
      if (focusTimer) clearTimeout(focusTimer);
      focusTimer = setTimeout(() => {
        if (!disposed && openState) inputEl.focus();
      }, 220);
    } else {
      if (activeRequestId) stopGeneration();
      closeModelMenu();
      closeHistoryPanel();
      closeSettings();
      notifyLayoutChange();
    }
  };

  const open = (): void => setVisible(true);
  const close = (): void => setVisible(false);
  const toggle = (): void => setVisible(!openState);

  const setFilePath = (filePath: string): void => {
    if (filePath === currentFilePath) return;
    // Keep the conversation; only the Agent document context changes.
    // Abort an in-flight Agent turn so patches cannot land on the newly focused file.
    if (activeRequestId) {
      deps.postMessage({ type: 'aiChat.abort', requestId: activeRequestId });
      finishStreaming();
      persistSession();
    }
    currentFilePath = filePath;
  };

  const setDocumentContextAvailable = (available: boolean): void => {
    if (documentContextAvailable === available) return;
    documentContextAvailable = available;
    // Mode choice is independent of the open file; only document-bound edits need context.
    updateModeButtons();
    renderMessages();
  };

  const setSuspended = (suspended: boolean): void => {
    if (disposed || root.classList.contains('suspended') === suspended) return;
    if (suspended) persistSession();
    suspendedState = suspended;
    root.classList.toggle('suspended', suspended);
    if (!suspended) {
      // Desktop hosts a Markdown panel and a standalone Office panel that share localStorage.
      restoreActiveThread();
      if (openState) renderMessages();
    }
    if (openState) notifyLayoutChange();
  };

  const destroy = (): void => {
    if (disposed) return;
    persistSession();
    disposed = true;
    document.removeEventListener('click', onDocumentClick);
    document.removeEventListener('selectionchange', syncInputSelectingState);
    closeSettings();
    if (focusTimer) clearTimeout(focusTimer);
    if (scrollFrame !== undefined) window.cancelAnimationFrame(scrollFrame);
    if (renderTimer) clearTimeout(renderTimer);
    if (renderFrame !== undefined) window.cancelAnimationFrame(renderFrame);
    if (pendingSave) { clearTimeout(pendingSave.timer); pendingSave.resolve(); pendingSave = null; }
    settingsRequests.clear();
    imageRequests.clear();
    if (activeRequestId) {
      deps.postMessage({ type: 'aiChat.abort', requestId: activeRequestId });
    }
    rendered.clear();
    messages = [];
    pendingAttachments = [];
    pendingFileRefs = [];
    root.remove();
  };

  loadPanelWidth();
  applyPanelWidth();
  currentFilePath = deps.getFilePath();
  migrateLegacyFileSessions();
  restoreActiveThread();
  updateModeButtons();
  updateSendButton();
  updatePendingAttachments();
  syncInputMentionHighlight();

  return {
    toggle,
    open,
    close,
    isOpen: () => openState,
    setFilePath,
    setDocumentContextAvailable,
    setSuspended,
    addWorkspaceFileRefs,
    handleMessage,
    destroy,
  };
}
