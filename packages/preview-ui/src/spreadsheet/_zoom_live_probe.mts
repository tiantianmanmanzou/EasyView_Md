/**
 * Live probe: same boot order as SpreadsheetViewer (theme → zoom), real xspreadsheet.
 * Prints Arial/Source Sans font strings at 100% and 200%.
 */
import { createRequire } from 'module';
import { JSDOM } from 'jsdom';
import { applyXSpreadsheetTheme } from './spreadsheetTheme.ts';
import { bindSpreadsheetZoom, refreshSpreadsheetLayout } from './spreadsheetZoom.ts';

const dom = new JSDOM('<!DOCTYPE html><div id=root></div>', { pretendToBeVisual: true, url: 'http://localhost' });
const { window } = dom;
for (const k of ['window', 'document', 'HTMLElement', 'Node', 'DocumentFragment', 'Element', 'HTMLDivElement', 'Event', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: (window as any)[k], configurable: true });
}
const fontsSeen: string[] = [];
(window as any).HTMLCanvasElement.prototype.getContext = function (this: any) {
  const ctx: any = {
    scale() {}, save() {}, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
    fillRect() {}, strokeRect() {}, clearRect() {}, fillText() {},
    measureText(t: string) { return { width: String(t).length * 8 }; },
    translate() {}, rotate() {}, rect() {}, clip() {}, setLineDash() {}, drawImage() {}, canvas: this, font: '10px Arial',
  };
  return new Proxy(ctx, {
    set(target, prop, value) {
      if (prop === 'font' && typeof value === 'string') fontsSeen.push(value);
      target[prop] = value;
      return true;
    },
  });
};
Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true });
const require = createRequire(import.meta.url);
require('x-data-spreadsheet/dist/xspreadsheet.js');
const ss = (window as any).x_spreadsheet(document.getElementById('root'), {
  showBottomBar: false,
  view: { height: () => 400, width: () => 800 },
  style: { bgcolor: '#1e1e1e', color: '#d4d4d4', valign: 'bottom' },
});

ss.loadData([{
  name: 's',
  styles: [{ font: { size: 10, name: 'Arial' }, textwrap: true }],
  rows: {
    len: 20,
    0: { height: 40, cells: { 0: { text: 'hello-world-cell', style: 0 } } },
    1: { cells: { 0: { text: 'line2', style: 0 } } },
  },
  cols: { len: 10, 0: { width: 120 } },
}]);

const zoom = { scale: 1 };
// Same order as SpreadsheetViewer: theme then zoom
applyXSpreadsheetTheme(ss, 'dark');
bindSpreadsheetZoom(ss, zoom);

const draw = ss.sheet.table.draw;
console.log(JSON.stringify({
  textFlag: draw.__easyviewTextZoom,
  headerFlag: draw.__easyviewHeaderZoom,
  ownText: Object.prototype.hasOwnProperty.call(draw, 'text'),
  ownAttr: Object.prototype.hasOwnProperty.call(draw, 'attr'),
  typeofText: typeof draw.text,
}, null, 2));

fontsSeen.length = 0;
ss.sheet.table.render();
const at100 = fontsSeen.filter((f) => /Arial|Source Sans/i.test(f));
console.log('fonts@100', at100.slice(0, 8));

fontsSeen.length = 0;
zoom.scale = 2;
refreshSpreadsheetLayout(ss);
ss.sheet.table.render();
const at200 = fontsSeen.filter((f) => /Arial|Source Sans/i.test(f));
console.log('fonts@200', at200.slice(0, 8));

const arial100 = at100.find((f) => f.includes('Arial'));
const arial200 = at200.find((f) => f.includes('Arial'));
const px = (f?: string) => Number(/([\d.]+)px/.exec(f ?? '')?.[1] ?? NaN);
console.log(JSON.stringify({
  arial100,
  arial200,
  px100: px(arial100),
  px200: px(arial200),
  ratio: px(arial200) / px(arial100),
  rowHeight0: ss.sheet.data.rows.getHeight(0),
  colWidth0: ss.sheet.data.cols.getWidth(0),
}, null, 2));
