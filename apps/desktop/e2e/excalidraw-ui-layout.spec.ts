import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { launchPreviewWorkspace } from './support/previewWorkspace';

const AFTER_SHOT = path.resolve(
  process.env.HOME || '',
  'Library/Application Support/Cursor/AgentStores/cursor_agent_stores/bc-e036dda4-8f71-4895-8387-efd4398fe4bc/files/media/excalidraw-ui-fixed.png',
);

test('excalidraw polish: left vertical tools, edge expand/collapse, flush footer', async () => {
  const ws = await launchPreviewWorkspace({}, 1400);
  try {
    await ws.open('samples/excalidraw/演示样例.excalidraw');
    const root = ws.page.locator('.preview-excalidraw-editor');
    await expect(root.locator('.App-toolbar')).toBeVisible({ timeout: 60_000 });
    await expect(root.locator('.App-toolbar .preview-document-chrome--embedded')).toBeVisible();
    await expect(root.locator('.App-toolbar [data-testid="toolbar-json-export"]')).toBeVisible();
    await expect(root.locator('.App-toolbar [data-testid="toolbar-image-export"]')).toBeVisible();
    await expect(root.locator('.App-toolbar [data-testid="toolbar-search-menu"]')).toBeVisible();
    await expect(root.locator('.App-toolbar [data-testid="toolbar-help"]')).toBeVisible();
    await expect(root.locator('.App-toolbar [data-testid="toolbar-clear-canvas"]')).toBeVisible();
    await expect(root.locator('.App-toolbar .App-toolbar__undo-redo, .App-toolbar .undo-redo-buttons')).toBeVisible();
    await expect(root.locator('[data-testid="left-toolbar-collapse"]')).toBeVisible();

    const layout = await root.evaluate((el) => {
      const wrap = el.getBoundingClientRect();
      const bar = (el.querySelector('.App-toolbar') as HTMLElement).getBoundingClientRect();
      const container = el.querySelector('.App-toolbar-container') as HTMLElement;
      const statusBar = el.querySelector('.preview-statusbar') as HTMLElement | null;
      const zoomControls = el.querySelector('.preview-statusbar .preview-zoom-controls') as HTMLElement | null;
      const footerUndo = el.querySelector('.layer-ui__wrapper__footer-undo-redo') as HTMLElement | null;
      const toolbarUndo = el.querySelector(
        '.App-toolbar .App-toolbar__undo-redo, .App-toolbar .undo-redo-buttons',
      ) as HTMLElement | null;
      const nativeZoomHidden = (() => {
        const native = el.querySelector('.zoom-actions, .layer-ui__wrapper__footer-left') as HTMLElement | null;
        if (!native) return true;
        const cs = getComputedStyle(native);
        return cs.display === 'none' || cs.visibility === 'hidden';
      })();
      const floatingHostChrome = el.querySelectorAll(
        ':scope > .preview-document-route-actions, :scope > .preview-shell-toolbar-actions',
      ).length;
      const embeddedChrome = !!el.querySelector('.App-toolbar .preview-document-chrome--embedded');
      const menuActionsExpanded = [
        'toolbar-json-export',
        'toolbar-image-export',
        'toolbar-search-menu',
        'toolbar-help',
        'toolbar-clear-canvas',
      ].every((id) => !!el.querySelector(`.App-toolbar [data-testid="${id}"]`));
      const hamburgerHidden = (() => {
        const trigger = el.querySelector('.main-menu-trigger') as HTMLElement | null;
        if (!trigger) return true;
        const cs = getComputedStyle(trigger);
        return cs.display === 'none' || cs.visibility === 'hidden';
      })();
      const cs = getComputedStyle(container);
      const hand = el.querySelector('[data-testid="toolbar-hand"]') as HTMLElement | null;
      const selection = el.querySelector('[data-testid="toolbar-selection"]') as HTMLElement | null;
      const handBox = hand?.getBoundingClientRect();
      const selectionBox = selection?.getBoundingClientRect();
      const footerUndoCs = footerUndo ? getComputedStyle(footerUndo) : null;
      return {
        floatingHostChrome,
        embeddedChrome,
        menuActionsExpanded,
        hamburgerHidden,
        undoInToolbar: !!toolbarUndo,
        footerUndoHidden: !footerUndo || footerUndoCs?.display === 'none' || footerUndoCs?.visibility === 'hidden',
        position: cs.position,
        left: cs.left,
        top: cs.top,
        transform: cs.transform,
        barLeft: bar.left,
        barTop: bar.top,
        barH: Math.min(bar.height, container.getBoundingClientRect().height),
        barW: bar.width,
        wrapLeft: wrap.left,
        wrapTop: wrap.top,
        wrapBottom: wrap.bottom,
        toolsVertical: !!handBox && !!selectionBox && Math.abs(handBox.left - selectionBox.left) < 8,
        toolsTallerThanWide: bar.height > bar.width,
        dockedLeft: bar.left < wrap.left + 80,
        centerYDelta: Math.abs(
          (container.getBoundingClientRect().top + container.getBoundingClientRect().height / 2)
            - (wrap.top + wrap.height / 2),
        ),
        toolbarBg: getComputedStyle(el.querySelector('.App-toolbar') as HTMLElement).backgroundColor,
        hostToolbarBg: getComputedStyle(el).getPropertyValue('--file-viewer-toolbar-bg').trim(),
        statusBarFlush: !!statusBar && Math.abs(statusBar.getBoundingClientRect().bottom - wrap.bottom) < 4,
        hasZoomControls: !!zoomControls,
        nativeZoomHidden,
        productTheme: el.querySelector('.excalidraw-wrapper')?.getAttribute('data-product-theme') ?? null,
        hasLeftToolbarClass: el.querySelector('.excalidraw-wrapper')?.classList.contains('layout-custom--left-toolbar') ?? false,
      };
    });
    console.log(JSON.stringify(layout, null, 2));

    expect(layout.floatingHostChrome).toBe(0);
    expect(layout.embeddedChrome).toBe(true);
    expect(layout.menuActionsExpanded).toBe(true);
    expect(layout.hamburgerHidden).toBe(true);
    expect(layout.undoInToolbar).toBe(true);
    expect(layout.footerUndoHidden).toBe(true);
    expect(layout.hasZoomControls).toBe(true);
    expect(layout.nativeZoomHidden).toBe(true);
    expect(layout.statusBarFlush).toBe(true);
    expect(layout.hasLeftToolbarClass).toBe(true);
    expect(layout.toolsVertical).toBe(true);
    expect(layout.toolsTallerThanWide).toBe(true);
    expect(layout.dockedLeft).toBe(true);
    expect(layout.centerYDelta).toBeLessThan(24);
    expect(layout.position).toBe('fixed');
    expect(layout.left).toBe('8px');
    expect(layout.transform).toContain('matrix');
    expect(layout.hostToolbarBg.length).toBeGreaterThan(0);
    // Toolbar surface follows EasyView --file-viewer-toolbar-bg (rgb vs hex).
    expect(layout.toolbarBg.replace(/\s/g, '')).toMatch(/rgb/);

    // Props panel: select scene content → collapse → expand tab stays on the right edge.
    await root.locator('[data-testid="toolbar-selection"]').click({ force: true });
    // Marquee-select content already present in the sample scene.
    const wrapBoxBefore = await root.locator('.excalidraw-wrapper').boundingBox();
    expect(wrapBoxBefore).toBeTruthy();
    const sx = wrapBoxBefore!.x + wrapBoxBefore!.width * 0.25;
    const sy = wrapBoxBefore!.y + wrapBoxBefore!.height * 0.25;
    const ex = wrapBoxBefore!.x + wrapBoxBefore!.width * 0.75;
    const ey = wrapBoxBefore!.y + wrapBoxBefore!.height * 0.75;
    await ws.page.mouse.move(sx, sy);
    await ws.page.mouse.down();
    await ws.page.mouse.move(ex, ey, { steps: 8 });
    await ws.page.mouse.up();
    const propsCollapse = root.locator('.props-panel-collapse');
    await expect(propsCollapse).toBeVisible({ timeout: 10_000 });
    await propsCollapse.evaluate((el) => (el as HTMLButtonElement).click());
    const expand = root.locator('[data-testid="props-panel-expand"]');
    await expect(expand).toBeVisible();
    const expandBox = await expand.boundingBox();
    const wrapBox = await root.locator('.excalidraw-wrapper').boundingBox();
    expect(expandBox).toBeTruthy();
    expect(wrapBox).toBeTruthy();
    expect(Math.abs((expandBox!.x + expandBox!.width) - (wrapBox!.x + wrapBox!.width))).toBeLessThan(3);
    await expand.evaluate((el) => (el as HTMLButtonElement).click());
    await expect(root.locator('.props-panel-collapse')).toBeVisible();

    // Left-edge collapse / expand matches the right props-panel pattern.
    await root.locator('[data-testid="left-toolbar-collapse"]').evaluate((el) => {
      (el as HTMLButtonElement).click();
    });
    await expect(root.locator('[data-testid="left-toolbar-expand"]')).toBeVisible();
    const collapsed = await root.evaluate((el) => {
      const wrapper = el.querySelector('.excalidraw-wrapper');
      const container = el.querySelector('.App-toolbar-container') as HTMLElement | null;
      const cs = container ? getComputedStyle(container) : null;
      return {
        hasCollapsedClass: wrapper?.classList.contains('left-toolbar-collapsed') ?? false,
        display: cs?.display ?? null,
        toolbarVisibleWidth: container?.getBoundingClientRect().width ?? 0,
      };
    });
    console.log(JSON.stringify(collapsed, null, 2));
    expect(collapsed.hasCollapsedClass).toBe(true);
    expect(collapsed.display === 'none' || collapsed.toolbarVisibleWidth === 0).toBe(true);

    await root.locator('[data-testid="left-toolbar-expand"]').evaluate((el) => {
      (el as HTMLButtonElement).click();
    });
    await expect(root.locator('[data-testid="left-toolbar-collapse"]')).toBeVisible();
    await expect(root.locator('.excalidraw-wrapper')).toHaveClass(/left-toolbar-expanded/);

    // Search opens as Markdown-style floating find panel (not a full-height sidebar).
    await root.locator('[data-testid="toolbar-search-menu"]').click();
    await expect(root.locator('.layer-ui__search')).toBeVisible();
    const searchPanel = await root.evaluate((el) => {
      const panel = el.querySelector('.default-sidebar') as HTMLElement | null;
      const wrap = el.getBoundingClientRect();
      const box = panel?.getBoundingClientRect();
      const cs = panel ? getComputedStyle(panel) : null;
      return {
        placeholder: (el.querySelector('.layer-ui__search-input input') as HTMLInputElement | null)?.placeholder ?? null,
        toggle: el.querySelector('.layer-ui__search-toggle')?.textContent?.trim() ?? null,
        navCount: el.querySelectorAll('.layer-ui__search-nav').length,
        radius: cs?.borderRadius ?? null,
        height: box?.height ?? 0,
        topGap: box ? box.top - wrap.top : null,
        rightGap: box ? wrap.right - box.right : null,
        wrapHeight: wrap.height,
      };
    });
    expect(searchPanel.placeholder).toMatch(/画布|canvas/i);
    expect(searchPanel.toggle).toBe('▶');
    expect(searchPanel.navCount).toBe(2);
    expect(searchPanel.radius).toMatch(/12px/);
    expect(searchPanel.height).toBeLessThan(searchPanel.wrapHeight * 0.5);
    expect(searchPanel.topGap ?? 99).toBeLessThan(24);
    expect(searchPanel.rightGap ?? 99).toBeLessThan(24);
    await root.locator('.layer-ui__search-close').click();
    await expect(root.locator('.layer-ui__search')).toHaveCount(0);

    // Active tool / props chips / selection color follow EasyView accent (not Excalidraw lavender).
    const accentSync = await root.evaluate((el) => {
      const excal = el.querySelector('.excalidraw') as HTMLElement | null;
      if (!excal) return null;
      const cs = getComputedStyle(excal);
      const selection = el.querySelector('[data-testid="toolbar-selection"] .ToolIcon__icon') as HTMLElement | null;
      const probe = document.createElement('span');
      probe.style.color = 'var(--color-selection)';
      excal.appendChild(probe);
      const selectionResolved = getComputedStyle(probe).color;
      probe.remove();
      const focusProbe = document.createElement('span');
      focusProbe.style.color = 'var(--mdpre-accent, var(--vscode-focusBorder, #0969da))';
      document.body.appendChild(focusProbe);
      const accentResolved = getComputedStyle(focusProbe).color;
      focusProbe.remove();
      return {
        colorPrimary: cs.getPropertyValue('--color-primary').trim(),
        colorSelectionRaw: cs.getPropertyValue('--color-selection').trim(),
        selectionResolved,
        accentResolved,
        activeBg: selection ? getComputedStyle(selection).backgroundColor : null,
        surfacePrimary: cs.getPropertyValue('--color-surface-primary-container').trim(),
      };
    });
    expect(accentSync).not.toBeNull();
    expect(accentSync!.selectionResolved).toBe(accentSync!.accentResolved);
    expect(accentSync!.colorPrimary).not.toMatch(/#6965db/i);
    expect(accentSync!.surfacePrimary).not.toMatch(/#e0dfff/i);

    // Theme cycle must retarget product theme + canvas fill without MainMenu swatches.
    await root.locator('.preview-toolbar-theme, [data-toolbar-group="view"] button').first().click();
    await expect.poll(async () => root.locator('.excalidraw-wrapper').getAttribute('data-product-theme'))
      .not.toBe(layout.productTheme);

    // Reach dark: canvas keeps a light fill so THEME_FILTER inverts it to a dark surface.
    for (let i = 0; i < 3; i += 1) {
      const mode = await root.locator('.excalidraw-wrapper').getAttribute('data-product-theme');
      if (mode === 'dark') break;
      await root.locator('.preview-toolbar-theme, [data-toolbar-group="view"] button').first().click();
    }
    await expect(root.locator('.excalidraw-wrapper')).toHaveAttribute('data-product-theme', 'dark');
    await expect(root.locator('.excalidraw.theme--dark')).toBeVisible();
    const darkCanvas = await root.evaluate((el) => {
      const canvas = el.querySelector('.excalidraw.theme--dark canvas') as HTMLCanvasElement | null;
      const filter = canvas ? getComputedStyle(canvas).filter : '';
      return { hasInvert: filter.includes('invert') };
    });
    expect(darkCanvas.hasInvert).toBe(true);

    mkdirSync(path.dirname(AFTER_SHOT), { recursive: true });
    await root.screenshot({ path: AFTER_SHOT });
  } finally {
    await ws.dispose();
  }
});
