import * as React from "react";
import { hashElementsVersion } from "@excalidraw/excalidraw";
import type {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from "@excalidraw/excalidraw/types";
import App from "./App";
import {
  deserializeBytes,
  serializeToJson,
  serializeToPng,
  serializeToSvg,
  type ExcalidrawPersistFormat,
} from "./serialization";
import "./styles.css";

export type { ExcalidrawPersistFormat };

export interface ExcalidrawEditorRef {
  /** Serialize the current scene; JSON includes excalidrawEditorViewport. */
  save(format?: ExcalidrawPersistFormat): Promise<Uint8Array>;
  /** Advance the clean baseline after the host persists the scene. */
  markSaved(): void;
  /** Current canvas zoom as percent (100 = 1:1). */
  getZoomPercent(): number;
  /** Set canvas zoom (percent), keeping the viewport center fixed. */
  setZoomPercent(percent: number): void;
  /** Step zoom by Excalidraw's native ±10% increment. */
  zoomByStep(direction: -1 | 1): void;
  /** Fit all content in the viewport. */
  zoomToFit(): void;
}

export interface ExcalidrawEditorProps {
  initialBytes: Uint8Array;
  format: ExcalidrawPersistFormat;
  fileName: string;
  /** Excalidraw UI chrome theme (maps product gray → light). */
  theme: "light" | "dark";
  /** Product theme: drives canvas background + toolbar/icon colors. */
  productTheme?: "light" | "gray" | "dark";
  /** Canvas fill from EasyView theme depth (replaces Excalidraw background swatches). */
  canvasBackgroundColor?: string;
  langCode: string;
  assetBaseUrl: string;
  readOnly?: boolean;
  /** Host owns show/hide with the MD-style top chrome. */
  toolbarExpanded?: boolean;
  /** Host chrome (save / theme / collapse) at the right end of the tool strip. */
  toolbarExtra?: React.ReactNode;
  /** Fired when canvas zoom changes (percent). */
  onZoomChange?: (percent: number) => void;
  /** Only when element hash or BinaryFiles change — not pan/zoom. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Fired on every element/file content change while dirty (for debounced auto-save). */
  onContentChange?: () => void;
  onLinkOpen?: (url: string) => void;
  onError?: (error: Error) => void;
}

const ZOOM_STEP = 0.1;
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 30;

function clampZoomValue(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

/** Keep viewport center fixed while changing zoom (Excalidraw getStateForZoom). */
function zoomAppState(
  appState: AppState,
  nextZoom: number,
): Pick<AppState, "scrollX" | "scrollY" | "zoom"> {
  const viewportX = appState.width / 2 + appState.offsetLeft;
  const viewportY = appState.height / 2 + appState.offsetTop;
  const appLayerX = viewportX - appState.offsetLeft;
  const appLayerY = viewportY - appState.offsetTop;
  const currentZoom = appState.zoom.value;
  const baseScrollX = appState.scrollX + (appLayerX - appLayerX / currentZoom);
  const baseScrollY = appState.scrollY + (appLayerY - appLayerY / currentZoom);
  return {
    scrollX: baseScrollX - (appLayerX - appLayerX / nextZoom),
    scrollY: baseScrollY - (appLayerY - appLayerY / nextZoom),
    zoom: { value: nextZoom as AppState["zoom"]["value"] },
  };
}

const MIME_BY_FORMAT: Record<ExcalidrawPersistFormat, string> = {
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
};

const DEFAULT_IMAGE_PARAMS = {
  exportBackground: true,
  exportWithDarkMode: false,
  exportScale: 1 as 1 | 2 | 3,
};

function filesSignature(files: BinaryFiles): string {
  return Object.keys(files)
    .sort()
    .map((id) => `${id}:${files[id]?.dataURL?.length ?? 0}`)
    .join("|");
}

/**
 * Host-agnostic Excalidraw product editor (custom tools + serialization).
 */
export const ExcalidrawEditor = React.forwardRef<
  ExcalidrawEditorRef,
  ExcalidrawEditorProps
>(function ExcalidrawEditor(
  {
    initialBytes,
    format,
    fileName,
    theme,
    productTheme = "light",
    canvasBackgroundColor,
    langCode,
    assetBaseUrl,
    readOnly = false,
    toolbarExpanded = true,
    toolbarExtra,
    onZoomChange,
    onDirtyChange,
    onContentChange,
    onLinkOpen,
    onError,
  },
  ref,
) {
  const apiRef = React.useRef<ExcalidrawImperativeAPI | null>(null);
  const zoomPercentRef = React.useRef(100);
  const [initialData, setInitialData] =
    React.useState<ExcalidrawInitialDataState | null>(null);
  const [loadError, setLoadError] = React.useState<Error | null>(null);

  const baseHashRef = React.useRef(0);
  const baseFilesSigRef = React.useRef("");
  const lastHashRef = React.useRef(0);
  const lastFilesSigRef = React.useRef("");
  const pendingSavedHashRef = React.useRef<number | null>(null);
  const pendingSavedFilesSigRef = React.useRef<string | null>(null);
  const dirtyRef = React.useRef(false);
  /** Excalidraw mutates the scene once on mount; that must not count as user edits. */
  const baselineReadyRef = React.useRef(false);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      (window as Window & { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH =
        assetBaseUrl.endsWith("/") ? assetBaseUrl : `${assetBaseUrl}/`;
    }
  }, [assetBaseUrl]);

  React.useEffect(() => {
    let disposed = false;
    (async () => {
      try {
        const loaded = await deserializeBytes(
          initialBytes,
          format,
          MIME_BY_FORMAT[format],
        );
        if (disposed) return;
        baseHashRef.current = hashElementsVersion(loaded.elements as never);
        baseFilesSigRef.current = filesSignature(loaded.files);
        dirtyRef.current = false;
        baselineReadyRef.current = false;
        setInitialData({
          elements: loaded.elements as ExcalidrawInitialDataState["elements"],
          appState: loaded.appState,
          files: loaded.files,
          scrollToContent: loaded.scrollToContent,
        });
      } catch (err) {
        if (disposed) return;
        const error = err instanceof Error ? err : new Error(String(err));
        setLoadError(error);
        onError?.(error);
      }
    })();
    return () => {
      disposed = true;
    };
    // Reload only when the host opens a new byte buffer / format.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBytes, format]);

  const applyZoom = React.useCallback((nextZoom: number) => {
    const api = apiRef.current;
    if (!api) return;
    const appState = api.getAppState();
    const zoom = clampZoomValue(nextZoom);
    api.updateScene({
      appState: {
        ...zoomAppState(appState, zoom),
        userToFollow: null,
      },
    });
  }, []);

  React.useImperativeHandle(ref, () => ({
    async save(saveFormat?: ExcalidrawPersistFormat) {
      const api = apiRef.current;
      if (!api) throw new Error("Editor is not ready");
      const elements = api.getSceneElements();
      const appState = api.getAppState();
      const files = api.getFiles();
      pendingSavedHashRef.current = hashElementsVersion(elements as never);
      pendingSavedFilesSigRef.current = filesSignature(files);
      const fmt = saveFormat ?? format;
      switch (fmt) {
        case "svg":
          return serializeToSvg(elements, appState, files);
        case "png":
          return serializeToPng(elements, appState, files);
        default:
          return serializeToJson(elements, appState, files);
      }
    },
    markSaved() {
      const api = apiRef.current;
      if (!api) return;
      const currentHash = hashElementsVersion(api.getSceneElements() as never);
      const currentFilesSig = filesSignature(api.getFiles());
      baseHashRef.current = pendingSavedHashRef.current ?? currentHash;
      baseFilesSigRef.current = pendingSavedFilesSigRef.current ?? currentFilesSig;
      pendingSavedHashRef.current = null;
      pendingSavedFilesSigRef.current = null;
      const stillDirty =
        currentHash !== baseHashRef.current || currentFilesSig !== baseFilesSigRef.current;
      dirtyRef.current = stillDirty;
    },
    getZoomPercent() {
      const api = apiRef.current;
      if (!api) return zoomPercentRef.current;
      return Math.round(api.getAppState().zoom.value * 100);
    },
    setZoomPercent(percent: number) {
      applyZoom(percent / 100);
    },
    zoomByStep(direction: -1 | 1) {
      const api = apiRef.current;
      if (!api) return;
      applyZoom(api.getAppState().zoom.value + direction * ZOOM_STEP);
    },
    zoomToFit() {
      const api = apiRef.current;
      if (!api) return;
      api.scrollToContent(api.getSceneElements(), {
        fitToContent: true,
        animate: false,
      });
    },
  }), [applyZoom, format]);

  const handleChange = React.useCallback(
    (elements: readonly unknown[], appState: Partial<AppState>, files?: BinaryFiles) => {
      const zoomValue = appState.zoom?.value;
      if (typeof zoomValue === "number") {
        const percent = Math.round(zoomValue * 100);
        if (percent !== zoomPercentRef.current) {
          zoomPercentRef.current = percent;
          onZoomChange?.(percent);
        }
      }
      const nextFiles = files ?? {};
      const nextHash = hashElementsVersion(elements as never);
      const nextFilesSig = filesSignature(nextFiles);
      // First onChange after load: adopt Excalidraw's normalized scene as the clean baseline.
      if (!baselineReadyRef.current) {
        baselineReadyRef.current = true;
        baseHashRef.current = nextHash;
        baseFilesSigRef.current = nextFilesSig;
        lastHashRef.current = nextHash;
        lastFilesSigRef.current = nextFilesSig;
        if (dirtyRef.current) {
          dirtyRef.current = false;
          onDirtyChange?.(false);
        }
        return;
      }
      const contentChanged =
        nextHash !== lastHashRef.current || nextFilesSig !== lastFilesSigRef.current;
      lastHashRef.current = nextHash;
      lastFilesSigRef.current = nextFilesSig;
      const nowDirty =
        nextHash !== baseHashRef.current || nextFilesSig !== baseFilesSigRef.current;
      if (nowDirty !== dirtyRef.current) {
        dirtyRef.current = nowDirty;
        onDirtyChange?.(nowDirty);
      }
      if (contentChanged && nowDirty) {
        onContentChange?.();
      }
    },
    [onContentChange, onDirtyChange, onZoomChange],
  );

  if (loadError) {
    return <div className="excalidraw-editor-error">{loadError.message}</div>;
  }
  if (!initialData) {
    return <div className="excalidraw-editor-loading" />;
  }

  return (
    <App
      initialData={initialData}
      name={fileName}
      theme={theme}
      productTheme={productTheme}
      canvasBackgroundColor={canvasBackgroundColor}
      toolbarExpanded={toolbarExpanded}
      toolbarExtra={toolbarExtra}
      langCode={langCode}
      viewModeEnabled={readOnly}
      imageParams={DEFAULT_IMAGE_PARAMS}
      dirty={false}
      onChange={handleChange}
      onLinkOpen={onLinkOpen}
      onError={(message) => onError?.(new Error(message))}
      onApiReady={(api) => {
        apiRef.current = api;
      }}
    />
  );
});
