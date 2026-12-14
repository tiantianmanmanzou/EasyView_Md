/** @vitest-environment happy-dom */
/** @vitest-environment-options {"settings":{"disableCSSFileLoading":true,"disableJavaScriptFileLoading":true,"handleDisabledFileLoadingAsSuccess":true}} */
import { describe, expect, test } from 'bun:test';
import { renderWatermarkLayer, WATERMARK_LAYER_CLASS } from '../renderWatermark';
import type { Page } from '../../layout-engine/types';
import type { TextWatermark, PictureWatermark } from '../../types/document';

/** Minimal DOM stub so bun can exercise CSS styles without happy-dom Window. */
function makeDoc(): Document {
  const createEl = (tag: string): HTMLElement => {
    const style: Record<string, string> = {};
    const children: HTMLElement[] = [];
    const el = {
      tagName: tag.toUpperCase(),
      style,
      children,
      className: '',
      textContent: '',
      src: '',
      alt: '',
      firstElementChild: null as HTMLElement | null,
      setAttribute() {},
      appendChild(child: HTMLElement) {
        children.push(child);
        if (!el.firstElementChild) el.firstElementChild = child;
        return child;
      },
      querySelector(sel: string) {
        if (sel.startsWith('.')) {
          const cls = sel.slice(1);
          const walk = (node: HTMLElement): HTMLElement | null => {
            if ((node as { className?: string }).className === cls) return node;
            for (const c of (node as { children?: HTMLElement[] }).children ?? []) {
              const hit = walk(c);
              if (hit) return hit;
            }
            return null;
          };
          return walk(el);
        }
        if (sel === 'img' || sel.endsWith(' img')) {
          const walk = (node: HTMLElement): HTMLElement | null => {
            if ((node as { tagName?: string }).tagName === 'IMG') return node;
            for (const c of (node as { children?: HTMLElement[] }).children ?? []) {
              const hit = walk(c);
              if (hit) return hit;
            }
            return null;
          };
          return walk(el);
        }
        return null;
      },
      querySelectorAll(sel: string) {
        const out: HTMLElement[] = [];
        const wantImg = sel === 'img' || sel.endsWith(' img');
        const walk = (node: HTMLElement) => {
          if (wantImg && (node as { tagName?: string }).tagName === 'IMG') out.push(node);
          for (const c of (node as { children?: HTMLElement[] }).children ?? []) walk(c);
        };
        walk(el);
        return out;
      },
    };
    return el as unknown as HTMLElement;
  };
  return { createElement: createEl } as unknown as Document;
}

function makePage(): Page {
  return {
    number: 1,
    fragments: [],
    margins: { top: 96, right: 96, bottom: 96, left: 96, header: 48, footer: 48 },
    size: { w: 816, h: 1056 },
  };
}

describe('renderWatermarkLayer', () => {
  test('paints a diagonal text watermark', () => {
    const document = makeDoc();
    const watermark: TextWatermark = {
      kind: 'text',
      text: 'CONFIDENTIAL',
      font: 'Calibri',
      color: '#C0C0C0',
      semitransparent: true,
      layout: 'diagonal',
    };
    const layer = renderWatermarkLayer(watermark, makePage(), document)!;
    expect(layer.className).toBe(WATERMARK_LAYER_CLASS);
    expect(layer.style.pointerEvents).toBe('none');
    const stamp = layer.firstElementChild?.firstElementChild as HTMLElement;
    expect(stamp.style.transform).toContain('rotate(-45deg)');
    expect(stamp.style.whiteSpace).toBe('pre');
    expect(stamp.textContent).toBe('CONFIDENTIAL');
  });

  test('horizontal text watermark is not rotated', () => {
    const document = makeDoc();
    const watermark: TextWatermark = {
      kind: 'text',
      text: 'DRAFT',
      font: 'Arial',
      color: '#FF0000',
      semitransparent: false,
      layout: 'horizontal',
    };
    const layer = renderWatermarkLayer(watermark, makePage(), document)!;
    const stamp = layer.firstElementChild!.firstElementChild as HTMLElement;
    expect(stamp.style.transform).toContain('rotate(0deg)');
  });

  test('uses exact rotationDeg and paints tiled text stamps', () => {
    const document = makeDoc();
    const watermark: TextWatermark = {
      kind: 'text',
      text: 'jiayafei@zj.cmcc\n2026年06月17日',
      font: 'Calibri',
      color: '#C0C0C0',
      semitransparent: true,
      layout: 'diagonal',
      rotationDeg: -20,
      stamps: [
        { text: 'a\nb', x: 40, y: 60, width: 120, height: 40, rotationDeg: -20 },
        { text: 'a\nb', x: 200, y: 160, width: 120, height: 40, rotationDeg: -20 },
      ],
    };
    const layer = renderWatermarkLayer(watermark, makePage(), document)!;
    const wrap = layer.firstElementChild!;
    expect(wrap.children.length).toBe(2);
    expect((wrap.children[0] as HTMLElement).style.transform).toContain('rotate(-20deg)');
    expect((wrap.children[0] as HTMLElement).style.whiteSpace).toBe('pre');
  });

  test('picture watermark renders an img with washout filter', () => {
    const document = makeDoc();
    const watermark: PictureWatermark = {
      kind: 'picture',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      scale: 1,
      washout: true,
    };
    const layer = renderWatermarkLayer(watermark, makePage(), document)!;
    const img = layer.querySelector('img') as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.style.filter).toContain('brightness');
  });

  test('paints tiled picture stamps with rotation', () => {
    const document = makeDoc();
    const watermark: PictureWatermark = {
      kind: 'picture',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      scale: 1,
      washout: false,
      rotationDeg: -20,
      stamps: [
        { x: -40, y: 66, width: 400, height: 160, rotationDeg: -20 },
        { x: 360, y: 266, width: 400, height: 160, rotationDeg: -20 },
      ],
    };
    const layer = renderWatermarkLayer(watermark, makePage(), document)!;
    const imgs = layer.querySelectorAll('img');
    expect(imgs.length).toBe(2);
    expect((imgs[0] as HTMLElement).style.transform).toContain('rotate(-20deg)');
    expect((imgs[0] as HTMLElement).style.left).toBe('-40px');
    expect((imgs[1] as HTMLElement).style.top).toBe('266px');
  });
});
