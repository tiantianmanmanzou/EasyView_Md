import * as React from 'react';
import { createPortal } from 'react-dom';
import { clampThemeDepth, themeDepthDeltaFromWheel } from '@easyview/contracts';
import {
  PREVIEW_THEME_ICONS,
  previewThemeTitle,
  type PreviewThemeMode,
} from './theme';
import { tPreview } from './preview.i18n';

const h = React.createElement;
const DEPTH_CLOSE_DELAY_MS = 280;
const DEPTH_PANEL_GAP_PX = 6;

/** Open beside a vertical tool rail; otherwise drop below a horizontal toolbar. */
function isVerticalToolbarHost(wrap: HTMLElement): boolean {
  return Boolean(
    wrap.closest('.layout-custom--left-toolbar .App-toolbar')
      || wrap.closest('.App-toolbar .Stack_vertical'),
  );
}

function panelPositionStyle(wrap: HTMLElement): { style: React.CSSProperties; side: boolean } {
  const rect = wrap.getBoundingClientRect();
  const side = isVerticalToolbarHost(wrap);
  if (side) {
    return {
      side: true,
      style: {
        position: 'fixed',
        top: rect.top + rect.height / 2,
        left: rect.right + DEPTH_PANEL_GAP_PX,
        transform: 'translateY(-50%)',
      },
    };
  }
  return {
    side: false,
    style: {
      position: 'fixed',
      top: rect.bottom + DEPTH_PANEL_GAP_PX,
      left: rect.left + rect.width / 2,
      transform: 'translateX(-50%)',
    },
  };
}

/** Host for the depth slider — must leave overflow-clipped toolbars (Word formatting-bar). */
export function themeDepthPanelHost(): HTMLElement {
  return document.body;
}

export function ThemeDepthControl(props: {
  themeMode: PreviewThemeMode;
  depth: number;
  onCycleTheme: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onDepthChange: (depth: number) => void;
  className?: string;
}): React.ReactElement {
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [panelStyle, setPanelStyle] = React.useState<React.CSSProperties | null>(null);
  const [panelSide, setPanelSide] = React.useState(false);
  const closeTimerRef = React.useRef<number | null>(null);
  const suppressClickRef = React.useRef(false);
  const depthRef = React.useRef(props.depth);
  depthRef.current = props.depth;
  const onDepthChangeRef = React.useRef(props.onDepthChange);
  onDepthChangeRef.current = props.onDepthChange;

  const clearCloseTimer = React.useCallback(() => {
    if (closeTimerRef.current == null) return;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  const updatePanelPosition = React.useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const next = panelPositionStyle(wrap);
    setPanelStyle(next.style);
    setPanelSide(next.side);
  }, []);

  const openPanel = React.useCallback(() => {
    clearCloseTimer();
    updatePanelPosition();
    setOpen(true);
  }, [clearCloseTimer, updatePanelPosition]);

  const scheduleClose = React.useCallback(() => {
    if (dragging) return;
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
      setPanelStyle(null);
    }, DEPTH_CLOSE_DELAY_MS);
  }, [clearCloseTimer, dragging]);

  React.useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

  const panelVisible = open || dragging;

  React.useLayoutEffect(() => {
    if (!panelVisible) return;
    updatePanelPosition();
    const onReposition = () => updatePanelPosition();
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [panelVisible, updatePanelPosition, props.depth]);

  const depthFromClientX = React.useCallback((clientX: number): number => {
    const track = trackRef.current;
    if (!track) return depthRef.current;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return depthRef.current;
    return clampThemeDepth((clientX - rect.left) / rect.width);
  }, []);

  const isPointerOverControl = React.useCallback(() => {
    const wrap = wrapRef.current;
    const panel = panelRef.current;
    return Boolean(wrap?.matches(':hover') || panel?.matches(':hover'));
  }, []);

  const beginDrag = React.useCallback((clientX: number, pointerId: number, target: Element) => {
    openPanel();
    setDragging(true);
    onDepthChangeRef.current(depthFromClientX(clientX));
    const onMove = (event: PointerEvent) => {
      onDepthChangeRef.current(depthFromClientX(event.clientX));
    };
    const onUp = () => {
      setDragging(false);
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
      (target as Element & { releasePointerCapture?: (id: number) => void }).releasePointerCapture?.(pointerId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (!isPointerOverControl()) scheduleClose();
    };
    (target as Element & { setPointerCapture?: (id: number) => void }).setPointerCapture?.(pointerId);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }, [depthFromClientX, isPointerOverControl, openPanel, scheduleClose]);

  const onWheel = React.useCallback((event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    openPanel();
    onDepthChangeRef.current(clampThemeDepth(depthRef.current + themeDepthDeltaFromWheel(event.deltaY, event.deltaX)));
  }, [openPanel]);

  const onThemeClick = React.useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    if (suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    props.onCycleTheme(event);
  }, [props]);

  const depthPanel = panelVisible
    ? createPortal(
      h('div', {
        ref: panelRef,
        className: [
          'preview-theme-depth',
          'preview-theme-depth--portal',
          'preview-theme-depth--horizontal',
          panelSide ? 'preview-theme-depth--side' : 'preview-theme-depth--below',
        ].join(' '),
        style: panelStyle ?? undefined,
        title: tPreview('theme.depth'),
        onPointerEnter: openPanel,
        onPointerLeave: scheduleClose,
        onWheel,
        onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
          event.preventDefault();
          event.stopPropagation();
          beginDrag(event.clientX, event.pointerId, event.currentTarget);
        },
      },
        h('div', {
          ref: trackRef,
          className: 'preview-theme-depth-track',
        },
          h('div', {
            className: 'preview-theme-depth-thumb',
            style: { left: `${props.depth * 100}%` },
          }),
        ),
      ),
      themeDepthPanelHost(),
    )
    : null;

  return h('div', {
    ref: wrapRef,
    className: [
      'preview-theme-wrap',
      open ? 'depth-open' : '',
      dragging ? 'depth-dragging' : '',
      props.className ?? '',
    ].filter(Boolean).join(' '),
    onPointerEnter: openPanel,
    onPointerLeave: scheduleClose,
    onWheel,
  },
    h('button', {
      type: 'button',
      className: 'preview-chrome-btn preview-chrome-btn--icon preview-toolbar-theme',
      title: previewThemeTitle(props.themeMode),
      'aria-label': previewThemeTitle(props.themeMode),
      'data-mode': props.themeMode,
      onClick: onThemeClick,
      dangerouslySetInnerHTML: { __html: PREVIEW_THEME_ICONS[props.themeMode] },
    }),
    depthPanel,
  );
}
