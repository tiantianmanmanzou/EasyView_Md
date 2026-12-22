import { describe, expect, it } from 'vitest';
import { resolveDefaultTerminalCwd, resolveExternalTerminalLaunch } from './desktopTerminalWorkflow';

describe('resolveDefaultTerminalCwd', () => {
  it('prefers workspace root over active document directory and home', () => {
    const cwd = resolveDefaultTerminalCwd({
      workspaceRootPath: '/repo',
      activeDocumentPath: '/docs/note.md',
      homeDir: '/Users/demo',
      isDirectory: (dir) => dir === '/repo' || dir === '/docs' || dir === '/Users/demo',
    });
    expect(cwd).toBe('/repo');
  });

  it('falls back to active document directory when no workspace is open', () => {
    const cwd = resolveDefaultTerminalCwd({
      workspaceRootPath: null,
      activeDocumentPath: '/docs/note.md',
      homeDir: '/Users/demo',
      isDirectory: (dir) => dir === '/docs' || dir === '/Users/demo',
    });
    expect(cwd).toBe('/docs');
  });

  it('falls back to home directory when both workspace and document paths are missing', () => {
    const cwd = resolveDefaultTerminalCwd({
      workspaceRootPath: '/deleted',
      activeDocumentPath: '/gone/note.md',
      homeDir: '/Users/demo',
      isDirectory: (dir) => dir === '/Users/demo',
    });
    expect(cwd).toBe('/Users/demo');
  });
});

describe('resolveExternalTerminalLaunch', () => {
  it('prefers iTerm on macOS when installed and falls back to Terminal', () => {
    const iterm = resolveExternalTerminalLaunch('/repo', 'darwin', (p) => p === '/Applications/iTerm.app');
    expect(iterm).toEqual({ command: 'open', args: ['-a', 'iTerm', '/repo'], cwd: '/repo' });

    const terminal = resolveExternalTerminalLaunch('/repo', 'darwin', () => false);
    expect(terminal).toEqual({ command: 'open', args: ['-a', 'Terminal', '/repo'], cwd: '/repo' });
  });

  it('prefers Windows Terminal (wt.exe) on Windows when available', () => {
    const launch = resolveExternalTerminalLaunch(
      'C:\\Projects\\App',
      'win32',
      (p) => p === 'C:\\Users\\demo\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe',
      { LOCALAPPDATA: 'C:\\Users\\demo\\AppData\\Local' },
    );
    expect(launch).toEqual({
      command: 'C:\\Users\\demo\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe',
      args: ['-d', 'C:\\Projects\\App'],
      cwd: 'C:\\Projects\\App',
    });
  });

  it('falls back to PowerShell or cmd.exe on Windows when wt.exe is absent', () => {
    const ps = resolveExternalTerminalLaunch(
      'C:\\Projects\\App',
      'win32',
      (p) => p === 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      { SystemRoot: 'C:\\Windows' },
    );
    expect(ps.command).toBe('cmd.exe');
    expect(ps.args).toContain('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');

    const cmd = resolveExternalTerminalLaunch('C:\\Projects\\App', 'win32', () => false, {});
    expect(cmd.command).toBe('cmd.exe');
    expect(cmd.args).toContain('cd /d "C:\\Projects\\App"');
  });
});
