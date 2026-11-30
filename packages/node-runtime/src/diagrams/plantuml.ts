import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';

const PLANTUML_VERSION = '1.2026.10';
const PLANTUML_SHA256 = '71972b58fe9208a78bbed614c806042b8404ca5f24022581d986bd9a1cc9463e';
const MAX_SOURCE_BYTES = 128 * 1024;
const MAX_SVG_BYTES = 2 * 1024 * 1024;
const pending = new Map<string, Promise<string>>();

let verifiedJar: { key: string; check: Promise<void> } | undefined;

async function verifyJar(jar: string): Promise<void> {
  const info = await stat(jar).catch(() => null);
  if (!info?.isFile()) throw new Error('The configured PlantUML JAR could not be opened.');
  const key = JSON.stringify([jar, info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs]);
  if (verifiedJar?.key !== key) {
    const check = (async () => {
      const hash = createHash('sha256');
      try {
        for await (const chunk of createReadStream(jar)) hash.update(chunk);
      } catch {
        throw new Error('The configured PlantUML JAR could not be read.');
      }
      if (hash.digest('hex') !== PLANTUML_SHA256) {
        throw new Error(`Use the official PlantUML ${PLANTUML_VERSION} JAR. The configured JAR could not be verified.`);
      }
    })();
    verifiedJar = { key, check };
  }
  return verifiedJar.check;
}

export function renderPlantUmlLocally(source: string): Promise<string> {
  if (typeof source !== 'string' || !source.trim() || Buffer.byteLength(source) > MAX_SOURCE_BYTES) {
    return Promise.reject(new Error('Invalid PlantUML diagram or source exceeds 128 KiB.'));
  }
  const jar = process.env.EASYVIEW_PLANTUML_JAR;
  if (!jar || !path.isAbsolute(jar) || path.extname(jar).toLowerCase() !== '.jar') {
    return Promise.reject(new Error('Set EASYVIEW_PLANTUML_JAR to the absolute path of a local PlantUML JAR.'));
  }

  const trimmed = source.trim();
  const input = /^@start[\w-]+/i.test(trimmed) ? trimmed : `@startuml\n${trimmed}\n@enduml`;
  const existing = pending.get(input);
  if (existing) return existing;
  if (pending.size >= 4) return Promise.reject(new Error('Local PlantUML renderer is busy.'));

  const task = verifyJar(jar).then(() => runPlantUml(jar, input)).finally(() => pending.delete(input));
  pending.set(input, task);
  return task;
}

function runPlantUml(jar: string, input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // Do not inherit JVM option variables or user proxy configuration.
    const { PATH, SystemRoot, JAVA_HOME, LANG, LC_ALL } = process.env;
    const java = JAVA_HOME && path.isAbsolute(JAVA_HOME)
      ? path.join(JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
      : 'java';
    const child = execFile(java, [
      '-DPLANTUML_SECURITY_PROFILE=SANDBOX',
      '-Djava.awt.headless=true',
      '-Xmx256m',
      '-jar', jar, '-charset', 'UTF-8', '-tsvg', '-nometadata', '-failfast2', '-pipe',
    ], {
      cwd: path.dirname(jar),
      env: { PATH, SystemRoot, LANG, LC_ALL },
      timeout: 10_000,
      killSignal: 'SIGKILL',
      maxBuffer: MAX_SVG_BYTES,
      windowsHide: true,
    }, (error, stdout) => {
      if (error || !/^\s*(?:<\?xml[^?]*\?>\s*)?<svg[\s>]/.test(stdout)) {
        reject(new Error('Local PlantUML failed. Check Java, the PlantUML JAR, and the diagram syntax.'));
        return;
      }
      resolve(stdout);
    });
    child.stdin?.on('error', () => { /* execFile reports process failures. */ });
    child.stdin?.end(input + '\n', 'utf8');
  });
}
