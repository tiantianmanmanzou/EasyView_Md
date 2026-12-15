import { builtinModules } from 'node:module';
import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const nodeBuiltins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));

async function sourceFiles(directory) {
  const files = [];
  async function walk(current) {
    for (const entry of await readdir(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(fullPath);
      else if (/\.(?:tsx?|jsx?)$/.test(entry.name) && !/\.(?:test|spec)\.(?:tsx?|jsx?)$/.test(entry.name)) files.push(fullPath);
    }
  }
  await walk(path.join(root, directory));
  return files;
}

function importsOf(source) {
  return [...source.matchAll(/(?:import|export)\s+(?:type\s+)?(?:[^'";]+?\s+from\s+)?['"]([^'"]+)['"]/g)].map((match) => match[1]);
}

const violations = [];
async function requirePath(relativePath) {
  try {
    await access(path.join(root, relativePath));
  } catch {
    violations.push(`required architecture path is missing: ${relativePath}`);
  }
}
async function forbidImports(directory, isForbidden, reason) {
  for (const file of await sourceFiles(directory)) {
    for (const specifier of importsOf(await readFile(file, 'utf8'))) {
      if (isForbidden(specifier)) {
        violations.push(`${path.relative(root, file)} imports ${specifier}: ${reason}`);
      }
    }
  }
}

await forbidImports('packages/editor-core/src', (specifier) =>
  specifier === 'vscode'
  || specifier === 'electron'
  || specifier === '@easyview/node-runtime'
  || specifier.startsWith('apps/')
  || (nodeBuiltins.has(specifier) && specifier !== 'buffer'),
'editor-core must remain browser-only');
await forbidImports('packages/contracts/src', (specifier) =>
  specifier === 'vscode'
  || specifier === 'electron'
  || specifier.startsWith('@easyview/editor-core')
  || specifier.startsWith('@easyview/node-runtime')
  || specifier.startsWith('apps/'),
'contracts must contain platform-neutral interfaces only');
await forbidImports('packages/editor-sync', (specifier) =>
  specifier === 'vscode'
  || specifier === 'electron'
  || specifier.startsWith('@easyview/editor-core')
  || specifier.startsWith('@easyview/node-runtime')
  || specifier.startsWith('apps/')
  || nodeBuiltins.has(specifier),
'editor-sync must remain platform-neutral');
await forbidImports('packages/markdown-core/src', (specifier) =>
  specifier === 'vscode'
  || specifier === 'electron'
  || specifier.startsWith('@easyview/editor-core')
  || specifier.startsWith('@easyview/node-runtime')
  || specifier.startsWith('apps/')
  || nodeBuiltins.has(specifier),
'markdown-core must remain platform-neutral');
await forbidImports('packages/preview-ui/src', (specifier) =>
  specifier === 'vscode'
  || specifier === 'electron'
  || specifier.startsWith('@easyview/editor-core')
  || specifier.startsWith('@easyview/node-runtime')
  || specifier.startsWith('apps/'),
'preview-ui must remain host-agnostic');
await forbidImports('packages/node-runtime/src', (specifier) =>
  specifier === 'vscode'
  || specifier === 'electron'
  || specifier.startsWith('@easyview/editor-core')
  || specifier.startsWith('apps/'),
'node-runtime must not depend on UI products');

const docxPackages = ['docx-core', 'docx-react', 'docx-i18n', 'docx-agents'];
for (const name of docxPackages) {
  await forbidImports(`packages/${name}/src`, (specifier) =>
    specifier === 'vscode' || specifier === 'electron' || specifier.startsWith('apps/')
    || (specifier.startsWith('@easyview/') && !docxPackages.some((pkg) => specifier === `@easyview/${pkg}` || specifier.startsWith(`@easyview/${pkg}/`))),
  'the Word engine must not depend on product or host modules');
}
for (const directory of ['apps/desktop/src', 'apps/vscode-extension/src', 'packages/preview-ui/src', 'packages/editor-core/src', 'packages/node-runtime/src', 'packages/contracts/src', 'packages/markdown-core/src', 'packages/editor-sync/src']) {
  await forbidImports(directory, (specifier) =>
    /@easyview\/docx-(?:core|i18n)(?:\/|$)/.test(specifier)
    || /@easyview\/docx-(?:react|agents)\/src(?:\/|$)/.test(specifier)
    || /(?:^|\/)docx-(?:core|react|i18n|agents)\/src(?:\/|$)/.test(specifier),
  'product code must use the public Word adapter or agent entry points');
}

// ── Excalidraw engine boundary ────────────────────────────────────────────────────────────────
// excalidraw-core and excalidraw-editor must not depend on host-specific modules.
// excalidraw-core must not depend on excalidraw-editor (no reverse dependency).
const excalidrawPackages = ['excalidraw-core', 'excalidraw-editor'];
for (const name of excalidrawPackages) {
  await forbidImports(`packages/${name}/src`, (specifier) =>
    specifier === 'vscode' || specifier === 'electron' || specifier.startsWith('apps/')
    || (specifier.startsWith('@easyview/')
        && !excalidrawPackages.some((pkg) => specifier === `@easyview/${pkg}` || specifier.startsWith(`@easyview/${pkg}/`))),
  'the Excalidraw engine must not depend on product or host modules');
}
// excalidraw-core must not depend on excalidraw-editor
await forbidImports('packages/excalidraw-core/src', (specifier) =>
  specifier === '@easyview/excalidraw-editor' || specifier.startsWith('@easyview/excalidraw-editor/'),
'excalidraw-core must not reverse-depend on excalidraw-editor');
// Product code must not import Excalidraw internals directly;
// only preview-ui may import the public @easyview/excalidraw-editor entry.
for (const directory of ['apps/desktop/src', 'apps/vscode-extension/src', 'packages/editor-core/src', 'packages/node-runtime/src', 'packages/contracts/src', 'packages/markdown-core/src', 'packages/editor-sync/src']) {
  await forbidImports(directory, (specifier) =>
    specifier === '@easyview/excalidraw-core' || specifier.startsWith('@easyview/excalidraw-core/')
    || specifier === '@easyview/excalidraw-editor' || specifier.startsWith('@easyview/excalidraw-editor/')
    || /^@excalidraw\//.test(specifier),
  'product code must not import Excalidraw internals directly; route through preview-ui');
}
// preview-ui may import excalidraw-editor but must not import excalidraw-core or @excalidraw/* directly
await forbidImports('packages/preview-ui/src', (specifier) =>
  specifier === '@easyview/excalidraw-core' || specifier.startsWith('@easyview/excalidraw-core/')
  || /^@excalidraw\//.test(specifier),
'preview-ui must import Excalidraw through the public @easyview/excalidraw-editor entry only');

const rootPackage = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
for (const key of ['main', 'publisher', 'engines', 'activationEvents', 'contributes', 'dependencies']) {
  if (key in rootPackage) violations.push(`root package.json must not contain product field: ${key}`);
}
for (const required of [
  'tsconfig.base.json',
  'resources/brand',
  'resources/demo',
  'resources/editor/fonts',
  'resources/editor/styles',
  'apps/vscode-extension/playwright.e2e.config.ts',
  'apps/vscode-extension/src/adapters/vscode',
  'apps/vscode-extension/src/application/document',
  'apps/vscode-extension/src/application/export',
  'apps/vscode-extension/src/application/git',
  'apps/vscode-extension/src/application/terminal',
  'apps/vscode-extension/src/entry',
  'apps/vscode-extension/src/native-editor',
  'apps/desktop/src/main',
  'apps/desktop/src/main/entry',
  'apps/desktop/src/main/application',
  'apps/desktop/src/main/adapters/electron',
  'apps/desktop/src/preload',
  'apps/desktop/src/renderer',
  'apps/desktop/src/contracts',
  'packages/contracts/src/capabilities',
  'packages/contracts/src/editor-host',
  'packages/contracts/src/export',
  'packages/contracts/src/messages',
  'packages/contracts/src/results',
  'packages/contracts/src/validation',
  'packages/editor-sync/src',
  'packages/contracts/src/preview',
  'packages/preview-ui/src',
  'packages/markdown-core/src/transforms',
  'packages/node-runtime/src/conversion',
  'packages/node-runtime/src/export',
  'packages/node-runtime/src/filesystem',
  'packages/node-runtime/src/git',
  'packages/node-runtime/src/image',
  'packages/node-runtime/src/terminal',
  'apps/vscode-extension/e2e',
  'apps/desktop/e2e',
  'tests/fixtures/editor',
]) await requirePath(required);
try {
  await access(path.join(root, 'renderer.js'));
  violations.push('root renderer.js must not exist; it is a leftover build artifact and belongs in .gitignore');
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}
const gitignore = await readFile(path.join(root, '.gitignore'), 'utf8');
if (!/(?:^|\n)\/renderer\.js(?:\n|$)/.test(gitignore)) {
  violations.push('.gitignore must ignore /renderer.js so the root leftover cannot re-enter the working tree');
}

for (const obsolete of ['src/host', 'e2e', 'test', 'esbuild.mjs', '.vscodeignore', '.vscode-test.mjs', 'assets', 'media']) {
  try {
    await readFile(path.join(root, obsolete));
    violations.push(`obsolete root product path still exists: ${obsolete}`);
  } catch (error) {
    if (error?.code === 'EISDIR') violations.push(`obsolete root product path still exists: ${obsolete}`);
    else if (error?.code !== 'ENOENT') throw error;
  }
}
// Unit tests live next to code (src/**/*.test.ts); e2e lives in apps/*/e2e.
for (const obsolete of ['tests/e2e', 'packages/contracts/tests', 'packages/editor-sync/tests', 'packages/node-runtime/tests', 'packages/preview-ui/tests', 'packages/shared', 'packages/node-services', 'apps/vscode-extension/src/host', 'apps/vscode-extension/src/native', 'apps/vscode-extension/src/extension']) {
  try {
    await access(path.join(root, obsolete));
    violations.push(`obsolete architecture path still exists: ${obsolete}`);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

const desktopHostSource = await readFile(path.join(root, 'apps/desktop/src/main/adapters/electron/desktopHost.ts'), 'utf8');
if (/\bfrom ['"]node:fs['"]/.test(desktopHostSource) || /\bfs\.(readFile|writeFile|stat|lstat|realpath|watch)\b/.test(desktopHostSource) || /\bchild_process\b/.test(desktopHostSource)) {
  violations.push('apps/desktop/src/main/adapters/electron/desktopHost.ts must not call the filesystem or child_process directly; move that work to application services');
}

if (violations.length > 0) {
  throw new Error(`Architecture boundary violations:\n${violations.map((item) => `- ${item}`).join('\n')}`);
}
console.log('verified monorepo architecture boundaries');
