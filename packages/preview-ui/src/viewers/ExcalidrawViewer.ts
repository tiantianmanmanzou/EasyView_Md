// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../css-modules.d.ts" />
import * as React from 'react';
import type { PreviewHost } from '../types';
import {
  h,
  loadingElement,
  ViewerError,
  type ViewerProps,
} from './shared';
import {
  DocumentChromeActions,
  DocumentRouteShell,
  useDocumentRouteTheme,
} from './DocumentRouteChrome';
import { ZoomControls } from './DocumentStatusBar';
import { clampZoom } from '../spreadsheet/spreadsheetZoom';
import { getLocale } from '@easyview/contracts/i18n';
import { tPreview } from '../preview.i18n';
import { usePreviewUnsaved } from './usePreviewUnsaved';
import { enqueuePreviewSave } from './previewSaveQueue';
import { usePreviewAssets } from '../assets';
import type { ExcalidrawEditorRef, ExcalidrawPersistFormat } from '@easyview/excalidraw-editor';

export interface ExcalidrawViewerProps extends ViewerProps {
  host?: PreviewHost;
}

function formatFromFileName(fileName: string): ExcalidrawPersistFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.excalidraw.svg')) return 'svg';
  if (lower.endsWith('.excalidraw.png')) return 'png';
  return 'json';
}

export function ExcalidrawViewer({ descriptor, host }: ExcalidrawViewerProps): React.ReactElement {
  if (!host?.writeBytes) {
    return h('div', { className: 'preview-viewer-message preview-viewer-error' },
      tPreview('excalidraw.saveUnavailable'));
  }
  return h(ExcalidrawEditorViewer, { descriptor, host });
}

function ExcalidrawEditorViewer({
  descriptor,
  host,
}: {
  descriptor: ViewerProps['descriptor'];
  host: PreviewHost;
}): React.ReactElement {
  const assets = usePreviewAssets();
  const editorRef = React.useRef<ExcalidrawEditorRef | null>(null);
  type EditorComponent = React.ComponentType<Record<string, unknown>>;
  const [EditorComp, setEditorComp] = React.useState<EditorComponent | null>(null);
  const [bytes, setBytes] = React.useState<Uint8Array | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [loading, setLoading] = React.useState(true);
  const [dirty, setDirty] = React.useState(false);
  const [revision, setRevision] = React.useState(0);
  const revisionRef = React.useRef(0);
  const saveChainRef = React.useRef(Promise.resolve());
  const [saving, setSaving] = React.useState(false);
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const [zoomPercent, setZoomPercent] = React.useState(100);
  const { themeMode, themeDepth, cycleTheme, setThemeDepth, appearance, viewerVars } =
    useDocumentRouteTheme(descriptor.relativePath);
  const format = formatFromFileName(descriptor.fileName);

  // Load editor + bytes in parallel
  React.useEffect(() => {
    let disposed = false;
    async function boot(): Promise<void> {
      setLoading(true);
      setError(null);
      setDirty(false);
      revisionRef.current = 0;
      setRevision(0);
      setSaveMessage(null);
      setBytes(null);
      try {
        const [{ ExcalidrawEditor: Editor }, response] = await Promise.all([
          import('@easyview/excalidraw-editor'),
          fetch(descriptor.contentUrl),
        ]);
        if (!response.ok) throw new Error(tPreview('excalidraw.readFailed', { status: response.status }));
        const buffer = await response.arrayBuffer();
        if (buffer.byteLength === 0) throw new Error(tPreview('excalidraw.emptyDocument'));
        if (disposed) return;
        setEditorComp(() => Editor as unknown as EditorComponent);
        setBytes(new Uint8Array(buffer));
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

  const persist = React.useCallback(async (data: Uint8Array, saveRevision: number) => {
    if (!host.writeBytes) throw new Error(tPreview('excalidraw.saveUnavailable'));
    const result = await host.writeBytes(descriptor.sessionId, data);
    editorRef.current?.markSaved?.();
    if (revisionRef.current === saveRevision) setDirty(false);
    setSaveMessage(tPreview('common.savedSize', { size: (result.size / 1024).toFixed(result.size >= 10240 ? 0 : 1) }));
    return result;
  }, [descriptor.sessionId, host]);

  const save = React.useCallback(() => enqueuePreviewSave(saveChainRef, async () => {
    const saveRevision = revisionRef.current;
    setSaving(true);
    setSaveMessage(null);
    try {
      const data = await editorRef.current?.save();
      if (!data) throw new Error(tPreview('excalidraw.notReadyToSave'));
      await persist(data, saveRevision);
    } catch (reason) {
      setSaveMessage(reason instanceof Error ? reason.message : tPreview('common.saveFailed'));
      throw reason;
    } finally {
      setSaving(false);
    }
  }), [persist]);

  usePreviewUnsaved(host, dirty, save, { autoSave: true, revision });

  // Mod+S for desktop host (no requestHostSave)
  React.useEffect(() => {
    if (loading || !bytes) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      const isMod = event.metaKey || event.ctrlKey;
      if (isMod && event.key === 's') {
        event.preventDefault();
        if (host.requestHostSave) {
          host.requestHostSave();
        } else {
          void save().catch(() => undefined);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bytes, host, loading, save]);

  // Dark uses Excalidraw THEME_FILTER (canvas invert); light/gray paint the depth color directly.
  const excalidrawTheme: 'light' | 'dark' = themeMode === 'dark' ? 'dark' : 'light';
  const assetBaseUrl = assets.excalidrawAssetBaseUrl ?? '';
  const canvasBackgroundColor = themeMode === 'dark' ? '#ffffff' : appearance.background;

  if (error) return h(ViewerError, { error });

  // Left rail owns expand/collapse (props-panel style); chrome only keeps save + theme.
  const toolbarExtra = React.useMemo(() => (
    h(DocumentChromeActions, {
      embedded: true,
      themeMode,
      themeDepth,
      onCycleTheme: cycleTheme,
      onDepthChange: setThemeDepth,
      dirty,
      saving,
      saveDisabled: !bytes,
      saveMessage,
      onSave: () => {
        if (host.requestHostSave) host.requestHostSave();
        else void save().catch((reason) => {
          setSaveMessage(reason instanceof Error && reason.message ? reason.message : tPreview('common.saveFailed'));
        });
      },
    })
  ), [bytes, cycleTheme, dirty, host, save, saveMessage, saving, setThemeDepth, themeDepth, themeMode]);

  const zoom = React.useMemo(() => ({
    percent: clampZoom(zoomPercent),
    onPercent: (percent: number) => {
      const next = clampZoom(percent);
      setZoomPercent(next);
      editorRef.current?.setZoomPercent(next);
    },
    onStep: (direction: -1 | 1) => {
      editorRef.current?.zoomByStep(direction);
      const next = editorRef.current?.getZoomPercent();
      if (typeof next === 'number') setZoomPercent(next);
    },
    onReset: () => {
      setZoomPercent(100);
      editorRef.current?.setZoomPercent(100);
    },
    onFit: () => {
      editorRef.current?.zoomToFit();
      const next = editorRef.current?.getZoomPercent();
      if (typeof next === 'number') setZoomPercent(next);
    },
  }), [zoomPercent]);

  // Canvas menu + EasyView chrome in App-toolbar; zoom matches PDF/DOCX status-bar style.
  return h(DocumentRouteShell, {
    className: 'preview-excalidraw-editor',
    themeMode,
    themeDepth,
    style: viewerVars,
    onCycleTheme: cycleTheme,
    onDepthChange: setThemeDepth,
    embedChrome: true,
    pinnedOpen: true,
  },
    h('div', { className: 'preview-excalidraw-mount' },
      loading || !EditorComp || !bytes
        ? loadingElement(tPreview('excalidraw.loadingEditor'))
        : h(EditorComp as React.ComponentType<{
            ref: React.Ref<ExcalidrawEditorRef>;
            initialBytes: Uint8Array;
            format: ExcalidrawPersistFormat;
            fileName: string;
            theme: 'light' | 'dark';
            productTheme?: 'light' | 'gray' | 'dark';
            canvasBackgroundColor?: string;
            toolbarExtra?: React.ReactNode;
            langCode: string;
            assetBaseUrl: string;
            readOnly?: boolean;
            onZoomChange?: (percent: number) => void;
            onDirtyChange?: (dirty: boolean) => void;
            onContentChange?: () => void;
            onError?: (error: Error) => void;
          }>, {
            ref: editorRef,
            key: `excalidraw-${descriptor.sessionId}`,
            initialBytes: bytes,
            format,
            fileName: descriptor.fileName,
            theme: excalidrawTheme,
            productTheme: themeMode,
            canvasBackgroundColor,
            toolbarExtra,
            langCode: getLocale() === 'en' ? 'en' : 'zh-CN',
            assetBaseUrl,
            readOnly: false,
            onZoomChange: setZoomPercent,
            onDirtyChange: setDirty,
            onContentChange: () => {
              revisionRef.current += 1;
              setRevision(revisionRef.current);
            },
            onError: (err: Error) => setError(err),
          }),
    ),
    !loading && EditorComp && bytes
      ? h('div', { className: 'preview-statusbar preview-document-statusbar' },
          h(ZoomControls, zoom),
        )
      : null,
  );
}
