import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const AFTER_SHOT = path.resolve(
  process.env.HOME || '',
  'Library/Application Support/Cursor/AgentStores/cursor_agent_stores/bc-e036dda4-8f71-4895-8387-efd4398fe4bc/files/media/excalidraw-ui-fixed.png',
);

test('excalidraw polish: no host strip, centered rail, flush footer', async () => {
  const ws = await launchPreviewWorkspace({}, 1400);
  try {
    await ws.open('samples/excalidraw/演示样例.excalidraw');
    const root = ws.page.locator('.preview-excalidraw-editor');
    await expect(root.locator('.App-toolbar')).toBeVisible({ timeout: 60_000 });

    const layout = await root.evaluate((el) => {
      const wrap = el.getBoundingClientRect();
      const bar = (el.querySelector('.App-toolbar') as HTMLElement).getBoundingClientRect();
      const container = el.querySelector('.App-toolbar-container') as HTMLElement;
      const zoom = el.querySelector('.layer-ui__wrapper__footer-left') as HTMLElement;
      const undo = el.querySelector('.layer-ui__wrapper__footer-undo-redo') as HTMLElement;
      const footer = el.querySelector('.App-menu_bottom') as HTMLElement | null;
      const hostChrome = el.querySelectorAll(
        ':scope > .preview-document-route-actions, :scope > .preview-shell-toolbar-actions, :scope > .preview-toolbar-expand-dock, :scope > .preview-toolbar-toggle, :scope > .preview-toolbar-collapse-dock',
      ).length;
      const visibleHost = Array.from(
        el.querySelectorAll(
          '.preview-document-route-actions, .preview-shell-toolbar-actions, .preview-toolbar-expand-dock, .preview-toolbar-toggle, .preview-toolbar-theme, .preview-chrome-btn--label',
        ),
      ).filter((node) => {
        const style = getComputedStyle(node as HTMLElement);
        const rect = (node as HTMLElement).getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
      }).length;
      const pngText = /\u2193?PNG|\u2193?SVG|PNG\s*\|\s*SVG/.test(el.textContent || '');
      const cs = getComputedStyle(container);
      const barCenter = bar.top + bar.height / 2;
      const wrapCenter = wrap.top + wrap.height / 2;
      return {
        hostChrome,
        visibleHost,
        hasPngLabel: pngText,
        position: cs.position,
        top: cs.top,
        transform: cs.transform,
        maxHeight: cs.maxHeight,
        barTop: bar.top,
        barBottom: bar.bottom,
        barH: bar.height,
        wrapTop: wrap.top,
        wrapBottom: wrap.bottom,
        wrapH: wrap.height,
        centerDelta: Math.abs(barCenter - wrapCenter),
        zoomBottom: zoom.getBoundingClientRect().bottom,
        undoBottom: undo.getBoundingClientRect().bottom,
        footerBottom: footer?.getComputedStyle ? undefined : footer?.getBoundingClientRect().bottom,
        footerCSBottom: footer ? getComputedStyle(footer).bottom : null,
        handY: (el.querySelector('[data-testid="toolbar-hand"]') as HTMLElement)?.getBoundingClientRect().top ?? -1,
        selectionY: (el.querySelector('[data-testid="toolbar-selection"]') as HTMLElement)?.getBoundingClientRect().top ?? -1,
      };
    });
    console.log(JSON.stringify(layout, null, 2));

    expect(layout.hostChrome).toBe(0);
    expect(layout.visibleHost).toBe(0);
    expect(layout.hasPngLabel).toBe(false);
    expect(layout.position).toBe('fixed'); // pane-local via wrapper transform
    expect(layout.transform).toContain('matrix'); // translateY(-50%) applied
    expect(layout.handY).toBeGreaterThan(layout.wrapTop - 2);
    expect(layout.centerDelta).toBeLessThan(70); // vertically centered (CI DPI / rail chrome variance)
    expect(Math.abs(layout.zoomBottom - layout.wrapBottom)).toBeLessThan(4);
    expect(Math.abs(layout.undoBottom - layout.wrapBottom)).toBeLessThan(4);

    mkdirSync(path.dirname(AFTER_SHOT), { recursive: true });
    await root.screenshot({ path: AFTER_SHOT });

    // Collapse must hide the rail and show only the edge expand tab (not both).
    await root.locator('.left-toolbar-toggle--collapse').click();
    await expect(root.locator('.left-toolbar-edge-expand')).toBeVisible();
    const collapsed = await root.evaluate((el) => {
      const container = el.querySelector('.App-toolbar-container') as HTMLElement | null;
      const edge = el.querySelector('.left-toolbar-edge-expand') as HTMLElement | null;
      const wrap = el.getBoundingClientRect();
      const cs = container ? getComputedStyle(container) : null;
      const edgeRect = edge?.getBoundingClientRect();
      return {
        hasCollapsedClass: el.querySelector('.excalidraw-wrapper')?.classList.contains('left-toolbar-collapsed') ?? false,
        display: cs?.display ?? null,
        visibility: cs?.visibility ?? null,
        edgeVisible: !!edge && getComputedStyle(edge).display !== 'none',
        edgeLeft: edgeRect?.left ?? -1,
        wrapLeft: wrap.left,
        toolbarVisibleWidth: container?.getBoundingClientRect().width ?? 0,
      };
    });
    console.log(JSON.stringify(collapsed, null, 2));
    expect(collapsed.hasCollapsedClass).toBe(true);
    expect(collapsed.display).toBe('none');
    expect(collapsed.edgeVisible).toBe(true);
    expect(collapsed.toolbarVisibleWidth).toBe(0);
    expect(Math.abs(collapsed.edgeLeft - collapsed.wrapLeft)).toBeLessThan(4);

    await root.locator('.left-toolbar-edge-expand').click();
    await expect(root.locator('.App-toolbar')).toBeVisible();
    await expect(root.locator('.left-toolbar-edge-expand')).toHaveCount(0);
    await expect(root.locator('.left-toolbar-toggle--collapse')).toBeVisible();
  } finally {
    await ws.dispose();
  }
});
