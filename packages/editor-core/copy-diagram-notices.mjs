import { cp } from 'node:fs/promises';
import path from 'node:path';

export async function copyDiagramNotices(workspaceDir, distDir) {
  const destination = path.join(distDir, 'diagram-notices');
  const d2Dir = path.join(workspaceDir, 'node_modules/@d2lang/d2');
  await cp(new URL('./diagram-notices/', import.meta.url), destination, { recursive: true });
  await Promise.all([
    cp(path.join(d2Dir, 'LICENSE.txt'), path.join(destination, 'D2-LICENSE.txt')),
    cp(path.join(d2Dir, 'THIRD_PARTY_NOTICES.txt'), path.join(destination, 'D2-THIRD-PARTY-NOTICES.txt')),
  ]);
}
