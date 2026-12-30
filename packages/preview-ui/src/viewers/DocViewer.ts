// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../css-modules.d.ts" />
import * as React from 'react';
import { createPortal } from 'react-dom';
import type { DocxEditorRef } from '@easyview/docx-react';
import type { PreviewWriteResult } from '@easyview/contracts';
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
  DocumentExportIcon,
  DocumentHighlightIcon,
  DocumentPrintIcon,
  DocumentRouteShell,
  easyViewThemeToDocxColorMode,
  readWordCommentsSidebarOpen,
  readWordShowHighlights,
  useDocumentRouteTheme,
  useToolbarPinned,
  writeWordCommentsSidebarOpen,
  writeWordShowHighlights,
} from './DocumentRouteChrome';
import { isEditableWordFile } from '../word/editableFormats';
import { tPreview } from '../preview.i18n';
import { installPreviewSidebarResize } from '../previewSidebarResize';
import { PREVIEW_SIDEBAR_ICON } from '../previewSidebarToggle';
import { readWordOutlinePinned, writeWordOutlinePinned } from './wordOutlinePrefs';
import { installWordOutline, wordOutlineLabels } from './wordOutlinePane';
import { createDocxEditorOutlineSource, type DocxOutlineEditor } from './wordOutlineSources';
import { DocumentStatusBar, useDocumentPages } from './DocumentStatusBar';
import { zoomPercentAfterWheel } from '../spreadsheet/spreadsheetZoom';
import { readTwoPageView, TwoPageButton, twoPageFitScale, writeTwoPageView } from './twoPageView';
import { usePreviewUnsaved } from './usePreviewUnsaved';
import { enqueuePreviewSave } from './previewSaveQueue';

export interface DocViewerProps extends ViewerProps {
  host?: PreviewHost;
}

/**
 * Word route handler: editable OOXML (.docx/.dotx) when the host can write bytes;
 * .doc and other word formats stay on UniversalFilePreview (same chrome as PDF).
 * Theme uses EasyView per-file preview theme only — DocxEditor has no independent theme UI.
 *
 * Top formatting bar comes from DocxEditor (`showToolbar` + `toolbarExtra`).
 * EasyView save/export/print/theme/collapse are injected into that same bar via toolbarExtra,
 * Collapse keeps the host toolbar mounted and hides it with the shared upward animation.
 */
export function DocViewer({ descriptor, host }: DocViewerProps): React.ReactElement {
  if (isEditableWordFile(descriptor.fileName) && host?.writeBytes) {
    return h(WordEditor, { descriptor, host });
  }
  // .doc pages are fixed boxes the stage can lay out in pairs; the read-only DOCX renderer stretches
  // every page frame across the full width.
  return h('div', { className: 'preview-readonly-office' },
    h('p', { className: 'preview-notice', role: 'status' }, tPreview('word.readonlyNotice')),
    h(UniversalFilePreview, { descriptor, loadingLabel: tPreview('word.loadingViewer'), twoPage: extension(descriptor.fileName) === '.doc' }),
  );
}

const DOCX_PAGE_SELECTOR = '.paged-editor__pages > .layout-page';

function WordEditor({ descriptor, host }: { descriptor: ViewerProps['descriptor']; host: PreviewHost }): React.ReactElement {
  const editorRef = React.useRef<DocxEditorRef | null>(null);
  const [DocxEditor, setDocxEditor] = React.useState<React.ComponentType<Record<string, unknown>> | null>(null);
  const [buffer, setBuffer] = React.useState<ArrayBuffer | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [loading, setLoading] = React.useState(true);
  const [dirty, setDirty] = React.useState(false);
  const [revision, setRevision] = React.useState(0);
  const revisionRef = React.useRef(0);
  const saveChainRef = React.useRef(Promise.resolve());
  const [saving, setSaving] = React.useState(false);
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const { themeMode, themeDepth, cycleTheme, setThemeDepth, viewerVars } = useDocumentRouteTheme(descriptor.relativePath);
  const { pinnedOpen, togglePinned } = useToolbarPinned();
  const [commentsSidebarOpen, setCommentsSidebarOpen] = React.useState(readWordCommentsSidebarOpen);
  const [showHighlights, setShowHighlights] = React.useState(readWordShowHighlights);
  // DocxEditor auto-opens the comments sidebar when a document has comments.
  // Accept opens only from comment-related controls — not theme / save / other toolbar clicks.
  const commentsSidebarUserGestureRef = React.useRef(false);
  const colorMode = easyViewThemeToDocxColorMode(themeMode);
  const mountRef = React.useRef<HTMLDivElement | null>(null);
  const outlineListenersRef = React.useRef(new Set<() => void>());
  const [sidebarHidden, setSidebarHidden] = React.useState(() => !readWordOutlinePinned());
  const [zoomPercent, setZoomPercent] = React.useState(100);
  const pages = useDocumentPages(mountRef, loading || !DocxEditor || !buffer ? null : DOCX_PAGE_SELECTOR);
  const zoomPercentRef = React.useRef(zoomPercent);
  zoomPercentRef.current = zoomPercent;
  const applyZoom = React.useCallback((percent: number) => {
    const next = Math.min(400, Math.max(10, Math.round(percent)));
    setZoomPercent(next);
    editorRef.current?.setZoom(next / 100);
    return next;
  }, []);
  // Trackpad pinch arrives as ctrl+wheel in Chromium; keep bottom zoom chrome in sync.
  React.useEffect(() => {
    const mount = mountRef.current;
    if (!mount || loading || !buffer) return;
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      if (event.deltaY === 0) return;
      applyZoom(zoomPercentAfterWheel(zoomPercentRef.current, event.deltaY));
    };
    mount.addEventListener('wheel', onWheel, { passive: false });
    return () => { mount.removeEventListener('wheel', onWheel); };
  }, [applyZoom, buffer, loading]);
  const [twoPageOn, setTwoPageOn] = React.useState(readTwoPageView);
  const spreadZoomRef = React.useRef<number | null>(null);
  const fitSpread = React.useCallback(() => {
    const mount = mountRef.current;
    // Zoom scales the pages with a transform; their layout boxes stay at 100%.
    const scale = mount ? twoPageFitScale(mount, DOCX_PAGE_SELECTOR, 1) : null;
    if (scale) spreadZoomRef.current = applyZoom(scale * 100);
  }, [applyZoom]);
  const hasPages = (pages?.count ?? 0) > 0;
  React.useEffect(() => {
    if (twoPageOn && hasPages) fitSpread();
  }, [twoPageOn, hasPages, fitSpread]);
  React.useEffect(() => {
    const mount = mountRef.current;
    if (!twoPageOn || !hasPages || !mount) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (zoomPercentRef.current === spreadZoomRef.current) fitSpread();
      });
    });
    observer.observe(mount);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [twoPageOn, hasPages, fitSpread]);
  const toggleTwoPage = React.useCallback(() => {
    setTwoPageOn((on) => {
      writeTwoPageView(!on);
      return !on;
    });
    spreadZoomRef.current = null;
    if (twoPageOn) applyZoom(100);
  }, [applyZoom, twoPageOn]);
  const toggleSidebar = React.useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setSidebarHidden((hidden) => {
      const nextHidden = !hidden;
      writeWordOutlinePinned(!nextHidden);
      return nextHidden;
    });
  }, []);
  const notifyOutline = React.useCallback(() => {
    outlineListenersRef.current.forEach(listener => listener());
  }, []);

  // Minimap pin / sidebar unpin updates prefs inside installWordOutline; keep React toggle in sync.
  React.useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const onPinned = (event: Event) => {
      const pinned = (event as CustomEvent<{ pinned?: boolean }>).detail?.pinned;
      if (typeof pinned === 'boolean') setSidebarHidden(!pinned);
    };
    mount.addEventListener('easyview-word-outline-pinned', onPinned);
    return () => mount.removeEventListener('easyview-word-outline-pinned', onPinned);
  }, [buffer, loading]);

  React.useEffect(() => {
    const isCommentsControl = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return false;
      const el = target.closest('button, [role="button"], [title], [aria-label]');
      if (!el) return false;
      const label = `${el.getAttribute('title') || ''} ${el.getAttribute('aria-label') || ''}`.toLowerCase();
      return /comment|批注|注释|修订/.test(label);
    };
    const markCommentsGesture = (event: Event) => {
      if (!isCommentsControl(event.target)) return;
      commentsSidebarUserGestureRef.current = true;
      window.setTimeout(() => {
        commentsSidebarUserGestureRef.current = false;
      }, 500);
    };
    window.addEventListener('pointerdown', markCommentsGesture, true);
    window.addEventListener('keydown', markCommentsGesture, true);
    return () => {
      window.removeEventListener('pointerdown', markCommentsGesture, true);
      window.removeEventListener('keydown', markCommentsGesture, true);
    };
  }, []);

  const onCommentsSidebarOpenChange = React.useCallback((open: boolean) => {
    if (open && !commentsSidebarUserGestureRef.current) return;
    setCommentsSidebarOpen(open);
    writeWordCommentsSidebarOpen(open);
  }, []);

  React.useEffect(() => {
    let disposed = false;
    async function boot(): Promise<void> {
      setLoading(true);
      setError(null);
      setDirty(false);
      revisionRef.current = 0;
      setRevision(0);
      setSaveMessage(null);
      setBuffer(null);
      try {
        const [{ DocxEditor: Editor }, response] = await Promise.all([
          import('@easyview/docx-react'),
          fetch(descriptor.contentUrl),
        ]);
        await import('@easyview/docx-react/styles.css');
        // DocxEditor CSS injects after linked preview.css; re-assert left-gutter kill last.
        if (!document.getElementById('easyview-docx-gutter-fix')) {
          const style = document.createElement('style');
          style.id = 'easyview-docx-gutter-fix';
          style.textContent = `
.preview-word-editor,
.preview-word-editor .ep-root {
  --doc-scrollbar-size: 3px;
}
.preview-word-editor .ep-root,
.preview-word-editor .ep-root .docx-editor__scroll-container,
.preview-word-editor .docx-editor__scroll-container,
.preview-word-editor .ep-root .docx-editor-vue__pages-viewport,
.preview-word-editor .docx-editor-vue__pages-viewport {
  scrollbar-gutter: auto !important;
  scrollbar-width: auto !important;
  scrollbar-color: auto !important;
  background: var(--file-viewer-bg, #fff) !important;
  background-color: var(--file-viewer-bg, #fff) !important;
  border-left: 0 !important;
  padding-left: 0 !important;
  margin-left: 0 !important;
}
.preview-word-editor .ep-root .docx-editor__scroll-container::-webkit-scrollbar,
.preview-word-editor .docx-editor__scroll-container::-webkit-scrollbar,
.preview-word-editor .ep-root .docx-editor-vue__pages-viewport::-webkit-scrollbar,
.preview-word-editor .docx-editor-vue__pages-viewport::-webkit-scrollbar {
  width: 3px !important;
  height: 3px !important;
}
html, body, .preview-root, .preview-shell, .preview-content, .preview-word-editor {
  margin-left: 0 !important;
  padding-left: 0 !important;
  border-left: 0 !important;
  scrollbar-gutter: auto !important;
}`;
          document.head.appendChild(style);
        }
        if (!response.ok) throw new Error(tPreview('word.readFailed', { status: response.status }));
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength === 0) throw new Error(tPreview('word.emptyDocument'));
        if (disposed) return;
        setDocxEditor(() => Editor as unknown as React.ComponentType<Record<string, unknown>>);
        setBuffer(bytes);
        setLoading(false);
      } catch (reason) {
        if (!disposed) {
          setError(reason);
          setLoading(false);
        }
      }
    }
    void boot();
    return () => { disposed = true; };
  }, [descriptor.contentUrl, descriptor.sessionId]);

  // EasyView outline rail (replaces DocxEditor's floating outline): headings from ProseMirror,
  // re-collected after edits; sits below the formatting bar and shifts the page area right.
  React.useEffect(() => {
    const mount = mountRef.current;
    if (loading || !buffer || !mount) return;
    const viewerRoot = mount.closest<HTMLElement>('.preview-universal-viewer') ?? mount;
    const listeners = outlineListenersRef.current;
    const source = createDocxEditorOutlineSource(
      mount,
      () => editorRef.current as unknown as DocxOutlineEditor | null,
      (onChange) => {
        listeners.add(onChange);
        return () => { listeners.delete(onChange); };
      },
    );
    const controller = installWordOutline(mount, source, wordOutlineLabels());
    const disposeResize = installPreviewSidebarResize(viewerRoot);
    mount.dataset.wordOutline = 'on';
    let scroller: HTMLElement | null = null;
    const place = () => {
      if (!scroller) return;
      const top = scroller.getBoundingClientRect().top - mount.getBoundingClientRect().top;
      mount.style.setProperty('--word-outline-top', `${Math.max(0, Math.round(top))}px`);
    };
    // The scroller's height changes whenever the formatting bar above it does.
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    const watch = () => {
      const next = mount.querySelector<HTMLElement>('.docx-editor__scroll-container');
      if (next === scroller) return;
      if (scroller) resize?.unobserve(scroller);
      scroller = next;
      if (scroller) resize?.observe(scroller);
      place();
      controller.refresh();
    };
    const observer = new MutationObserver(watch);
    observer.observe(mount, { childList: true, subtree: true });
    watch();
    const late = window.setTimeout(place, 300);
    return () => {
      window.clearTimeout(late);
      observer.disconnect();
      resize?.disconnect();
      disposeResize();
      controller.dispose();
      delete mount.dataset.wordOutline;
      mount.style.removeProperty('--word-outline-top');
    };
  }, [buffer, loading]);

  // Inline-beat any remaining left gutter after mount / layout.
  React.useEffect(() => {
    if (loading || !buffer) return;
    const apply = () => {
      document.querySelectorAll<HTMLElement>(
        [
          '.preview-word-editor .docx-editor__scroll-container',
          '.preview-word-editor .docx-editor-vue__pages-viewport',
          '.preview-word-editor .ep-root',
        ].join(','),
      ).forEach((el) => {
        el.style.setProperty('scrollbar-gutter', 'auto', 'important');
        el.style.setProperty('scrollbar-width', 'auto', 'important');
        el.style.setProperty('scrollbar-color', 'auto', 'important');
        el.style.setProperty('background', 'var(--file-viewer-bg, #fff)', 'important');
        el.style.setProperty('background-color', 'var(--file-viewer-bg, #fff)', 'important');
        el.style.setProperty('border-left', '0', 'important');
        el.style.setProperty('padding-left', '0', 'important');
        el.style.setProperty('margin-left', '0', 'important');
      });
      for (const el of [document.documentElement, document.body]) {
        el.style.setProperty('padding-left', '0', 'important');
        el.style.setProperty('margin-left', '0', 'important');
        el.style.setProperty('scrollbar-gutter', 'auto', 'important');
      }
    };
    apply();
    const timer = window.setTimeout(apply, 50);
    return () => window.clearTimeout(timer);
  }, [buffer, loading, themeMode]);

  const persist = React.useCallback(async (bytes: ArrayBuffer, saveRevision: number) => {
    if (!host.writeBytes) throw new Error(tPreview('word.saveUnavailable'));
    const result: PreviewWriteResult = await host.writeBytes(descriptor.sessionId, new Uint8Array(bytes));
    if (revisionRef.current === saveRevision) setDirty(false);
    setSaveMessage(tPreview('common.savedSize', { size: (result.size / 1024).toFixed(result.size >= 10240 ? 0 : 1) }));
    return result;
  }, [descriptor.sessionId, host]);

  const save = React.useCallback(() => enqueuePreviewSave(saveChainRef, async () => {
    const saveRevision = revisionRef.current;
    setSaving(true);
    setSaveMessage(null);
    try {
      const bytes = await editorRef.current?.save();
      if (!bytes) throw new Error(tPreview('word.notReadyToSave'));
      await persist(bytes, saveRevision);
    } catch (reason) {
      setSaveMessage(reason instanceof Error ? reason.message : tPreview('common.saveFailed'));
      throw reason;
    } finally {
      setSaving(false);
    }
  }), [persist]);

  usePreviewUnsaved(host, dirty, save, { autoSave: true, revision });

  const exportDocx = React.useCallback(async () => {
    try {
      const bytes = await editorRef.current?.save();
      if (!bytes) throw new Error(tPreview('word.notReadyToExport'));
      const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = descriptor.fileName.replace(/\.docx$/i, '') + '.docx';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (reason) {
      setSaveMessage(reason instanceof Error ? reason.message : tPreview('word.exportFailed'));
    }
  }, [descriptor.fileName]);

  const printDoc = React.useCallback(() => {
    editorRef.current?.print();
  }, []);

  const documentActions = React.useMemo(() => (
    h(React.Fragment, null,
      h('button', {
        type: 'button',
        className: 'preview-chrome-btn preview-chrome-btn--icon',
        title: tPreview('word.exportDocx'),
        'aria-label': tPreview('word.export'),
        disabled: !buffer || saving,
        onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          void exportDocx();
        },
      }, h(DocumentExportIcon, null)),
      h('button', {
        type: 'button',
        className: 'preview-chrome-btn preview-chrome-btn--icon',
        title: tPreview('word.print'),
        'aria-label': tPreview('word.print'),
        disabled: !buffer,
        onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          printDoc();
        },
      }, h(DocumentPrintIcon, null)),
      h('button', {
        type: 'button',
        className: 'preview-chrome-btn preview-chrome-btn--icon',
        title: tPreview('word.showHighlights'),
        'aria-label': tPreview('word.showHighlights'),
        'aria-pressed': showHighlights,
        disabled: !buffer,
        onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          setShowHighlights((show) => {
            writeWordShowHighlights(!show);
            return !show;
          });
        },
      }, h(DocumentHighlightIcon, null)),
      h(TwoPageButton, { on: twoPageOn, disabled: !buffer, onToggle: toggleTwoPage }),
    )
  ), [buffer, exportDocx, printDoc, saving, showHighlights, toggleTwoPage, twoPageOn]);

  // Sidebar toggle leads the formatting bar (before undo), like installPreviewSidebarToggle does
  // for @file-viewer toolbars. DocxEditor only appends toolbarExtra, so the button is portaled
  // into a slot kept as the bar's first child.
  const [leadingSlot, setLeadingSlot] = React.useState<HTMLElement | null>(null);
  const editorReady = !loading && !!DocxEditor && !!buffer;
  React.useEffect(() => {
    const mount = mountRef.current;
    if (!editorReady || !mount) return;
    const slot = document.createElement('span');
    slot.className = 'preview-word-leading-actions';
    let bar: HTMLElement | null = null;
    const place = (): void => {
      const next = mount.querySelector<HTMLElement>('[data-testid="formatting-bar"]');
      if (next && next !== bar) {
        bar = next;
        // Bar found: stop watching the (busy) document subtree; the bar observer keeps the slot first.
        mountObserver.disconnect();
        barObserver.disconnect();
        barObserver.observe(next, { childList: true });
      }
      if (bar && bar.firstElementChild !== slot) bar.prepend(slot);
    };
    const barObserver = new MutationObserver(place);
    const mountObserver = new MutationObserver(place);
    mountObserver.observe(mount, { childList: true, subtree: true });
    place();
    setLeadingSlot(slot);
    return () => {
      mountObserver.disconnect();
      barObserver.disconnect();
      slot.remove();
      setLeadingSlot(null);
    };
  }, [editorReady]);

  const sidebarToggle = leadingSlot
    ? createPortal(h('button', {
        type: 'button',
        className: 'preview-chrome-btn preview-chrome-btn--icon preview-word-outline-toggle',
        title: tPreview('toolbar.toggleSidebar'),
        'aria-label': tPreview('toolbar.toggleSidebar'),
        'aria-pressed': !sidebarHidden,
        onClick: toggleSidebar,
        dangerouslySetInnerHTML: { __html: PREVIEW_SIDEBAR_ICON },
      }), leadingSlot)
    : null;

  const toolbarExtra = React.useMemo(() => (
    h(DocumentChromeActions, {
      embedded: true,
      themeMode,
      themeDepth,
      onCycleTheme: cycleTheme,
      onDepthChange: setThemeDepth,
      onTogglePinned: togglePinned,
      dirty,
      saving,
      saveDisabled: !buffer,
      saveMessage,
      onSave: () => {
        if (host.requestHostSave) host.requestHostSave();
        else void save().catch((reason) => {
          setSaveMessage(reason instanceof Error && reason.message ? reason.message : tPreview('common.saveFailed'));
        });
      },
      documentActions,
    })
  ), [buffer, cycleTheme, dirty, documentActions, save, saveMessage, saving, setThemeDepth, themeDepth, themeMode, togglePinned]);

  if (error) return h(ViewerError, { error });

  return h(DocumentRouteShell, {
    className: 'preview-word-editor',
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
    loading || !DocxEditor || !buffer
      ? loadingElement(tPreview('word.loadingEditor'))
      : h('div', {
          className: 'preview-word-mount',
          ref: mountRef,
          'data-preview-sidebar': sidebarHidden ? 'hidden' : 'visible',
          'data-highlights': showHighlights ? 'visible' : 'hidden',
        },
          sidebarToggle,
          h(DocxEditor, {
            ref: editorRef,
            key: `docx-${descriptor.sessionId}`,
            documentBuffer: buffer,
            mode: 'editing',
            // Display-only mapping from EasyView theme. Never 'system'; no editor-local theme persistence.
            // colorMode updates in place — do not key on it (remount would wipe edits and auto-open comments).
            colorMode,
            showToolbar: true,
            showFileOpen: false,
            showHelpMenu: false,
            showZoomControl: false,
            pagesPerRow: twoPageOn ? 2 : 1,
            onZoomChange: (zoom: number) => {
              const next = Math.round(zoom * 100);
              setZoomPercent((current) => (current === next ? current : next));
            },
            // EasyView renders its own outline rail (see installWordOutline above).
            showOutline: false,
            showOutlineButton: false,
            showRuler: false,
            // Filename + File/Format/Insert menu row are hidden via CSS; keep a single formatting bar.
            // EasyView chrome is injected into that same formatting-bar via toolbarExtra.
            renderLogo: () => null,
            toolbarExtra,
            author: 'EasyView',
            documentName: descriptor.fileName,
            commentsSidebarOpen,
            onCommentsSidebarOpenChange,
            onChange: () => {
              revisionRef.current += 1;
              setRevision(revisionRef.current);
              setDirty(true);
              notifyOutline();
            },
            onSave: (next: ArrayBuffer) => {
              void (async () => {
                const saveRevision = revisionRef.current;
                setSaving(true);
                setSaveMessage(null);
                try {
                  await persist(next, saveRevision);
                } catch (reason) {
                  setSaveMessage(reason instanceof Error ? reason.message : tPreview('common.saveFailed'));
                } finally {
                  setSaving(false);
                }
              })();
            },
            onError: (err: Error) => setError(err),
            style: { height: '100%', width: '100%' },
          }),
        ),
    !(loading || !DocxEditor || !buffer) ? h(DocumentStatusBar, {
      pages,
      percent: zoomPercent,
      onPercent: applyZoom,
      onStep: (direction) => { applyZoom(zoomPercent + direction * 10); },
      onReset: () => { applyZoom(100); },
      onFit: () => {
        if (twoPageOn) {
          fitSpread();
          return;
        }
        const mount = mountRef.current;
        const pages = mount?.querySelector('.paged-editor__pages');
        const scroller = pages?.closest('.ep-root') as HTMLElement | null;
        const zoom = zoomPercent / 100;
        if (!pages || !scroller || zoom <= 0) return;
        const natural = pages.getBoundingClientRect().width / zoom;
        const available = scroller.clientWidth - 48;
        if (natural > 0 && available > 0) applyZoom((available / natural) * 100);
      },
    }) : null,
  );
}
