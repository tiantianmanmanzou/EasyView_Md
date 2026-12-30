import type { IDisposable, IMarker, Terminal } from '@xterm/xterm';
import { inflate } from 'pako';

export interface ParsedItermImageParams {
  inline: boolean;
  width?: string;
  height?: string;
  preserveAspectRatio: boolean;
  doNotMoveCursor: boolean;
  name?: string;
  size?: number;
}

export interface ParsedKittyCommand {
  params: Record<string, string>;
  payload: string;
}

export interface NaturalImageSize {
  width: number;
  height: number;
}

export interface ResolvedImageCellSize {
  cols: number;
  rows: number;
}

interface MultipartTransfer {
  params: ParsedItermImageParams;
  chunks: string[];
  totalLength: number;
}

interface KittyPendingTransfer {
  params: Record<string, string>;
  chunks: string[];
  totalLength: number;
}

interface InlineImageRecord {
  id: number;
  bufferType: 'normal' | 'alternate';
  marker: IMarker | null;
  altRow: number;
  col: number;
  cols: number;
  rows: number;
  preserveAspectRatio: boolean;
  objectUrl: string;
  wrapper: HTMLDivElement;
  markerDisposable: IDisposable | null;
}

interface KittyImageRecord {
  id: number;
  cols: number;
  rows: number;
  objectUrl: string;
  wrapper: HTMLDivElement;
}

const MAX_BASE64_CHARS = 32 * 1024 * 1024; // ~24 MB decoded cap
const MAX_RETAINED_IMAGES = 100;
const XTVERSION_GHOSTTY_REPLY = '\x1bP>|ghostty 1.1.0\x1b\\';
const KITTY_PLACEHOLDER_CODEPOINT = 0x10eeee;
const KITTY_PLACEHOLDER_CHAR = String.fromCodePoint(KITTY_PLACEHOLDER_CODEPOINT);
const KITTY_PLACEHOLDER_ONLY_RE = /^[\u{10eeee}\p{Mn}]+$/u;

/**
 * Parse the semicolon-separated `key=value` parameter list of an iTerm2
 * `OSC 1337;File=<params>:<base64>` or `OSC 1337;MultipartFile=<params>` sequence.
 */
export function parseItermImageParams(rawParams: string): ParsedItermImageParams {
  let inline = false;
  let width: string | undefined;
  let height: string | undefined;
  let preserveAspectRatio = true;
  let doNotMoveCursor = false;
  let name: string | undefined;
  let size: number | undefined;

  for (const segment of rawParams.split(';')) {
    const eqIndex = segment.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = segment.slice(0, eqIndex).trim();
    const value = segment.slice(eqIndex + 1).trim();
    if (key === 'inline') {
      inline = value === '1';
    } else if (key === 'width') {
      width = value;
    } else if (key === 'height') {
      height = value;
    } else if (key === 'preserveAspectRatio') {
      preserveAspectRatio = value !== '0';
    } else if (key === 'doNotMoveCursor') {
      doNotMoveCursor = value === '1';
    } else if (key === 'name') {
      name = value;
    } else if (key === 'size') {
      const parsed = Number(value);
      if (Number.isFinite(parsed) && parsed >= 0) size = parsed;
    }
  }

  return { inline, width, height, preserveAspectRatio, doNotMoveCursor, name, size };
}

/**
 * Parse a Kitty Graphics APC body `<k=v,k=v>(;<base64 payload>)?`.
 */
export function parseKittyCommand(body: string): ParsedKittyCommand {
  const semiIdx = body.indexOf(';');
  const controlPart = semiIdx >= 0 ? body.slice(0, semiIdx) : body;
  const payload = semiIdx >= 0 ? body.slice(semiIdx + 1) : '';
  const params: Record<string, string> = {};
  for (const part of controlPart.split(',')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const value = part.slice(eqIdx + 1).trim();
    if (key) params[key] = value;
  }
  return { params, payload };
}

/**
 * Incremental parser that extracts Kitty Graphics APC sequences (`ESC _ G ... ESC \`)
 * from a raw PTY stream across arbitrary chunk boundaries, returning the remaining
 * terminal text unchanged.
 */
export class KittyGraphicsStreamExtractor {
  private state: 'normal' | 'esc' | 'apc' | 'apcEsc' = 'normal';
  private apcBuffer = '';
  private apcOverflow = false;

  feed(data: string, onKittyApc: (body: string) => void): string {
    if (this.state === 'normal' && !data.includes('\x1b')) {
      return data;
    }

    let out = '';
    let normalStart = 0;

    for (let i = 0; i < data.length; i++) {
      const ch = data[i];
      if (this.state === 'normal') {
        if (ch === '\x1b') {
          if (i > normalStart) out += data.slice(normalStart, i);
          this.state = 'esc';
        }
      } else if (this.state === 'esc') {
        if (ch === '_') {
          this.state = 'apc';
          this.apcBuffer = '';
          this.apcOverflow = false;
        } else {
          out += '\x1b';
          if (ch === '\x1b') {
            this.state = 'esc';
          } else {
            this.state = 'normal';
            normalStart = i;
          }
        }
      } else if (this.state === 'apc') {
        if (ch === '\x1b') {
          this.state = 'apcEsc';
        } else if (ch === '\x07') {
          this.finishApc(onKittyApc);
          this.state = 'normal';
          normalStart = i + 1;
        } else if (!this.apcOverflow) {
          if (this.apcBuffer.length < MAX_BASE64_CHARS) {
            this.apcBuffer += ch;
          } else {
            this.apcOverflow = true;
            this.apcBuffer = '';
          }
        }
      } else if (this.state === 'apcEsc') {
        if (ch === '\\') {
          this.finishApc(onKittyApc);
          this.state = 'normal';
          normalStart = i + 1;
        } else {
          if (!this.apcOverflow && this.apcBuffer.length + 2 < MAX_BASE64_CHARS) {
            this.apcBuffer += '\x1b' + ch;
          }
          this.state = ch === '\x1b' ? 'apcEsc' : 'apc';
        }
      }
    }

    if (this.state === 'normal' && normalStart < data.length) {
      out += data.slice(normalStart);
    }
    return out;
  }

  private finishApc(onKittyApc: (body: string) => void): void {
    if (!this.apcOverflow && this.apcBuffer.startsWith('G')) {
      onKittyApc(this.apcBuffer.slice(1));
    }
    this.apcBuffer = '';
    this.apcOverflow = false;
  }
}

export function decodeBase64ToBytes(base64: string): Uint8Array | null {
  const cleaned = base64.replace(/\s+/g, '');
  if (!cleaned) return null;
  try {
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export function detectImageMimeType(bytes: Uint8Array): string {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp';
  }
  return 'image/png';
}

/**
 * Synchronously parse natural pixel dimensions from PNG, JPEG, GIF, or WebP headers.
 */
export function parseNaturalImageSize(bytes: Uint8Array): NaturalImageSize | null {
  // PNG: 8-byte signature + IHDR chunk (width at 16..19, height at 20..23, big-endian)
  if (bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width > 0 && height > 0) return { width, height };
  }

  // GIF: 6-byte header + little-endian uint16 width/height at 6..9
  if (bytes.length >= 10 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint16(6, true);
    const height = view.getUint16(8, true);
    if (width > 0 && height > 0) return { width, height };
  }

  // JPEG: scan for SOF markers
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
      if (offset >= bytes.length) break;
      const marker = bytes[offset];
      offset += 1;
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) break;
      const segmentLength = view.getUint16(offset, false);
      if (segmentLength < 2 || offset + segmentLength > bytes.length) break;
      const isSof = (marker >= 0xc0 && marker <= 0xc3)
        || (marker >= 0xc5 && marker <= 0xc7)
        || (marker >= 0xc9 && marker <= 0xcb)
        || (marker >= 0xcd && marker <= 0xcf);
      if (isSof && segmentLength >= 7) {
        const height = view.getUint16(offset + 3, false);
        const width = view.getUint16(offset + 5, false);
        if (width > 0 && height > 0) return { width, height };
        break;
      }
      offset += segmentLength;
    }
  }

  // WebP: RIFF....WEBP followed by VP8X / VP8  / VP8L
  if (
    bytes.length >= 30
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === 'VP8X' && bytes.length >= 30) {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      if (width > 0 && height > 0) return { width, height };
    } else if (chunk === 'VP8 ' && bytes.length >= 30) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const width = view.getUint16(26, true) & 0x3fff;
      const height = view.getUint16(28, true) & 0x3fff;
      if (width > 0 && height > 0) return { width, height };
    } else if (chunk === 'VP8L' && bytes.length >= 25) {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      if (width > 0 && height > 0) return { width, height };
    }
  }

  return null;
}

function parseDimensionSpec(
  spec: string | undefined,
  cellPixels: number,
  totalCells: number,
): number | null {
  if (!spec || spec === 'auto') return null;
  if (spec.endsWith('px')) {
    const px = Number(spec.slice(0, -2));
    if (!Number.isFinite(px) || px <= 0) return null;
    return Math.max(1, Math.round(px / Math.max(1, cellPixels)));
  }
  if (spec.endsWith('%')) {
    const pct = Number(spec.slice(0, -1));
    if (!Number.isFinite(pct) || pct <= 0) return null;
    return Math.max(1, Math.round((totalCells * pct) / 100));
  }
  const cells = Number(spec);
  if (!Number.isFinite(cells) || cells <= 0) return null;
  return Math.max(1, Math.round(cells));
}

export function resolveImageCellSize(options: {
  widthSpec?: string;
  heightSpec?: string;
  naturalSize: NaturalImageSize | null;
  cellWidth: number;
  cellHeight: number;
  terminalCols: number;
  terminalRows: number;
}): ResolvedImageCellSize {
  const safeCellW = Math.max(1, options.cellWidth);
  const safeCellH = Math.max(1, options.cellHeight);
  const maxCols = Math.max(1, options.terminalCols);
  const maxRows = Math.max(1, options.terminalRows);

  const parsedCols = parseDimensionSpec(options.widthSpec, safeCellW, maxCols);
  const parsedRows = parseDimensionSpec(options.heightSpec, safeCellH, maxRows);

  if (parsedCols !== null && parsedRows !== null) {
    return {
      cols: Math.min(maxCols, parsedCols),
      rows: Math.max(1, parsedRows),
    };
  }

  const natW = options.naturalSize?.width ?? Math.round(safeCellW * 24);
  const natH = options.naturalSize?.height ?? Math.round(safeCellH * 10);

  if (parsedCols !== null) {
    const cols = Math.min(maxCols, parsedCols);
    const widthPx = cols * safeCellW;
    const heightPx = widthPx * (natH / Math.max(1, natW));
    const rows = Math.max(1, Math.round(heightPx / safeCellH));
    return { cols, rows };
  }

  if (parsedRows !== null) {
    const rows = Math.max(1, parsedRows);
    const heightPx = rows * safeCellH;
    const widthPx = heightPx * (natW / Math.max(1, natH));
    const cols = Math.min(maxCols, Math.max(1, Math.round(widthPx / safeCellW)));
    return { cols, rows };
  }

  let cols = Math.max(1, Math.round(natW / safeCellW));
  let rows = Math.max(1, Math.round(natH / safeCellH));
  if (cols > maxCols) {
    const scale = maxCols / cols;
    cols = maxCols;
    rows = Math.max(1, Math.round(rows * scale));
  }
  return { cols, rows };
}

function encodeRawPixelsToDataUrl(bytes: Uint8Array, width: number, height: number, channels: 3 | 4): string | null {
  if (width <= 0 || height <= 0 || width > 8192 || height > 8192) return null;
  if (bytes.length < width * height * channels) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const imageData = ctx.createImageData(width, height);
    const dst = imageData.data;
    if (channels === 4) {
      dst.set(bytes.subarray(0, width * height * 4));
    } else {
      const pixelCount = width * height;
      for (let p = 0; p < pixelCount; p++) {
        dst[p * 4] = bytes[p * 3];
        dst[p * 4 + 1] = bytes[p * 3 + 1];
        dst[p * 4 + 2] = bytes[p * 3 + 2];
        dst[p * 4 + 3] = 255;
      }
    }
    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export interface TerminalInlineImagesOptions {
  terminal: Terminal;
  writeToPty: (data: string) => void;
}

export interface TerminalInlineImagesController extends IDisposable {
  /** Pre-process raw PTY output before `terminal.write()` to intercept Kitty Graphics APC sequences. */
  processPtyData(data: string): string;
  /** Reposition already displayed images using the current xterm cell size. */
  relayout(): void;
}

interface XtermRenderDimensions {
  css?: { cell?: { width?: number; height?: number } };
}

/** Read cell size from xterm's current renderer; do not invent a fallback grid. */
export function readXtermRenderCellSize(terminal: Terminal): { cellWidth: number; cellHeight: number } | null {
  const dimensions = (terminal as Terminal & {
    _core?: { _renderService?: { dimensions?: XtermRenderDimensions } };
  })._core?._renderService?.dimensions?.css?.cell;
  const cellWidth = dimensions?.width ?? 0;
  const cellHeight = dimensions?.height ?? 0;
  if (!(cellWidth > 0) || !(cellHeight > 0)) return null;
  return { cellWidth, cellHeight };
}

/**
 * Adds both:
 * 1. Kitty Graphics Protocol (`ESC _ G ... ESC \`) including Unicode Placeholders (`U=1` / `U+10EEEE`)
 *    used by Claude Code in Ghostty/Kitty-compatible terminals.
 * 2. iTerm2 Inline Image Protocol (`OSC 1337;File=...` and `MultipartFile`/`FilePart`/`FileEnd`).
 *
 * Works with the default terminal renderer in both normal scrollback and alternate screen buffers.
 */
export function attachTerminalInlineImages(options: TerminalInlineImagesOptions): TerminalInlineImagesController {
  const { terminal, writeToPty } = options;
  const disposables: IDisposable[] = [];
  const itermImages = new Map<number, InlineImageRecord>();
  const kittyImages = new Map<number, KittyImageRecord>();
  const kittyExtractor = new KittyGraphicsStreamExtractor();

  let nextImageId = 1;
  let activeMultipart: MultipartTransfer | null = null;
  let activeKittyTransfer: KittyPendingTransfer | null = null;
  let lastBufferType: 'normal' | 'alternate' = terminal.buffer.active.type;
  let layerEl: HTMLDivElement | null = null;
  let layoutRaf: number | null = null;
  let sawPtyData = false;
  let sawKittyPlaceholder = false;

  function ensureLayer(): HTMLDivElement | null {
    if (layerEl && layerEl.isConnected) return layerEl;
    const screenEl = terminal.element?.querySelector<HTMLElement>('.xterm-screen');
    if (!screenEl) return null;
    const layer = document.createElement('div');
    layer.className = 'desktop-terminal-image-layer';
    screenEl.appendChild(layer);
    layerEl = layer;
    return layer;
  }

  function measureCellSize(): { cellWidth: number; cellHeight: number } | null {
    return readXtermRenderCellSize(terminal);
  }

  function revokeIfBlobUrl(url: string): void {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  }

  function removeItermImage(id: number): void {
    const record = itermImages.get(id);
    if (!record) return;
    itermImages.delete(id);
    record.markerDisposable?.dispose();
    record.marker?.dispose();
    record.wrapper.remove();
    revokeIfBlobUrl(record.objectUrl);
  }

  function removeKittyImage(id: number): void {
    const record = kittyImages.get(id);
    if (!record) return;
    kittyImages.delete(id);
    record.wrapper.remove();
    revokeIfBlobUrl(record.objectUrl);
  }

  function clearItermImagesForBuffer(bufferType: 'normal' | 'alternate'): void {
    for (const [id, record] of itermImages.entries()) {
      if (record.bufferType === bufferType) {
        removeItermImage(id);
      }
    }
  }

  function clearVisibleItermImages(): void {
    const activeBuffer = terminal.buffer.active;
    if (activeBuffer.type === 'alternate') {
      clearItermImagesForBuffer('alternate');
      return;
    }
    const baseY = activeBuffer.baseY;
    for (const [id, record] of itermImages.entries()) {
      if (record.bufferType !== 'normal') continue;
      const line = record.marker?.line ?? -1;
      if (line < 0 || line >= baseY) {
        removeItermImage(id);
      }
    }
  }

  function clearAllKittyImages(): void {
    for (const id of kittyImages.keys()) {
      removeKittyImage(id);
    }
    activeKittyTransfer = null;
  }

  function clearAllImages(): void {
    for (const id of itermImages.keys()) {
      removeItermImage(id);
    }
    activeMultipart = null;
    clearAllKittyImages();
  }

  function layoutKittyPlaceholders(cellWidth: number, cellHeight: number): void {
    if (kittyImages.size === 0) return;
    const activeBuffer = terminal.buffer.active;
    const viewportY = activeBuffer.viewportY;
    const totalRows = terminal.rows;
    const totalCols = terminal.cols;

    const boundsById = new Map<number, { minCol: number; maxCol: number; minRow: number; maxRow: number }>();

    for (let row = 0; row < totalRows; row++) {
      const line = activeBuffer.getLine(viewportY + row);
      if (!line) continue;
      for (let col = 0; col < totalCols; col++) {
        const cell = line.getCell(col);
        if (!cell) continue;
        const chars = cell.getChars();
        if (!chars || chars.codePointAt(0) !== KITTY_PLACEHOLDER_CODEPOINT) continue;
        if (cell.isFgDefault()) continue;
        const imageId = cell.getFgColor();
        if (!kittyImages.has(imageId)) continue;
        const existing = boundsById.get(imageId);
        if (existing) {
          if (col < existing.minCol) existing.minCol = col;
          if (col > existing.maxCol) existing.maxCol = col;
          if (row < existing.minRow) existing.minRow = row;
          if (row > existing.maxRow) existing.maxRow = row;
        } else {
          boundsById.set(imageId, { minCol: col, maxCol: col, minRow: row, maxRow: row });
        }
      }
    }

    for (const [id, record] of kittyImages.entries()) {
      const bounds = boundsById.get(id);
      if (!bounds) {
        record.wrapper.style.display = 'none';
        continue;
      }
      const visibleCols = bounds.maxCol - bounds.minCol + 1;
      const visibleRows = bounds.maxRow - bounds.minRow + 1;
      const cols = record.cols > 0 ? Math.max(record.cols, visibleCols) : visibleCols;
      const rows = record.rows > 0 ? Math.max(record.rows, visibleRows) : visibleRows;
      // When scrolled partially off the top edge, anchor from the visible bottom row so top clips smoothly.
      const topRow = bounds.minRow === 0 && visibleRows < rows
        ? bounds.maxRow + 1 - rows
        : bounds.minRow;

      record.wrapper.style.display = 'block';
      record.wrapper.style.left = `${bounds.minCol * cellWidth}px`;
      record.wrapper.style.top = `${topRow * cellHeight}px`;
      record.wrapper.style.width = `${cols * cellWidth}px`;
      record.wrapper.style.height = `${rows * cellHeight}px`;
    }
  }

  function hideKittyPlaceholderGlyphs(startRow?: number, endRow?: number): void {
    if (sawPtyData && !sawKittyPlaceholder && kittyImages.size === 0) return;
    const rowsEl = terminal.element?.querySelector<HTMLElement>('.xterm-rows');
    if (!rowsEl) return;
    const rowCount = rowsEl.children.length;
    if (rowCount === 0) return;
    const from = startRow === undefined ? 0 : Math.max(0, startRow);
    const to = endRow === undefined ? rowCount - 1 : Math.min(rowCount - 1, endRow);
    for (let row = from; row <= to; row++) {
      const rowEl = rowsEl.children[row];
      if (!rowEl) continue;
      const spans = rowEl.children;
      for (let i = 0; i < spans.length; i++) {
        const span = spans[i] as HTMLElement;
        const text = span.textContent;
        if (text && text.includes(KITTY_PLACEHOLDER_CHAR) && KITTY_PLACEHOLDER_ONLY_RE.test(text)) {
          span.style.color = 'transparent';
          span.style.opacity = '0';
        }
      }
    }
  }

  function layoutImages(): void {
    layoutRaf = null;
    const activeBuffer = terminal.buffer.active;
    const activeType = activeBuffer.type;
    if (lastBufferType === 'alternate' && activeType === 'normal') {
      clearItermImagesForBuffer('alternate');
    }
    lastBufferType = activeType;

    if (itermImages.size === 0 && kittyImages.size === 0) return;

    if (kittyImages.size > 0) {
      hideKittyPlaceholderGlyphs();
    }

    const cellSize = measureCellSize();
    if (!cellSize) return;
    const { cellWidth, cellHeight } = cellSize;
    const viewportY = activeBuffer.viewportY;
    const totalRows = terminal.rows;

    for (const [id, record] of itermImages.entries()) {
      if (record.bufferType !== activeType) {
        record.wrapper.style.display = 'none';
        continue;
      }

      let topRow: number;
      if (record.bufferType === 'normal') {
        const markerLine = record.marker?.line ?? -1;
        if (markerLine < 0) {
          removeItermImage(id);
          continue;
        }
        topRow = markerLine - viewportY;
      } else {
        topRow = record.altRow;
      }

      if (topRow + record.rows <= 0 || topRow >= totalRows) {
        record.wrapper.style.display = 'none';
        continue;
      }

      record.wrapper.style.display = 'block';
      record.wrapper.style.left = `${record.col * cellWidth}px`;
      record.wrapper.style.top = `${topRow * cellHeight}px`;
      record.wrapper.style.width = `${record.cols * cellWidth}px`;
      record.wrapper.style.height = `${record.rows * cellHeight}px`;
    }

    layoutKittyPlaceholders(cellWidth, cellHeight);
  }

  function scheduleLayout(): void {
    if (itermImages.size === 0 && kittyImages.size === 0) return;
    if (layoutRaf !== null) return;
    let pending = true;
    const handle = requestAnimationFrame(() => {
      pending = false;
      layoutRaf = null;
      layoutImages();
    });
    if (pending) layoutRaf = handle;
  }

  function renderItermImage(params: ParsedItermImageParams, base64Payload: string): void {
    if (!params.inline) return;
    const bytes = decodeBase64ToBytes(base64Payload);
    if (!bytes || bytes.length === 0) return;

    const layer = ensureLayer();
    if (!layer) return;

    const mimeType = detectImageMimeType(bytes);
    const naturalSize = parseNaturalImageSize(bytes);
    const cellSize = measureCellSize();
    if (!cellSize) return;
    const { cellWidth, cellHeight } = cellSize;
    const { cols, rows } = resolveImageCellSize({
      widthSpec: params.width,
      heightSpec: params.height,
      naturalSize,
      cellWidth,
      cellHeight,
      terminalCols: terminal.cols,
      terminalRows: terminal.rows,
    });

    const activeBuffer = terminal.buffer.active;
    const bufferType = activeBuffer.type;
    const col = activeBuffer.cursorX;
    const line = bufferType === 'normal' ? activeBuffer.baseY + activeBuffer.cursorY : activeBuffer.cursorY;

    for (const [existingId, existing] of itermImages.entries()) {
      if (existing.bufferType !== bufferType) continue;
      const existingLine = existing.bufferType === 'normal' ? (existing.marker?.line ?? -1) : existing.altRow;
      if (existingLine === line && existing.col === col) {
        removeItermImage(existingId);
      }
    }

    while (itermImages.size >= MAX_RETAINED_IMAGES) {
      const oldestKey = itermImages.keys().next().value as number | undefined;
      if (oldestKey === undefined) break;
      removeItermImage(oldestKey);
    }

    const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);

    const wrapper = document.createElement('div');
    wrapper.className = 'desktop-terminal-inline-image';

    const img = document.createElement('img');
    img.src = objectUrl;
    img.alt = '';
    img.draggable = false;
    img.style.objectFit = params.preserveAspectRatio ? 'contain' : 'fill';
    wrapper.appendChild(img);
    layer.appendChild(wrapper);

    const id = nextImageId++;
    let marker: IMarker | null = null;
    let markerDisposable: IDisposable | null = null;
    if (bufferType === 'normal') {
      marker = terminal.registerMarker(0);
      markerDisposable = marker.onDispose(() => {
        removeItermImage(id);
      });
    }

    itermImages.set(id, {
      id,
      bufferType,
      marker,
      altRow: activeBuffer.cursorY,
      col,
      cols,
      rows,
      preserveAspectRatio: params.preserveAspectRatio,
      objectUrl,
      wrapper,
      markerDisposable,
    });

    layoutImages();
  }

  function sendKittyReply(id: number | undefined, ok: boolean, message: string, quiet: number): void {
    if (quiet === 2) return;
    if (quiet === 1 && ok) return;
    const idPrefix = id !== undefined && id > 0 ? `i=${id}` : '';
    const status = ok ? 'OK' : message;
    writeToPty(`\x1b_G${idPrefix};${status}\x1b\\`);
  }

  function finalizeKittyTransmission(params: Record<string, string>, base64Payload: string): void {
    const id = Number(params.i ?? params.I ?? 0);
    const quiet = Number(params.q ?? 0);
    const format = Number(params.f ?? 32);
    const cols = Number(params.c ?? 0);
    const rows = Number(params.r ?? 0);
    const medium = params.t ?? 'd';

    if (medium !== 'd') {
      sendKittyReply(id || undefined, false, 'ENOSYS:direct transmission only', quiet);
      return;
    }

    let bytes = decodeBase64ToBytes(base64Payload);
    if (!bytes || bytes.length === 0) {
      sendKittyReply(id || undefined, false, 'EINVAL:empty payload', quiet);
      return;
    }

    if (params.o === 'z') {
      try {
        bytes = inflate(bytes);
      } catch {
        sendKittyReply(id || undefined, false, 'EINVAL:invalid zlib data', quiet);
        return;
      }
    }

    let objectUrl: string | null = null;
    if (format === 100) {
      const mimeType = detectImageMimeType(bytes);
      const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mimeType });
      objectUrl = URL.createObjectURL(blob);
    } else if (format === 32 || format === 24) {
      const width = Number(params.s ?? 0);
      const height = Number(params.v ?? 0);
      objectUrl = encodeRawPixelsToDataUrl(bytes, width, height, format === 32 ? 4 : 3);
    }

    if (!objectUrl) {
      sendKittyReply(id || undefined, false, 'EINVAL:unsupported image format', quiet);
      return;
    }

    const layer = ensureLayer();
    if (!layer) {
      revokeIfBlobUrl(objectUrl);
      return;
    }

    const imageId = id > 0 ? id : nextImageId++;
    if (kittyImages.has(imageId)) {
      removeKittyImage(imageId);
    }
    while (kittyImages.size >= MAX_RETAINED_IMAGES) {
      const oldestKey = kittyImages.keys().next().value as number | undefined;
      if (oldestKey === undefined) break;
      removeKittyImage(oldestKey);
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'desktop-terminal-inline-image';
    wrapper.style.display = 'none';

    const img = document.createElement('img');
    img.src = objectUrl;
    img.alt = '';
    img.draggable = false;
    img.style.objectFit = 'contain';
    wrapper.appendChild(img);
    layer.appendChild(wrapper);

    kittyImages.set(imageId, {
      id: imageId,
      cols: Number.isFinite(cols) && cols > 0 ? cols : 0,
      rows: Number.isFinite(rows) && rows > 0 ? rows : 0,
      objectUrl,
      wrapper,
    });

    sendKittyReply(imageId, true, 'OK', quiet);
    scheduleLayout();
  }

  function handleKittyApc(body: string): void {
    const { params, payload } = parseKittyCommand(body);

    // Continuation of a chunked transmission (m=1 ... m=0)
    if (activeKittyTransfer) {
      const more = params.m === '1';
      if (payload) {
        if (activeKittyTransfer.totalLength + payload.length <= MAX_BASE64_CHARS) {
          activeKittyTransfer.chunks.push(payload);
          activeKittyTransfer.totalLength += payload.length;
        } else {
          activeKittyTransfer = null;
          return;
        }
      }
      if (!more) {
        const completed = activeKittyTransfer;
        activeKittyTransfer = null;
        finalizeKittyTransmission(completed.params, completed.chunks.join(''));
      }
      return;
    }

    const action = params.a ?? 't';
    const quiet = Number(params.q ?? 0);

    // Query support (a=q)
    if (action === 'q') {
      const id = Number(params.i ?? 0) || undefined;
      const medium = params.t ?? 'd';
      if (medium === 'd') {
        sendKittyReply(id, true, 'OK', 0);
      } else {
        sendKittyReply(id, false, 'ENOSYS:direct transmission only', quiet);
      }
      return;
    }

    // Delete images (a=d)
    if (action === 'd') {
      const deleteTarget = params.d ?? 'a';
      if (deleteTarget === 'a' || deleteTarget === 'A') {
        clearAllKittyImages();
      } else if (deleteTarget === 'i' || deleteTarget === 'I') {
        const id = Number(params.i ?? 0);
        if (id > 0) removeKittyImage(id);
      }
      return;
    }

    // Virtual placement update (a=p)
    if (action === 'p') {
      const id = Number(params.i ?? 0);
      const existing = id > 0 ? kittyImages.get(id) : undefined;
      if (existing) {
        const cols = Number(params.c ?? 0);
        const rows = Number(params.r ?? 0);
        if (Number.isFinite(cols) && cols > 0) existing.cols = cols;
        if (Number.isFinite(rows) && rows > 0) existing.rows = rows;
        scheduleLayout();
      }
      sendKittyReply(id || undefined, Boolean(existing), 'ENOENT:unknown image', quiet);
      return;
    }

    // Transmit / Transmit+Display (a=t / a=T)
    if (action === 't' || action === 'T') {
      const more = params.m === '1';
      if (more) {
        activeKittyTransfer = {
          params,
          chunks: payload ? [payload] : [],
          totalLength: payload.length,
        };
      } else {
        finalizeKittyTransmission(params, payload);
      }
    }
  }

  // 1. XTVERSION query (CSI > q / CSI > 0 q) -> identify as Ghostty so Claude Code enables
  //    Kitty Graphics Protocol with Unicode placeholders (`U=1`).
  //    CSI 14/16/18 t cell/window size queries are handled natively by xterm.js `windowOptions`.
  disposables.push(
    terminal.parser.registerCsiHandler({ prefix: '>', final: 'q' }, (params) => {
      const first = params.length === 0 ? 0 : params[0];
      if (first === 0) {
        writeToPty(XTVERSION_GHOSTTY_REPLY);
        return true;
      }
      return false;
    }),
  );

  // 2. Observe ED (CSI 2 J / CSI 3 J) and RIS (ESC c) without consuming them
  disposables.push(
    terminal.parser.registerCsiHandler({ final: 'J' }, (params) => {
      const mode = params.length === 0 ? 0 : params[0];
      if (mode === 2) clearVisibleItermImages();
      else if (mode === 3) clearItermImagesForBuffer('normal');
      return false;
    }),
  );
  disposables.push(
    terminal.parser.registerEscHandler({ final: 'c' }, () => {
      clearAllImages();
      return false;
    }),
  );

  // 3. iTerm2 Inline Image Protocol (OSC 1337)
  disposables.push(
    terminal.parser.registerOscHandler(1337, (data) => {
      if (data.startsWith('File=')) {
        const rest = data.slice(5);
        const colonIdx = rest.indexOf(':');
        if (colonIdx < 0) return true;
        const params = parseItermImageParams(rest.slice(0, colonIdx));
        const base64 = rest.slice(colonIdx + 1);
        renderItermImage(params, base64);
        return true;
      }
      if (data.startsWith('MultipartFile=')) {
        const params = parseItermImageParams(data.slice('MultipartFile='.length));
        activeMultipart = params.inline ? { params, chunks: [], totalLength: 0 } : null;
        return true;
      }
      if (data.startsWith('FilePart=')) {
        if (activeMultipart) {
          const chunk = data.slice('FilePart='.length);
          if (activeMultipart.totalLength + chunk.length <= MAX_BASE64_CHARS) {
            activeMultipart.chunks.push(chunk);
            activeMultipart.totalLength += chunk.length;
          } else {
            activeMultipart = null;
          }
        }
        return true;
      }
      if (data === 'FileEnd') {
        if (activeMultipart) {
          const transfer = activeMultipart;
          activeMultipart = null;
          renderItermImage(transfer.params, transfer.chunks.join(''));
        }
        return true;
      }
      return false;
    }),
  );

  // 4. Keep overlay synchronized with viewport scroll, render, resize, and buffer switches
  disposables.push(terminal.onScroll(scheduleLayout));
  disposables.push(terminal.onRender((event) => {
    hideKittyPlaceholderGlyphs(event?.start, event?.end);
    scheduleLayout();
  }));
  disposables.push(terminal.onResize(scheduleLayout));
  disposables.push(terminal.onWriteParsed(scheduleLayout));

  return {
    processPtyData(data: string): string {
      sawPtyData = true;
      if (!sawKittyPlaceholder && data.includes(KITTY_PLACEHOLDER_CHAR)) {
        sawKittyPlaceholder = true;
      }
      return kittyExtractor.feed(data, handleKittyApc);
    },
    relayout(): void {
      layoutImages();
    },
    dispose(): void {
      if (layoutRaf !== null) {
        cancelAnimationFrame(layoutRaf);
        layoutRaf = null;
      }
      for (const d of disposables) d.dispose();
      disposables.length = 0;
      clearAllImages();
      layerEl?.remove();
      layerEl = null;
    },
  };
}
