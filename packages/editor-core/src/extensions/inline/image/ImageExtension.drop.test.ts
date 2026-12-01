import { describe, expect, it } from 'vitest';
import { partitionDroppedImages } from './ImageExtension';

function image(name: string, path?: string): File {
  const file = new File([name], name, { type: 'image/png' });
  if (path) Object.defineProperty(file, 'path', { value: path });
  return file;
}

describe('partitionDroppedImages', () => {
  it('keeps Electron paths and reads webview files inline', () => {
    const dropped = partitionDroppedImages([
      image('desktop.png', '/tmp/desktop.png'),
      image('webview.png'),
      image('empty-path.png', ''),
    ]);
    expect(dropped.paths).toEqual(['/tmp/desktop.png']);
    expect(dropped.inline.map((file) => file.name)).toEqual(['webview.png', 'empty-path.png']);
  });
});
