import { afterEach, describe, expect, it, vi } from 'vitest';

const vscodeMock = vi.hoisted(() => ({
  commands: {
    getCommands: vi.fn(),
    executeCommand: vi.fn(),
  },
  window: {
    showWarningMessage: vi.fn(),
    showErrorMessage: vi.fn(),
  },
  Uri: {
    file: (value: string) => ({ fsPath: value, toString: () => `file://${value}` }),
  },
}));

vi.mock('vscode', () => vscodeMock);

import type * as vscode from 'vscode';
import { attachFilesToCursorComposer } from './attachFilesToCursorComposer';

function fileUri(path: string): vscode.Uri {
  return vscodeMock.Uri.file(path) as unknown as vscode.Uri;
}

afterEach(() => {
  vscodeMock.commands.getCommands.mockReset();
  vscodeMock.commands.executeCommand.mockReset();
  vscodeMock.window.showWarningMessage.mockReset();
  vscodeMock.window.showErrorMessage.mockReset();
});

describe('attachFilesToCursorComposer', () => {
  it('uses Cursor lowercase command ids from getCommands', async () => {
    vscodeMock.commands.getCommands.mockResolvedValueOnce(['composer.addfilestocomposer']);
    const uris = [fileUri('/tmp/a.md'), fileUri('/tmp/b.md')];
    await attachFilesToCursorComposer(uris);
    expect(vscodeMock.commands.executeCommand.mock.calls).toEqual([
      ['composer.addfilestocomposer', uris[0], { useExactResource: true }],
      ['composer.addfilestocomposer', uris[1], { useExactResource: true }],
    ]);
  });

  it('uses new-composer lowercase command when requested', async () => {
    vscodeMock.commands.getCommands.mockResolvedValueOnce(['composer.addfilestonnewcomposer']);
    const uri = fileUri('/tmp/a.md');
    await attachFilesToCursorComposer([uri], { newChat: true });
    expect(vscodeMock.commands.executeCommand).toHaveBeenCalledWith(
      'composer.addfilestonnewcomposer',
      uri,
      { useExactResource: true },
    );
  });

  it('falls back to execute when getCommands omits the id', async () => {
    vscodeMock.commands.getCommands.mockResolvedValueOnce([]);
    vscodeMock.commands.executeCommand.mockResolvedValue(undefined);
    const uri = fileUri('/tmp/a.md');
    await attachFilesToCursorComposer([uri]);
    expect(vscodeMock.commands.executeCommand).toHaveBeenCalledWith(
      'composer.addfilestocomposer',
      uri,
      { useExactResource: true },
    );
    expect(vscodeMock.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it('warns when execute fails because the command is missing', async () => {
    vscodeMock.commands.getCommands.mockResolvedValueOnce([]);
    vscodeMock.commands.executeCommand.mockRejectedValue(new Error('command not found'));
    await attachFilesToCursorComposer([fileUri('/tmp/a.md')]);
    expect(vscodeMock.window.showWarningMessage).toHaveBeenCalled();
  });
});
