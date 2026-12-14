import type {
  AiChatAttachment,
  AiChatFileRef,
  AiChatHistoryEntry,
  AiChatMcpRef,
  AiChatSettings,
  AiChatSkillRef,
  AiOfficeCellChange,
  AiOfficeDocxChange,
  AiOfficeDocxComment,
  AiOfficeDocxItemDecision,
  AiOfficeDocxResolution,
} from '../ai/ai-chat';
import type { AiTextPatch } from '../ai/text-patch';
import type { XlsxTablePayload } from '../export/xlsx-export';

export interface EditorSettingsPayload {
  fullWidth: boolean;
  tocVisible: boolean;
  tableWrap: boolean;
}

export interface TextOffsetPatchPayload {
  from: number;
  to: number;
  insert: string;
}

export type DocumentPatchSource = 'local' | 'external' | 'ai' | 'formatter' | 'undo' | 'redo';

export interface GitLineRangePayload {
  startLine: number;
  endLine: number;
  kind: 'modified' | 'added';
}

export interface GitChangeSnapshotPayload {
  indexObjectId: string | null;
  baseContent: string;
  currentContentHash: string;
  isUntracked: boolean;
}

export type GitRefreshStatus = 'loading' | 'ready' | 'error';

export interface ImagePayload {
  src: string;
  originalSrc: string;
}

export interface ExportImagePayload {
  originalSrc: string;
  exportFilename: string;
  isExternal: boolean;
}

export interface TerminalAppearancePayload {
  fontFamily?: string;
  fontSize?: number;
  lineHeight?: number;
  fontWeight?: string;
  fontWeightBold?: string;
  letterSpacing?: number;
}

export interface EditorUiStatePayload {
  scrollRatio?: number;
  cursorOffset?: number;
  tocVisible?: boolean;
  tocWidth?: number;
  tocExpandedKeys?: string[];
  fullWidth?: boolean;
  tableWrap?: boolean;
  sourceMode?: boolean;
  viewChanges?: boolean;
  activePanel?: string;
}

export interface DocumentSnapshotPayload {
  documentId: string;
  revision: number;
  content: string;
  contentHash: string;
  imagePathMap?: Record<string, string>;
  filename?: string;
  filePath?: string;
  fullWidth?: boolean;
  tocVisible?: boolean;
  tableWrap?: boolean;
  tableFirstRowStickyDefault?: boolean;
  initialCursorLine?: number;
  initialCursorCharacter?: number;
  initialTotalLines?: number;
  gitRefreshStatus?: GitRefreshStatus;
  terminalAppearance?: TerminalAppearancePayload;
  uiState?: EditorUiStatePayload;
  reason?: 'initial' | 'visible' | 'resync' | 'reload';
}

export interface DocumentActivatePayload {
  documentId: string;
  revision: number;
  contentHash: string;
  reason?: 'visible';
}

export interface DocumentPatchPayload {
  documentId: string;
  baseRevision: number;
  revision: number;
  edits: TextOffsetPatchPayload[];
  resultHash: string;
  source: Exclude<DocumentPatchSource, 'local'>;
  imagePathMap?: Record<string, string>;
  skipAutoScroll?: boolean;
}


export type EditorToHostMessage =
  | { type: 'documentFlushed'; requestId: string; error?: string }
  | ({ type: 'applyEdits'; documentId: string; clientEditId: string; baseRevision: number; edits: TextOffsetPatchPayload[]; resultHash: string; source: 'local' | 'undo' | 'redo' } & EditorSettingsPayload)
  | { type: 'snapshotApplied'; documentId: string; revision: number; contentHash: string }
  | { type: 'requestResync'; documentId: string; revision: number; reason: string }
  | { type: 'updateUiState'; documentId: string; state: EditorUiStatePayload }
  | { type: 'requestTabCompletion'; requestId: string; line: number; character: number; wordPrefix: string }
  | { type: 'setTableFirstRowStickyDefault'; sticky: boolean }
  | { type: 'ready' }
  | { type: 'copyTextToClipboard'; text: string; successMessage?: string }
  | { type: 'openTerminal' }
  | { type: 'terminalInput'; data: string }
  | { type: 'terminalResize'; cols: number; rows: number }
  | { type: 'terminalClose' }
  | { type: 'openWithDebugLog'; stage: string; meta?: Record<string, unknown> }
  | { type: 'rowResizeDebug'; stage: string; data: Record<string, unknown> }
  | { type: 'save' }
  | { type: 'webviewRuntimeError'; source: string; message: string; stack?: string }
  | { type: 'stageFile' }
  | { type: 'stageHunk'; content: string }
  | { type: 'generateCommitMessage' }
  | { type: 'commitFile'; message: string }
  | { type: 'syncFile'; message: string }
  | { type: 'rename'; newName: string }
  | { type: 'getImageBase64'; requestId: string; originalSrc: string }
  | { type: 'openLink'; url?: string; href?: string }
  | { type: 'showInfo'; text: string }
  | { type: 'pickImage'; pos?: number }
  | { type: 'dropImages'; paths: string[]; pos?: number }
  | { type: 'pasteImage'; requestId: string; documentId: string; dataUrl: string; name?: string }
  | { type: 'exportPdfBase64'; data: string }
  | { type: 'exportDocx'; title: string; markdown: string; mermaidImages: Array<{ source: string; pngBase64: string; width: number; height: number }>; asciiImages: Array<{ source: string; pngBase64: string; width: number; height: number }> }
  | { type: 'exportXlsx'; payload: XlsxTablePayload; fileName: string }
  | { type: 'exportHtml'; html: string; images: ExportImagePayload[] }
  | { type: 'aiChat.send'; requestId: string; mode: 'chat' | 'agent'; model: string; userMessage: string; attachments: AiChatAttachment[]; history: AiChatHistoryEntry[]; documentContent?: string; documentFileName?: string; documentFilePath?: string; skillIds?: string[]; mcpServerIds?: string[]; fileRefs?: AiChatFileRef[] }
  | { type: 'aiChat.abort'; requestId: string }
  | { type: 'aiChat.getSettings'; requestId: string }
  | { type: 'aiChat.saveSettings'; requestId: string; settings: AiChatSettings }
  | { type: 'aiChat.saveApiKey'; requestId: string; apiKey: string }
  | { type: 'aiChat.saveWebSearchApiKey'; requestId: string; apiKey: string }
  | { type: 'aiChat.pickImage'; requestId: string }
  | { type: 'aiChat.listSkills'; requestId: string; query?: string }
  | { type: 'aiChat.listMcpServers'; requestId: string; query?: string }
  | { type: 'aiChat.patchesApplied'; requestId: string; operationId: string; error?: string }
  /** User decision on a pending Office (xlsx/docx) edit proposal. */
  | {
      type: 'aiChat.officeDecision';
      requestId: string;
      proposalId: string;
      accepted: boolean;
      /** DOCX: write as tracked changes, or fold into body. Ignored for xlsx. */
      resolution?: AiOfficeDocxResolution;
      /** DOCX: per-revision accept/reject. Missing entries default to accept. */
      itemDecisions?: AiOfficeDocxItemDecision[];
    }
  /** Restores the backup taken before an applied Office edit. */
  | { type: 'aiChat.officeUndo'; requestId: string; commitId: string }
  | { type: 'productThemeChanged'; mode: 'light' | 'gray' | 'dark' };

export type HostToEditorMessage =
  | { type: 'flushDocument'; requestId: string; documentId?: string }
  | ({ type: 'documentSnapshot' } & DocumentSnapshotPayload)
  | ({ type: 'documentActivate' } & DocumentActivatePayload)
  | ({ type: 'documentPatched' } & DocumentPatchPayload)
  | { type: 'editsApplied'; documentId: string; clientEditId: string; revision: number; resultHash: string }
  | { type: 'resyncRequired'; documentId: string; revision: number; reason: string }
  | { type: 'gitStatusChanged'; documentId: string; revision: number; lineRanges: GitLineRangePayload[]; snapshot: GitChangeSnapshotPayload }
  | { type: 'gitRefreshStatus'; documentId: string; revision: number; status: 'loading' | 'error' }
  | { type: 'commitMessageGenerated'; message: string; source?: string }
  | { type: 'commitMessageGenerationFailed'; message: string }
  | { type: 'stageFileCompleted'; message: string }
  | { type: 'stageFileFailed'; message: string }
  | { type: 'commitFileCompleted'; message: string }
  | { type: 'commitFileFailed'; message: string }
  | { type: 'syncFileCompleted'; message: string }
  | { type: 'syncFileFailed'; message: string }
  | { type: 'clipboardCopyCompleted'; message: string }
  | { type: 'clipboardCopyFailed'; message: string }
  | { type: 'focus' }
  | { type: 'revealCursor'; line: number; totalLines?: number }
  | { type: 'fileRenamed'; fileName: string }
  | { type: 'requestExportHtml'; theme: 'light' | 'dark' }
  | { type: 'requestExportPdf'; theme: 'light' | 'dark' }
  | { type: 'requestExportDocx' }
  | { type: 'pasteImageResult'; requestId: string; documentId: string; result: { ok: true; src: string; originalSrc: string } | { ok: false; message: string } }
  | { type: 'imageSelected'; src: string; originalSrc: string; pos?: number }
  | { type: 'imagesDropped'; images: ImagePayload[]; pos?: number }
  | { type: 'imageBase64Response'; requestId: string; base64: string | null }
  | { type: 'tabCompletionResponse'; requestId: string; insertText: string | null; replaceStartCharacter?: number; replaceEndCharacter?: number }
  | { type: 'terminalOpened'; sessionId: string; cwd: string; platform: string; homeDir: string }
  | { type: 'terminalData'; sessionId: string; data: string }
  | { type: 'terminalExit'; sessionId: string; code: number; signal: number | null }
  | { type: 'terminalError'; message: string }
  | { type: 'aiChat.delta'; requestId: string; text?: string; reasoning?: string }
  | { type: 'aiChat.done'; requestId: string; content: string; reasoning?: string; finishReason?: string }
  | { type: 'aiChat.tool'; requestId: string; phase: 'call' | 'result'; toolName: string; input: unknown; output?: unknown }
  | { type: 'aiChat.applyPatches'; requestId: string; operationId: string; path: string; patches: AiTextPatch[] }
  | {
      type: 'aiChat.officeProposal';
      requestId: string;
      proposalId: string;
      fileName: string;
      /** Defaults to xlsx when omitted (older hosts). */
      kind?: 'xlsx' | 'docx' | 'pptx';
      changes: AiOfficeCellChange[];
      total: number;
      structural: string[];
      truncated: boolean;
      docxChanges?: AiOfficeDocxChange[];
      docxComments?: AiOfficeDocxComment[];
    }
  | { type: 'aiChat.officeCommitted'; requestId: string; commitId: string; filePath: string; backup: string }
  | { type: 'aiChat.officeUndone'; requestId: string; commitId: string; filePath?: string; error?: string }
  | { type: 'aiChat.error'; requestId: string; message: string; aborted?: boolean }
  | { type: 'aiChat.settingsResponse'; requestId: string; settings: AiChatSettings; hasApiKey: boolean; hasWebSearchApiKey: boolean }
  | { type: 'aiChat.settingsSaved'; requestId: string; ok: boolean; message?: string }
  | { type: 'aiChat.imagePicked'; requestId: string; error?: string; images: Array<{ name: string; dataUrl: string }> }
  | { type: 'aiChat.skills'; requestId: string; skills: AiChatSkillRef[] }
  | { type: 'aiChat.mcpServers'; requestId: string; servers: AiChatMcpRef[] }
  | { type: 'setProductTheme'; mode: 'light' | 'gray' | 'dark' };

export type EditorMessageHandler = (message: EditorToHostMessage) => void;


const EDITOR_MESSAGE_TYPES = new Set<EditorToHostMessage['type']>([
  'documentFlushed',
  'applyEdits',
  'snapshotApplied',
  'requestResync',
  'updateUiState',
  'requestTabCompletion',
  'setTableFirstRowStickyDefault',
  'ready',
  'copyTextToClipboard',
  'openTerminal',
  'terminalInput',
  'terminalResize',
  'terminalClose',
  'openWithDebugLog',
  'rowResizeDebug',
  'save',
  'webviewRuntimeError',
  'stageFile',
  'stageHunk',
  'generateCommitMessage',
  'commitFile',
  'syncFile',
  'rename',
  'getImageBase64',
  'openLink',
  'showInfo',
  'pickImage',
  'dropImages',
  'pasteImage',
  'exportPdfBase64',
  'exportDocx',
  'exportXlsx',
  'exportHtml',
  'aiChat.send',
  'aiChat.abort',
  'aiChat.getSettings',
  'aiChat.saveSettings',
  'aiChat.saveApiKey',
  'aiChat.saveWebSearchApiKey',
  'aiChat.pickImage',
  'aiChat.listSkills',
  'aiChat.listMcpServers',
  'aiChat.patchesApplied',
  'aiChat.officeDecision',
  'aiChat.officeUndo',
  'productThemeChanged',
]);

export function isEditorToHostMessage(value: unknown): value is EditorToHostMessage {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  const type = (value as { type?: unknown }).type;
  return typeof type === 'string' && EDITOR_MESSAGE_TYPES.has(type as EditorToHostMessage['type']);
}
