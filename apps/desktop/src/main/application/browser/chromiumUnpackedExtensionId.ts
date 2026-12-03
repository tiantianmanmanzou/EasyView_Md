import { createHash } from 'node:crypto';
import path from 'node:path';

/**
 * Chromium / Electron id for an unpacked extension loaded from `absolutePath`.
 * Same algorithm as Chrome: SHA-256 of the resolved path, first 32 hex nibbles
 * mapped 0–f → a–p. Path changes ⇒ new id ⇒ empty chrome.storage.
 */
export function chromiumUnpackedExtensionId(absolutePath: string): string {
  const normalized = path.resolve(absolutePath);
  const digest = createHash('sha256').update(normalized).digest('hex').slice(0, 32);
  return [...digest]
    .map((nibble) => String.fromCharCode('a'.charCodeAt(0) + Number.parseInt(nibble, 16)))
    .join('');
}
