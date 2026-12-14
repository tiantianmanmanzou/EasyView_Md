import * as vscode from 'vscode';
import { tWorkspace } from './workspace.i18n';

/** Cursor registers these ids in lowercase (see workbench.desktop.main.js). */
const ADD_TO_COMPOSER_CANDIDATES = [
  'composer.addfilestocomposer',
  'composer.addFilesToComposer',
] as const;

const ADD_TO_NEW_COMPOSER_CANDIDATES = [
  'composer.addfilestonnewcomposer',
  'composer.addFilesToNewComposer',
] as const;

async function resolveComposerCommand(candidates: readonly string[]): Promise<string | null> {
  try {
    const commands = new Set(await vscode.commands.getCommands(true));
    for (const id of candidates) {
      if (commands.has(id)) return id;
    }
  } catch {
    // Fall through and try execute anyway — getCommands can omit some Cursor commands.
  }
  return candidates[0] ?? null;
}

/** Attach workspace files to Cursor Composer; warns on plain VS Code. */
export async function attachFilesToCursorComposer(
  uris: readonly vscode.Uri[],
  options: { newChat?: boolean } = {},
): Promise<void> {
  if (uris.length === 0) return;
  const candidates = options.newChat ? ADD_TO_NEW_COMPOSER_CANDIDATES : ADD_TO_COMPOSER_CANDIDATES;
  const commandId = await resolveComposerCommand(candidates);
  if (!commandId) {
    void vscode.window.showWarningMessage(
      options.newChat ? tWorkspace('composer.unsupportedNew') : tWorkspace('composer.unsupported'),
    );
    return;
  }

  let lastError: unknown;
  for (const id of commandId === candidates[0] ? candidates : [commandId, ...candidates.filter((c) => c !== commandId)]) {
    try {
      for (const uri of uris) {
        await vscode.commands.executeCommand(id, uri, { useExactResource: true });
      }
      return;
    } catch (error) {
      lastError = error;
    }
  }

  const message = lastError instanceof Error ? lastError.message : String(lastError ?? '');
  // Command missing / unknown → environment without Cursor Composer.
  if (/command|not found|unknown/i.test(message)) {
    void vscode.window.showWarningMessage(
      options.newChat ? tWorkspace('composer.unsupportedNew') : tWorkspace('composer.unsupported'),
    );
    return;
  }
  void vscode.window.showErrorMessage(message || tWorkspace('composer.failed'));
}
