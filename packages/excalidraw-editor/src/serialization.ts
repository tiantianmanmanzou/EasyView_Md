/**
 * Host-agnostic serialization utilities for Excalidraw scenes.
 * Returns Uint8Array so callers can persist directly — no vscode or electron dependency.
 */
import {
  serializeAsJSON,
  exportToSvg,
  exportToBlob,
  loadFromBlob,
} from "@excalidraw/excalidraw";
import type { AppState, BinaryFiles } from "@excalidraw/excalidraw/types";

export type ExcalidrawPersistFormat = "json" | "svg" | "png";

const textEncoder = new TextEncoder();

/** Serialize the current scene as a JSON Uint8Array with optional viewport. */
export async function serializeToJson(
  elements: readonly any[],
  appState: Partial<AppState>,
  files: BinaryFiles,
): Promise<Uint8Array> {
  const nonDeleted = elements.filter((el) => !el.isDeleted);
  const serialized = JSON.parse(
    serializeAsJSON(nonDeleted, appState, files, "local"),
  );
  const zoom =
    typeof appState.zoom === "number"
      ? appState.zoom
      : (appState.zoom as any)?.value;
  if (
    typeof appState.scrollX === "number" &&
    typeof appState.scrollY === "number" &&
    typeof zoom === "number"
  ) {
    // Persist viewport so reloads restore the user's last position
    // without changing core export semantics.
    serialized.excalidrawEditorViewport = {
      scrollX: appState.scrollX,
      scrollY: appState.scrollY,
      zoom,
    };
  }
  return textEncoder.encode(JSON.stringify(serialized, null, 2));
}

/** Serialize the current scene as an SVG Uint8Array with embedded scene data. */
export async function serializeToSvg(
  elements: readonly any[],
  appState: Partial<AppState>,
  files: BinaryFiles,
): Promise<Uint8Array> {
  const nonDeleted = elements.filter((el) => !el.isDeleted);
  const svg = await exportToSvg({
    elements: nonDeleted,
    appState,
    files,
  });
  return textEncoder.encode(svg.outerHTML);
}

/** Serialize the current scene as a PNG Uint8Array with embedded scene data. */
export async function serializeToPng(
  elements: readonly any[],
  appState: Partial<AppState>,
  files: BinaryFiles,
): Promise<Uint8Array> {
  const nonDeleted = elements.filter((el) => !el.isDeleted);
  const scale = (appState.exportScale as number | undefined) || 2;
  const blob = await exportToBlob({
    elements: nonDeleted,
    appState,
    files,
    getDimensions(width: number, height: number) {
      return { width: width * scale, height: height * scale, scale };
    },
  });
  if (!blob) throw new Error("Failed to export PNG");
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Deserialize bytes in any supported format into an initial data state.
 * Returns null elements/appState for JSON format; callers should JSON.parse themselves.
 */
export async function deserializeBytes(
  bytes: Uint8Array,
  format: ExcalidrawPersistFormat,
  mimeType: string,
): Promise<{
  elements: any[];
  appState: Partial<AppState>;
  files: BinaryFiles;
  scrollToContent?: boolean;
}> {
  if (format === "json") {
    const text = new TextDecoder().decode(bytes);
    const data = JSON.parse(text);
    const viewport = data?.excalidrawEditorViewport;
    const appState: Partial<AppState> = { ...(data.appState ?? {}) };
    let scrollToContent = true;
    if (
      typeof viewport?.scrollX === "number" &&
      typeof viewport?.scrollY === "number" &&
      typeof viewport?.zoom === "number"
    ) {
      appState.scrollX = viewport.scrollX;
      appState.scrollY = viewport.scrollY;
      appState.zoom = { value: viewport.zoom } as AppState["zoom"];
      scrollToContent = false;
    }
    return {
      elements: data.elements ?? [],
      appState,
      files: data.files ?? {},
      scrollToContent,
    };
  }
  // SVG and PNG: use loadFromBlob to extract embedded scene
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
  const data = await loadFromBlob(blob, null, null);
  return {
    elements: (data.elements as any[]) ?? [],
    appState: (data.appState as Partial<AppState>) ?? {},
    files: (data.files as BinaryFiles) ?? {},
    scrollToContent: true,
  };
}
