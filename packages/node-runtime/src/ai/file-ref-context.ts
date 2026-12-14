import fs from 'node:fs/promises';
import path from 'node:path';
import {
  AI_CHAT_MAX_FILE_REF_BYTES,
  AI_CHAT_MAX_FILE_REFS,
  type AiChatFileRef,
} from '@easyview/contracts';

export interface LoadedAiChatFileRef {
  relativePath: string;
  name: string;
  content?: string;
  skipReason?: 'missing' | 'too-large' | 'binary' | 'outside-workspace';
}

function isLikelyBinary(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  if (sample.includes(0)) return true;
  let weird = 0;
  for (const byte of sample) {
    if (byte < 7 || (byte > 13 && byte < 32)) weird += 1;
  }
  return sample.length > 0 && weird / sample.length > 0.3;
}

function resolveInsideWorkspace(workspaceRootPath: string, relativePath: string): string | null {
  const root = path.resolve(workspaceRootPath);
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0') || normalized.split('/').includes('..')) return null;
  const absolute = path.resolve(root, normalized);
  const rel = path.relative(root, absolute);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return absolute;
}

/** Loads workspace file refs for prompt injection. Caps count and per-file size. */
export async function loadAiChatFileRefContents(
  workspaceRootPath: string | null,
  fileRefs: readonly AiChatFileRef[] | undefined,
): Promise<LoadedAiChatFileRef[]> {
  if (!fileRefs?.length) return [];
  const limited = fileRefs.slice(0, AI_CHAT_MAX_FILE_REFS);
  if (!workspaceRootPath) {
    return limited.map((ref) => ({ ...ref, skipReason: 'outside-workspace' as const }));
  }
  const loaded: LoadedAiChatFileRef[] = [];
  for (const ref of limited) {
    const absolute = resolveInsideWorkspace(workspaceRootPath, ref.relativePath);
    if (!absolute) {
      loaded.push({ ...ref, skipReason: 'outside-workspace' });
      continue;
    }
    try {
      const stat = await fs.stat(absolute);
      if (!stat.isFile()) {
        loaded.push({ ...ref, skipReason: 'missing' });
        continue;
      }
      if (stat.size > AI_CHAT_MAX_FILE_REF_BYTES) {
        loaded.push({ ...ref, skipReason: 'too-large' });
        continue;
      }
      const buffer = await fs.readFile(absolute);
      if (isLikelyBinary(buffer)) {
        loaded.push({ ...ref, skipReason: 'binary' });
        continue;
      }
      loaded.push({ ...ref, content: buffer.toString('utf8') });
    } catch {
      loaded.push({ ...ref, skipReason: 'missing' });
    }
  }
  return loaded;
}

/** Formats loaded file refs into a block prepended to the user message. */
export function formatAiChatFileRefsForUserMessage(files: readonly LoadedAiChatFileRef[]): string {
  if (files.length === 0) return '';
  const parts: string[] = ['Attached workspace files:'];
  for (const file of files) {
    if (file.content !== undefined) {
      parts.push(`\n### ${file.relativePath}\n\`\`\`\n${file.content}\n\`\`\``);
      continue;
    }
    const reason = file.skipReason === 'too-large'
      ? 'skipped (too large)'
      : file.skipReason === 'binary'
        ? 'skipped (binary)'
        : file.skipReason === 'outside-workspace'
          ? 'skipped (outside workspace)'
          : 'skipped (unavailable)';
    parts.push(`\n### ${file.relativePath}\n(${reason})`);
  }
  return parts.join('\n');
}
