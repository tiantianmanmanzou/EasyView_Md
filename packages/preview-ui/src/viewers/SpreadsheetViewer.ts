// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../css-modules.d.ts" />
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../x-data-spreadsheet-dist.d.ts" />
import * as React from 'react';
import { createPortal } from 'react-dom';
import { spreadsheetToolbarIconCss } from '../toolbarIcons';
import type { PreviewWriteResult } from '@easyview/contracts';
import type { XsSpreadsheetFactory, XsSpreadsheetInstance } from '../spreadsheet/xSpreadsheetTypes';
import type { PreviewHost } from '../types';
import {
  extension,
  h,
  loadingElement,
  UniversalFilePreview,
  ViewerError,
  type ViewerProps,
} from './shared';
import {
  DocumentChromeActions,
  DocumentRouteShell,
  useDocumentRouteTheme,
  useToolbarPinned,
} from './DocumentRouteChrome';
import { isEditableSpreadsheetFile } from '../spreadsheet/editableFormats';
import {
  applyXSpreadsheetTheme,
  spreadsheetDefaultStyle,
} from '../spreadsheet/spreadsheetTheme';
import { attachSpreadsheetWheelNormalization } from '../spreadsheet/spreadsheetWheel';
import { attachSpreadsheetScrollbarReveal } from '../spreadsheet/spreadsheetScrollbarReveal';
import { attachSpreadsheetPaste } from '../spreadsheet/spreadsheetPaste';
import { attachSpreadsheetFilter, patchSpreadsheetFilterRender } from '../spreadsheet/spreadsheetFilter';
import { patchSpreadsheetPixelScroll } from '../spreadsheet/spreadsheetPixelScroll';
import { patchSpreadsheetSelector } from '../spreadsheet/spreadsheetSelector';
import { attachSpreadsheetTextWrapAutoHeight } from '../spreadsheet/spreadsheetTextWrap';
import { attachSpreadsheetToolbarSplitDropdowns } from '../spreadsheet/spreadsheetToolbarSplitDropdown';
import { attachSpreadsheetToolbarRtlOverflow } from '../spreadsheet/spreadsheetToolbarOverflow';
import { guardSpreadsheetFocus } from '../spreadsheet/spreadsheetFocus';
import {
  bindSpreadsheetZoom,
  clampZoom,
  fitZoomPercent,
  refreshSpreadsheetLayout,
  spreadsheetMountSizeChanged,
  zoomPercentAfterWheel,
  type SpreadsheetZoom,
} from '../spreadsheet/spreadsheetZoom';
import {
  collectSpreadsheetFindMatches,
  selectAndRevealSpreadsheetCell,
  spreadsheetActiveRows,
  type SpreadsheetFindMatch,
} from '../spreadsheet/spreadsheetFind';
import {
  SpreadsheetFindBar,
  SpreadsheetFindToolbarButton,
  spreadsheetMatchToFindMatch,
} from '../spreadsheet/SpreadsheetFindBar';
import type { FindMatch, FindOptions, FindResult } from '@easyview/docx-react/ui';
import { SpreadsheetSelectionStatsBar, ZoomControls } from './DocumentStatusBar';
import type { XsSheetData } from '../spreadsheet/xSpreadsheetTypes';
import {
  computeSpreadsheetSelectionStats,
  countSpreadsheetDataRows,
  type SpreadsheetSelectionStats,
} from '../spreadsheet/spreadsheetSelectionStats';
import { tPreview } from '../preview.i18n';
import { usePreviewAssets } from '../assets';
import { usePreviewUnsaved } from './usePreviewUnsaved';
import { enqueuePreviewSave } from './previewSaveQueue';
import { openSpreadsheetWorker } from '../spreadsheet/spreadsheetWorker';

/** x-data-spreadsheet hardcodes these when computing sheet viewHeight (data_proxy). */
const XS_LIBRARY_TOOLBAR_HEIGHT_PX = 41;
const XS_LIBRARY_BOTTOMBAR_HEIGHT_PX = 41;

export interface SpreadsheetViewerProps extends ViewerProps {
  host?: PreviewHost;
}

/**
 * Map mount size → library view.height() so canvas fills the space between the
 * real CSS toolbar/bottombar (which are shorter, and toolbar may be display:none).
 */
function spreadsheetViewHeight(mount: HTMLElement | null | undefined): number {
  if (!mount) return 600;
  const toolbar = mount.querySelector('.x-spreadsheet-toolbar') as HTMLElement | null;
  const bottombar = mount.querySelector('.x-spreadsheet-bottombar') as HTMLElement | null;
  const toolbarVisible = !!toolbar && getComputedStyle(toolbar).display !== 'none';
  const bottomVisible = !!bottombar && getComputedStyle(bottombar).display !== 'none';
  const toolbarH = toolbarVisible ? toolbar.offsetHeight : 0;
  const bottomH = bottomVisible ? bottombar.offsetHeight : 0;
  // Library always subtracts 41 for each enabled chrome flag (both stay true here).
  return mount.clientHeight - toolbarH - bottomH
    + XS_LIBRARY_TOOLBAR_HEIGHT_PX
    + (bottomVisible ? XS_LIBRARY_BOTTOMBAR_HEIGHT_PX : 0);
}

/**
 * x-spreadsheet draws its icons from a fixed black sprite. Expose that sprite so toolbar
 * styles can use it as a mask and paint icons with the shared toolbar foreground.
 */
export function exposeToolbarIconSprite(toolbar: HTMLElement): void {
  const icon = toolbar.querySelector('.x-spreadsheet-icon-img');
  const sprite = icon ? getComputedStyle(icon).backgroundImage : '';
  if (!sprite.startsWith('url(')) return;
  toolbar.style.setProperty('--x-spreadsheet-icon-sprite', sprite);
  toolbar.classList.add('has-icon-sprite');
}

/**
 * Spreadsheet route:
 * - .xlsx/.xlsm with write host → editable x-spreadsheet (rich toolbar + save)
 * - .xls / .ods / .csv / .tsv / others → UniversalFilePreview (same chrome as PDF)
 */
export function SpreadsheetViewer({ descriptor, host }: SpreadsheetViewerProps): React.ReactElement {
  if (!isEditableSpreadsheetFile(descriptor.fileName) || !host?.writeBytes) {
    return h('div', { className: 'preview-readonly-office' },
      h('p', { className: 'preview-notice', role: 'status' }, tPreview('spreadsheet.readonlyNotice')),
      h(UniversalFilePreview, { descriptor, loadingLabel: tPreview('spreadsheet.loadingViewer') }),
    );
  }
  return h(SpreadsheetEditor, { descriptor, host });
}

interface SheetCanvasOptions {
  row?: { len?: number; height?: number };
  col?: { len?: number; width?: number; indexWidth?: number; minWidth?: number };
}

/** Apply Excel zoom and default row/column size, then drop those fields so getData() cannot save them scaled. */
function applySheetMetrics(
  spreadsheet: XsSpreadsheetInstance,
  index: number,
  data: XsSheetData,
  zoom: SpreadsheetZoom,
  zoomBySheet: Map<number, number>,
  metricsBySheet: Map<number, { row?: number; col?: number }>,
): number {
  const options = (spreadsheet as XsSpreadsheetInstance & { options?: SheetCanvasOptions }).options;
  const prev = metricsBySheet.get(index);
  const row = data.defaultRowPx ?? prev?.row;
  const col = data.defaultColPx ?? prev?.col;
  if (row !== undefined || col !== undefined) metricsBySheet.set(index, { row, col });
  if (options) {
    if (typeof row === 'number') options.row = { ...options.row, height: row };
    if (typeof col === 'number') options.col = { ...options.col, width: col };
  }
  const percent = clampZoom(zoomBySheet.get(index) ?? data.zoom ?? 100);
  zoom.scale = percent / 100;
  zoomBySheet.set(index, percent);
  delete data.zoom;
  delete data.defaultRowPx;
  delete data.defaultColPx;
  return percent;
}

function SpreadsheetEditor({ descriptor, host }: { descriptor: ViewerProps['descriptor']; host: PreviewHost }): React.ReactElement {
  const assets = usePreviewAssets();
  const mountRef = React.useRef<HTMLDivElement | null>(null);
  const sheetRef = React.useRef<XsSpreadsheetInstance | null>(null);
  const workbookRef = React.useRef<Awaited<ReturnType<typeof openSpreadsheetWorker>> | null>(null);
  const workingSheets = React.useRef(new Map<number, import('../spreadsheet/xSpreadsheetTypes').XsSheetData>());
  const activeSheet = React.useRef(0);
  const [sheetNames, setSheetNames] = React.useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = React.useState(0);
  const switching = React.useRef(false);
  const generationRef = React.useRef(0);
  const revisionRef = React.useRef(0);
  const saveChainRef = React.useRef(Promise.resolve());
  const [error, setError] = React.useState<unknown>(null);
  const [loading, setLoading] = React.useState(true);
  const [dirty, setDirty] = React.useState(false);
  const [revision, setRevision] = React.useState(0);
  const [saving, setSaving] = React.useState(false);
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const [chromeSlot, setChromeSlot] = React.useState<HTMLElement | null>(null);
  const { themeMode, themeDepth, cycleTheme, setThemeDepth, viewerVars } = useDocumentRouteTheme(descriptor.relativePath);
  const { pinnedOpen, togglePinned } = useToolbarPinned();
  const themeModeRef = React.useRef(themeMode);
  themeModeRef.current = themeMode;
  const zoomRef = React.useRef<SpreadsheetZoom>({ scale: 1 });
  const zoomBySheet = React.useRef(new Map<number, number>());
  const metricsBySheet = React.useRef(new Map<number, { row?: number; col?: number }>());
  const [zoomPercent, setZoomPercent] = React.useState(100);
  const [selectionStats, setSelectionStats] = React.useState<SpreadsheetSelectionStats | null>(null);
  /** Used-row count for the active sheet; always shown in the footer (independent of selection). */
  const [sheetRowCount, setSheetRowCount] = React.useState(0);
  /** False until the user clicks/drags a cell; open/switch-sheet default focus stays hidden. */
  const selectionTouchedRef = React.useRef(false);

  const refreshSheetRowCount = React.useCallback((spreadsheet?: XsSpreadsheetInstance | null): void => {
    const rows = (spreadsheet ?? sheetRef.current)?.sheet?.data?.rows as
      | Parameters<typeof countSpreadsheetDataRows>[0]
      | undefined;
    setSheetRowCount(countSpreadsheetDataRows(rows));
  }, []);
  const [findOpen, setFindOpen] = React.useState(false);
  const [findMatches, setFindMatches] = React.useState<SpreadsheetFindMatch[]>([]);
  const [findIndex, setFindIndex] = React.useState(0);
  const findOptionsRef = React.useRef<FindOptions>({ matchCase: false, matchWholeWord: false });
  const findMatchesRef = React.useRef<SpreadsheetFindMatch[]>([]);
  const findIndexRef = React.useRef(0);
  findMatchesRef.current = findMatches;
  findIndexRef.current = findIndex;

  React.useEffect(() => {
    let disposed = false;
    const generation = ++generationRef.current;
    let ownedSpreadsheet: XsSpreadsheetInstance | null = null;
    const releaseSpreadsheet = () => {
      ownedSpreadsheet?.destroy();
      if (sheetRef.current === ownedSpreadsheet) sheetRef.current = null;
      ownedSpreadsheet = null;
    };
    const abort = new AbortController();
    let resizeObserver: ResizeObserver | null = null;
    let resizeFrame = 0;
    let detachWheel: (() => void) | null = null;
    let detachScrollbarReveal: (() => void) | null = null;
    let detachPaste: (() => void) | null = null;
    let detachFilter: (() => void) | null = null;
    let detachTextWrap: (() => void) | null = null;
    let detachSplitDropdowns: (() => void) | null = null;
    let detachToolbarOverflow: (() => void) | null = null;
    selectionTouchedRef.current = false;

    const refreshSelectionStats = (spreadsheet: XsSpreadsheetInstance): void => {
      if (disposed) return;
      const data = spreadsheet.sheet?.data;
      const range = data?.selector?.range;
      if (!selectionTouchedRef.current || !data || !range) {
        setSelectionStats(null);
        return;
      }
      setSelectionStats(computeSpreadsheetSelectionStats(
        (row, column) => {
          const text = data.rows.getCell(row, column)?.text;
          return text == null ? null : String(text);
        },
        range,
      ));
    };

    async function boot(): Promise<void> {
      setLoading(true);
      setError(null);
      setDirty(false);
      setSaving(false);
      revisionRef.current = 0;
      setRevision(0);
      setSaveMessage(null);
      setChromeSlot(null);
      setSelectionStats(null);
      setSheetRowCount(0);
      try {
        const response = await fetch(descriptor.contentUrl, { signal: abort.signal });
        if (!response.ok) throw new Error(tPreview('spreadsheet.readFailed', { status: response.status }));
        const bytes = await response.arrayBuffer();
        if (!assets.spreadsheetWorkerUrl) throw new Error(tPreview('spreadsheet.libraryLoadFailed'));
        const workbook = await openSpreadsheetWorker(bytes, assets.spreadsheetWorkerUrl, abort.signal);
        if (disposed) { workbook.dispose(); return; }
        workbookRef.current = workbook;
        workingSheets.current.clear();
        activeSheet.current = workbook.overview.active;
        setSelectedSheet(workbook.overview.active);
        setSheetNames(workbook.overview.sheets.map(sheet => sheet.name));
        const sheets = [workbook.overview.data];
        if (disposed || !mountRef.current) return;

        const SpreadsheetModule = await import('x-data-spreadsheet/dist/xspreadsheet.js');
        await import('x-data-spreadsheet/dist/xspreadsheet.css');
        if (disposed || !mountRef.current) return;
        if (!document.getElementById('easyview-xlsx-edge-fix')) {
          const style = document.createElement('style');
          style.id = 'easyview-xlsx-edge-fix';
          style.textContent = `
.preview-spreadsheet-editor,
.preview-spreadsheet-mount,
.preview-spreadsheet-editor .x-spreadsheet,
.preview-spreadsheet-editor .x-spreadsheet-sheet,
.preview-spreadsheet-editor .x-spreadsheet-table,
.preview-spreadsheet-editor .x-spreadsheet-overlayer,
.preview-spreadsheet-editor .x-spreadsheet-bottombar,
.preview-spreadsheet-editor .x-spreadsheet-toolbar,
html, body, .preview-root, .preview-shell, .preview-content {
  border-left: 0 !important;
  margin-left: 0 !important;
  padding-left: 0 !important;
  outline: none !important;
  box-shadow: none !important;
  scrollbar-gutter: auto !important;
}
.preview-spreadsheet-editor .x-spreadsheet,
.preview-spreadsheet-editor .x-spreadsheet-sheet {
  background: var(--file-viewer-bg, #fff) !important;
}
/* Beat late-loaded xspreadsheet.css — MD-matched 3px H/V bars. */
.preview-spreadsheet-editor .x-spreadsheet-scrollbar {
  background-color: transparent !important;
  opacity: 1 !important;
  scrollbar-width: auto !important;
  scrollbar-color: auto !important;
}
.preview-spreadsheet-editor .x-spreadsheet-scrollbar > div {
  background: transparent !important;
}
.preview-spreadsheet-editor .x-spreadsheet-scrollbar.vertical {
  bottom: 3px !important;
  width: 3px !important;
}
.preview-spreadsheet-editor .x-spreadsheet-scrollbar.horizontal {
  right: 3px !important;
  height: 3px !important;
}
.preview-spreadsheet-editor .x-spreadsheet-scrollbar::-webkit-scrollbar {
  width: 3px !important;
  height: 3px !important;
}
.preview-spreadsheet-editor .x-spreadsheet-scrollbar::-webkit-scrollbar-track,
.preview-spreadsheet-editor .x-spreadsheet-scrollbar::-webkit-scrollbar-corner {
  background: transparent !important;
}
.preview-spreadsheet-editor .x-spreadsheet-scrollbar::-webkit-scrollbar-thumb {
  background-color: transparent !important;
  border-radius: 2px !important;
}
.preview-spreadsheet-editor .x-spreadsheet-scrollbar:hover::-webkit-scrollbar-thumb,
.preview-spreadsheet-editor .x-spreadsheet-scrollbar.is-scrolling::-webkit-scrollbar-thumb {
  background-color: var(--vscode-scrollbarSlider-background, rgba(128, 128, 128, 0.3)) !important;
}
.preview-spreadsheet-editor[data-preview-theme='dark'] .x-spreadsheet-scrollbar:hover::-webkit-scrollbar-thumb,
.preview-spreadsheet-editor[data-preview-theme='dark'] .x-spreadsheet-scrollbar.is-scrolling::-webkit-scrollbar-thumb,
.preview-spreadsheet-editor[data-preview-theme='gray'] .x-spreadsheet-scrollbar:hover::-webkit-scrollbar-thumb,
.preview-spreadsheet-editor[data-preview-theme='gray'] .x-spreadsheet-scrollbar.is-scrolling::-webkit-scrollbar-thumb {
  background-color: var(--vscode-scrollbarSlider-background, rgba(255, 255, 255, 0.4)) !important;
}`;
          document.head.appendChild(style);
        }
        if (!document.getElementById('easyview-xlsx-toolbar-icons')) {
          const icons = document.createElement('style');
          icons.id = 'easyview-xlsx-toolbar-icons';
          icons.textContent = spreadsheetToolbarIconCss();
          document.head.appendChild(icons);
        }
        const createSpreadsheet = resolveXSpreadsheetFactory(SpreadsheetModule);
        mountRef.current.innerHTML = '';
        const spreadsheet = createSpreadsheet(mountRef.current, {
          mode: 'edit',
          showToolbar: true,
          showGrid: true,
          showContextmenu: true,
          showBottomBar: false,
          style: { ...spreadsheetDefaultStyle(themeModeRef.current), valign: 'bottom' },
          view: {
            // Library subtracts fixed 41+41; compensate from measured CSS chrome
            // (toolbar may be collapsed to display:none — fixed 30px math left a bottom gap).
            height: () => spreadsheetViewHeight(mountRef.current),
            width: () => mountRef.current?.clientWidth || 800,
          },
        });
        ownedSpreadsheet = spreadsheet;
        sheetRef.current = spreadsheet;
        guardSpreadsheetFocus(mountRef.current);
        const percent = applySheetMetrics(
          spreadsheet,
          workbook.overview.active,
          sheets[0],
          zoomRef.current,
          zoomBySheet.current,
          metricsBySheet.current,
        );
        if (!disposed) setZoomPercent(percent);
        spreadsheet.loadData(sheets);
        refreshSheetRowCount(spreadsheet);
        spreadsheet.change(() => {
          if (disposed || switching.current) return;
          revisionRef.current++;
          setRevision(revisionRef.current);
          setDirty(true);
          refreshSheetRowCount(spreadsheet);
        });
        // Theme wraps draw.attr first; zoom must be outermost so every font px string scales.
        applyXSpreadsheetTheme(spreadsheet, themeModeRef.current);
        bindSpreadsheetZoom(spreadsheet, zoomRef.current);
        detachWheel = attachSpreadsheetWheelNormalization(mountRef.current, {
          onZoomDelta: (deltaY) => {
            if (disposed) return;
            const next = zoomPercentAfterWheel(zoomRef.current.scale * 100, deltaY);
            zoomRef.current.scale = next / 100;
            zoomBySheet.current.set(activeSheet.current, next);
            setZoomPercent(next);
            refreshSpreadsheetLayout(sheetRef.current);
          },
        });
        detachScrollbarReveal = attachSpreadsheetScrollbarReveal(mountRef.current);
        detachPaste = attachSpreadsheetPaste(spreadsheet, mountRef.current);
        detachFilter = attachSpreadsheetFilter(spreadsheet);
        detachTextWrap = attachSpreadsheetTextWrapAutoHeight(spreadsheet);
        detachSplitDropdowns = attachSpreadsheetToolbarSplitDropdowns(mountRef.current);
        patchSpreadsheetPixelScroll(spreadsheet);
        // Runtime sheet carries freeze-pane selector parts beyond XsSpreadsheetLike.
        patchSpreadsheetSelector(spreadsheet.sheet as any);
        spreadsheet.sheet?.selector?.resetAreaOffset?.();
        const onSelection = (): void => {
          selectionTouchedRef.current = true;
          refreshSelectionStats(spreadsheet);
        };
        spreadsheet.on?.('cell-selected', onSelection);
        spreadsheet.on?.('cells-selected', onSelection);

        // Portal mount after formatting buttons (divider/visuals live on embedded DocumentChrome, like Word).
        const toolbar = mountRef.current.querySelector<HTMLElement>('.x-spreadsheet-toolbar');
        if (toolbar) {
          exposeToolbarIconSprite(toolbar);
          let slot = toolbar.querySelector('[data-easyview-spreadsheet-chrome]') as HTMLElement | null;
          if (!slot) {
            slot = document.createElement('div');
            slot.setAttribute('data-easyview-spreadsheet-chrome', '');
            slot.className = 'preview-spreadsheet-chrome-slot';
          }
          const btns = toolbar.querySelector('.x-spreadsheet-toolbar-btns');
          if (btns?.nextSibling) toolbar.insertBefore(slot, btns.nextSibling);
          else if (btns) toolbar.appendChild(slot);
          else toolbar.appendChild(slot);
          detachToolbarOverflow?.();
          detachToolbarOverflow = attachSpreadsheetToolbarRtlOverflow(toolbar, slot);
          if (!disposed) setChromeSlot(slot);
        }

        window.setTimeout(() => {
          if (disposed || !mountRef.current) return;
          const mount = mountRef.current;
          spreadsheetMountSizeChanged(spreadsheet, mount.clientWidth, mount.clientHeight);
          refreshSpreadsheetLayout(spreadsheet);
        }, 0);
        resizeObserver = new ResizeObserver(() => {
          if (disposed) return;
          // Window drag fires resize before flex layout settles; reRender alone leaves a blank strip.
          // sheet.reload() toggles scrollbars and can re-fire this observer — skip no-op size changes
          // or the main thread thrashs and the whole app (including the tree) feels frozen.
          cancelAnimationFrame(resizeFrame);
          resizeFrame = requestAnimationFrame(() => {
            if (disposed || !mountRef.current) return;
            const mount = mountRef.current;
            if (!spreadsheetMountSizeChanged(spreadsheet, mount.clientWidth, mount.clientHeight)) return;
            refreshSpreadsheetLayout(spreadsheet);
          });
        });
        resizeObserver.observe(mountRef.current);
        if (!disposed) setLoading(false);
      } catch (reason) {
        releaseSpreadsheet();
        if (!disposed) {
          setError(reason);
          setLoading(false);
        }
      }
    }

    void boot();
    return () => {
      disposed = true;
      abort.abort();
      workbookRef.current?.dispose(); workbookRef.current = null;
      workingSheets.current.clear();
      detachWheel?.();
      detachWheel = null;
      detachScrollbarReveal?.();
      detachScrollbarReveal = null;
      detachPaste?.();
      detachPaste = null;
      detachFilter?.();
      detachFilter = null;
      detachTextWrap?.();
      detachTextWrap = null;
      detachSplitDropdowns?.();
      detachSplitDropdowns = null;
      detachToolbarOverflow?.();
      detachToolbarOverflow = null;
      cancelAnimationFrame(resizeFrame);
      resizeObserver?.disconnect();
      releaseSpreadsheet();
      if (generationRef.current === generation) generationRef.current++;
      setChromeSlot(null);
      if (mountRef.current) mountRef.current.innerHTML = '';
    };
  }, [descriptor.contentUrl, descriptor.sessionId, assets.spreadsheetWorkerUrl, refreshSheetRowCount]);

  React.useEffect(() => {
    const spreadsheet = sheetRef.current;
    if (!spreadsheet) return;
    // Theme rewraps draw.attr; re-bind zoom so ctx font hooks stay on the active draw.
    applyXSpreadsheetTheme(spreadsheet, themeMode);
    bindSpreadsheetZoom(spreadsheet, zoomRef.current);
  }, [themeMode]);

  // Toolbar collapses via shared upward animation — remeasure after the transition settles.
  React.useEffect(() => {
    const spreadsheet = sheetRef.current;
    if (!spreadsheet) return;
    const remeasure = (): void => {
      if (sheetRef.current !== spreadsheet) return;
      refreshSpreadsheetLayout(spreadsheet);
    };
    const frame = window.requestAnimationFrame(remeasure);
    const timer = window.setTimeout(remeasure, 200);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [pinnedOpen, descriptor.sessionId]);

  const save = React.useCallback(() => enqueuePreviewSave(saveChainRef, async () => {
    if (!host.writeBytes || !sheetRef.current) return;
    const spreadsheet = sheetRef.current;
    const generation = generationRef.current;
    const revision = revisionRef.current;
    const sessionId = descriptor.sessionId;
    setSaving(true);
    setSaveMessage(null);
    try {
      const workbook = workbookRef.current;
      if (!workbook) throw new Error(tPreview('spreadsheet.notReadyToSave'));
      workingSheets.current.set(activeSheet.current, spreadsheet.getData()[0]);
      const changes = [...workingSheets.current].map(([index, data]) => ({ index, data: structuredClone(data) }));
      const bytes = await workbook.save(changes);
      const result: PreviewWriteResult = await host.writeBytes(sessionId, bytes);
      if (generationRef.current !== generation) return;
      if (revisionRef.current === revision) setDirty(false);
      setSaveMessage(tPreview('common.savedSize', { size: (result.size / 1024).toFixed(result.size >= 10240 ? 0 : 1) }));
    } catch (reason) {
      if (generationRef.current === generation) setSaveMessage(reason instanceof Error ? reason.message : tPreview('common.saveFailed'));
      throw reason;
    } finally {
      if (generationRef.current === generation) setSaving(false);
    }
  }), [descriptor.sessionId, host]);

  usePreviewUnsaved(host, dirty, save, { autoSave: true, revision });

  const switchSheet = async (index: number): Promise<void> => {
    const workbook = workbookRef.current, spreadsheet = sheetRef.current;
    if (!workbook || !spreadsheet || switching.current || index === activeSheet.current) return;
    const generation = generationRef.current;
    workingSheets.current.set(activeSheet.current, structuredClone(spreadsheet.getData()[0]));
    switching.current = true; setLoading(true);
    setSelectionStats(null);
    try {
      const data = structuredClone(workingSheets.current.get(index) ?? await workbook.load(index));
      if (generation !== generationRef.current) return;
      activeSheet.current = index; setSelectedSheet(index);
      const percent = applySheetMetrics(spreadsheet, index, data, zoomRef.current, zoomBySheet.current, metricsBySheet.current);
      setZoomPercent(percent);
      spreadsheet.loadData([data]);
      patchSpreadsheetFilterRender(spreadsheet);
      patchSpreadsheetPixelScroll(spreadsheet);
      applyXSpreadsheetTheme(spreadsheet, themeModeRef.current);
      bindSpreadsheetZoom(spreadsheet, zoomRef.current);
      // Sheet switch restores default focus; hide until the user selects again.
      selectionTouchedRef.current = false;
      if (generation === generationRef.current) setSelectionStats(null);
      refreshSheetRowCount(spreadsheet);
      // Clear find hits on sheet switch; the dialog re-runs search against the new sheet.
      setFindMatches([]);
      setFindIndex(0);
      findMatchesRef.current = [];
      findIndexRef.current = 0;
    } catch (reason) {
      if (generation === generationRef.current) {
        setSaveMessage(reason instanceof Error && reason.message ? reason.message : tPreview('spreadsheet.switchFailed'));
      }
    }
    finally { switching.current = false; if (generation === generationRef.current) setLoading(false); }
  };

  const changeZoom = (percent: number): void => {
    const next = clampZoom(percent);
    zoomRef.current.scale = next / 100;
    zoomBySheet.current.set(activeSheet.current, next);
    setZoomPercent(next);
    // reload (not reRender): selection overlay and scrollbars must remeasure scaled rows/cols.
    refreshSpreadsheetLayout(sheetRef.current);
  };
  const fitZoom = (): void => {
    const mount = mountRef.current;
    const spreadsheet = sheetRef.current;
    if (!mount || !spreadsheet) return;
    changeZoom(fitZoomPercent(spreadsheet, mount.clientWidth, zoomRef.current.scale));
  };

  const releaseSheetKeyboard = React.useCallback((): void => {
    const sheet = sheetRef.current?.sheet as { focusing?: boolean } | undefined;
    if (sheet) sheet.focusing = false;
  }, []);

  const revealFindMatch = React.useCallback((match: SpreadsheetFindMatch | undefined): void => {
    if (!match) return;
    selectionTouchedRef.current = true;
    selectAndRevealSpreadsheetCell(sheetRef.current, match.ri, match.ci, { preserveExternalFocus: true });
    const data = sheetRef.current?.sheet?.data as {
      selector?: { range?: { sri: number; sci: number; eri: number; eci: number } };
      rows?: { getCell?(row: number, column: number): { text?: unknown } | null };
    } | undefined;
    const range = data?.selector?.range;
    if (data?.rows?.getCell && range) {
      setSelectionStats(computeSpreadsheetSelectionStats(
        (row, column) => {
          const text = data.rows?.getCell?.(row, column)?.text;
          return text == null ? null : String(text);
        },
        range,
      ));
    }
  }, []);

  const applyFindOptions = React.useCallback((options: FindOptions) => ({
    caseSensitive: options.matchCase,
    wholeWord: options.matchWholeWord,
  }), []);

  const handleSpreadsheetFind = React.useCallback((query: string, options: FindOptions): FindResult | null => {
    findOptionsRef.current = options;
    const matches = collectSpreadsheetFindMatches(
      spreadsheetActiveRows(sheetRef.current),
      query,
      applyFindOptions(options),
    );
    setFindMatches(matches);
    setFindIndex(0);
    findMatchesRef.current = matches;
    findIndexRef.current = 0;
    if (matches.length === 0) return { matches: [], totalCount: 0, currentIndex: 0 };
    revealFindMatch(matches[0]);
    return {
      matches: matches.map((match, index) => spreadsheetMatchToFindMatch(match, index)),
      totalCount: matches.length,
      currentIndex: 0,
    };
  }, [applyFindOptions, revealFindMatch]);

  const stepFind = React.useCallback((direction: 1 | -1): FindMatch | null => {
    const matches = findMatchesRef.current;
    if (matches.length === 0) return null;
    const next = (findIndexRef.current + direction + matches.length) % matches.length;
    setFindIndex(next);
    findIndexRef.current = next;
    revealFindMatch(matches[next]);
    return spreadsheetMatchToFindMatch(matches[next], next);
  }, [revealFindMatch]);

  const openFind = React.useCallback((): void => {
    setFindOpen(true);
    releaseSheetKeyboard();
  }, [releaseSheetKeyboard]);

  const closeFind = React.useCallback((): void => {
    setFindOpen(false);
    setFindMatches([]);
    setFindIndex(0);
    findMatchesRef.current = [];
    findIndexRef.current = 0;
  }, []);

  const refreshSheetAfterEdit = React.useCallback((): void => {
    const spreadsheet = sheetRef.current;
    spreadsheet?.sheet?.table?.render?.();
    spreadsheet?.reRender?.();
    revisionRef.current++;
    setRevision(revisionRef.current);
    setDirty(true);
    refreshSheetRowCount();
  }, [refreshSheetRowCount]);

  const replaceCurrentFindMatch = React.useCallback((replaceText: string): boolean => {
    const match = findMatchesRef.current[findIndexRef.current];
    const rows = sheetRef.current?.sheet?.data?.rows;
    if (!match || !rows?.setCellText) return false;
    rows.setCellText(match.ri, match.ci, replaceText);
    refreshSheetAfterEdit();
    return true;
  }, [refreshSheetAfterEdit]);

  const replaceAllFindMatches = React.useCallback((
    query: string,
    replaceText: string,
    options: FindOptions,
  ): number => {
    const matches = collectSpreadsheetFindMatches(
      spreadsheetActiveRows(sheetRef.current),
      query,
      applyFindOptions(options),
    );
    const rows = sheetRef.current?.sheet?.data?.rows;
    if (!rows?.setCellText || matches.length === 0) return 0;
    for (const match of matches) rows.setCellText(match.ri, match.ci, replaceText);
    refreshSheetAfterEdit();
    setFindMatches([]);
    setFindIndex(0);
    findMatchesRef.current = [];
    findIndexRef.current = 0;
    return matches.length;
  }, [applyFindOptions, refreshSheetAfterEdit]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const mount = mountRef.current;
      if (!mount?.isConnected) return;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'f') {
        event.preventDefault();
        event.stopPropagation();
        openFind();
        return;
      }
      if (!findOpen) return;
      if (key === 'escape') {
        event.preventDefault();
        event.stopPropagation();
        closeFind();
        return;
      }
      if (key === 'f3' || (mod && key === 'g')) {
        event.preventDefault();
        event.stopPropagation();
        stepFind(event.shiftKey ? -1 : 1);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [closeFind, findOpen, openFind, stepFind]);

  const reportSaveFailure = (reason: unknown) => {
    setSaveMessage(reason instanceof Error && reason.message ? reason.message : tPreview('common.saveFailed'));
  };

  const toolbarChrome = chromeSlot
    ? createPortal(
        h(DocumentChromeActions, {
          embedded: true,
          themeMode,
          themeDepth,
          onCycleTheme: cycleTheme,
          onDepthChange: setThemeDepth,
          onTogglePinned: togglePinned,
          dirty,
          saving,
          saveMessage,
          onSave: () => { if (host.requestHostSave) host.requestHostSave(); else void save().catch(reportSaveFailure); },
          documentActions: h(SpreadsheetFindToolbarButton, {
            onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
              event.stopPropagation();
              openFind();
            },
          }),
        }),
        chromeSlot,
      )
    : null;

  if (error) return h(ViewerError, { error });

  return h(DocumentRouteShell, {
    className: 'preview-spreadsheet-editor',
    themeMode,
    themeDepth,
    style: viewerVars,
    'data-ext': extension(descriptor.fileName),
    embedChrome: true,
    pinnedOpen,
    onTogglePinned: togglePinned,
    onCycleTheme: cycleTheme,
    onDepthChange: setThemeDepth,
  },
    h('div', {
      className: 'preview-spreadsheet-mount',
      ref: mountRef,
      'aria-busy': loading || undefined,
    }),
    h(SpreadsheetFindBar, {
      open: findOpen,
      matches: findMatches,
      matchIndex: findIndex,
      onInputFocus: releaseSheetKeyboard,
      onFind: handleSpreadsheetFind,
      onFindNext: () => stepFind(1),
      onFindPrevious: () => stepFind(-1),
      onReplace: replaceCurrentFindMatch,
      onReplaceAll: replaceAllFindMatches,
      onClose: closeFind,
    }),
    h('div', { className: 'preview-statusbar preview-spreadsheet-footer' },
      h('div', { className: 'preview-spreadsheet-tabs', role: 'tablist' },
        ...sheetNames.map((name, index) => h('button', { key: index, role: 'tab', 'aria-selected': selectedSheet === index, disabled: loading, onClick: () => { void switchSheet(index); } }, name))),
      h('div', { className: 'preview-spreadsheet-footer-end' },
        h(SpreadsheetSelectionStatsBar, { stats: selectionStats, rowCount: sheetRowCount }),
        h(ZoomControls, {
          percent: zoomPercent,
          onPercent: changeZoom,
          onStep: (direction) => { changeZoom(zoomPercent + direction * 10); },
          onReset: () => { changeZoom(100); },
          onFit: fitZoom,
        }),
      ),
    ),
    toolbarChrome,
    loading ? h('div', { className: 'preview-spreadsheet-loading' }, loadingElement(tPreview('spreadsheet.loadingEditor'))) : null,
  );
}

function resolveXSpreadsheetFactory(moduleValue: unknown): XsSpreadsheetFactory {
  const fromWindow = (window as unknown as Window & { x_spreadsheet?: XsSpreadsheetFactory }).x_spreadsheet;
  if (typeof fromWindow === 'function') return fromWindow;

  const mod = moduleValue as { default?: unknown } | XsSpreadsheetFactory | null;
  const candidate = mod && typeof mod === 'object' && 'default' in mod ? mod.default : mod;
  if (typeof candidate === 'function') {
    const fn = candidate as XsSpreadsheetFactory & { prototype?: { loadData?: unknown } };
    if (fn.prototype && typeof fn.prototype.loadData === 'function') {
      return (container, options) => new (fn as unknown as new (el: HTMLElement, opts?: Record<string, unknown>) => XsSpreadsheetInstance)(container, options);
    }
    return fn;
  }
  throw new Error(tPreview('spreadsheet.libraryLoadFailed'));
}
