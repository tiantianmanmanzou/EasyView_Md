import { createHash } from 'node:crypto';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const MIME_BY_EXT = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
};

/**
 * Canvas fonts under packages/excalidraw-core/.../fonts/<Family>/ (except Assistant/)
 * must NOT be base64-inlined — they are served from vendor/excalidraw/fonts/ at runtime.
 * Assistant UI fonts are small and stay inlined.
 */
function isCanvasFontAsset(filePath) {
  const norm = filePath.split(path.sep).join('/');
  if (!/\/excalidraw-core\/.*\/fonts\//.test(norm)) return false;
  if (/\/fonts\/Assistant\//.test(norm)) return false;
  return /\.(woff2?|ttf)$/i.test(norm);
}

/**
 * Rewrite a canvas-font url(...) to a relative path under fonts/, consumed via
 * EXCALIDRAW_ASSET_PATH at runtime. fonts.css itself only references Assistant,
 * so this path is a safety net for any future SCSS that might reference them.
 */
function canvasFontRelativeUrl(filePath) {
  const norm = filePath.split(path.sep).join('/');
  const marker = '/fonts/';
  const idx = norm.lastIndexOf(marker);
  if (idx < 0) return null;
  // "fonts/Family/file.woff2"
  return norm.slice(idx + 1);
}

/**
 * esbuild ESM + splitting writes imported CSS to orphan chunk files that a
 * VS Code / Electron webview never <link>s. Convert CSS/SCSS imports into JS that
 * injects a <style> tag once, so dynamic viewer styles (docx-editor, x-spreadsheet,
 * excalidraw) actually apply at runtime.
 *
 * Relative url(...) assets are inlined as base64 data URLs (avoids quote-escaping
 * breakage that utf-8 SVG data URLs hit inside CSS), EXCEPT canvas fonts which
 * are rewritten to relative fonts/… paths.
 */
export function cssInjectPlugin() {
  return {
    name: 'easyview-css-inject',
    setup(build) {
      build.onLoad({ filter: /\.s?css$/ }, async (args) => {
        let raw;
        if (args.path.endsWith('.scss') || args.path.endsWith('.sass')) {
          // Lazy-require sass so non-excalidraw builds don't pay the cost unless needed.
          const sass = require('sass');
          // Collect every node_modules on the way up — package-local ones may lack open-color.
          const loadPaths = [path.dirname(args.path)];
          try {
            loadPaths.push(path.dirname(require.resolve('open-color/package.json')));
            loadPaths.push(path.join(path.dirname(require.resolve('open-color/package.json')), '..'));
          } catch {
            // open-color optional for non-excalidraw CSS
          }
          let dir = path.dirname(args.path);
          for (let i = 0; i < 12; i++) {
            const candidate = path.join(dir, 'node_modules');
            try {
              require('node:fs').accessSync(candidate);
              loadPaths.push(candidate);
            } catch {
              // continue walking
            }
            const parent = path.dirname(dir);
            if (parent === dir) break;
            dir = parent;
          }
          const result = sass.compile(args.path, {
            loadPaths,
            // Silence deprecation noise from upstream Excalidraw SCSS
            quietDeps: true,
            silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'slash-div'],
          });
          raw = result.css;
        } else {
          raw = await readFile(args.path, 'utf8');
        }
        const css = await inlineCssUrls(raw, args.path);
        const id = `ev-css-${createHash('sha1').update(args.path).digest('hex').slice(0, 12)}`;
        return {
          contents: `
const css = ${JSON.stringify(css)};
if (typeof document !== 'undefined') {
  if (!document.getElementById(${JSON.stringify(id)})) {
    const el = document.createElement('style');
    el.id = ${JSON.stringify(id)};
    el.textContent = css;
    document.head.appendChild(el);
  }
}
export default css;
`,
          loader: 'js',
        };
      });
    },
  };
}

async function inlineCssUrls(cssText, cssFilePath) {
  const dir = path.dirname(cssFilePath);
  const parts = [];
  const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;
  let last = 0;
  let match;
  while ((match = re.exec(cssText))) {
    parts.push(cssText.slice(last, match.index));
    const ref = match[2].trim();
    if (!ref || /^(data:|https?:|blob:|\/\/)/i.test(ref)) {
      parts.push(match[0]);
    } else {
      const filePath = path.resolve(dir, ref.split('#')[0].split('?')[0]);
      if (isCanvasFontAsset(filePath)) {
        const rel = canvasFontRelativeUrl(filePath);
        parts.push(rel ? `url(${JSON.stringify(rel)})` : match[0]);
      } else {
        try {
          const bytes = await readFile(filePath);
          const ext = path.extname(filePath).toLowerCase();
          const mime = MIME_BY_EXT[ext] || 'application/octet-stream';
          parts.push(`url("data:${mime};base64,${bytes.toString('base64')}")`);
        } catch {
          parts.push(match[0]);
        }
      }
    }
    last = match.index + match[0].length;
  }
  parts.push(cssText.slice(last));
  return parts.join('');
}
