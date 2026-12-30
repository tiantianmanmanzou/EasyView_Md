import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { activeSession, getWindowContext, sendToWindow, workspaceRoot } from '../host/desktopRuntime';
import { DesktopTerminalService, type DesktopTerminalSessionInfo, type OpenDesktopTerminalOptions } from './DesktopTerminalService';
import { TerminalOutputCoalescer } from './terminalOutputCoalescer';

export interface ExternalTerminalLaunchSpec {
  command: string;
  args: string[];
  cwd: string;
}

function isExistingDirectory(candidate: string | null | undefined): candidate is string {
  if (!candidate) return false;
  try {
    return statSync(candidate).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Resolve default cwd for a new desktop terminal session:
 * workspace root -> active document directory -> user home directory.
 */
export function resolveDefaultTerminalCwd(options: {
  requestedCwd?: string;
  workspaceRootPath?: string | null;
  activeDocumentPath?: string | null;
  homeDir?: string;
  isDirectory?: (candidate: string) => boolean;
} = {}): string {
  const checkDir = options.isDirectory ?? ((candidate) => isExistingDirectory(candidate));
  const home = options.homeDir ?? os.homedir();
  const candidates = [
    options.requestedCwd,
    options.workspaceRootPath ?? undefined,
    options.activeDocumentPath ? path.dirname(options.activeDocumentPath) : undefined,
    home,
  ];
  for (const candidate of candidates) {
    if (candidate && checkDir(candidate)) return candidate;
  }
  return home;
}

export function resolveExternalTerminalLaunch(
  cwd: string,
  platform: NodeJS.Platform = process.platform,
  exists: (filePath: string) => boolean = existsSync,
  env: NodeJS.ProcessEnv = process.env,
): ExternalTerminalLaunchSpec {
  if (platform === 'darwin') {
    const hasITerm = exists('/Applications/iTerm.app') || exists(path.join(os.homedir(), 'Applications', 'iTerm.app'));
    return {
      command: 'open',
      args: ['-a', hasITerm ? 'iTerm' : 'Terminal', cwd],
      cwd,
    };
  }

  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA;
    const wtPath = localAppData ? path.win32.join(localAppData, 'Microsoft', 'WindowsApps', 'wt.exe') : '';
    if (wtPath && exists(wtPath)) {
      return {
        command: wtPath,
        args: ['-d', cwd],
        cwd,
      };
    }
    const systemRoot = env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows';
    const powershellPath = path.win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    if (exists(powershellPath)) {
      return {
        command: 'cmd.exe',
        args: ['/c', 'start', '', powershellPath, '-NoExit', '-Command', `Set-Location -LiteralPath '${cwd.replace(/'/g, "''")}'`],
        cwd,
      };
    }
    return {
      command: 'cmd.exe',
      args: ['/c', 'start', '', 'cmd.exe', '/K', `cd /d "${cwd}"`],
      cwd,
    };
  }

  return {
    command: 'x-terminal-emulator',
    args: [],
    cwd,
  };
}

const desktopTerminalOutputCoalescers = new WeakMap<DesktopTerminalService, TerminalOutputCoalescer>();

function ensureDesktopTerminalService(): DesktopTerminalService {
  const context = getWindowContext();
  if (context.desktopTerminalService) return context.desktopTerminalService;
  const coalescer = new TerminalOutputCoalescer((sessionId, data) => {
    sendToWindow('terminal.data', { sessionId, data });
  });
  const service = new DesktopTerminalService({
    onData: (sessionId, data) => {
      coalescer.push(sessionId, data);
    },
    onExit: (sessionId, exitCode, signal) => {
      coalescer.flush(sessionId);
      sendToWindow('terminal.exit', { sessionId, exitCode, signal: signal ?? null });
    },
  });
  desktopTerminalOutputCoalescers.set(service, coalescer);
  context.desktopTerminalService = service;
  return service;
}

export function openDesktopTerminalSession(options: OpenDesktopTerminalOptions = {}): DesktopTerminalSessionInfo {
  const cwd = resolveDefaultTerminalCwd({
    requestedCwd: options.cwd,
    workspaceRootPath: workspaceRoot(),
    activeDocumentPath: activeSession()?.filePath ?? null,
  });
  return ensureDesktopTerminalService().open({
    cwd,
    cols: options.cols,
    rows: options.rows,
  });
}

export function writeDesktopTerminalSession(sessionId: string, data: string): void {
  const service = ensureDesktopTerminalService();
  desktopTerminalOutputCoalescers.get(service)?.notifyInput(sessionId);
  service.write(sessionId, data);
}

export function resizeDesktopTerminalSession(sessionId: string, cols: number, rows: number): void {
  ensureDesktopTerminalService().resize(sessionId, cols, rows);
}

export function pauseDesktopTerminalSession(sessionId: string): void {
  ensureDesktopTerminalService().pause(sessionId);
}

export function resumeDesktopTerminalSession(sessionId: string): void {
  ensureDesktopTerminalService().resume(sessionId);
}

export function closeDesktopTerminalSession(sessionId: string): void {
  const service = ensureDesktopTerminalService();
  desktopTerminalOutputCoalescers.get(service)?.dispose(sessionId);
  service.close(sessionId);
}

export function openExternalTerminal(requestedCwd?: string): void {
  const cwd = resolveDefaultTerminalCwd({
    requestedCwd,
    workspaceRootPath: workspaceRoot(),
    activeDocumentPath: activeSession()?.filePath ?? null,
  });
  const launch = resolveExternalTerminalLaunch(cwd);
  const child = spawn(launch.command, launch.args, {
    cwd: launch.cwd,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
}
