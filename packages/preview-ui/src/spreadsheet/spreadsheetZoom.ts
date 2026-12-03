import type { XsDrawLike, XsSpreadsheetLike } from './xSpreadsheetTypes';

export const MIN_ZOOM_PERCENT = 10;
export const MAX_ZOOM_PERCENT = 400;
export const ZOOM_PRESETS = [10, 25, 50, 75, 85, 100, 125, 150, 200, 300, 400];

export interface SpreadsheetZoom {
  /** 1 = 100%. Read on every paint so the stored column widths stay unscaled. */
  scale: number;
}

interface AxisCell {
  width?: number;
  height?: number;
  hide?: boolean;
  cells?: Record<number, { text?: unknown; merge?: [number, number] }>;
}

interface ZoomCols {
  width: number;
  indexWidth: number;
  _: Record<number, AxisCell | undefined>;
  isHide(i: number): boolean;
  getWidth(i: number): number;
  setWidth(i: number, width: number): void;
}

interface ZoomRows {
  height: number;
  _: Record<number, AxisCell | undefined>;
  isHide(i: number): boolean;
  get(i: number): AxisCell | undefined;
  getHeight(i: number): number;
  setHeight(i: number, height: number): void;
}

interface ZoomData {
  cols?: ZoomCols;
  rows?: ZoomRows;
}

const GRID_FLAG = '__easyviewZoomGrid';
const TEXT_FLAG = '__easyviewTextZoom';
const HEADER_FLAG = '__easyviewHeaderZoom';
const RELOAD_FLAG = '__easyviewZoomReload';
const CTX_FLAG = '__easyviewCtxFontZoom';
/** DataProxy tag: shared zoom ref so wrap auto-height can measure in the same space as paint. */
export const ZOOM_REF = '__easyviewZoomRef';

/**
 * draw.text scales font.size then calls draw.attr with an already-zoomed px string.
 * While that nested attr / ctx.font write runs, skip string scaling so cell text is not zoomed twice.
 * Row/column headers call attr(font) directly and still need the string path.
 */
let nestedTextFontAttr = false;

/** Per-context zoom for prototype font setter / Proxy (Object.assign(ctx, {font}) must hit this). */
const zoomByCtx = new WeakMap<object, SpreadsheetZoom>();
let prototypeFontZoomInstalled = false;

export function clampZoom(percent: number): number {
  if (!Number.isFinite(percent)) return 100;
  return Math.min(MAX_ZOOM_PERCENT, Math.max(MIN_ZOOM_PERCENT, Math.round(percent)));
}

export function zoomChoices(current: number): number[] {
  return [...new Set([...ZOOM_PRESETS, clampZoom(current)])].sort((a, b) => a - b);
}

/**
 * Trackpad pinch (Chromium reports it as ctrl+wheel): positive deltaY zooms out.
 * Exponential so small pinches feel smooth and large ones still stay in range.
 */
export function zoomPercentAfterWheel(percent: number, deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return clampZoom(percent);
  return clampZoom(percent * Math.exp(-deltaY * 0.008));
}

const lastLayoutSize = new WeakMap<object, { width: number; height: number }>();

/** True when the mount size changed enough to warrant a sheet layout pass. */
export function spreadsheetMountSizeChanged(
  host: object,
  width: number,
  height: number,
  epsilon = 1,
): boolean {
  const previous = lastLayoutSize.get(host);
  if (
    previous
    && Math.abs(previous.width - width) <= epsilon
    && Math.abs(previous.height - height) <= epsilon
  ) {
    return false;
  }
  lastLayoutSize.set(host, { width, height });
  return true;
}

/**
 * Remeasure the sheet to the current mount size and zoom metrics.
 * Prefer `sheet.reload()` (full sheetReset: width/height, scrollbars, selector).
 * `reRender()` only paints the canvas and leaves a blank strip when the window grows.
 */
export function refreshSpreadsheetLayout(spreadsheet: XsSpreadsheetLike | null | undefined): void {
  if (!spreadsheet) return;
  const sheet = spreadsheet.sheet;
  if (typeof sheet?.reload === 'function') {
    sheet.reload();
    return;
  }
  spreadsheet.reRender?.();
  sheet?.selector?.resetAreaOffset?.();
}

/** @deprecated Use {@link refreshSpreadsheetLayout} — same implementation. */
export function refreshSpreadsheetAfterZoom(spreadsheet: XsSpreadsheetLike | null | undefined): void {
  refreshSpreadsheetLayout(spreadsheet);
}

function scaleOf(zoom: SpreadsheetZoom): number {
  return zoom.scale > 0 ? zoom.scale : 1;
}

function datasOf(spreadsheet: XsSpreadsheetLike): ZoomData[] {
  if (Array.isArray(spreadsheet.datas) && spreadsheet.datas.length > 0) return spreadsheet.datas as ZoomData[];
  return spreadsheet.data ? [spreadsheet.data as ZoomData] : [];
}

/**
 * Scale column, row and header metrics, plus the already-pixel font size, without
 * writing the scaled numbers into the sheet. Saving still persists the 100% sizes.
 */
export function bindSpreadsheetZoom(spreadsheet: XsSpreadsheetLike | null | undefined, zoom: SpreadsheetZoom): void {
  if (!spreadsheet) return;
  for (const data of datasOf(spreadsheet)) installGridScale(data, zoom);
  installDrawZoom(spreadsheet, zoom);
  patchReloadToKeepDrawZoom(spreadsheet, zoom);
}

function installDrawZoom(spreadsheet: XsSpreadsheetLike, zoom: SpreadsheetZoom): void {
  const draw = spreadsheet.sheet?.table?.draw;
  if (!draw) return;
  installTextZoom(draw, zoom);
  installCanvasFontZoom(draw, zoom);
  installContextFontZoom(draw, zoom);
}

/** reload() remounts paint; re-apply draw hooks if the canvas draw instance was replaced. */
function patchReloadToKeepDrawZoom(spreadsheet: XsSpreadsheetLike, zoom: SpreadsheetZoom): void {
  const sheet = spreadsheet.sheet as { reload?: () => unknown; [RELOAD_FLAG]?: boolean } | undefined;
  if (!sheet || typeof sheet.reload !== 'function' || sheet[RELOAD_FLAG]) return;
  const original = sheet.reload.bind(sheet);
  sheet.reload = () => {
    const result = original();
    installDrawZoom(spreadsheet, zoom);
    return result;
  };
  sheet[RELOAD_FLAG] = true;
}

/** Live grid zoom scale for a sheet data object (1 when zoom is not bound). */
export function spreadsheetZoomScale(data: unknown): number {
  const zoom = (data as { [ZOOM_REF]?: SpreadsheetZoom } | null | undefined)?.[ZOOM_REF];
  return zoom ? scaleOf(zoom) : 1;
}

function installGridScale(data: ZoomData, zoom: SpreadsheetZoom): void {
  const cols = data.cols;
  const rows = data.rows;
  if (!cols || !rows) return;
  (data as ZoomData & { [ZOOM_REF]?: SpreadsheetZoom })[ZOOM_REF] = zoom;
  const tagged = cols as ZoomCols & { [GRID_FLAG]?: boolean };
  if (tagged[GRID_FLAG]) return;
  const baseWidth = cols.width;
  const baseIndex = cols.indexWidth;
  const baseHeight = rows.height;
  const rawSetWidth = cols.setWidth.bind(cols);
  const rawSetHeight = rows.setHeight.bind(rows);

  Object.defineProperty(cols, 'indexWidth', {
    configurable: true,
    get: () => baseIndex * scaleOf(zoom),
  });
  Object.defineProperty(rows, 'height', {
    configurable: true,
    get: () => baseHeight * scaleOf(zoom),
  });
  cols.getWidth = function getWidth(i: number) {
    if (this.isHide(i)) return 0;
    const col = this._[i];
    if (col && col.width) return col.width * scaleOf(zoom);
    return baseWidth * scaleOf(zoom);
  };
  cols.setWidth = function setWidth(i: number, width: number) {
    rawSetWidth(i, width / scaleOf(zoom));
  };
  rows.getHeight = function getHeight(i: number) {
    if (this.isHide(i)) return 0;
    const row = this.get(i);
    if (row && row.height) return row.height * scaleOf(zoom);
    return baseHeight * scaleOf(zoom);
  };
  rows.setHeight = function setHeight(i: number, height: number) {
    rawSetHeight(i, height / scaleOf(zoom));
  };
  tagged[GRID_FLAG] = true;
}

/**
 * x-data-spreadsheet `draw.text` advances lines by `font.size + 2` and uses a fixed
 * cell padding of 5. If we only multiply font.size, the +2 and padding stay at 100%
 * so multi-line ("子行") blocks and inner cell layout lag behind zoomed row/column
 * metrics — cells appear to grow faster than text.
 *
 * Re-implement text() so font, line gap, and padding all multiply by the same scale.
 */
function installTextZoom(draw: XsDrawLike, zoom: SpreadsheetZoom): void {
  const tagged = draw as XsDrawLike & { [TEXT_FLAG]?: boolean };
  if (tagged[TEXT_FLAG] || typeof draw.text !== 'function') return;
  const anyDraw = draw as XsDrawLike & {
    attr: (options: Record<string, unknown>) => XsDrawLike;
    fillText: (text: string, x: number, y: number) => XsDrawLike;
    line?: (from: [number, number], to: [number, number]) => unknown;
  };

  const patched = (
    mtxt: string,
    box: DrawBoxLike,
    attr: TextPaintAttr = {},
    textWrap = true,
  ): XsDrawLike => {
    const scale = scaleOf(zoom);
    const fontIn = attr.font;
    const baseSize = fontSizeOf(fontIn);
    const fontSize = baseSize * scale; // CSS px at current zoom
    const lineStep = fontSize + LINE_GAP_PX * scale;
    const font = { ...(fontIn ?? {}), size: fontSize };
    const padding = (typeof box.padding === 'number' ? box.padding : CELL_PADDING_PX) * scale;
    const zoomedBox: DrawBoxLike = {
      ...box,
      padding,
      innerWidth: () => Math.max(0, box.width - padding * 2 - 2),
      textx: (align) => textX(box, padding, align),
      texty: (valign, h) => textY(box, padding, valign, h),
    };

    const align = attr.align ?? 'left';
    const valign = attr.valign ?? 'middle';
    const tx = zoomedBox.textx!(align);
    const ctx = (anyDraw as { ctx?: CanvasRenderingContext2D }).ctx;

    nestedTextFontAttr = true;
    try {
      ctx?.save();
      ctx?.beginPath();
      anyDraw.attr({
        textAlign: align,
        textBaseline: valign,
        font: `${font.italic ? 'italic' : ''} ${font.bold ? 'bold' : ''} ${npx(fontSize)}px ${font.name || 'Arial'}`.trim(),
        fillStyle: attr.color,
        strokeStyle: attr.color,
      });

      const biw = zoomedBox.innerWidth!();
      const ntxts = breakWrappedLines(String(mtxt ?? ''), biw, textWrap, (fragment) => (
        ctx?.measureText(fragment).width ?? fragment.length * 8
      ));
      const txtHeight = (ntxts.length - 1) * lineStep;
      let ty = zoomedBox.texty!(valign, txtHeight);
      for (const line of ntxts) {
        const txtWidth = ctx?.measureText(line).width ?? line.length * 8;
        anyDraw.fillText(line, tx, ty);
        if (attr.strike) drawFontLine(anyDraw, 'strike', tx, ty, align, valign, fontSize, txtWidth);
        if (attr.underline) drawFontLine(anyDraw, 'underline', tx, ty, align, valign, fontSize, txtWidth);
        ty += lineStep;
      }
      ctx?.restore();
    } finally {
      nestedTextFontAttr = false;
    }
    return anyDraw;
  };

  // Own property so class-prototype methods cannot win over the zoom wrapper.
  (draw as XsDrawLike).text = patched as XsDrawLike['text'];
  Object.defineProperty(draw, 'text', { configurable: true, writable: true, value: patched });
  tagged[TEXT_FLAG] = true;
}

const CELL_PADDING_PX = 5;
const LINE_GAP_PX = 2;

interface DrawBoxLike {
  x: number;
  y: number;
  width: number;
  height: number;
  padding?: number;
  innerWidth?: () => number;
  textx?: (align: string | undefined) => number;
  texty?: (valign: string | undefined, h: number) => number;
}

interface TextPaintAttr {
  align?: string;
  valign?: string;
  font?: { name?: string; size?: number; bold?: boolean; italic?: boolean };
  color?: string;
  strike?: boolean;
  underline?: boolean;
}

function fontSizeOf(font: TextPaintAttr['font']): number {
  const raw = font?.size;
  const size = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  return Number.isFinite(size) ? size : 13;
}

function npx(px: number): number {
  const dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
  return Math.floor(px * dpr);
}

function textX(box: DrawBoxLike, padding: number, align: string | undefined): number {
  if (align === 'center') return box.x + box.width / 2;
  if (align === 'right') return box.x + box.width - padding;
  return box.x + padding;
}

function textY(box: DrawBoxLike, padding: number, valign: string | undefined, h: number): number {
  if (valign === 'top') return box.y + padding;
  if (valign === 'bottom') return box.y + box.height - padding - h;
  return box.y + box.height / 2 - h / 2;
}

function breakWrappedLines(
  mtxt: string,
  biw: number,
  textWrap: boolean,
  measure: (fragment: string) => number,
): string[] {
  const ntxts: string[] = [];
  const limit = npx(biw);
  for (const paragraph of mtxt.split('\n')) {
    const txtWidth = measure(paragraph);
    if (textWrap && txtWidth > limit) {
      let start = 0;
      let length = 0;
      let lineWidth = 0;
      for (let i = 0; i < paragraph.length; i += 1) {
        if (lineWidth >= limit) {
          ntxts.push(paragraph.slice(start, start + length));
          start = i;
          length = 0;
          lineWidth = 0;
        }
        length += 1;
        lineWidth += measure(paragraph[i]!) + 1;
      }
      if (length > 0) ntxts.push(paragraph.slice(start, start + length));
    } else {
      ntxts.push(paragraph);
    }
  }
  return ntxts.length > 0 ? ntxts : [''];
}

function drawFontLine(
  draw: { line?: (from: [number, number], to: [number, number]) => unknown },
  type: 'underline' | 'strike',
  tx: number,
  ty: number,
  align: string | undefined,
  valign: string | undefined,
  blheight: number,
  blwidth: number,
): void {
  if (typeof draw.line !== 'function') return;
  const floffset = { x: 0, y: 0 };
  if (type === 'underline') {
    if (valign === 'bottom') floffset.y = 0;
    else if (valign === 'top') floffset.y = -(blheight + 2);
    else floffset.y = -blheight / 2;
  } else if (type === 'strike') {
    if (valign === 'bottom') floffset.y = blheight / 2;
    else if (valign === 'top') floffset.y = -((blheight / 2) + 2);
  }
  if (align === 'center') floffset.x = blwidth / 2;
  else if (align === 'right') floffset.x = blwidth;
  draw.line(
    [tx - floffset.x, ty - floffset.y],
    [tx - floffset.x + blwidth, ty - floffset.y],
  );
}

/**
 * Font px strings are scaled only on ctx ({@link installContextFontZoom}).
 * Scaling again inside attr() would double with Object.assign(ctx, {font}).
 * HEADER_FLAG remains for diagnostics / tests that assert zoom hooks ran.
 */
function installCanvasFontZoom(draw: XsDrawLike, _zoom: SpreadsheetZoom): void {
  const tagged = draw as XsDrawLike & { [HEADER_FLAG]?: boolean };
  if (tagged[HEADER_FLAG]) return;
  tagged[HEADER_FLAG] = true;
}

/**
 * Install a prototype-level `font` interceptor once, then register this ctx → zoom.
 * Cursor/VS Code webviews have dropped instance `draw.text` / `draw.attr` wrappers while
 * still honouring grid metric hooks; `Object.assign(ctx, {font})` always hits this path.
 */
function ensurePrototypeFontZoom(): void {
  if (prototypeFontZoomInstalled || typeof CanvasRenderingContext2D === 'undefined') return;
  const proto = CanvasRenderingContext2D.prototype;
  const desc = Object.getOwnPropertyDescriptor(proto, 'font');
  if (!desc) return;

  if (typeof desc.set === 'function' && typeof desc.get === 'function') {
    Object.defineProperty(proto, 'font', {
      configurable: true,
      enumerable: desc.enumerable,
      get(this: CanvasRenderingContext2D) {
        return desc.get!.call(this);
      },
      set(this: CanvasRenderingContext2D, value: string) {
        let next = value;
        if (typeof next === 'string' && !nestedTextFontAttr) {
          const zoom = zoomByCtx.get(this);
          const scale = zoom ? scaleOf(zoom) : 1;
          if (scale !== 1) next = scaleFontPx(next, scale);
        }
        desc.set!.call(this, next);
      },
    });
    prototypeFontZoomInstalled = true;
    return;
  }

  // Data-property engines: fall back to per-context Proxy in installContextFontZoom.
}

/**
 * Last-resort zoom on the 2d context itself. Registers ctx in {@link zoomByCtx} and,
 * when the prototype font accessor cannot be wrapped, replaces draw.ctx with a Proxy.
 */
function installContextFontZoom(draw: XsDrawLike, zoom: SpreadsheetZoom): void {
  const anyDraw = draw as XsDrawLike & {
    ctx?: CanvasRenderingContext2D;
    el?: HTMLCanvasElement;
    [CTX_FLAG]?: boolean;
  };
  const ctx = anyDraw.ctx;
  if (!ctx) return;
  zoomByCtx.set(ctx, zoom);
  if (anyDraw.el) {
    (anyDraw.el as HTMLCanvasElement & { [ZOOM_REF]?: SpreadsheetZoom })[ZOOM_REF] = zoom;
    anyDraw.el.dataset.easyviewZoom = '1';
  }
  ensurePrototypeFontZoom();
  if (prototypeFontZoomInstalled) {
    anyDraw[CTX_FLAG] = true;
    return;
  }
  if (anyDraw[CTX_FLAG] || typeof Proxy === 'undefined') return;
  anyDraw.ctx = new Proxy(ctx, {
    set(target, property, value) {
      if (property === 'font' && typeof value === 'string' && !nestedTextFontAttr) {
        const scale = scaleOf(zoom);
        if (scale !== 1) value = scaleFontPx(value, scale);
      }
      Reflect.set(target, property, value);
      return true;
    },
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  zoomByCtx.set(anyDraw.ctx, zoom);
  anyDraw[CTX_FLAG] = true;
}

function scaleFontPx(font: string, scale: number): string {
  return font.replace(/(\d+(?:\.\d+)?)px/, (_match, n: string) => `${Number(n) * scale}px`);
}

/**
 * Percent that fits the used columns (cells and their merges) into the viewport. Empty sheets stay at 100.
 * Explicit column widths do not count: Excel files often size every column up to XFD.
 */
export function fitZoomPercent(spreadsheet: XsSpreadsheetLike | null | undefined, viewportWidth: number, scale: number): number {
  const data = (spreadsheet?.sheet as { data?: ZoomData } | undefined)?.data
    ?? (Array.isArray(spreadsheet?.datas) ? spreadsheet?.datas[0] as ZoomData : undefined)
    ?? spreadsheet?.data as ZoomData | undefined;
  const cols = data?.cols;
  const rows = data?.rows;
  const current = scale > 0 ? scale : 1;
  if (!cols || !rows || viewportWidth <= 0) return 100;
  let maxCi = -1;
  for (const row of Object.values(rows._)) {
    const cells = row?.cells;
    if (!cells) continue;
    for (const key of Object.keys(cells)) {
      const index = Number(key);
      if (!Number.isFinite(index) || !cells[index]) continue;
      const span = Array.isArray(cells[index].merge) ? cells[index].merge[1] : 0;
      maxCi = Math.max(maxCi, index + span);
    }
  }
  if (maxCi < 0) return 100;
  let width = cols.indexWidth / current;
  for (let i = 0; i <= maxCi; i += 1) width += cols.getWidth(i) / current;
  if (width <= 0) return 100;
  return clampZoom((viewportWidth / width) * 100);
}
