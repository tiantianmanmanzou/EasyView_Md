// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IDisposable, IMarker, Terminal } from '@xterm/xterm';
import {
  attachTerminalInlineImages,
  decodeBase64ToBytes,
  detectImageMimeType,
  KittyGraphicsStreamExtractor,
  parseItermImageParams,
  parseKittyCommand,
  parseNaturalImageSize,
  resolveImageCellSize,
} from './terminalInlineImages';

// Minimal valid 2x3 PNG header (8-byte sig + IHDR length/type/width=2/height=3)
const TINY_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x02, // width = 2
  0x00, 0x00, 0x00, 0x03, // height = 3
  0x08, 0x02, 0x00, 0x00, 0x00,
]);
const TINY_PNG_BASE64 = Buffer.from(TINY_PNG_BYTES).toString('base64');

interface FakeCell {
  chars: string;
  fg: number;
  isDefault: boolean;
}

function createFakeTerminal(cols = 80, rows = 24) {
  const root = document.createElement('div');
  const screen = document.createElement('div');
  screen.className = 'xterm-screen';
  vi.spyOn(screen, 'getBoundingClientRect').mockReturnValue({
    width: cols * 8,
    height: rows * 16,
    top: 0,
    left: 0,
    right: cols * 8,
    bottom: rows * 16,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  root.appendChild(screen);
  document.body.appendChild(root);

  const csiHandlers: Array<{ prefix?: string; final: string; cb: (params: number[]) => boolean }> = [];
  const escHandlers: Array<{ final: string; cb: () => boolean }> = [];
  const oscHandlers = new Map<number, (data: string) => boolean>();
  const scrollListeners: Array<() => void> = [];
  const renderListeners: Array<() => void> = [];
  const resizeListeners: Array<() => void> = [];
  const writeParsedListeners: Array<() => void> = [];
  const grid = new Map<string, FakeCell>();

  const bufferState = {
    type: 'normal' as 'normal' | 'alternate',
    baseY: 0,
    viewportY: 0,
    cursorX: 0,
    cursorY: 0,
    getLine(lineIndex: number) {
      return {
        getCell(colIndex: number) {
          const cell = grid.get(`${lineIndex}:${colIndex}`);
          return {
            getChars: () => cell?.chars ?? '',
            getFgColor: () => cell?.fg ?? 0,
            isFgDefault: () => cell ? cell.isDefault : true,
          };
        },
      };
    },
  };

  let nextMarkerId = 1;
  const markers: Array<{ line: number; isDisposed: boolean; disposeListeners: Array<() => void> }> = [];
  const noopDisposable: IDisposable = { dispose: () => {} };

  const cellSize = { width: 8, height: 16 };
  const terminal = {
    cols,
    rows,
    element: root,
    options: { fontSize: 13, lineHeight: 1.25 },
    _core: { _renderService: { dimensions: { css: { cell: cellSize } } } },
    buffer: {
      get active() {
        return bufferState;
      },
    },
    parser: {
      registerCsiHandler(id: { prefix?: string; final: string }, cb: (params: number[]) => boolean) {
        csiHandlers.push({ prefix: id.prefix, final: id.final, cb });
        return noopDisposable;
      },
      registerEscHandler(id: { final: string }, cb: () => boolean) {
        escHandlers.push({ final: id.final, cb });
        return noopDisposable;
      },
      registerOscHandler(ident: number, cb: (data: string) => boolean) {
        oscHandlers.set(ident, cb);
        return noopDisposable;
      },
    },
    registerMarker(offset = 0): IMarker {
      const m = {
        id: nextMarkerId++,
        line: bufferState.baseY + bufferState.cursorY + offset,
        isDisposed: false,
        disposeListeners: [] as Array<() => void>,
        onDispose(cb: () => void) {
          m.disposeListeners.push(cb);
          return noopDisposable;
        },
        dispose() {
          if (m.isDisposed) return;
          m.isDisposed = true;
          m.line = -1;
          for (const cb of m.disposeListeners) cb();
        },
      };
      markers.push(m);
      return m as unknown as IMarker;
    },
    onScroll(cb: () => void) { scrollListeners.push(cb); return noopDisposable; },
    onRender(cb: () => void) { renderListeners.push(cb); return noopDisposable; },
    onResize(cb: () => void) { resizeListeners.push(cb); return noopDisposable; },
    onWriteParsed(cb: () => void) { writeParsedListeners.push(cb); return noopDisposable; },
  } as unknown as Terminal;

  return {
    terminal,
    root,
    screen,
    bufferState,
    markers,
    cellSize,
    setPlaceholderRect(startRow: number, startCol: number, widthCols: number, heightRows: number, imageId: number) {
      for (let r = 0; r < heightRows; r++) {
        for (let c = 0; c < widthCols; c++) {
          grid.set(`${startRow + r}:${startCol + c}`, {
            chars: '\u{10eeee}\u0305',
            fg: imageId,
            isDefault: false,
          });
        }
      }
    },
    clearGrid() {
      grid.clear();
    },
    triggerCsi(prefix: string | undefined, final: string, params: number[]) {
      for (const h of csiHandlers) {
        if (h.prefix === prefix && h.final === final) {
          if (h.cb(params)) return true;
        }
      }
      return false;
    },
    triggerOsc(ident: number, data: string) {
      return oscHandlers.get(ident)?.(data) ?? false;
    },
    triggerRender() {
      for (const cb of renderListeners) cb();
    },
  };
}

describe('terminalInlineImages pure helpers', () => {
  it('parses iTerm2 OSC 1337 File parameters including doNotMoveCursor', () => {
    const parsed = parseItermImageParams('inline=1;size=1234;width=30;height=12;preserveAspectRatio=1;doNotMoveCursor=1');
    expect(parsed).toEqual({
      inline: true,
      size: 1234,
      width: '30',
      height: '12',
      preserveAspectRatio: true,
      doNotMoveCursor: true,
      name: undefined,
    });
  });

  it('parses Kitty Graphics APC commands and extracts across split PTY chunks', () => {
    expect(parseKittyCommand('a=T,U=1,q=2,i=42,c=20,r=6,f=100;AAAA')).toEqual({
      params: { a: 'T', U: '1', q: '2', i: '42', c: '20', r: '6', f: '100' },
      payload: 'AAAA',
    });

    const extractor = new KittyGraphicsStreamExtractor();
    const apcs: string[] = [];
    const part1 = extractor.feed('hello\x1b_Gi=31,a=q,t=d;AA', (b) => apcs.push(b));
    const part2 = extractor.feed('AA\x1b\\world\x1b[32mok\x1b[0m', (b) => apcs.push(b));
    expect(part1 + part2).toBe('helloworld\x1b[32mok\x1b[0m');
    expect(apcs).toEqual(['i=31,a=q,t=d;AAAA']);
  });

  it('detects MIME types and natural dimensions for PNG and GIF', () => {
    expect(detectImageMimeType(TINY_PNG_BYTES)).toBe('image/png');
    expect(parseNaturalImageSize(TINY_PNG_BYTES)).toEqual({ width: 2, height: 3 });

    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00]);
    expect(detectImageMimeType(gif)).toBe('image/gif');
    expect(parseNaturalImageSize(gif)).toEqual({ width: 320, height: 240 });
  });

  it('decodes base64 cleanly and rejects empty input', () => {
    expect(decodeBase64ToBytes('')).toBeNull();
    expect(decodeBase64ToBytes(TINY_PNG_BASE64)).toEqual(TINY_PNG_BYTES);
  });

  it('resolves cell dimensions across cells, px, %, and auto', () => {
    expect(resolveImageCellSize({
      widthSpec: '20',
      heightSpec: '8',
      naturalSize: { width: 400, height: 200 },
      cellWidth: 8,
      cellHeight: 16,
      terminalCols: 80,
      terminalRows: 24,
    })).toEqual({ cols: 20, rows: 8 });

    expect(resolveImageCellSize({
      widthSpec: '160px',
      heightSpec: 'auto',
      naturalSize: { width: 320, height: 160 },
      cellWidth: 8,
      cellHeight: 16,
      terminalCols: 80,
      terminalRows: 24,
    })).toEqual({ cols: 20, rows: 5 });

    expect(resolveImageCellSize({
      widthSpec: '50%',
      heightSpec: '25%',
      naturalSize: null,
      cellWidth: 8,
      cellHeight: 16,
      terminalCols: 80,
      terminalRows: 24,
    })).toEqual({ cols: 40, rows: 6 });
  });
});

describe('attachTerminalInlineImages', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  it('answers XTVERSION as ghostty and Kitty graphics probe so Claude Code enables Kitty Unicode placeholders', () => {
    const fake = createFakeTerminal(80, 24);
    const written: string[] = [];
    const addon = attachTerminalInlineImages({
      terminal: fake.terminal,
      writeToPty: (data) => written.push(data),
    });

    expect(fake.triggerCsi('>', 'q', [0])).toBe(true);
    expect(written[0]).toBe('\x1bP>|ghostty 1.1.0\x1b\\');

    // Direct Kitty probe -> OK; file Kitty probe -> ENOSYS (forces direct base64 bytes)
    const remainder = addon.processPtyData(
      '\x1b_Gi=31,s=1,v=1,a=q,t=d,f=24;AAAA\x1b\\\x1b_Gi=32,s=1,v=1,a=q,t=f,f=32;AAAA\x1b\\after',
    );
    expect(remainder).toBe('after');
    expect(written[1]).toBe('\x1b_Gi=31;OK\x1b\\');
    expect(written[2]).toContain('\x1b_Gi=32;ENOSYS:');

    addon.dispose();
  });

  it('transmits chunked Kitty PNG images, positions over U+10EEEE placeholders, and cleans up on a=d', () => {
    const fake = createFakeTerminal(80, 24);
    let urlCounter = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:kitty-${++urlCounter}`);
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });

    const addon = attachTerminalInlineImages({
      terminal: fake.terminal,
      writeToPty: () => {},
    });

    const half = Math.floor(TINY_PNG_BASE64.length / 2);
    addon.processPtyData(
      `\x1b_Ga=T,U=1,q=2,i=7,c=24,r=8,f=100,t=d,m=1;${TINY_PNG_BASE64.slice(0, half)}\x1b\\`
      + `\x1b_Gm=0;${TINY_PNG_BASE64.slice(half)}\x1b\\`,
    );

    // Place U+10EEEE cells at row=3, col=2, size 24x8 with fg=7
    fake.setPlaceholderRect(3, 2, 24, 8, 7);
    fake.triggerRender();

    const nodes = fake.screen.querySelectorAll<HTMLDivElement>('.desktop-terminal-inline-image');
    expect(nodes.length).toBe(1);
    expect(nodes[0].style.display).toBe('block');
    expect(nodes[0].style.left).toBe('16px');
    expect(nodes[0].style.top).toBe('48px');
    expect(nodes[0].style.width).toBe('192px');
    expect(nodes[0].style.height).toBe('128px');

    // Delete by id revokes Object URL and removes DOM element
    addon.processPtyData('\x1b_Ga=d,d=i,i=7,q=2\x1b\\');
    expect(fake.screen.querySelectorAll('.desktop-terminal-inline-image').length).toBe(0);
    expect(revokeUrl).toHaveBeenCalledWith('blob:kitty-1');

    addon.dispose();
  });

  it('hides U+10EEEE Kitty placeholder spans in .xterm-rows without affecting adjacent border spans', () => {
    const fake = createFakeTerminal(80, 24);
    const rowsEl = document.createElement('div');
    rowsEl.className = 'xterm-rows';
    const rowEl = document.createElement('div');

    const leftBorder = document.createElement('span');
    leftBorder.textContent = '│ ';
    const placeholderSpan = document.createElement('span');
    placeholderSpan.textContent = '\u{10eeee}\u0305\u{10eeee}\u{10eeee}';
    placeholderSpan.style.color = '#d946ef';
    const rightBorder = document.createElement('span');
    rightBorder.textContent = '│';

    rowEl.append(leftBorder, placeholderSpan, rightBorder);
    rowsEl.appendChild(rowEl);
    fake.screen.appendChild(rowsEl);

    const addon = attachTerminalInlineImages({
      terminal: fake.terminal,
      writeToPty: () => {},
    });

    fake.triggerRender();

    expect(placeholderSpan.style.color).toBe('transparent');
    expect(placeholderSpan.style.opacity).toBe('0');
    expect(leftBorder.style.opacity).toBe('');
    expect(rightBorder.style.opacity).toBe('');

    addon.dispose();
  });

  it('renders single-shot and multipart OSC 1337 images, deduplicates redraws, and revokes URLs on dispose', () => {
    const fake = createFakeTerminal(80, 24);
    let urlCounter = 0;
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:test-${++urlCounter}`);
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const addon = attachTerminalInlineImages({
      terminal: fake.terminal,
      writeToPty: () => {},
    });

    fake.bufferState.cursorX = 4;
    fake.bufferState.cursorY = 2;
    expect(fake.triggerOsc(1337, `File=inline=1;width=20;height=6;doNotMoveCursor=1:${TINY_PNG_BASE64}`)).toBe(true);

    let nodes = fake.screen.querySelectorAll<HTMLDivElement>('.desktop-terminal-inline-image');
    expect(nodes.length).toBe(1);
    expect(nodes[0].style.left).toBe('32px');
    expect(nodes[0].style.top).toBe('32px');
    expect(nodes[0].style.width).toBe('160px');
    expect(nodes[0].style.height).toBe('96px');

    // Redraw at the exact same slot replaces instead of stacking
    expect(fake.triggerOsc(1337, `File=inline=1;width=20;height=6;doNotMoveCursor=1:${TINY_PNG_BASE64}`)).toBe(true);
    nodes = fake.screen.querySelectorAll<HTMLDivElement>('.desktop-terminal-inline-image');
    expect(nodes.length).toBe(1);
    expect(revokeUrl).toHaveBeenCalledWith('blob:test-1');

    // Multipart image at (col=26, row=2)
    fake.bufferState.cursorX = 26;
    fake.bufferState.cursorY = 2;
    const half = Math.floor(TINY_PNG_BASE64.length / 2);
    expect(fake.triggerOsc(1337, 'MultipartFile=inline=1;width=20;height=6;doNotMoveCursor=1')).toBe(true);
    expect(fake.triggerOsc(1337, `FilePart=${TINY_PNG_BASE64.slice(0, half)}`)).toBe(true);
    expect(fake.triggerOsc(1337, `FilePart=${TINY_PNG_BASE64.slice(half)}`)).toBe(true);
    expect(fake.triggerOsc(1337, 'FileEnd')).toBe(true);

    nodes = fake.screen.querySelectorAll<HTMLDivElement>('.desktop-terminal-inline-image');
    expect(nodes.length).toBe(2);
    expect(createUrl).toHaveBeenCalledTimes(3);

    fake.triggerCsi(undefined, 'J', [2]);
    expect(fake.screen.querySelectorAll('.desktop-terminal-inline-image').length).toBe(0);
    expect(revokeUrl).toHaveBeenCalledTimes(3);

    addon.dispose();
  });

  it('places images from xterm render cell size and relayouts after the cell size changes', () => {
    const fake = createFakeTerminal(80, 24);
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:relayout');
    vi.spyOn(fake.screen, 'getBoundingClientRect').mockReturnValue({
      width: 8000,
      height: 8000,
      top: 0,
      left: 0,
      right: 8000,
      bottom: 8000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const addon = attachTerminalInlineImages({
      terminal: fake.terminal,
      writeToPty: () => {},
    });

    fake.bufferState.cursorX = 2;
    fake.bufferState.cursorY = 1;
    expect(fake.triggerOsc(1337, `File=inline=1;width=4;height=2;doNotMoveCursor=1:${TINY_PNG_BASE64}`)).toBe(true);
    let nodes = fake.screen.querySelectorAll<HTMLDivElement>('.desktop-terminal-inline-image');
    expect(nodes[0].style.left).toBe('16px');
    expect(nodes[0].style.top).toBe('16px');
    expect(nodes[0].style.width).toBe('32px');
    expect(nodes[0].style.height).toBe('32px');

    fake.cellSize.width = 10;
    fake.cellSize.height = 20;
    addon.relayout();
    nodes = fake.screen.querySelectorAll<HTMLDivElement>('.desktop-terminal-inline-image');
    expect(nodes[0].style.left).toBe('20px');
    expect(nodes[0].style.top).toBe('20px');
    expect(nodes[0].style.width).toBe('40px');
    expect(nodes[0].style.height).toBe('40px');

    addon.dispose();
  });
});
