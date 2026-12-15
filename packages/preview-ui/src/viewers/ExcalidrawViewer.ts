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
  DocumentRouteShell,
  useDocumentRouteTheme,
  useToolbarPinned,
} from './DocumentRouteChrome';
import { getLocale } from '@easyview/contracts/i18n';
import { tPreview } from '../preview.i18n';
import { usePreviewUnsaved } from './usePreviewUnsaved';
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

function mimeForFormat(format: ExcalidrawPersistFormat): string {
  switch (format) {
    case 'svg': return 'image/svg+xml';
    case 'png': return 'image/png';
    default: return 'application/json';
  }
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
  const [saving, setSaving] = React.useState(false);
  const [saveMessage, setSaveMessage] = React.useState<string | null>(null);
  const { themeMode, themeDepth, cycleTheme, setThemeDepth, viewerVars } =
    useDocumentRouteTheme(descriptor.relativePath);
  const { pinnedOpen, togglePinned } = useToolbarPinned();
  const format = formatFromFileName(descriptor.fileName);

  // Load editor + bytes in parallel
  React.useEffect(() => {
    let disposed = false;
    async function boot(): Promise<void> {
      setLoading(true);
      setError(null);
      setDirty(false);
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

  const persist = React.useCallback(async (data: Uint8Array) => {
    if (!host.writeBytes) throw new Error(tPreview('excalidraw.saveUnavailable'));
    const result = await host.writeBytes(descriptor.sessionId, data);
    setDirty(false);
    setSaveMessage(tPreview('common.savedSize', { size: (result.size / 1024).toFixed(result.size >= 10240 ? 0 : 1) }));
    return result;
  }, [descriptor.sessionId, host]);

  const save = React.useCallback(async () => {
    if (saving) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      const data = await editorRef.current?.save();
      if (!data) throw new Error(tPreview('excalidraw.notReadyToSave'));
      await persist(data);
    } catch (reason) {
      setSaveMessage(reason instanceof Error ? reason.message : tPreview('common.saveFailed'));
      throw reason;
    } finally {
      setSaving(false);
    }
  }, [persist, saving]);

  usePreviewUnsaved(host, dirty, save);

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

  const exportAs = React.useCallback(async (exportFormat: ExcalidrawPersistFormat) => {
    try {
      const data = await editorRef.current?.save(exportFormat);
      if (!data) throw new Error(tPreview('excalidraw.notReadyToSave'));
      const ext = exportFormat === 'png' ? '.excalidraw.png' : '.excalidraw.svg';
      const baseName = descriptor.fileName.replace(/\.excalidraw(\.(svg|png|json))?$/i, '');
      const blob = new Blob([data.buffer as ArrayBuffer], { type: mimeForFormat(exportFormat) });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = baseName + ext;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (reason) {
      setSaveMessage(reason instanceof Error ? reason.message : tPreview('excalidraw.exportFailed'));
    }
  }, [descriptor.fileName]);

  const documentActions = React.useMemo(() => (
    h(React.Fragment, null,
      h('button', {
        type: 'button',
        className: 'preview-chrome-btn preview-chrome-btn--icon',
        title: tPreview('excalidraw.exportPng'),
        'aria-label': tPreview('excalidraw.exportPng'),
        disabled: !bytes || saving,
        onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          void exportAs('png');
        },
      }, '↓PNG'),
      h('button', {
        type: 'button',
        className: 'preview-chrome-btn preview-chrome-btn--icon',
        title: tPreview('excalidraw.exportSvg'),
        'aria-label': tPreview('excalidraw.exportSvg'),
        disabled: !bytes || saving,
        onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
          event.stopPropagation();
          void exportAs('svg');
        },
      }, '↓SVG'),
    )
  ), [bytes, exportAs, saving]);

  const excalidrawTheme: 'light' | 'dark' = themeMode === 'dark' ? 'dark' : 'light';
  const assetBaseUrl = assets.excalidrawAssetBaseUrl ?? '';

  if (error) return h(ViewerError, { error });

  return h(DocumentRouteShell, {
    className: 'preview-excalidraw-editor',
    themeMode,
    themeDepth,
    style: viewerVars,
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
    documentActions,
    onCycleTheme: cycleTheme,
    onDepthChange: setThemeDepth,
    pinnedOpen,
    onTogglePinned: togglePinned,
  },
    loading || !EditorComp || !bytes
      ? loadingElement(tPreview('excalidraw.loadingEditor'))
      : h(EditorComp as React.ComponentType<{
          ref: React.Ref<ExcalidrawEditorRef>;
          initialBytes: Uint8Array;
          format: ExcalidrawPersistFormat;
          fileName: string;
          theme: 'light' | 'dark';
          langCode: string;
          assetBaseUrl: string;
          readOnly?: boolean;
          onDirtyChange?: (dirty: boolean) => void;
          onError?: (error: Error) => void;
        }>, {
          ref: editorRef,
          key: `excalidraw-${descriptor.sessionId}`,
          initialBytes: bytes,
          format,
          fileName: descriptor.fileName,
          theme: excalidrawTheme,
          langCode: getLocale() === 'en' ? 'en' : 'zh-CN',
          assetBaseUrl,
          readOnly: false,
          onDirtyChange: setDirty,
          onError: (err: Error) => setError(err),
        }),
  );
}
