/**
 * Watermark rendering.
 *
 * Paints a watermark as a full-page layer that sits behind the body content
 * (matching MS Word, where the watermark is page-positioned and shows through
 * the transparent text area). Owns `renderWatermarkLayer`, called by
 * `renderPage` once per page.
 *
 * The VML `v:textpath` is approximated with a CSS-rotated text element rather
 * than true text-on-a-path — visually equivalent for Word's standard straight
 * diagonal/horizontal watermarks and far simpler.
 */

import type {
  Watermark,
  TextWatermark,
  TextWatermarkStamp,
  PictureWatermark,
} from '../types/document';
import type { Page } from '../layout-engine/types';
import { resolveFontFamily } from '../utils/fontResolver';

/** Class name on the watermark layer (stable for queries/tests). */
export const WATERMARK_LAYER_CLASS = 'layout-watermark-layer';

/**
 * Estimate a font size (px) so the text spans most of the available width.
 * Word auto-sizes the WordArt box to roughly fill the margin width; we
 * approximate using an average glyph advance of ~0.62em.
 * For multiline stamps, size against the longest line.
 */
function autoFontSizePx(text: string, availableWidthPx: number): number {
  const longest = Math.max(
    ...text.split(/\r?\n/).map((line) => line.trim().length || 1),
    1,
  );
  const size = availableWidthPx / (longest * 0.62);
  // Clamp to a sane range so a 1-char watermark doesn't fill the whole page.
  return Math.max(24, Math.min(size, 180));
}

function resolveRotationDeg(wm: TextWatermark, stamp?: TextWatermarkStamp): number {
  if (stamp && Number.isFinite(stamp.rotationDeg)) return stamp.rotationDeg;
  if (wm.rotationDeg !== undefined && Number.isFinite(wm.rotationDeg)) return wm.rotationDeg;
  return wm.layout === 'diagonal' ? -45 : 0;
}

function paintTextStamp(
  wm: TextWatermark,
  page: Page,
  doc: Document,
  stamp: TextWatermarkStamp | undefined,
  centered: boolean,
): HTMLElement {
  const el = doc.createElement('div');
  el.style.position = 'absolute';
  el.style.whiteSpace = 'pre';
  el.style.textAlign = 'center';
  el.style.fontWeight = 'bold';
  el.style.color = wm.color;
  el.style.fontFamily = resolveFontFamily(wm.font).cssFallback;
  el.style.userSelect = 'none';
  el.style.pointerEvents = 'none';

  const text = stamp?.text ?? wm.text;
  const boxWidth = stamp?.width
    ?? (page.size.w - page.margins.left - page.margins.right);
  const targetWidth = Math.abs(resolveRotationDeg(wm, stamp)) > 5 ? boxWidth * 1.15 : boxWidth;
  const fontSizePx =
    wm.fontSize !== undefined ? (wm.fontSize * 96) / 72 : autoFontSizePx(text, targetWidth);
  el.style.fontSize = `${fontSizePx}px`;
  el.style.lineHeight = '1.15';

  // Word's semitransparent watermark renders at ~50% opacity; opaque text still
  // sits a touch back from full strength so body text stays readable.
  el.style.opacity = wm.semitransparent ? '0.5' : '0.85';

  const rotate = resolveRotationDeg(wm, stamp);
  if (centered) {
    el.style.top = '50%';
    el.style.left = '50%';
    el.style.transform = `translate(-50%, -50%) rotate(${rotate}deg)`;
  } else if (stamp) {
    // VML margin-left/top are the shape's top-left; rotate around the box center.
    el.style.left = `${stamp.x}px`;
    el.style.top = `${stamp.y}px`;
    el.style.width = `${stamp.width}px`;
    el.style.height = `${stamp.height}px`;
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'center';
    el.style.transform = `rotate(${rotate}deg)`;
    el.style.transformOrigin = 'center center';
  }
  el.style.transformOrigin = 'center center';

  el.textContent = text;
  return el;
}

function renderTextWatermark(wm: TextWatermark, page: Page, doc: Document): HTMLElement {
  const wrap = doc.createElement('div');
  wrap.style.position = 'absolute';
  wrap.style.inset = '0';

  const stamps = wm.stamps;
  if (stamps && stamps.length > 0) {
    for (const stamp of stamps) {
      wrap.appendChild(paintTextStamp(wm, page, doc, stamp, false));
    }
    return wrap;
  }

  wrap.appendChild(paintTextStamp(wm, page, doc, undefined, true));
  return wrap;
}

function paintPictureStamp(
  wm: PictureWatermark,
  doc: Document,
  src: string,
  opts: {
    x?: number;
    y?: number;
    widthPx: number;
    heightPx?: number;
    rotationDeg: number;
    centered: boolean;
  },
): HTMLImageElement {
  const img = doc.createElement('img');
  img.src = src;
  img.alt = '';
  img.style.position = 'absolute';
  img.style.userSelect = 'none';
  img.style.pointerEvents = 'none';
  img.style.width = `${opts.widthPx * (wm.scale || 1)}px`;
  if (opts.heightPx != null) {
    img.style.height = `${opts.heightPx * (wm.scale || 1)}px`;
  } else {
    img.style.height = 'auto';
  }

  // Word "Washout" lightens the image and lowers contrast so text stays legible.
  if (wm.washout) {
    img.style.opacity = '0.5';
    img.style.filter = 'brightness(1.4) contrast(0.4)';
  }

  const rotate = opts.rotationDeg;
  if (opts.centered) {
    img.style.top = '50%';
    img.style.left = '50%';
    img.style.transform =
      Math.abs(rotate) > 0.01
        ? `translate(-50%, -50%) rotate(${rotate}deg)`
        : 'translate(-50%, -50%)';
  } else {
    img.style.left = `${opts.x ?? 0}px`;
    img.style.top = `${opts.y ?? 0}px`;
    img.style.transform = Math.abs(rotate) > 0.01 ? `rotate(${rotate}deg)` : '';
    img.style.transformOrigin = 'center center';
  }
  return img;
}

function renderPictureWatermark(
  wm: PictureWatermark,
  page: Page,
  doc: Document
): HTMLElement | null {
  const stamps = wm.stamps;
  if (stamps && stamps.length > 0) {
    const wrap = doc.createElement('div');
    wrap.style.position = 'absolute';
    wrap.style.inset = '0';
    let painted = 0;
    for (const stamp of stamps) {
      const src = stamp.dataUrl ?? wm.dataUrl;
      if (!src) continue;
      wrap.appendChild(
        paintPictureStamp(wm, doc, src, {
          x: stamp.x,
          y: stamp.y,
          widthPx: stamp.width,
          heightPx: stamp.height,
          rotationDeg: stamp.rotationDeg,
          centered: false,
        }),
      );
      painted += 1;
    }
    return painted > 0 ? wrap : null;
  }

  if (!wm.dataUrl) return null;

  const contentWidth = page.size.w - page.margins.left - page.margins.right;
  const naturalWidthPx =
    wm.widthEmu !== undefined ? wm.widthEmu / (914400 / 96) : contentWidth * 0.75;
  return paintPictureStamp(wm, doc, wm.dataUrl, {
    widthPx: naturalWidthPx,
    rotationDeg: wm.rotationDeg ?? 0,
    centered: true,
  });
}

/**
 * Build a full-page, behind-content watermark layer for a page.
 *
 * @returns The layer element, or null when nothing renders (e.g. an unresolved
 *   picture watermark).
 */
export function renderWatermarkLayer(
  watermark: Watermark,
  page: Page,
  doc: Document = document
): HTMLElement | null {
  const inner =
    watermark.kind === 'text'
      ? renderTextWatermark(watermark, page, doc)
      : renderPictureWatermark(watermark, page, doc);
  if (!inner) return null;

  const layer = doc.createElement('div');
  layer.className = WATERMARK_LAYER_CLASS;
  layer.setAttribute('aria-hidden', 'true');
  layer.style.position = 'absolute';
  layer.style.inset = '0';
  layer.style.overflow = 'hidden';
  layer.style.pointerEvents = 'none';
  // Above the white page background, below the body content (appended first).
  layer.style.zIndex = '0';
  layer.appendChild(inner);
  return layer;
}
