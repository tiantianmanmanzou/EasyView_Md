import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const packageFile = require.resolve('x-data-spreadsheet/package.json');
const root = path.dirname(packageFile);
const lifecycle = JSON.stringify(fileURLToPath(new URL('./src/spreadsheet/spreadsheetLifecycle.ts', import.meta.url)));

/** Marker so the CSV/xls e-virt-table scrollbar patch stays idempotent across rebuilds. */
const EXCEL_SCROLLBAR_MARKER = '/* easyview-excel-scrollbar */';
/** Marker so the e-virt-table stage-width fill patch stays idempotent across rebuilds. */
const STAGE_FILL_MARKER = '/* easyview-stage-fill */';

function replaceOnce(source, from, to) {
  if (source.split(from).length !== 2) throw new Error('Spreadsheet lifecycle integration needs review: source changed');
  return source.replace(from, to);
}

/**
 * CSV/xls/ods (UniversalFilePreview → e-virt-table) must match MD / editable Excel:
 * a dedicated outer track at the sheet edge (3px like MD ::-webkit-scrollbar), not an
 * overlay thumb painted over empty cells (“internal” scrollbar). Drop any prior inner
 * patch and pin track colour/size to the shared slim scrollbar.
 */
function withExcelSpreadsheetScrollbars(source) {
  let next = source
    .replace(/\s*scrollbarMode:\s*['"]inner['"]\s*(?:\/\*\s*easyview-inner-scrollbar\s*\*\/\s*)?,?\n?/g, '\n');
  // Rebuild may already carry an older SCROLLER_TRACK_SIZE: 14 patch — normalize to 3px.
  next = next.replace(
    /\/\* easyview-excel-scrollbar \*\/\s*SCROLLER_TRACK_SIZE:\s*\d+\s*,/g,
    `${EXCEL_SCROLLBAR_MARKER}\n        SCROLLER_TRACK_SIZE: 3,`,
  );
  if (next.includes(EXCEL_SCROLLBAR_MARKER)) return next;
  const anchor = 'SCROLLER_FOCUS_COLOR:';
  if (!next.includes(anchor)) {
    throw new Error('CSV scrollbar patch needs review: SCROLLER_FOCUS_COLOR missing from createTableConfig');
  }
  return next.replace(
    anchor,
    `${EXCEL_SCROLLBAR_MARKER}
        SCROLLER_TRACK_SIZE: 3,
        SCROLLER_TRACK_COLOR: darkMode ? '#2a2d2e' : '#f4f5f8',
        ${anchor}`,
  );
}

/**
 * file-viewer marks every spreadsheet column `widthFillDisable: true`, so e-virt-table’s
 * Header keeps `resizeNum === 0` and sets `stageWidth = min(contentWidth, hostWidth)`.
 * Autofit CSV columns (e.g. long hashes) are often narrower than the host → the outer
 * vertical track is painted at the content’s right edge, looking centered mid-sheet.
 * Always size the stage to the host so the track sits on the sheet edge like Excel.
 */
function withStageFillHost(source) {
  if (source.includes(STAGE_FILL_MARKER)) return source;
  const bundled = `this.resizeNum > 0 ? this.ctx.stageWidth = Math.floor(a.width) : this.ctx.stageWidth = Math.min(
      Math.floor(this.width + i),
      Math.floor(a.width)
    )`;
  if (source.includes(bundled)) {
    return source.replace(
      bundled,
      `${STAGE_FILL_MARKER} this.ctx.stageWidth = Math.floor(a.width)`,
    );
  }
  const lib = `if (this.resizeNum > 0) {
            this.ctx.stageWidth = Math.floor(containerElement.width);
        }
        else {
            this.ctx.stageWidth = Math.min(Math.floor(this.width + layoutScrollerTrackSize), Math.floor(containerElement.width));
        }`;
  if (source.includes(lib)) {
    return source.replace(
      lib,
      `${STAGE_FILL_MARKER}
        this.ctx.stageWidth = Math.floor(containerElement.width);`,
    );
  }
  throw new Error('CSV stage-width patch needs review: stageWidth assignment missing from e-virt-table Header');
}

/** Compile the pinned engine with explicit ownership at its two event registration points. */
export function spreadsheetLifecyclePlugin() {
  return {
    name: 'spreadsheet-lifecycle',
    setup(build) {
      build.onResolve({ filter: /^x-data-spreadsheet\/dist\/xspreadsheet\.js$/ }, async () => {
        if (JSON.parse(await readFile(packageFile, 'utf8')).version !== '1.1.9') throw new Error('Review spreadsheet lifecycle integration before upgrading x-data-spreadsheet');
        return { path: path.join(root, 'src/index.js') };
      });
      build.onLoad({ filter: /x-data-spreadsheet[\\/]src[\\/].*\.js$/ }, async args => {
        let source = await readFile(args.path, 'utf8');
        const relative = path.relative(root, args.path).split(path.sep).join('/');
        if (relative === 'src/index.js') {
          source = `/*! ${await readFile(path.join(root, 'LICENSE'), 'utf8')} */\nimport { SpreadsheetLifecycle } from ${lifecycle};\n${source}`;
          source = replaceOnce(source, "import './index.less';", '');
          source = replaceOnce(source, '  constructor(selectors, options = {}) {', '  constructor(selectors, options = {}) {\n    this.lifecycle = new SpreadsheetLifecycle();\n    const leave = this.lifecycle.enter();\n    try {');
          source = replaceOnce(source, '    targetEl.appendChild(rootEl.el);', '    targetEl.appendChild(rootEl.el);\n    this.lifecycleRoot = rootEl.el;');
          source = replaceOnce(source, '  }\n\n  addSheet(', `    } catch (error) { this.lifecycle.dispose(); this.lifecycleRoot?.remove(); throw error; } finally { leave(); }\n  }\n\n  destroy() {\n    this.lifecycle.dispose();\n    this.lifecycleRoot.remove();\n    this.datas.length = 0;\n    this.data = this.sheet = this.bottombar = null;\n  }\n\n  addSheet(`);
          source = replaceOnce(source, 'const spreadsheet = (el, options = {}) => new Spreadsheet(el, options);', `for (const name of Object.getOwnPropertyNames(Spreadsheet.prototype)) {\n  if (name === 'constructor' || name === 'destroy') continue;\n  const method = Spreadsheet.prototype[name];\n  if (typeof method === 'function') Spreadsheet.prototype[name] = function (...args) { return this.lifecycle.run(() => method.apply(this, args)); };\n}\nconst spreadsheet = (el, options = {}) => new Spreadsheet(el, options);`);
        }
        if (relative === 'src/component/event.js') {
          source = `import { bindSpreadsheetEvent, unbindSpreadsheetEvent } from ${lifecycle};\n${source}`;
          source = replaceOnce(source, 'target.addEventListener(name, fn);', 'bindSpreadsheetEvent(target, name, fn);');
          source = replaceOnce(source, 'target.removeEventListener(name, fn);', 'unbindSpreadsheetEvent(target, name, fn);');
        }
        if (relative === 'src/component/element.js') {
          source = `import { bindSpreadsheetEvent } from ${lifecycle};\n${source}`;
          source = replaceOnce(source, 'this.el.addEventListener(eventName, (evt) => {', 'bindSpreadsheetEvent(this.el, eventName, (evt) => {');
        }
        if (/\bsetTimeout\(/.test(source)) {
          source = source.replace(/\bsetTimeout\(/g, 'spreadsheetSetTimeout(').replace(/\bclearTimeout\(/g, 'spreadsheetClearTimeout(');
          source = `import { spreadsheetSetTimeout, spreadsheetClearTimeout } from ${lifecycle};\n${source}`;
        }
        return { contents: source, loader: 'js', resolveDir: path.dirname(args.path) };
      });
      // CSV / xls / ods preview: e-virt-table via @file-viewer/renderer-spreadsheet.
      build.onLoad({ filter: /@file-viewer[\\/]renderer-spreadsheet[\\/]dist[\\/]spreadsheet[\\/]view\.js$/ }, async (args) => {
        const source = withExcelSpreadsheetScrollbars(await readFile(args.path, 'utf8'));
        return { contents: source, loader: 'js', resolveDir: path.dirname(args.path) };
      });
      // e-virt-table ships a prebundled ESM entry; patch stageWidth there (and lib for safety).
      build.onLoad({ filter: /e-virt-table[\\/]dist[\\/](index\.es\.js|lib[\\/]Header\.js)$/ }, async (args) => {
        const source = withStageFillHost(await readFile(args.path, 'utf8'));
        return { contents: source, loader: 'js', resolveDir: path.dirname(args.path) };
      });
    },
  };
}
