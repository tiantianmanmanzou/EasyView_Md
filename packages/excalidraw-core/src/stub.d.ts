/**
 * Minimal type stub for @excalidraw/* used when compiling packages that
 * depend on @easyview/excalidraw-editor but do not need full core types.
 * The excalidraw-core and excalidraw-editor packages use their own tsconfig
 * with real paths; this stub prevents deep-dive type errors in consumers.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExcalidrawAny = any;

declare module "@excalidraw/excalidraw" {
  export const Excalidraw: ExcalidrawAny;
  export const hashElementsVersion: (elements: ExcalidrawAny) => number;
  export const THEME: { LIGHT: string; DARK: string };
  export const serializeAsJSON: ExcalidrawAny;
  export const exportToSvg: ExcalidrawAny;
  export const exportToBlob: ExcalidrawAny;
  export const loadFromBlob: ExcalidrawAny;
  export const restoreElements: ExcalidrawAny;
  export const CaptureUpdateAction: ExcalidrawAny;
  export type ExcalidrawElement = ExcalidrawAny;
  export type ExcalidrawImperativeAPI = ExcalidrawAny;
  export type ExcalidrawInitialDataState = ExcalidrawAny;
  export type AppState = ExcalidrawAny;
  export type BinaryFiles = ExcalidrawAny;
}

declare module "@excalidraw/excalidraw/types" {
  export type AppState = ExcalidrawAny;
  export type BinaryFiles = ExcalidrawAny;
  export type ExcalidrawImperativeAPI = ExcalidrawAny;
  export type ExcalidrawInitialDataState = ExcalidrawAny;
  export type ExcalidrawElement = ExcalidrawAny;
}

declare module "@excalidraw/excalidraw/*" {
  const value: ExcalidrawAny;
  export default value;
  export type ExcalidrawAny = ExcalidrawAny;
}

declare module "@excalidraw/math" {
  export type Point = ExcalidrawAny;
}

declare module "@excalidraw/math/*" {
  const value: ExcalidrawAny;
  export default value;
}

declare module "@excalidraw/utils" {
  export type ExcalidrawAny = ExcalidrawAny;
}

declare module "@excalidraw/utils/*" {
  const value: ExcalidrawAny;
  export default value;
}
