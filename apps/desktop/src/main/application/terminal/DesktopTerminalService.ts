import { chmodSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import type { IPty, IPtyForkOptions } from 'node-pty';

type NodePtyModule = typeof import('node-pty');
type TerminalDataListener = (sessionId: string, data: string) => void;
type TerminalExitListener = (sessionId: string, exitCode: number, signal?: number) => void;

const nodeRequire = typeof require === 'function'
  ? require
  : createRequire(path.join(process.cwd(), 'package.json'));

export interface OpenDesktopTerminalOptions {
  cwd?: string;
  cols?: number;
  rows?: number;
}

export interface DesktopTerminalSessionInfo {
  sessionId: string;
  cwd: string;
  shell: string;
  cols: number;
  rows: number;
  platform: NodeJS.Platform;
}

export interface DesktopTerminalServiceOptions {
  defaultCwd?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  arch?: string;
  nodePty?: NodePtyModule;
  nodePtyPackageRoot?: string;
  chmod?: (filePath: string, mode: number) => void;
  exists?: (filePath: string) => boolean;
  isDirectory?: (filePath: string) => boolean;
  onData?: TerminalDataListener;
  onExit?: TerminalExitListener;
}

interface TerminalSession {
  info: DesktopTerminalSessionInfo;
  pty: IPty;
  closed: boolean;
  paused: boolean;
}

const DEFAULT_COLS = 100;
const DEFAULT_ROWS = 30;
const MAX_COLS = 10_000;
const MAX_ROWS = 10_000;

function defaultNodePtyLoader(): NodePtyModule {
  return nodeRequire('node-pty') as NodePtyModule;
}

function defaultIsDirectory(filePath: string): boolean {
  try {
    return statSync(filePath).isDirectory();
  } catch {
    return false;
  }
}

function createSessionId(): string {
  return `desktop-term-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeDimension(value: number | undefined, fallback: number, name: 'cols' | 'rows'): number {
  const normalized = value === undefined ? fallback : Math.floor(value);
  const max = name === 'cols' ? MAX_COLS : MAX_ROWS;
  if (!Number.isFinite(normalized) || normalized < 1 || normalized > max) {
    throw new RangeError(`${name} must be an integer between 1 and ${max}`);
  }
  return normalized;
}

function toStringEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
  );
}

function findExecutableOnPath(
  executable: string,
  env: NodeJS.ProcessEnv,
  exists: (filePath: string) => boolean,
  delimiter: string,
): string | null {
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path');
  const rawPath = pathKey ? env[pathKey] : undefined;
  if (!rawPath) return null;
  for (const segment of rawPath.split(delimiter)) {
    const trimmed = segment.trim().replace(/^"|"$/g, '');
    if (!trimmed) continue;
    const candidate = path.win32.join(trimmed, executable);
    if (exists(candidate)) return candidate;
  }
  return null;
}

export function resolveDesktopShell(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  exists: (filePath: string) => boolean = existsSync,
): { file: string; args: string[] } {
  if (platform === 'win32') {
    const pwsh = findExecutableOnPath('pwsh.exe', env, exists, ';');
    if (pwsh) return { file: pwsh, args: ['-NoLogo'] };

    const powershell = findExecutableOnPath('powershell.exe', env, exists, ';');
    if (powershell) return { file: powershell, args: ['-NoLogo'] };

    const systemRoot = env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows';
    const defaultPs = path.win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    if (exists(defaultPs)) return { file: defaultPs, args: ['-NoLogo'] };

    const comspec = env.COMSPEC || env.ComSpec || 'cmd.exe';
    return {
      file: comspec,
      args: comspec.toLowerCase().includes('powershell') || comspec.toLowerCase().includes('pwsh') ? ['-NoLogo'] : [],
    };
  }

  const shell = env.SHELL || (platform === 'darwin' ? '/bin/zsh' : '/bin/bash');
  return { file: shell, args: platform === 'darwin' ? ['-l'] : [] };
}

export class DesktopTerminalService {
  private readonly defaultCwd: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly platform: NodeJS.Platform;
  private readonly arch: string;
  private readonly nodePty: NodePtyModule;
  private readonly nodePtyPackageRoot?: string;
  private readonly chmod: (filePath: string, mode: number) => void;
  private readonly exists: (filePath: string) => boolean;
  private readonly isDirectory: (filePath: string) => boolean;
  private readonly sessions = new Map<string, TerminalSession>();
  private readonly dataListeners = new Set<TerminalDataListener>();
  private readonly exitListeners = new Set<TerminalExitListener>();

  constructor(options: DesktopTerminalServiceOptions = {}) {
    this.defaultCwd = options.defaultCwd ?? os.homedir();
    this.env = options.env ?? process.env;
    this.platform = options.platform ?? process.platform;
    this.arch = options.arch ?? process.arch;
    this.nodePty = options.nodePty ?? defaultNodePtyLoader();
    this.nodePtyPackageRoot = options.nodePtyPackageRoot;
    this.chmod = options.chmod ?? chmodSync;
    this.exists = options.exists ?? existsSync;
    this.isDirectory = options.isDirectory ?? defaultIsDirectory;

    if (options.onData) this.dataListeners.add(options.onData);
    if (options.onExit) this.exitListeners.add(options.onExit);
  }

  onData(listener: TerminalDataListener): () => void {
    this.dataListeners.add(listener);
    return () => this.dataListeners.delete(listener);
  }

  onExit(listener: TerminalExitListener): () => void {
    this.exitListeners.add(listener);
    return () => this.exitListeners.delete(listener);
  }

  open(options: OpenDesktopTerminalOptions = {}): DesktopTerminalSessionInfo {
    const cwd = this.resolveCwd(options.cwd);
    const cols = normalizeDimension(options.cols, DEFAULT_COLS, 'cols');
    const rows = normalizeDimension(options.rows, DEFAULT_ROWS, 'rows');
    const shell = resolveDesktopShell(this.platform, this.env, this.exists);

    this.ensureMacSpawnHelperPermissions();

    const spawnOptions: IPtyForkOptions = {
      name: 'xterm-256color',
      cwd,
      env: this.buildEnvironment(shell.file),
      cols,
      rows,
    };
    const pty = this.nodePty.spawn(shell.file, shell.args, spawnOptions);
    const info: DesktopTerminalSessionInfo = {
      sessionId: createSessionId(),
      cwd,
      shell: shell.file,
      cols,
      rows,
      platform: this.platform,
    };
    const session: TerminalSession = { info, pty, closed: false, paused: false };
    this.sessions.set(info.sessionId, session);

    pty.onData((data) => {
      if (session.closed) return;
      for (const listener of this.dataListeners) {
        try {
          listener(info.sessionId, data);
        } catch {
          // Consumer callback errors must not stop PTY streaming.
        }
      }
    });

    pty.onExit(({ exitCode, signal }) => {
      if (session.closed) return;
      session.closed = true;
      session.paused = false;
      this.sessions.delete(info.sessionId);
      for (const listener of this.exitListeners) {
        try {
          listener(info.sessionId, exitCode, signal);
        } catch {
          // Consumer callback errors must not stop other exit listeners.
        }
      }
    });

    return info;
  }

  write(sessionId: string, data: string): void {
    if (typeof data !== 'string' || data.length === 0) return;
    const session = this.getActiveSession(sessionId);
    if (!session) return;
    session.pty.write(data);
  }

  resize(sessionId: string, cols: number, rows: number): void {
    const session = this.getActiveSession(sessionId);
    if (!session) return;
    const nextCols = normalizeDimension(cols, DEFAULT_COLS, 'cols');
    const nextRows = normalizeDimension(rows, DEFAULT_ROWS, 'rows');
    if (session.info.cols === nextCols && session.info.rows === nextRows) return;
    session.pty.resize(nextCols, nextRows);
    session.info.cols = nextCols;
    session.info.rows = nextRows;
  }

  pause(sessionId: string): void {
    const session = this.getActiveSession(sessionId);
    if (!session || session.paused) return;
    if (typeof session.pty.pause !== 'function') return;
    session.pty.pause();
    session.paused = true;
  }

  resume(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session || !session.paused) return;
    session.paused = false;
    if (typeof session.pty.resume !== 'function') return;
    try {
      session.pty.resume();
    } catch {
      // PTY may already have exited.
    }
  }

  close(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.closed) return;
    this.resume(sessionId);
    session.closed = true;
    session.paused = false;
    this.sessions.delete(sessionId);
    try {
      session.pty.kill();
    } catch {
      // PTY may already have exited.
    }
  }

  disposeAll(): void {
    for (const sessionId of [...this.sessions.keys()]) {
      this.close(sessionId);
    }
  }

  private getActiveSession(sessionId: string): TerminalSession | undefined {
    const session = this.sessions.get(sessionId);
    return session && !session.closed ? session : undefined;
  }

  private resolveCwd(requested?: string): string {
    for (const candidate of [requested, this.defaultCwd, os.homedir()]) {
      if (candidate && this.isDirectory(candidate)) return candidate;
    }
    return os.homedir();
  }

  private buildEnvironment(shell: string): Record<string, string> {
    const env: Record<string, string> = {
      ...toStringEnv(this.env),
      TERM: 'xterm-256color',
      COLORTERM: 'truecolor',
      FORCE_COLOR: '3',
      TERM_PROGRAM: 'EasyView_Md',
      PROMPT_SP: '',
    };
    delete env.NO_COLOR;
    if (this.platform !== 'win32') env.SHELL = shell;
    return env;
  }

  private ensureMacSpawnHelperPermissions(): void {
    if (this.platform !== 'darwin') return;
    const packageRoot = this.nodePtyPackageRoot ?? this.resolveNodePtyPackageRoot();
    if (!packageRoot) return;
    const archDirectory = this.arch === 'arm64' ? 'darwin-arm64' : 'darwin-x64';
    const helperPath = path.join(packageRoot, 'prebuilds', archDirectory, 'spawn-helper');
    if (this.exists(helperPath)) this.chmod(helperPath, 0o755);
  }

  private resolveNodePtyPackageRoot(): string | undefined {
    try {
      return path.dirname(nodeRequire.resolve('node-pty/package.json'))
        .replace('app.asar', 'app.asar.unpacked')
        .replace('node_modules.asar', 'node_modules.asar.unpacked');
    } catch {
      return undefined;
    }
  }
}
