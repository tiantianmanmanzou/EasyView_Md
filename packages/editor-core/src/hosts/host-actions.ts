import type { EditorSourceDocumentRequest } from '@easyview/contracts';

/** Optional host-native actions kept outside the platform-neutral editor message protocol. */
export interface EasyViewEditorHostActions {
  openSourceDocument?(request: EditorSourceDocumentRequest): void;
  persistOpenEditorShortcut?(shortcut: string): void;
  insertIntoITerm?(text: string): void;
  openChatWithPrompt?(prompt: string): void;
  /** Desktop only. Plain link clicks stay on the system browser. */
  openInBuiltinBrowser?(url: string): void;
  /** Desktop shell-owned AI panel: toggle / set visibility / attach workspace files. */
  toggleAiChat?(): void;
  setAiChatVisible?(visible: boolean): void;
  addWorkspaceFileRefs?(relativePaths: string[]): void;
  /** Desktop shell-owned terminal panel. When set, the editor does not open its own terminal modal. */
  toggleTerminal?(): void;
}
