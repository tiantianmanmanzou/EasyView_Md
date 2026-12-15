/**
 * Shared esbuild helpers for Excalidraw packaging.
 *
 * - Alias @excalidraw/* → local source
 * - Canvas font .woff2/.ttf → relative URL strings (not dataurls)
 * - Copy fonts + licenses into the host dist
 */
import { accessSync, constants as fsConstants, statSync } from 'node:fs';
import { cp, mkdir } from 'node:fs/promises';
import path from 'node:path';

function fileExists(p) {
  try {
    accessSync(p, fsConstants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

/** Resolve a bare path to an existing .ts/.tsx/.js/.jsx/index.* file. */
function resolveWithExtensions(base) {
  if (isFile(base)) return base;
  for (const ext of ['.ts', '.tsx', '.js', '.jsx', '.css', '.scss', '.json']) {
    if (isFile(base + ext)) return base + ext;
  }
  for (const index of ['/index.ts', '/index.tsx', '/index.js', '/index.jsx']) {
    if (isFile(base + index)) return base + index;
  }
  return base; // let esbuild report the missing file
}

/**
 * Resolve @excalidraw/* and @easyview/excalidraw-* to local package sources.
 * @param {string} workspaceDir Absolute path to the monorepo root.
 */
export function excalidrawAliasPlugin(workspaceDir) {
  const coreSrc = path.join(workspaceDir, 'packages/excalidraw-core/src');
  const editorSrc = path.join(workspaceDir, 'packages/excalidraw-editor/src');

  /** @type {Array<[RegExp, (m: RegExpMatchArray) => string]>} */
  const aliases = [
    [/^@excalidraw\/excalidraw$/, () => path.join(coreSrc, 'excalidraw/index.tsx')],
    [/^@excalidraw\/excalidraw\/(.+)$/, (m) => path.join(coreSrc, 'excalidraw', m[1])],
    [/^@excalidraw\/math$/, () => path.join(coreSrc, 'math/index.ts')],
    [/^@excalidraw\/math\/(.+)$/, (m) => path.join(coreSrc, 'math', m[1])],
    [/^@excalidraw\/utils$/, () => path.join(coreSrc, 'utils/index.ts')],
    [/^@excalidraw\/utils\/(.+)$/, (m) => path.join(coreSrc, 'utils', m[1])],
    [/^@easyview\/excalidraw-editor$/, () => path.join(editorSrc, 'index.ts')],
    [/^@easyview\/excalidraw-core$/, () => path.join(coreSrc, 'excalidraw/index.tsx')],
  ];

  return {
    name: 'excalidraw-alias',
    setup(build) {
      const resolve = (args) => {
        for (const [re, to] of aliases) {
          const m = args.path.match(re);
          if (m) {
            return { path: resolveWithExtensions(to(m)) };
          }
        }
      };
      build.onResolve({ filter: /^@excalidraw\// }, resolve);
      build.onResolve({ filter: /^@easyview\/excalidraw-(?:editor|core)$/ }, resolve);
    },
  };
}

/**
 * Intercept canvas-font .woff2/.ttf imports (everything under fonts/ except Assistant/)
 * and emit a relative URL string `fonts/<Family>/<file>` instead of a dataurl.
 * Assistant fonts stay as dataurl via the CSS inject plugin (they're tiny UI fonts).
 *
 * @param {string} workspaceDir Absolute path to the monorepo root.
 */
export function excalidrawFontUrlPlugin(workspaceDir) {
  const fontsRoot = path.join(
    workspaceDir,
    'packages/excalidraw-core/src/excalidraw/fonts',
  );
  const fontsRootNorm = fontsRoot.split(path.sep).join('/');

  return {
    name: 'excalidraw-font-url',
    setup(build) {
      build.onLoad({ filter: /\.(woff2?|ttf)$/ }, async (args) => {
        const fileNorm = args.path.split(path.sep).join('/');
        // Only rewrite fonts living under the excalidraw fonts tree, excluding Assistant/
        if (!fileNorm.includes(fontsRootNorm)) {
          return null; // let default loader (dataurl) handle non-excalidraw fonts
        }
        if (fileNorm.includes('/Assistant/')) {
          return null; // Assistant stays dataurl via css inject / default loader
        }
        // Relative to fonts/ root: Family/filename.woff2
        const rel = path.relative(fontsRoot, args.path).split(path.sep).join('/');
        const url = `fonts/${rel}`;
        return {
          contents: `export default ${JSON.stringify(url)};`,
          loader: 'js',
        };
      });
    },
  };
}

/**
 * import.meta.env defines for browser builds.
 * @param {boolean} production
 */
export function excalidrawImportMetaDefines(production) {
  const env = production
    ? { DEV: false, PROD: true, MODE: 'production' }
    : { DEV: true, PROD: false, MODE: 'development' };
  return {
    'import.meta.env.DEV': String(env.DEV),
    'import.meta.env.PROD': String(env.PROD),
    'import.meta.env.MODE': JSON.stringify(env.MODE),
    // Whole-object fallback for `import.meta.env` without a property access
    'import.meta.env': JSON.stringify(env),
  };
}

/**
 * Copy the Excalidraw fonts directory into vendor/excalidraw/fonts.
 * Copies font family folders + fonts.css only — skips .ts/.tsx sources.
 * @param {string} workspaceDir
 * @param {string} vendorExcalidrawDir Absolute path to …/vendor/excalidraw
 */
export async function copyExcalidrawFonts(workspaceDir, vendorExcalidrawDir) {
  const source = path.join(
    workspaceDir,
    'packages/excalidraw-core/src/excalidraw/fonts',
  );
  const target = path.join(vendorExcalidrawDir, 'fonts');
  await mkdir(target, { recursive: true });
  await cp(source, target, {
    recursive: true,
    filter: (src) => {
      // Skip TypeScript / declaration sources; keep fonts, css, and dirs.
      if (/\.(ts|tsx|d\.ts|js|jsx|map)$/i.test(src)) return false;
      return true;
    },
  });
}

/**
 * Copy LICENSE + NOTICE for excalidraw-core and excalidraw-editor.
 * @param {string} workspaceDir
 * @param {string} distDir
 */
export async function copyExcalidrawLicenses(workspaceDir, distDir) {
  for (const name of ['excalidraw-core', 'excalidraw-editor']) {
    const source = path.join(workspaceDir, 'packages', name);
    const target = path.join(distDir, 'licenses', name);
    await mkdir(target, { recursive: true });
    await Promise.all(
      ['LICENSE', 'NOTICE'].map((file) =>
        cp(path.join(source, file), path.join(target, file)).catch(() => {
          // NOTICE may be absent on editor; ignore missing files
        }),
      ),
    );
  }
}
