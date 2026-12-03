import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { chromiumUnpackedExtensionId } from './chromiumUnpackedExtensionId';

const PARTITION_SETTINGS = path.join('Partitions', 'easyview-browser', 'Local Extension Settings');
/** Fresh installs are tiny; real Dark Reader state is typically several KB+. */
const MEANINGFUL_SETTINGS_BYTES = 1500;

async function directoryByteSize(dir: string): Promise<number> {
  if (!existsSync(dir)) return 0;
  let total = 0;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += await directoryByteSize(full);
      continue;
    }
    if (entry.isFile()) total += (await fs.stat(full)).size;
  }
  return total;
}

/**
 * Copy chrome.storage (LevelDB) from the source load-path id to the install-path
 * id when the destination is missing or still a fresh empty store.
 * Must run before session.loadExtension opens the destination id.
 */
export async function adoptLocalExtensionSettings(input: {
  userDataPath: string;
  fromExtensionPath: string;
  toExtensionPath: string;
}): Promise<boolean> {
  const fromId = chromiumUnpackedExtensionId(input.fromExtensionPath);
  const toId = chromiumUnpackedExtensionId(input.toExtensionPath);
  if (fromId === toId) return false;

  const root = path.join(input.userDataPath, PARTITION_SETTINGS);
  const fromDir = path.join(root, fromId);
  const toDir = path.join(root, toId);
  const fromSize = await directoryByteSize(fromDir);
  if (fromSize < MEANINGFUL_SETTINGS_BYTES) return false;
  const toSize = await directoryByteSize(toDir);
  if (toSize >= MEANINGFUL_SETTINGS_BYTES) return false;

  await fs.mkdir(root, { recursive: true });
  await fs.rm(toDir, { recursive: true, force: true }).catch(() => undefined);
  await fs.cp(fromDir, toDir, { recursive: true });
  return true;
}
