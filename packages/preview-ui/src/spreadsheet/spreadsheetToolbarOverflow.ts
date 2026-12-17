/**
 * Excel toolbar overflow aligned with DOCX:
 * hide from right → left into one ··· menu (format buttons + EasyView chrome together),
 * centered as one cluster. Disables x-spreadsheet's own More by starving moreResize.
 */

const MORE_BTN_WIDTH = 32;
const GROUP_GAP = 2;

function contentWidth(
  groups: Array<{ id: string; width: number }>,
  hidden: ReadonlySet<string>,
): number {
  const visible = groups.filter((g) => !hidden.has(g.id));
  if (!visible.length) return hidden.size ? MORE_BTN_WIDTH : 0;
  const tools = visible.reduce((sum, g) => sum + g.width, 0);
  const gaps = GROUP_GAP * Math.max(0, visible.length - 1);
  const more = hidden.size ? MORE_BTN_WIDTH + GROUP_GAP : 0;
  return tools + gaps + more;
}

/** `groups` left→right; hides from the rightmost first. */
export function pickSpreadsheetToolbarOverflowIds(
  availableWidth: number,
  groups: Array<{ id: string; width: number }>,
): string[] {
  if (availableWidth <= 0 || groups.length === 0) return [];
  const hidden = new Set<string>();
  if (contentWidth(groups, hidden) <= availableWidth) return [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const id = groups[i]?.id;
    if (!id) continue;
    hidden.add(id);
    if (contentWidth(groups, hidden) <= availableWidth) break;
  }
  return Array.from(hidden);
}

function libraryMoreButton(btns: HTMLElement): HTMLElement | null {
  return btns.querySelector<HTMLElement>('.x-spreadsheet-toolbar-btn:has(.x-spreadsheet-icon-img.ellipsis)');
}

/** Pull items the library parked in its More dropdown back into the main btn row. */
function reclaimLibraryOverflow(btns: HTMLElement): void {
  const more = libraryMoreButton(btns);
  if (!more) return;
  const moreBtns = more.querySelector('.x-spreadsheet-toolbar-more');
  if (!moreBtns) return;
  while (moreBtns.firstChild) {
    btns.insertBefore(moreBtns.firstChild, more);
  }
  more.style.setProperty('display', 'none', 'important');
}

/**
 * Own the strip overflow: starve library moreResize, then RTL-fit format + chrome into ···.
 * Returns dispose.
 */
export function attachSpreadsheetToolbarRtlOverflow(
  toolbar: HTMLElement,
  chromeSlot: HTMLElement,
): () => void {
  const btns = toolbar.querySelector<HTMLElement>('.x-spreadsheet-toolbar-btns');
  if (!btns) return () => undefined;

  // Starve x-spreadsheet moreResize so it keeps every format control in the btn row.
  const nativeRect = toolbar.getBoundingClientRect.bind(toolbar);
  toolbar.getBoundingClientRect = () => {
    const rect = nativeRect();
    return new DOMRect(rect.x, rect.y, 100_000, rect.height);
  };

  if (chromeSlot.parentElement !== toolbar) toolbar.appendChild(chromeSlot);
  else toolbar.appendChild(chromeSlot);

  const moreWrap = document.createElement('div');
  moreWrap.className = 'preview-spreadsheet-toolbar-more';
  moreWrap.hidden = true;
  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'preview-spreadsheet-toolbar-more-btn';
  moreBtn.textContent = '···';
  moreBtn.title = 'More';
  moreBtn.setAttribute('aria-label', 'More');
  moreBtn.setAttribute('aria-haspopup', 'true');
  moreBtn.setAttribute('aria-expanded', 'false');
  const moreMenu = document.createElement('div');
  moreMenu.className = 'preview-spreadsheet-toolbar-more-menu';
  moreMenu.hidden = true;
  moreMenu.setAttribute('role', 'menu');
  moreWrap.append(moreBtn, moreMenu);
  toolbar.appendChild(moreWrap);

  const widthCache = new Map<string, number>();
  let menuOpen = false;
  let disposed = false;
  const doc = toolbar.ownerDocument;

  const positionMoreMenu = (): void => {
    const rect = moreBtn.getBoundingClientRect();
    moreMenu.style.position = 'fixed';
    moreMenu.style.top = `${Math.round(rect.bottom + 4)}px`;
    moreMenu.style.right = 'auto';
    moreMenu.style.marginTop = '0';
    // Above desktop chrome / grid overlays so Windows hit-testing reaches the menu.
    moreMenu.style.zIndex = '100050';
    // Right-align to the ··· button after the menu has a measurable width.
    const menuWidth = moreMenu.getBoundingClientRect().width || 180;
    const left = Math.max(8, Math.round(rect.right - menuWidth));
    moreMenu.style.left = `${left}px`;
  };

  const setMenuOpen = (open: boolean): void => {
    menuOpen = open;
    moreMenu.hidden = !open;
    moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      // Portal to body so overflow:hidden / stacking contexts cannot steal hits.
      if (moreMenu.parentElement !== doc.body) doc.body.appendChild(moreMenu);
      // First paint may be width 0; remeasure on next frame for right-align.
      positionMoreMenu();
      const win = toolbar.ownerDocument.defaultView;
      win?.requestAnimationFrame(positionMoreMenu);
    } else {
      if (moreMenu.parentElement !== moreWrap) moreWrap.appendChild(moreMenu);
      moreMenu.style.removeProperty('position');
      moreMenu.style.removeProperty('top');
      moreMenu.style.removeProperty('left');
      moreMenu.style.removeProperty('right');
      moreMenu.style.removeProperty('margin-top');
      moreMenu.style.removeProperty('z-index');
    }
  };

  const onMoreClick = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    setMenuOpen(!menuOpen);
  };
  moreBtn.addEventListener('click', onMoreClick);

  const onDocClick = (): void => {
    if (menuOpen) setMenuOpen(false);
  };
  doc.addEventListener('click', onDocClick);

  const onWinScrollOrResize = (): void => {
    if (menuOpen) setMenuOpen(false);
  };
  const winForMenu = toolbar.ownerDocument.defaultView;
  winForMenu?.addEventListener('scroll', onWinScrollOrResize, true);
  winForMenu?.addEventListener('resize', onWinScrollOrResize);

  const fit = (): void => {
    if (disposed || !toolbar.isConnected) return;
    reclaimLibraryOverflow(btns);

    // Put prior overflow items back into the strip before measuring.
    const libraryMoreBefore = libraryMoreButton(btns);
    for (const child of Array.from(moreMenu.children)) {
      if (!(child instanceof HTMLElement) || child === chromeSlot) continue;
      btns.insertBefore(child, libraryMoreBefore);
    }

    // Stable strip order: btns → chrome → our ···
    toolbar.appendChild(btns);
    toolbar.appendChild(chromeSlot);
    toolbar.appendChild(moreWrap);

    const libraryMore = libraryMoreButton(btns);
    const formatEls = Array.from(btns.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement
        && child !== libraryMore
        && !child.classList.contains('preview-spreadsheet-toolbar-more'),
    );

    for (const el of formatEls) {
      el.hidden = false;
      el.style.removeProperty('display');
    }
    chromeSlot.hidden = false;
    chromeSlot.style.removeProperty('display');
    toolbar.insertBefore(chromeSlot, moreWrap);

    const style = getComputedStyle(toolbar);
    const available = Math.max(
      0,
      toolbar.clientWidth
        - (parseFloat(style.paddingLeft) || 0)
        - (parseFloat(style.paddingRight) || 0),
    );

    const groups: Array<{ id: string; width: number; el: HTMLElement }> = [];
    formatEls.forEach((el, index) => {
      const id = `fmt-${index}`;
      el.dataset.easyviewOverflowId = id;
      const measured = el.getBoundingClientRect().width;
      if (measured > 0) widthCache.set(id, measured);
      groups.push({ id, width: widthCache.get(id) || 28, el });
    });
    const chromeId = 'chrome';
    const chromeMeasured = chromeSlot.getBoundingClientRect().width;
    if (chromeMeasured > 0) widthCache.set(chromeId, chromeMeasured);
    groups.push({ id: chromeId, width: widthCache.get(chromeId) || 96, el: chromeSlot });

    const overflowIds = pickSpreadsheetToolbarOverflowIds(
      available,
      groups.map(({ id, width }) => ({ id, width })),
    );
    const overflowSet = new Set(overflowIds);

    moreMenu.replaceChildren();
    for (const group of groups) {
      if (!overflowSet.has(group.id)) continue;
      moreMenu.appendChild(group.el);
    }

    moreWrap.hidden = overflowIds.length === 0;
    if (overflowIds.length === 0) setMenuOpen(false);
    else if (!overflowSet.has('chrome')) toolbar.insertBefore(chromeSlot, moreWrap);
  };

  const scheduleFit = (): void => {
    // Run after x-spreadsheet moreResize (also queued from window resize / setTimeout 0).
    const win = toolbar.ownerDocument.defaultView;
    win?.setTimeout(() => {
      win.requestAnimationFrame(fit);
    }, 0);
  };

  const win = toolbar.ownerDocument.defaultView;
  win?.addEventListener('resize', scheduleFit);
  let observer: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(scheduleFit);
    observer.observe(toolbar);
    observer.observe(chromeSlot);
  }

  scheduleFit();

  return () => {
    disposed = true;
    moreBtn.removeEventListener('click', onMoreClick);
    doc.removeEventListener('click', onDocClick);
    winForMenu?.removeEventListener('scroll', onWinScrollOrResize, true);
    winForMenu?.removeEventListener('resize', onWinScrollOrResize);
    win?.removeEventListener('resize', scheduleFit);
    observer?.disconnect();
    toolbar.getBoundingClientRect = nativeRect;
    // Put format controls back into the library row before tearing down our menu.
    reclaimLibraryOverflow(btns);
    for (const child of Array.from(moreMenu.children)) {
      if (child === chromeSlot) toolbar.appendChild(chromeSlot);
      else if (child instanceof HTMLElement && child.dataset.easyviewOverflowId) {
        const more = libraryMoreButton(btns);
        btns.insertBefore(child, more);
      }
    }
    if (moreMenu.parentElement === doc.body) moreMenu.remove();
    moreWrap.remove();
  };
}
