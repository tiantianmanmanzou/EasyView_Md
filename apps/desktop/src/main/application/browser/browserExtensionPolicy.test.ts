import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readExtensionManifest, resolveActiveIconPath, resolveExtensionRoot } from './browserExtensionPolicy';

describe('browser extension policy', () => {
  it('resolves a folder that already contains manifest.json', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'easyview-ext-'));
    writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({
      name: 'Demo',
      version: '1.0.0',
      manifest_version: 3,
    }));
    expect(resolveExtensionRoot(root)).toBe(root);
    expect(readExtensionManifest(root)).toMatchObject({
      root,
      name: 'Demo',
      version: '1.0.0',
      manifestVersion: 3,
      hasAction: false,
    });
  });

  it('resolves action icons and inject scripts', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'easyview-ext-icon-'));
    mkdirSync(path.join(root, 'icons'));
    mkdirSync(path.join(root, 'toolbar'));
    writeFileSync(path.join(root, 'icons', 'visbug-32.png'), 'x');
    writeFileSync(path.join(root, 'icons', 'visbug-active-32.png'), 'y');
    writeFileSync(path.join(root, 'toolbar', 'inject.js'), 'void 0');
    writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({
      name: 'EasyClick',
      version: '0.4.10',
      manifest_version: 3,
      action: { default_icon: { 32: 'icons/visbug-32.png' } },
    }));
    const info = readExtensionManifest(root);
    expect(info?.iconPath).toBe(path.join(root, 'icons', 'visbug-32.png'));
    expect(info?.activeIconPath).toBe(path.join(root, 'icons', 'visbug-active-32.png'));
    expect(resolveActiveIconPath(info?.iconPath)).toBe(info?.activeIconPath);
    expect(info?.hasAction).toBe(true);
    expect(info?.actionInjectScripts).toContain('toolbar/inject.js');
    expect(info?.actionPopup).toBeUndefined();
  });

  it('reads action popup and does not treat content_scripts as toolbar inject', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'easyview-ext-popup-'));
    mkdirSync(path.join(root, 'ui', 'popup'), { recursive: true });
    mkdirSync(path.join(root, 'inject'), { recursive: true });
    writeFileSync(path.join(root, 'ui', 'popup', 'index.html'), '<html></html>');
    writeFileSync(path.join(root, 'inject', 'index.js'), 'void 0');
    writeFileSync(path.join(root, 'manifest.json'), JSON.stringify({
      name: 'Dark Reader',
      version: '4.0.0',
      manifest_version: 3,
      action: { default_popup: 'ui/popup/index.html' },
      content_scripts: [{ js: ['inject/index.js'], matches: ['<all_urls>'] }],
    }));
    const info = readExtensionManifest(root);
    expect(info?.actionPopup).toBe('ui/popup/index.html');
    expect(info?.actionInjectScripts).toEqual([]);
    expect(info?.hasAction).toBe(true);
  });

  it('accepts a project root that nests manifest under extension/', () => {
    const project = mkdtempSync(path.join(tmpdir(), 'easyview-easyclick-'));
    const extension = path.join(project, 'extension');
    mkdirSync(extension);
    writeFileSync(path.join(extension, 'manifest.json'), JSON.stringify({
      name: 'EasyClick',
      version: '0.4.10',
      manifest_version: 3,
    }));
    expect(resolveExtensionRoot(project)).toBe(extension);
    expect(readExtensionManifest(project)?.root).toBe(extension);
  });

  it('rejects folders without a usable manifest', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'easyview-empty-'));
    expect(resolveExtensionRoot(root)).toBeNull();
    expect(readExtensionManifest(root)).toBeNull();
  });
});
