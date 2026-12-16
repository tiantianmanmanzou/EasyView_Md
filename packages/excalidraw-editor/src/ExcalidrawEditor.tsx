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
}

export interface ExcalidrawEditorProps {
  initialBytes: Uint8Array;
  format: ExcalidrawPersistFormat;
  fileName: string;
  theme: "light" | "dark";
  langCode: string;
  assetBaseUrl: string;
  readOnly?: boolean;
  /** Only when element hash or BinaryFiles change — not pan/zoom. */
  onDirtyChange?: (dirty: boolean) => void;
  onLinkOpen?: (url: string) => void;
  onError?: (error: Error) => void;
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
    langCode,
    assetBaseUrl,
    readOnly = false,
    onDirtyChange,
    onLinkOpen,
    onError,
  },
  ref,
) {
  const apiRef = React.useRef<ExcalidrawImperativeAPI | null>(null);
  const [initialData, setInitialData] =
    React.useState<ExcalidrawInitialDataState | null>(null);
  const [loadError, setLoadError] = React.useState<Error | null>(null);

  const baseHashRef = React.useRef(0);
  const baseFilesSigRef = React.useRef("");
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

  React.useImperativeHandle(ref, () => ({
    async save(saveFormat?: ExcalidrawPersistFormat) {
      const api = apiRef.current;
      if (!api) throw new Error("Editor is not ready");
      const elements = api.getSceneElements();
      const appState = api.getAppState();
      const files = api.getFiles();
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
  }));

  const handleChange = React.useCallback(
    (elements: readonly unknown[], _appState: Partial<AppState>, files?: BinaryFiles) => {
      const nextFiles = files ?? {};
      const nextHash = hashElementsVersion(elements as never);
      const nextFilesSig = filesSignature(nextFiles);
      // First onChange after load: adopt Excalidraw's normalized scene as the clean baseline.
      if (!baselineReadyRef.current) {
        baselineReadyRef.current = true;
        baseHashRef.current = nextHash;
        baseFilesSigRef.current = nextFilesSig;
        if (dirtyRef.current) {
          dirtyRef.current = false;
          onDirtyChange?.(false);
        }
        return;
      }
      const nowDirty =
        nextHash !== baseHashRef.current || nextFilesSig !== baseFilesSigRef.current;
      if (nowDirty !== dirtyRef.current) {
        dirtyRef.current = nowDirty;
        onDirtyChange?.(nowDirty);
      }
    },
    [onDirtyChange],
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
