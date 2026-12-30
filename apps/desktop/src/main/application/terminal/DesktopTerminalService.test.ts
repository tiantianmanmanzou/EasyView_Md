import { describe, expect, it, vi } from 'vitest';
import type { IPty } from 'node-pty';
import { DesktopTerminalService, resolveDesktopShell } from './DesktopTerminalService';

function createFakePty() {
  let dataHandler: ((data: string) => void) | undefined;
  let exitHandler: ((event: { exitCode: number; signal?: number }) => void) | undefined;
  const pty = {
    write: vi.fn(),
    resize: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    kill: vi.fn(),
    onData: vi.fn((cb: (data: string) => void) => {
      dataHandler = cb;
      return { dispose: vi.fn() };
    }),
    onExit: vi.fn((cb: (event: { exitCode: number; signal?: number }) => void) => {
      exitHandler = cb;
      return { dispose: vi.fn() };
    }),
  } as unknown as IPty;
  return {
    pty,
    emitData: (data: string) => dataHandler?.(data),
    emitExit: (exitCode: number, signal?: number) => exitHandler?.({ exitCode, signal }),
  };
}

describe('resolveDesktopShell', () => {
  it('prefers pwsh.exe over powershell.exe and cmd.exe on Windows', () => {
    const shell = resolveDesktopShell(
      'win32',
      { Path: 'C:\\Program Files\\PowerShell\\7;C:\\Windows\\System32', COMSPEC: 'C:\\Windows\\System32\\cmd.exe' },
      (p) => p === 'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
    );
    expect(shell).toEqual({ file: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe', args: ['-NoLogo'] });
  });

  it('falls back to Windows PowerShell when pwsh.exe is absent', () => {
    const shell = resolveDesktopShell(
      'win32',
      { SystemRoot: 'C:\\Windows', COMSPEC: 'C:\\Windows\\System32\\cmd.exe' },
      (p) => p === 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    );
    expect(shell).toEqual({
      file: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      args: ['-NoLogo'],
    });
  });

  it('falls back to COMSPEC cmd.exe when no PowerShell exists on Windows', () => {
    const shell = resolveDesktopShell(
      'win32',
      { COMSPEC: 'C:\\Windows\\System32\\cmd.exe' },
      () => false,
    );
    expect(shell).toEqual({ file: 'C:\\Windows\\System32\\cmd.exe', args: [] });
  });

  it('uses login shell on macOS', () => {
    const shell = resolveDesktopShell('darwin', { SHELL: '/bin/zsh' });
    expect(shell).toEqual({ file: '/bin/zsh', args: ['-l'] });
  });
});

describe('DesktopTerminalService', () => {
  it('supports multiple concurrent sessions and cleans them up via disposeAll', () => {
    const ptyA = createFakePty();
    const ptyB = createFakePty();
    const spawn = vi.fn().mockReturnValueOnce(ptyA.pty).mockReturnValueOnce(ptyB.pty);
    const onData = vi.fn();
    const onExit = vi.fn();

    const service = new DesktopTerminalService({
      defaultCwd: '/workspace',
      platform: 'darwin',
      env: { SHELL: '/bin/zsh' },
      nodePty: { spawn } as unknown as typeof import('node-pty'),
      isDirectory: (dir) => dir === '/workspace',
      exists: () => false,
      onData,
      onExit,
    });

    const s1 = service.open({ cwd: '/missing-dir', cols: 80, rows: 24 });
    const s2 = service.open({ cwd: '/workspace', cols: 100, rows: 30 });

    expect(s1.cwd).toBe('/workspace');
    expect(s2.cwd).toBe('/workspace');
    expect(s1.sessionId).not.toBe(s2.sessionId);

    ptyA.emitData('hello A');
    ptyB.emitData('hello B');
    expect(onData).toHaveBeenCalledWith(s1.sessionId, 'hello A');
    expect(onData).toHaveBeenCalledWith(s2.sessionId, 'hello B');

    service.write(s1.sessionId, 'ls\r');
    expect(ptyA.pty.write).toHaveBeenCalledWith('ls\r');

    service.disposeAll();
    expect(ptyA.pty.kill).toHaveBeenCalledTimes(1);
    expect(ptyB.pty.kill).toHaveBeenCalledTimes(1);
  });

  it('pauses and resumes a session, and clears pause state on close', () => {
    const fake = createFakePty();
    const spawn = vi.fn().mockReturnValue(fake.pty);
    const service = new DesktopTerminalService({
      defaultCwd: '/workspace',
      platform: 'darwin',
      env: { SHELL: '/bin/zsh' },
      nodePty: { spawn } as unknown as typeof import('node-pty'),
      isDirectory: (dir) => dir === '/workspace',
      exists: () => false,
    });

    const session = service.open({ cwd: '/workspace', cols: 80, rows: 24 });
    service.pause(session.sessionId);
    service.pause(session.sessionId);
    expect(fake.pty.pause).toHaveBeenCalledTimes(1);

    service.close(session.sessionId);
    expect(fake.pty.resume).toHaveBeenCalledTimes(1);
    expect(fake.pty.kill).toHaveBeenCalledTimes(1);

    service.resume(session.sessionId);
    expect(fake.pty.resume).toHaveBeenCalledTimes(1);
  });
});
