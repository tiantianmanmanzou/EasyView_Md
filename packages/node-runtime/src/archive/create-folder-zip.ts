import { promises as fs } from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { tArchiveExtract } from './archive.i18n';

/**
 * Zips a folder into a sibling archive named after it (`设计稿合集/` → `设计稿合集.zip`,
 * `设计稿合集 2.zip` when taken) and returns that zip's absolute path. Content is staged in a
 * hidden temp folder first so a failure leaves nothing behind. Symlinks are skipped.
 */
export async function createFolderZip(folderPath: string): Promise<string> {
  const folderName = path.basename(folderPath);
  if (!folderName || folderName === '.' || folderName === '..') {
    throw new Error(tArchiveExtract('notDirectory', { name: folderPath }));
  }
  let stats: Awaited<ReturnType<typeof fs.lstat>>;
  try {
    stats = await fs.lstat(folderPath);
  } catch (error) {
    throw new Error(tArchiveExtract('unreadable', { message: error instanceof Error ? error.message : String(error) }));
  }
  if (!stats.isDirectory()) throw new Error(tArchiveExtract('notDirectory', { name: folderName }));

  const parent = path.dirname(folderPath);
  const staging = await fs.mkdtemp(path.join(parent, `.${folderName}.zipping-`));
  const stagingZip = path.join(staging, 'archive.zip');
  try {
    const zip = new JSZip();
    await addDirectory(zip, folderPath, folderName);
    await fs.writeFile(stagingZip, await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX', compression: 'DEFLATE' }));
    const target = await availableZip(parent, folderName);
    await fs.rename(stagingZip, target);
    await fs.rm(staging, { recursive: true, force: true });
    return target;
  } catch (error) {
    await fs.rm(staging, { recursive: true, force: true });
    throw error instanceof Error ? error : new Error(String(error));
  }
}

async function addDirectory(zip: JSZip, absolutePath: string, zipPath: string): Promise<void> {
  const entries = await fs.readdir(absolutePath, { withFileTypes: true });
  if (entries.length === 0) {
    zip.folder(zipPath);
    return;
  }
  for (const entry of entries) {
    const childAbsolute = path.join(absolutePath, entry.name);
    const childZip = `${zipPath}/${entry.name}`;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      await addDirectory(zip, childAbsolute, childZip);
      continue;
    }
    if (!entry.isFile()) continue;
    const mode = (await fs.stat(childAbsolute)).mode;
    zip.file(childZip, await fs.readFile(childAbsolute), { unixPermissions: mode & 0o777 });
  }
}

async function availableZip(parent: string, folderName: string): Promise<string> {
  for (let index = 1; ; index += 1) {
    const candidate = path.join(parent, index === 1 ? `${folderName}.zip` : `${folderName} ${index}.zip`);
    try {
      await fs.lstat(candidate);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return candidate;
      throw error;
    }
  }
}
