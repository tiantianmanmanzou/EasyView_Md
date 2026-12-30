/**
 * Preview-ui stub for @easyview/excalidraw-editor.
 * Exposes only the public API needed by ExcalidrawViewer.ts so TypeScript
 * does not deep-compile excalidraw-core source from this compilation context.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExcalidrawAny = any;

declare module "@easyview/excalidraw-editor" {
  export type ExcalidrawPersistFormat = "json" | "svg" | "png";

  export interface ExcalidrawEditorRef {
    save(format?: ExcalidrawPersistFormat): Promise<Uint8Array>;
    markSaved(): void;
    getZoomPercent(): number;
    setZoomPercent(percent: number): void;
    zoomByStep(direction: -1 | 1): void;
    zoomToFit(): void;
  }

  export interface ExcalidrawEditorProps {
    initialBytes: Uint8Array;
    format: ExcalidrawPersistFormat;
    theme: "light" | "dark";
    langCode?: string;
    assetBaseUrl?: string;
    readOnly?: boolean;
    toolbarExpanded?: boolean;
    toolbarExtra?: ExcalidrawAny;
    onZoomChange?: (percent: number) => void;
    onDirtyChange?: (dirty: boolean) => void;
    onContentChange?: () => void;
    onLinkOpen?: (url: string) => void;
    onError?: (error: Error) => void;
  }

  export const ExcalidrawEditor: ExcalidrawAny;
}
