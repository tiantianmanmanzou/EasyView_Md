import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  CaptureUpdateAction,
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
} from "@excalidraw/excalidraw";
import { refreshTextDimensions } from "@excalidraw/excalidraw/element/newElement";
import { wrapText } from "@excalidraw/excalidraw/element/textWrapping";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { getFontString } from "@excalidraw/excalidraw/utils";
import { isTextBoxContainer } from "../textBox.tsx";
import {
  firstPlainLineFromMarkdown,
  getTextBoxMarkdown,
  withTextBoxMarkdown,
} from "./markdown.ts";
import { renderTextBoxMarkdown } from "./markdownRender.ts";
import {
  getRichTextFromElement,
  getRichTextViewport,
  richTextHasRenderableContent,
  richTextToPlainText,
  renderRichTextHtml,
  withRichText,
  withRichTextViewport,
  type RichTextDocument,
  type RichTextViewport,
} from "./richText.ts";
import { TextBoxRichEditor } from "./TextBoxRichEditor.tsx";
import {
  consumeTextBoxRichEditRequest,
  hasTextBoxRichEditRequest,
  requestTextBoxRichEdit,
  setRichTextEditing,
  subscribeRichTextCommitRequests,
  subscribeTextBoxRichEditRequests,
} from "./editSession.ts";

type AnyElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  roundness?: unknown;
  opacity?: number;
  isDeleted?: boolean;
  backgroundColor?: string;
  strokeColor?: string;
  fontSize?: number;
  fontFamily?: number;
  lineHeight?: number;
  verticalAlign?: "top" | "middle" | "bottom";
  text?: string;
  originalText?: string;
  autoResize?: boolean;
  containerId?: string | null;
  customData?: Record<string, unknown>;
  version?: number;
  versionNonce?: number;
  boundElements?: { id: string; type: string }[] | null;
  [key: string]: unknown;
};

type ScrollView = {
  containerId: string;
  textId: string;
  markdown: string;
  html: string;
  left: number;
  top: number;
  width: number;
  height: number;
  angle: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: string;
  color: string;
  background: string;
  borderRadius: number;
  textAlign: "left" | "center" | "right";
  verticalAlign: "top" | "middle" | "bottom";
  interactive: boolean;
  isTextBox: boolean;
  initialScrollTop: number;
};

type ScrollMetric = {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
};

type EditingSession = {
  containerId: string;
  textId: string;
  markdown: string;
  left: number;
  top: number;
  width: number;
  height: number;
  angle: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: string;
  color: string;
  background: string;
  borderRadius: number;
  textAlign: "left" | "center" | "right";
  verticalAlign: "top" | "middle" | "bottom";
  /** Preserve preview viewport when entering edit (don't jump to end). */
  initialScrollTop: number;
  isTextBox: boolean;
  richText: RichTextDocument;
};

const BOUND_TEXT_PADDING = 5;

function bumpElement(
  element: AnyElement,
  updates: Partial<AnyElement>
): AnyElement {
  return {
    ...element,
    ...updates,
    version: (element.version ?? 1) + 1,
    versionNonce: Math.floor(Math.random() * 2_000_000_000),
  };
}

function getBoundText(elements: readonly AnyElement[], containerId: string) {
  return (
    elements.find(
      (element) =>
        !element.isDeleted &&
        element.type === "text" &&
        element.containerId === containerId
    ) ?? null
  );
}

function reviveTextBoxBoundTexts(elements: readonly AnyElement[]) {
  const textIdsByContainer = new Map<string, string>();
  for (const container of elements) {
    if (!isTextBoxContainer(container)) {
      continue;
    }
    if (getBoundText(elements, container.id)) {
      continue;
    }
    const deletedText = elements.find(
      (element) =>
        element.type === "text" &&
        element.containerId === container.id &&
        element.isDeleted,
    );
    if (deletedText) {
      textIdsByContainer.set(container.id, deletedText.id);
    }
  }

  if (!textIdsByContainer.size) {
    return { elements: elements as AnyElement[], changed: false };
  }

  return {
    elements: elements.map((element) => {
      const textId = textIdsByContainer.get(element.id);
      if (textId) {
        const boundElements = element.boundElements ?? [];
        return boundElements.some((bound) => bound.id === textId)
          ? element
          : bumpElement(element, {
              boundElements: [...boundElements, { id: textId, type: "text" }],
            });
      }
      if ([...textIdsByContainer.values()].includes(element.id)) {
        return bumpElement(element, {
          isDeleted: false,
          text: "",
          originalText: "",
          textAlign: "left",
          verticalAlign: "top",
          autoResize: false,
        });
      }
      return element;
    }),
    changed: true,
  };
}

function fontFamilyFor(fontFamily: number | undefined) {
  switch (fontFamily) {
    case 1:
      return "Virgil, 'Segoe UI Emoji'";
    case 2:
      return "Helvetica, 'Segoe UI Emoji'";
    case 3:
      return "Cascadia, 'Segoe UI Emoji'";
    case 5:
      return "Excalifont, Xiaolai, 'Segoe UI Emoji'";
    case 6:
      return "Nunito, 'Segoe UI Emoji'";
    case 7:
      return "'Lilita One', 'Segoe UI Emoji'";
    case 8:
      return "'Comic Shanns', 'Segoe UI Emoji'";
    case 9:
      return "'Liberation Sans', 'Segoe UI Emoji'";
    default:
      return "Excalifont, Xiaolai, 'Segoe UI Emoji'";
  }
}

function readFixedDimension(
  container: AnyElement,
  key: "fixedWidth" | "fixedHeight"
) {
  const value = container.customData?.[key];
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : key === "fixedWidth"
    ? container.width
    : container.height;
}

function getStandaloneViewport(text: AnyElement): RichTextViewport | null {
  return !text.containerId ? getRichTextViewport(text.customData) : null;
}

function withoutLegacyTextBoxVerticalAlign(
  customData: Record<string, unknown>,
) {
  const next = { ...customData };
  delete next.textBoxVerticalAlign;
  return next;
}

function cancelNativeTextWysiwyg() {
  const textarea = document.querySelector(
    "textarea.excalidraw-wysiwyg",
  ) as (HTMLTextAreaElement & { __excalidrawCancel?: () => void }) | null;
  textarea?.__excalidrawCancel?.();
}

/** TipTap clears editingTextElement, so canvas would still paint the label —
 * stash opacity and zero it while the DOM editor is open (avoids ghosting). */
type HiddenCanvasText = { id: string; opacity: number };

function withCanvasTextOpacity(
  elements: readonly AnyElement[],
  textId: string,
  opacity: number,
): AnyElement[] {
  return elements.map((element) =>
    element.id === textId ? bumpElement(element, { opacity }) : element,
  );
}

function isFilledTextContainer(element: AnyElement | null | undefined) {
  return (
    !!element &&
    !element.isDeleted &&
    (element.type === "rectangle" ||
      element.type === "ellipse" ||
      element.type === "diamond")
  );
}

function boundTextInnerBox(container: AnyElement) {
  const width = Math.abs(container.width);
  const height = Math.abs(container.height);
  if (container.type === "ellipse") {
    return {
      x: container.x + (width / 2) * (1 - Math.SQRT2 / 2) + BOUND_TEXT_PADDING,
      y: container.y + (height / 2) * (1 - Math.SQRT2 / 2) + BOUND_TEXT_PADDING,
      width: Math.max(1, Math.round((width / 2) * Math.SQRT2) - BOUND_TEXT_PADDING * 2),
      height: Math.max(1, Math.round((height / 2) * Math.SQRT2) - BOUND_TEXT_PADDING * 2),
    };
  }
  if (container.type === "diamond") {
    return {
      x: container.x + width / 4 + BOUND_TEXT_PADDING,
      y: container.y + height / 4 + BOUND_TEXT_PADDING,
      width: Math.max(1, Math.round(width / 2) - BOUND_TEXT_PADDING * 2),
      height: Math.max(1, Math.round(height / 2) - BOUND_TEXT_PADDING * 2),
    };
  }
  return {
    x: container.x + BOUND_TEXT_PADDING,
    y: container.y + BOUND_TEXT_PADDING,
    width: Math.max(1, width - BOUND_TEXT_PADDING * 2),
    height: Math.max(1, height - BOUND_TEXT_PADDING * 2),
  };
}

function isPointInsideElement(
  point: { x: number; y: number },
  element: AnyElement
) {
  const centerX = element.x + element.width / 2;
  const centerY = element.y + element.height / 2;
  const angle = element.angle ?? 0;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;
  return (
    Math.abs(localX) <= Math.abs(element.width) / 2 &&
    Math.abs(localY) <= Math.abs(element.height) / 2
  );
}

function getAxisAlignedBounds(element: AnyElement) {
  const width = Math.abs(element.width);
  const height = Math.abs(element.height);
  const centerX = element.x + element.width / 2;
  const centerY = element.y + element.height / 2;
  const angle = element.angle ?? 0;
  const halfWidth =
    (Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height) /
    2;
  const halfHeight =
    (Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height) /
    2;
  return {
    left: centerX - halfWidth,
    right: centerX + halfWidth,
    top: centerY - halfHeight,
    bottom: centerY + halfHeight,
  };
}

function overlaps(
  a: ReturnType<typeof getAxisAlignedBounds>,
  b: ReturnType<typeof getAxisAlignedBounds>
) {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

function hasHigherLayerOverlap(
  elements: readonly AnyElement[],
  container: AnyElement,
  text: AnyElement
) {
  const containerIndex = elements.findIndex(
    (element) => element.id === container.id
  );
  const textIndex = elements.findIndex((element) => element.id === text.id);
  const ownTopIndex = Math.max(containerIndex, textIndex);
  if (ownTopIndex < 0) return false;

  const containerBounds = getAxisAlignedBounds(container);
  return elements.some((element, index) => {
    if (
      index <= ownTopIndex ||
      element.isDeleted ||
      element.opacity === 0 ||
      element.id === container.id ||
      element.id === text.id ||
      element.containerId === container.id ||
      // A connector can cross a node's outer bounds without covering its
      // label. It must never suppress the DOM rich-text preview.
      element.type === "arrow" ||
      element.type === "line" ||
      element.type === "freedraw" ||
      // Frames are transparent grouping regions. Frame duplication appends the
      // copied frame after its children, but that must not suppress their DOM
      // rich-text previews as if the frame painted over them.
      element.type === "frame"
    ) {
      return false;
    }
    return overlaps(containerBounds, getAxisAlignedBounds(element));
  });
}

function normalizeTextAlign(
  value: unknown
): "left" | "center" | "right" {
  return value === "center" || value === "right" ? value : "left";
}

function normalizeVerticalAlign(
  value: unknown
): "top" | "middle" | "bottom" {
  return value === "middle" || value === "bottom" ? value : "top";
}

function verticalAlignToJustify(
  verticalAlign: "top" | "middle" | "bottom"
): "flex-start" | "center" | "flex-end" {
  if (verticalAlign === "middle") {
    return "center";
  }
  if (verticalAlign === "bottom") {
    return "flex-end";
  }
  return "flex-start";
}

function buildGeometry(
  container: AnyElement,
  text: AnyElement,
  appState: {
    zoom: { value: number };
    viewBackgroundColor?: string;
    offsetLeft?: number;
    offsetTop?: number;
  },
  wrapperRect: DOMRect
) {
  const topLeft = sceneCoordsToViewportCoords(
    { sceneX: container.x, sceneY: container.y },
    appState as any
  );
  const zoom = appState.zoom.value;
  // Sit just inside the shape stroke — avoid a large inner gutter in edit/preview.
  const inset = Math.max(1, zoom);
  // Transparent shapes stay transparent in the DOM overlay (never paint
  // viewBackgroundColor — dark mode stores white there for THEME_FILTER).
  const background =
    container.backgroundColor && container.backgroundColor !== "transparent"
      ? container.backgroundColor
      : "transparent";
  return {
    left: topLeft.x - wrapperRect.left + inset,
    top: topLeft.y - wrapperRect.top + inset,
    width: Math.max(1, container.width * zoom - inset * 2),
    height: Math.max(1, container.height * zoom - inset * 2),
    angle: container.angle ?? 0,
    fontSize: (text.fontSize ?? 20) * zoom,
    lineHeight: text.lineHeight ?? 1.25,
    fontFamily: fontFamilyFor(text.fontFamily),
    color: text.strokeColor ?? "#1e1e1e",
    background,
    borderRadius: (() => {
      if (!container.roundness || typeof container.roundness !== "object") {
        return 0;
      }
      const value = (container.roundness as { value?: number }).value;
      return (typeof value === "number" ? value : 32) * zoom;
    })(),
    textAlign: normalizeTextAlign(text.textAlign),
    verticalAlign: normalizeVerticalAlign(text.verticalAlign),
  };
}

function applyMarkdownToScene(
  elements: readonly AnyElement[],
  containerId: string,
  textId: string,
  markdown: string,
  richText: RichTextDocument,
) {
  const plainLine = firstPlainLineFromMarkdown(markdown);
  const fixedWidth = (() => {
    const container = elements.find((element) => element.id === containerId);
    return container ? readFixedDimension(container, "fixedWidth") : 280;
  })();
  const fixedHeight = (() => {
    const container = elements.find((element) => element.id === containerId);
    return container ? readFixedDimension(container, "fixedHeight") : 160;
  })();
  const expectedTextWidth = Math.max(1, fixedWidth - BOUND_TEXT_PADDING * 2);
  const lineHeightPx = 16 * 1.25;
  const currentText = elements.find((element) => element.id === textId);
  const verticalAlign =
    currentText?.customData?.textBoxVerticalAlign !== undefined
      ? "top"
      : normalizeVerticalAlign(currentText?.verticalAlign);

  return elements.map((element) => {
    if (element.id === containerId) {
      return bumpElement(element, {
        width: fixedWidth,
        height: fixedHeight,
        customData: {
          ...(element.customData ?? {}),
          fixedWidth,
          fixedHeight,
        },
      });
    }
    if (element.id === textId) {
      return bumpElement(element, {
        // A text box keeps its bound text node even when its content is empty;
        // otherwise Excalidraw deletes it and the box cannot reopen after reload.
        isDeleted: false,
        text: plainLine,
        originalText: plainLine,
        autoResize: false,
        width: expectedTextWidth,
        height: Math.min(
          Math.max(1, fixedHeight - BOUND_TEXT_PADDING * 2),
          lineHeightPx
        ),
        customData: withRichText(
          withoutLegacyTextBoxVerticalAlign(
            withTextBoxMarkdown(element.customData, markdown),
          ),
          richText,
        ),
        verticalAlign,
      });
    }
    return element;
  });
}

function buildStandaloneTextGeometry(
  text: AnyElement,
  appState: { zoom: { value: number }; viewBackgroundColor?: string },
  wrapperRect: DOMRect,
) {
  const topLeft = sceneCoordsToViewportCoords(
    { sceneX: text.x, sceneY: text.y },
    appState as any,
  );
  const zoom = appState.zoom.value;
  const fontSize = (text.fontSize ?? 20) * zoom;
  const viewport = getStandaloneViewport(text);
  return {
    left: topLeft.x - wrapperRect.left,
    top: topLeft.y - wrapperRect.top,
    width: Math.max(1, (viewport?.fixedWidth ?? text.width) * zoom),
    height: Math.max(
      1,
      (viewport?.fixedHeight ?? text.height) * zoom,
      fontSize * (text.lineHeight ?? 1.25),
    ),
    angle: text.angle ?? 0,
    fontSize,
    lineHeight: text.lineHeight ?? 1.25,
    fontFamily: fontFamilyFor(text.fontFamily),
    color: text.strokeColor ?? "#1e1e1e",
    // Match canvas: no artificial fill behind standalone text while editing.
    background: "transparent",
    borderRadius: 0,
    textAlign: normalizeTextAlign(text.textAlign),
    verticalAlign: normalizeVerticalAlign(text.verticalAlign),
  };
}

/**
 * Editor geometry for a text element bound to a filled shape (rect/ellipse/diamond).
 * Uses boundTextInnerBox so the editor area exactly matches where applyRichTextToScene
 * saves the text — keeping scene coords and editor viewport perfectly aligned.
 */
function buildFilledContainerGeometry(
  container: AnyElement,
  text: AnyElement,
  appState: {
    zoom: { value: number };
    viewBackgroundColor?: string;
    offsetLeft?: number;
    offsetTop?: number;
  },
  wrapperRect: DOMRect,
) {
  const box = boundTextInnerBox(container);
  const topLeft = sceneCoordsToViewportCoords(
    { sceneX: box.x, sceneY: box.y },
    appState as any,
  );
  const zoom = appState.zoom.value;
  const fontSize = (text.fontSize ?? 20) * zoom;
  // Same rule as buildGeometry: transparent container → transparent editor.
  const background =
    container.backgroundColor && container.backgroundColor !== "transparent"
      ? container.backgroundColor
      : "transparent";
  return {
    left: topLeft.x - wrapperRect.left,
    top: topLeft.y - wrapperRect.top,
    width: Math.max(1, box.width * zoom),
    height: Math.max(1, box.height * zoom, fontSize * (text.lineHeight ?? 1.25)),
    angle: container.angle ?? 0,
    fontSize,
    lineHeight: text.lineHeight ?? 1.25,
    fontFamily: fontFamilyFor(text.fontFamily),
    color: text.strokeColor ?? "#1e1e1e",
    background,
    borderRadius: 0,
    textAlign: normalizeTextAlign(text.textAlign),
    verticalAlign: normalizeVerticalAlign(text.verticalAlign),
  };
}

function applyRichTextToScene(
  elements: readonly AnyElement[],
  textId: string,
  richText: RichTextDocument,
) {
  const plainText = richTextToPlainText(richText);
  const textElement = elements.find((element) => element.id === textId);
  const container = textElement?.containerId
    ? elements.find(
        (element) =>
          element.id === textElement.containerId && isFilledTextContainer(element),
      )
    : null;
  const box = container ? boundTextInnerBox(container) : null;
  const wrappedPlainText =
    box && textElement
      ? wrapText(
          plainText,
          getFontString({
            fontSize: textElement.fontSize ?? 20,
            fontFamily: textElement.fontFamily ?? 1,
          }),
          box.width,
        )
      : plainText;
  const shouldInitializeRectangleAlign =
    container?.type === "rectangle" &&
    textElement?.customData?.shapeTextVerticalAlignInitialized !== true;
  const hasContent = richTextHasRenderableContent(richText);
  const elementsMap = new Map(elements.map((element) => [element.id, element]));
  const standaloneViewport =
    !container && textElement ? getStandaloneViewport(textElement) : null;
  const standaloneDimensions =
    !container && textElement && !standaloneViewport
      ? refreshTextDimensions(
          {
            ...textElement,
            text: plainText,
            originalText: plainText,
            isDeleted: false,
          } as any,
          null,
          elementsMap as any,
          plainText,
        )
      : undefined;
  const resolvedStandaloneViewport =
    standaloneViewport ??
    (!container && textElement && standaloneDimensions
      ? {
          fixedWidth: standaloneDimensions.width,
          fixedHeight: standaloneDimensions.height,
        }
      : null);

  return elements.map((element) => {
    if (element.id === textId) {
      return bumpElement(element, {
        // TipTap takes focus from Excalidraw's native wysiwyg. Its empty
        // blur-submit can mark the bound element deleted before this commit;
        // explicitly restore the element when the rich editor has content.
        isDeleted: !hasContent,
        // Keep originalText unwrapped; store soft-wrapped lines in text so
        // canvas/export paths match native bound-text behavior.
        text: wrappedPlainText,
        originalText: plainText,
        ...(shouldInitializeRectangleAlign
          ? { verticalAlign: "middle" as const }
          : null),
        customData: resolvedStandaloneViewport
          ? withRichTextViewport(
              withRichText(element.customData, richText),
              resolvedStandaloneViewport,
            )
          : withRichText(
              {
                ...(element.customData ?? {}),
                ...(shouldInitializeRectangleAlign
                  ? { shapeTextVerticalAlignInitialized: true }
                  : null),
                ...(box ? { richTextDomPreview: true } : null),
              },
              richText,
            ),
        ...(resolvedStandaloneViewport
          ? {
              autoResize: false,
              width: resolvedStandaloneViewport.fixedWidth,
              height: resolvedStandaloneViewport.fixedHeight,
            }
          : null),
        ...(standaloneDimensions ?? {}),
        ...(box
          ? {
              autoResize: false,
              x: box.x,
              y: box.y,
              width: box.width,
              height: box.height,
            }
          : null),
      });
    }

    if (hasContent && container && element.id === container.id) {
      const boundElements = element.boundElements ?? [];
      const alreadyBound = boundElements.some(
        (boundElement) =>
          boundElement.type === "text" && boundElement.id === textId,
      );
      if (!alreadyBound) {
        return bumpElement(element, {
          boundElements: [...boundElements, { type: "text", id: textId }],
        });
      }
    }

    return element;
  });
}

/**
 * Rich-text overlay for text boxes and all other component text nodes.
 * Markdown HTML view + TipTap editor.
 */
export function TextBoxRichLayer({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [views, setViews] = useState<ScrollView[]>([]);
  const [scrollMetrics, setScrollMetrics] = useState<
    Record<string, ScrollMetric>
  >({});
  const [editing, setEditing] = useState<EditingSession | null>(null);
  const scrollElementsRef = useRef(new Map<string, HTMLDivElement>());
  const initializedScrollIdsRef = useRef(new Set<string>());
  const standaloneScrollPersistTimersRef = useRef(new Map<string, number>());
  const viewsRef = useRef(views);
  const applyingRef = useRef(false);
  const editingIdRef = useRef<string | null>(null);
  const editingRef = useRef<EditingSession | null>(null);
  /** Ignore native Excalidraw text-edit that the closing click would otherwise start. */
  const ignoreNativeEditUntilRef = useRef(0);
  /** Freeze canvas pan/zoom while TipTap is open to avoid editor/shape offset. */
  const canvasViewLockRef = useRef<{
    scrollX: number;
    scrollY: number;
    zoom: number;
  } | null>(null);
  /** Canvas label opacity restored when TipTap closes (see withCanvasTextOpacity). */
  const hiddenCanvasTextRef = useRef<HiddenCanvasText | null>(null);

  /** Imperative trigger: backdrop click → ask the mounted editor to submit. */
  const editorSubmitTriggerRef = useRef<(() => void) | null>(null);
  // The backdrop can be clicked before the editor has registered its
  // imperative submit handler. Keep the current TipTap value out of React
  // state so that this narrow timing window cannot commit the empty session
  // that opened the editor.
  const latestEditorContentRef = useRef<{
    markdown: string;
    richText: RichTextDocument;
  } | null>(null);

  useEffect(() => {
    editingRef.current = editing;
    editingIdRef.current = editing?.containerId ?? null;
    if (editing) {
      setRichTextEditing(true);
    }
    if (!editing) {
      canvasViewLockRef.current = null;
    }
  }, [editing]);

  useEffect(() => {
    viewsRef.current = views;
  }, [views]);

  useEffect(() => {
    const timers = standaloneScrollPersistTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  // Block canvas pan gestures while editing (space/hand/middle-button / trackpad).
  useEffect(() => {
    if (!editing) {
      return;
    }
    const isInsideEditor = (target: EventTarget | null) => {
      const node = target as Node | null;
      return !!node && !!document
        .querySelector(".textbox-rich-editor-shell")
        ?.contains(node);
    };

    const onWheel = (event: WheelEvent) => {
      // Editor handles its own scroll; block everything else from panning canvas.
      if (isInsideEditor(event.target)) {
        return;
      }
      if (event.cancelable) {
        event.preventDefault();
      }
      event.stopPropagation();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (isInsideEditor(event.target)) {
        return;
      }
      // Block middle-button canvas pan only. Primary clicks outside still
      // reach the editor's capture handler so it can commit and close.
      if (event.button === 1) {
        if (event.cancelable) {
          event.preventDefault();
        }
        event.stopPropagation();
      }
    };

    window.addEventListener("wheel", onWheel, { capture: true, passive: false });
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("wheel", onWheel, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [editing]);

  const openEditorForContainer = useCallback(
    (containerId: string) => {
      if (!excalidrawAPI || editingIdRef.current === containerId) {
        return;
      }
      let elements =
        excalidrawAPI.getSceneElementsIncludingDeleted() as unknown as AnyElement[];
      const appState = excalidrawAPI.getAppState();
      const wrapper = document.querySelector(
        ".excalidraw-wrapper"
      ) as HTMLElement | null;
      if (!wrapper) {
        return;
      }
      let container = elements.find(
        (element) => element.id === containerId && isTextBoxContainer(element)
      );
      let text = getBoundText(elements, containerId);
      if (!container) {
        return;
      }
      if (!text) {
        const deletedText = elements.find(
          (element) =>
            element.type === "text" &&
            element.containerId === containerId &&
            element.isDeleted,
        );
        if (!deletedText) {
          return;
        }
        const next = elements.map((element) => {
          if (element.id === deletedText.id) {
            return bumpElement(element, {
              isDeleted: false,
              text: "",
              originalText: "",
              textAlign: "left",
              verticalAlign: "top",
              autoResize: false,
            });
          }
          if (element.id === containerId) {
            const boundElements = element.boundElements ?? [];
            return boundElements.some((bound) => bound.id === deletedText.id)
              ? element
              : bumpElement(element, {
                  boundElements: [
                    ...boundElements,
                    { id: deletedText.id, type: "text" },
                  ],
                });
          }
          return element;
        });
        excalidrawAPI.updateScene({
          elements: next as unknown as Parameters<
            ExcalidrawImperativeAPI["updateScene"]
          >[0]["elements"],
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
        elements = next;
        container = elements.find(
          (element) => element.id === containerId && isTextBoxContainer(element),
        );
        text = getBoundText(elements, containerId);
        if (!container || !text) {
          return;
        }
      }
      const geometry = buildGeometry(
        container,
        text,
        appState,
        wrapper.getBoundingClientRect()
      );
      consumeTextBoxRichEditRequest(containerId);
      editingIdRef.current = containerId;
      canvasViewLockRef.current = {
        scrollX: appState.scrollX,
        scrollY: appState.scrollY,
        zoom: appState.zoom.value,
      };
      // Hide selection chrome (resize handles) while editing.
      cancelNativeTextWysiwyg();
      setRichTextEditing(true);
      const prevOpacity = text.opacity ?? 100;
      hiddenCanvasTextRef.current = {
        id: text.id,
        opacity: prevOpacity === 0 ? 100 : prevOpacity,
      };
      excalidrawAPI.updateScene({
        elements: withCanvasTextOpacity(
          elements,
          text.id,
          0,
        ) as unknown as Parameters<
          ExcalidrawImperativeAPI["updateScene"]
        >[0]["elements"],
        appState: {
          editingTextElement: null,
          selectedElementIds: {},
          selectedGroupIds: {},
          editingGroupId: null,
          selectedLinearElement: null,
          activeEmbeddable: null,
        } as any,
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      setEditing({
        containerId,
        textId: text.id,
        markdown: getTextBoxMarkdown(text),
        richText: getRichTextFromElement(text),
        isTextBox: true,
        ...geometry,
        initialScrollTop:
          scrollElementsRef.current.get(containerId)?.scrollTop ?? 0,
      });
    },
    [excalidrawAPI]
  );

  const openEditorForText = useCallback(
    (textId: string) => {
      if (!excalidrawAPI) return;
      const elements = excalidrawAPI.getSceneElements() as unknown as AnyElement[];
      const text = elements.find((element) => element.id === textId && element.type === "text");
      if (!text || text.isDeleted) return;
      const container = text.containerId
        ? elements.find((element) => element.id === text.containerId)
        : null;
      if (container && isTextBoxContainer(container)) {
        openEditorForContainer(container.id);
        return;
      }
      const boundToShape = isFilledTextContainer(container) ? container : null;
      if (
        editingIdRef.current === text.id ||
        (boundToShape && editingIdRef.current === boundToShape.id)
      ) {
        return;
      }
      const wrapper = document.querySelector(".excalidraw-wrapper") as HTMLElement | null;
      if (!wrapper) return;
      const appState = excalidrawAPI.getAppState();
      const wrapperRect = wrapper.getBoundingClientRect();
      const geometry = boundToShape
        ? buildFilledContainerGeometry(boundToShape, text, appState, wrapperRect)
        : buildStandaloneTextGeometry(text, appState, wrapperRect);
      editingIdRef.current = boundToShape?.id ?? text.id;
      canvasViewLockRef.current = {
        scrollX: appState.scrollX,
        scrollY: appState.scrollY,
        zoom: appState.zoom.value,
      };
      cancelNativeTextWysiwyg();
      setRichTextEditing(true);
      const prevOpacity = text.opacity ?? 100;
      hiddenCanvasTextRef.current = {
        id: text.id,
        opacity: prevOpacity === 0 ? 100 : prevOpacity,
      };
      excalidrawAPI.updateScene({
        elements: withCanvasTextOpacity(
          elements,
          text.id,
          0,
        ) as unknown as Parameters<
          ExcalidrawImperativeAPI["updateScene"]
        >[0]["elements"],
        appState: {
          editingTextElement: null,
          selectedElementIds: {},
          selectedGroupIds: {},
          editingGroupId: null,
          selectedLinearElement: null,
          activeEmbeddable: null,
        } as any,
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      setEditing({
        containerId: boundToShape?.id ?? text.id,
        textId: text.id,
        markdown: text.originalText ?? text.text ?? "",
        richText: getRichTextFromElement(text),
        isTextBox: false,
        ...geometry,
        initialScrollTop:
          scrollElementsRef.current.get(text.id)?.scrollTop ??
          getStandaloneViewport(text)?.scrollTop ??
          0,
      });
    },
    [excalidrawAPI, openEditorForContainer],
  );

  useEffect(() => {
    return subscribeTextBoxRichEditRequests((containerId) => {
      // Wait a frame so the new elements are in the scene.
      requestAnimationFrame(() => openEditorForContainer(containerId));
    });
  }, [openEditorForContainer]);

  // Keep canvas placeholders clamped and steal native text editing for text boxes.
  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }

    const unsubscribe = excalidrawAPI.onChange((sceneElements, appState) => {
      const elements = sceneElements as unknown as AnyElement[];

      // Auto-open after placement.
      for (const element of elements) {
        if (
          isTextBoxContainer(element) &&
          hasTextBoxRichEditRequest(element.id)
        ) {
          openEditorForContainer(element.id);
        }
      }

      // Redirect every native text edit to the same selection-aware TipTap editor.
      const nativeEditing = appState.editingTextElement as
        | { id: string; containerId?: string | null }
        | null
        | undefined;
      if (nativeEditing && elements.some((element) => element.id === nativeEditing.id)) {
        const suppressNative =
          performance.now() < ignoreNativeEditUntilRef.current;
        const alreadyOpen =
          editingIdRef.current === nativeEditing.id ||
          editingIdRef.current === nativeEditing.containerId;
        if (suppressNative || alreadyOpen) {
          // Closing click (or an already-open TipTap session) must not leave
          // Excalidraw in native-edit, which also freezes canvas pan.
          if (appState.editingTextElement) {
            excalidrawAPI.updateScene({
              appState: { editingTextElement: null } as any,
              captureUpdate: CaptureUpdateAction.NEVER,
            });
          }
          return;
        }
        excalidrawAPI.updateScene({
          appState: { editingTextElement: null } as any,
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        openEditorForText(nativeEditing.id);
        return;
      }

      if (applyingRef.current) {
        return;
      }

      // Skip heavy text-box clamping while the canvas is mid-zoom/pan gesture.
      // Overlay geometry sync handles view changes separately.
      if ((appState as { shouldCacheIgnoreZoom?: boolean }).shouldCacheIgnoreZoom) {
        return;
      }

      // While TipTap is open, freeze canvas pan/zoom and keep the node unselected.
      if (editingIdRef.current) {
        const editingId = editingIdRef.current;
        const locked = canvasViewLockRef.current;
        const zoomValue =
          typeof appState.zoom === "number"
            ? appState.zoom
            : appState.zoom?.value;
        const viewMoved =
          !!locked &&
          (Math.abs(appState.scrollX - locked.scrollX) > 0.01 ||
            Math.abs(appState.scrollY - locked.scrollY) > 0.01 ||
            (typeof zoomValue === "number" &&
              Math.abs(zoomValue - locked.zoom) > 0.0001));

        const selectedIds = appState.selectedElementIds || {};
        const boundText = getBoundText(elements, editingId);
        const hasEditingSelection =
          !!selectedIds[editingId] ||
          !!(boundText && selectedIds[boundText.id]) ||
          !!appState.editingTextElement;

        if (viewMoved || hasEditingSelection) {
          const nextSelected = { ...selectedIds };
          delete nextSelected[editingId];
          if (boundText) {
            delete nextSelected[boundText.id];
          }
          excalidrawAPI.updateScene({
            appState: {
              ...(locked
                ? {
                    scrollX: locked.scrollX,
                    scrollY: locked.scrollY,
                    zoom: { value: locked.zoom },
                  }
                : null),
              editingTextElement: null,
              selectedElementIds: nextSelected,
              selectedGroupIds: {},
              editingGroupId: null,
              selectedLinearElement: null,
              activeEmbeddable: null,
            } as any,
            captureUpdate: CaptureUpdateAction.NEVER,
          });
        }
        return;
      }

      let changed = false;
      const next = elements.map((element) => {
        if (!isTextBoxContainer(element)) {
          if (element.type === "text" && element.containerId) {
            const container = elements.find(
              (candidate) =>
                candidate.id === element.containerId &&
                isTextBoxContainer(candidate)
            );
            if (!container) {
              return element;
            }
            const markdown = getTextBoxMarkdown(element);
            const plainLine = firstPlainLineFromMarkdown(markdown);
            const fixedWidth = readFixedDimension(container, "fixedWidth");
            const fixedHeight = readFixedDimension(container, "fixedHeight");
            const expectedWidth = Math.max(
              1,
              fixedWidth - BOUND_TEXT_PADDING * 2
            );
            const expectedHeight = Math.min(
              Math.max(1, fixedHeight - BOUND_TEXT_PADDING * 2),
              (element.fontSize ?? 16) * (element.lineHeight ?? 1.25)
            );
            const nextCustom = withTextBoxMarkdown(
              element.customData,
              markdown
            );
            const verticalAlign =
              element.customData?.textBoxVerticalAlign !== undefined
                ? "top"
                : normalizeVerticalAlign(element.verticalAlign);
            if (
              element.text !== plainLine ||
              element.originalText !== plainLine ||
              element.autoResize !== false ||
              Math.abs(element.width - expectedWidth) > 0.01 ||
              Math.abs(element.height - expectedHeight) > 0.01 ||
              element.customData?.textBoxMarkdown !== markdown ||
              element.customData?.textBoxVerticalAlign !== undefined ||
              element.verticalAlign !== verticalAlign
            ) {
              changed = true;
              return bumpElement(element, {
                text: plainLine,
                originalText: plainLine,
                autoResize: false,
                width: expectedWidth,
                height: expectedHeight,
                verticalAlign,
                customData: withoutLegacyTextBoxVerticalAlign(nextCustom),
              });
            }
          }
          if (element.type === "text" && !element.containerId) {
            const viewport = getStandaloneViewport(element);
            if (
              viewport &&
              (Math.abs(viewport.fixedWidth - element.width) > 0.01 ||
                Math.abs(viewport.fixedHeight - element.height) > 0.01)
            ) {
              changed = true;
              return bumpElement(element, {
                autoResize: false,
                customData: withRichTextViewport(element.customData, {
                  ...viewport,
                  fixedWidth: element.width,
                  fixedHeight: element.height,
                }),
              });
            }
          }
          return element;
        }

        const data = element.customData ?? {};
        const resizingId = appState.isResizing
          ? (appState as { resizingElement?: { id?: string } }).resizingElement
              ?.id ?? null
          : null;

        if (
          resizingId === element.id ||
          data.fixedWidth !== element.width ||
          data.fixedHeight !== element.height
        ) {
          // Adopt the current size as the fixed viewport.
          if (
            data.fixedWidth !== element.width ||
            data.fixedHeight !== element.height
          ) {
            changed = true;
            return bumpElement(element, {
              customData: {
                ...data,
                fixedWidth: element.width,
                fixedHeight: element.height,
              },
            });
          }
        }
        return element;
      });

      if (changed) {
        applyingRef.current = true;
        excalidrawAPI.updateScene({
          elements: next as unknown as Parameters<
            ExcalidrawImperativeAPI["updateScene"]
          >[0]["elements"],
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        queueMicrotask(() => {
          applyingRef.current = false;
        });
      }
    });

    return () => unsubscribe();
  }, [excalidrawAPI, openEditorForContainer]);

  // Capture double-click before Excalidraw opens native text editing.
  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }
    const handleCaptureDoubleClick = (event: MouseEvent) => {
      const appState = excalidrawAPI.getAppState();
      if (appState.viewModeEnabled) {
        return;
      }
      const elements =
        excalidrawAPI.getSceneElements() as unknown as AnyElement[];
      const scenePoint = viewportCoordsToSceneCoords(
        { clientX: event.clientX, clientY: event.clientY },
        appState
      );
      for (let index = elements.length - 1; index >= 0; index--) {
        const element = elements[index];
        if (element.isDeleted || !isPointInsideElement(scenePoint, element)) continue;
        if (element.type === "text") {
          event.preventDefault();
          event.stopPropagation();
          openEditorForText(element.id);
          return;
        }
        if (isTextBoxContainer(element)) {
          event.preventDefault();
          event.stopPropagation();
          openEditorForContainer(element.id);
          return;
        }
        if (isFilledTextContainer(element)) {
          const bound = getBoundText(elements, element.id);
          if (!bound) {
            continue;
          }
          event.preventDefault();
          event.stopPropagation();
          openEditorForText(bound.id);
          return;
        }
      }
    };
    document.addEventListener("dblclick", handleCaptureDoubleClick, true);
    return () => {
      document.removeEventListener("dblclick", handleCaptureDoubleClick, true);
    };
  }, [excalidrawAPI, openEditorForContainer, openEditorForText]);

  const updateScrollMetric = useCallback(
    (containerId: string, element: HTMLDivElement) => {
      const nextMetric: ScrollMetric = {
        scrollTop: element.scrollTop,
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
      };
      setScrollMetrics((current) => {
        const previous = current[containerId];
        if (
          previous &&
          Math.abs(previous.scrollTop - nextMetric.scrollTop) < 0.5 &&
          Math.abs(previous.scrollHeight - nextMetric.scrollHeight) < 0.5 &&
          Math.abs(previous.clientHeight - nextMetric.clientHeight) < 0.5
        ) {
          return current;
        }
        return { ...current, [containerId]: nextMetric };
      });
    },
    []
  );

  const persistStandaloneScrollTop = useCallback(
    (textId: string, scrollTop: number) => {
      if (!excalidrawAPI) {
        return;
      }
      const timers = standaloneScrollPersistTimersRef.current;
      const existingTimer = timers.get(textId);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
      }
      timers.set(
        textId,
        window.setTimeout(() => {
          timers.delete(textId);
          const elements =
            excalidrawAPI.getSceneElements() as unknown as AnyElement[];
          let changed = false;
          const next = elements.map((element) => {
            if (element.id !== textId) {
              return element;
            }
            const viewport = getStandaloneViewport(element);
            if (
              !viewport ||
              Math.abs((viewport.scrollTop ?? 0) - scrollTop) < 0.5
            ) {
              return element;
            }
            changed = true;
            return bumpElement(element, {
              customData: withRichTextViewport(element.customData, {
                ...viewport,
                scrollTop,
              }),
            });
          });
          if (changed) {
            excalidrawAPI.updateScene({
              elements: next as unknown as Parameters<
                ExcalidrawImperativeAPI["updateScene"]
              >[0]["elements"],
              captureUpdate: CaptureUpdateAction.NEVER,
            });
          }
        }, 150),
      );
    },
    [excalidrawAPI],
  );

  // Hover-scroll overflowing text boxes even when not selected
  // (overlay uses pointer-events:none so clicks still hit the canvas).
  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      if (editingIdRef.current) {
        return;
      }
      // Preserve pinch-to-zoom / ctrl+wheel zoom.
      if (event.ctrlKey || event.metaKey) {
        return;
      }

      const ordered = [...viewsRef.current].reverse();
      for (const view of ordered) {
        const element = scrollElementsRef.current.get(view.containerId);
        const overflowTolerance = Math.max(
          4,
          (view.fontSize * view.lineHeight) / 2,
        );
        if (
          !element ||
          element.scrollHeight <= element.clientHeight + overflowTolerance
        ) {
          continue;
        }
        const hitTarget = element.parentElement ?? element;
        const rect = hitTarget.getBoundingClientRect();
        if (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        ) {
          continue;
        }

        if (event.cancelable) {
          event.preventDefault();
        }
        event.stopPropagation();
        const distance =
          event.deltaMode === WheelEvent.DOM_DELTA_LINE
            ? event.deltaY * view.fontSize * view.lineHeight
            : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? event.deltaY * element.clientHeight
            : event.deltaY;
        element.scrollTop = Math.max(
          0,
          Math.min(
            element.scrollHeight - element.clientHeight,
            element.scrollTop + distance
          )
        );
        updateScrollMetric(view.containerId, element);
        if (!view.isTextBox) {
          persistStandaloneScrollTop(view.textId, element.scrollTop);
        }
        break;
      }
    };

    window.addEventListener("wheel", onWheel, {
      capture: true,
      passive: false,
    });
    return () => {
      window.removeEventListener("wheel", onWheel, true);
    };
  }, [excalidrawAPI, persistStandaloneScrollTop, updateScrollMetric]);

  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }

    let rafId = 0;
    // Reuse overlap decisions across pure zoom/pan syncs.
    let lastOverlapKey = "";
    const lastVisibleIds = new Set<string>();

    const viewsEqual = (a: ScrollView[], b: ScrollView[]) => {
      if (a.length !== b.length) {
        return false;
      }
      for (let i = 0; i < a.length; i++) {
        const left = a[i];
        const right = b[i];
        if (
          left.containerId !== right.containerId ||
          left.textId !== right.textId ||
          left.isTextBox !== right.isTextBox ||
          Math.abs(left.initialScrollTop - right.initialScrollTop) > 0.5 ||
          left.markdown !== right.markdown ||
          left.html !== right.html ||
          left.interactive !== right.interactive ||
          left.textAlign !== right.textAlign ||
          left.verticalAlign !== right.verticalAlign ||
          Math.abs(left.left - right.left) > 0.25 ||
          Math.abs(left.top - right.top) > 0.25 ||
          Math.abs(left.width - right.width) > 0.25 ||
          Math.abs(left.height - right.height) > 0.25 ||
          Math.abs(left.angle - right.angle) > 0.0001 ||
          Math.abs(left.fontSize - right.fontSize) > 0.25 ||
          left.color !== right.color ||
          left.background !== right.background ||
          left.fontFamily !== right.fontFamily ||
          Math.abs(left.lineHeight - right.lineHeight) > 0.001 ||
          Math.abs(left.borderRadius - right.borderRadius) > 0.25
        ) {
          return false;
        }
      }
      return true;
    };

    const sync = () => {
      const allElements =
        excalidrawAPI.getSceneElementsIncludingDeleted() as unknown as AnyElement[];
      const revived = reviveTextBoxBoundTexts(allElements);
      if (revived.changed && !applyingRef.current) {
        applyingRef.current = true;
        excalidrawAPI.updateScene({
          elements: revived.elements as unknown as Parameters<
            ExcalidrawImperativeAPI["updateScene"]
          >[0]["elements"],
          captureUpdate: CaptureUpdateAction.EVENTUALLY,
        });
        queueMicrotask(() => {
          applyingRef.current = false;
        });
      }
      const elements = (revived.changed
        ? revived.elements.filter((element) => !element.isDeleted)
        : excalidrawAPI.getSceneElements()) as unknown as AnyElement[];
      const appState = excalidrawAPI.getAppState();
      const wrapper = document.querySelector(
        ".excalidraw-wrapper"
      ) as HTMLElement | null;
      if (!wrapper) {
        setViews([]);
        return;
      }

      const wrapperRect = wrapper.getBoundingClientRect();
      const editingContainerId = editingIdRef.current;
      const next: ScrollView[] = [];
      // Cheap fingerprint of text-box set so we can skip overlap tests on
      // pure camera moves when membership hasn't changed.
      const overlapKey = elements
        .filter((element) => isTextBoxContainer(element) && !element.isDeleted)
        .map((element) => `${element.id}:${element.versionNonce ?? element.version ?? 0}`)
        .join("|");
      const reuseOverlap = overlapKey === lastOverlapKey && lastVisibleIds.size > 0;
      lastOverlapKey = overlapKey;
      const nextVisibleIds = new Set<string>();

      for (const container of elements) {
        if (
          !isTextBoxContainer(container) ||
          container.id === editingContainerId
        ) {
          continue;
        }
        const text = getBoundText(elements, container.id);
        if (!text) {
          continue;
        }
        if (reuseOverlap) {
          if (!lastVisibleIds.has(container.id)) {
            continue;
          }
        } else if (hasHigherLayerOverlap(elements, container, text)) {
          continue;
        }
        const markdown = getTextBoxMarkdown(text);
        const richDocument = getRichTextFromElement(text);
        const hasRichContent = richTextHasRenderableContent(richDocument);
        if (!markdown.trim() && !hasRichContent) {
          continue;
        }
        const geometry = buildGeometry(
          container,
          text,
          appState,
          wrapperRect
        );
        const selected =
          !!appState.selectedElementIds[container.id] ||
          !!appState.selectedElementIds[text.id];
        // Rich-text marks can change while the plain markdown stays the
        // same, so never reuse a preview solely from the markdown string.
        const html =
          text.customData?.richText && typeof text.customData.richText === "object"
            ? renderRichTextHtml(
                getRichTextFromElement(text),
                appState.zoom.value,
              )
            : renderTextBoxMarkdown(markdown);
        next.push({
          containerId: container.id,
          textId: text.id,
          markdown,
          html,
          ...geometry,
          interactive: selected || appState.viewModeEnabled,
          isTextBox: true,
          initialScrollTop: 0,
        });
        nextVisibleIds.add(container.id);
      }

      // Only scrolling text boxes use a DOM overlay. Regular labels and
      // standalone rich text are rendered on Canvas, which preserves native
      // partial occlusion when another scene element is brought forward.
      lastVisibleIds.clear();
      for (const id of nextVisibleIds) {
        lastVisibleIds.add(id);
      }

      setViews((current) => (viewsEqual(current, next) ? current : next));
    };

    const scheduleSync = () => {
      if (rafId) {
        return;
      }
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        sync();
      });
    };

    sync();
    const unsubscribe = excalidrawAPI.onChange(() => {
      scheduleSync();
    });
    return () => {
      unsubscribe();
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
  }, [excalidrawAPI, editing]);

  const persistEditingContent = useCallback(
    (markdown: string, richText: RichTextDocument) => {
      const session = editingRef.current;
      if (!excalidrawAPI || !session) {
        return;
      }
      const elements =
        excalidrawAPI.getSceneElementsIncludingDeleted() as unknown as AnyElement[];
      const markdownToSave = markdown.trim() || richTextToPlainText(richText);
      const next = session.isTextBox
        ? applyMarkdownToScene(
            elements,
            session.containerId,
            session.textId,
            markdownToSave,
            richText,
          )
        : applyRichTextToScene(elements, session.textId, richText);
      // Keep canvas label invisible for the rest of the TipTap session.
      const hidden = hiddenCanvasTextRef.current;
      const elementsToSave = hidden
        ? withCanvasTextOpacity(next, hidden.id, 0)
        : next;
      applyingRef.current = true;
      excalidrawAPI.updateScene({
        elements: elementsToSave as unknown as Parameters<
          ExcalidrawImperativeAPI["updateScene"]
        >[0]["elements"],
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      queueMicrotask(() => {
        applyingRef.current = false;
      });
    },
    [excalidrawAPI],
  );

  const commitEditing = useCallback(
    (markdown: string, richText: RichTextDocument) => {
      const session = editingRef.current;
      const hidden = hiddenCanvasTextRef.current;
      // Step 1: clear refs immediately so onChange won't re-open editor
      canvasViewLockRef.current = null;
      editingIdRef.current = null;
      hiddenCanvasTextRef.current = null;
      // Step 2: suppress native-edit for 200ms after closing so that any
      // async onChange triggered by the commit updateScene cannot re-open
      // the editor via the native-editing redirect path.
      ignoreNativeEditUntilRef.current = performance.now() + 200;

      if (!excalidrawAPI || !session) {
        if (excalidrawAPI && hidden) {
          const elements =
            excalidrawAPI.getSceneElementsIncludingDeleted() as unknown as AnyElement[];
          excalidrawAPI.updateScene({
            elements: withCanvasTextOpacity(
              elements,
              hidden.id,
              hidden.opacity,
            ) as unknown as Parameters<
              ExcalidrawImperativeAPI["updateScene"]
            >[0]["elements"],
            captureUpdate: CaptureUpdateAction.NEVER,
          });
        }
        setRichTextEditing(false);
        setEditing(null);
        return;
      }

      // The native Excalidraw wysiwyg can mark a bound label as deleted when
      // TipTap takes focus. It is still the same editing session, so include
      // deleted elements here in order to revive it on commit.
      const elements =
        excalidrawAPI.getSceneElementsIncludingDeleted() as unknown as AnyElement[];
      const markdownToSave = markdown.trim() || richTextToPlainText(richText);
      const next = session.isTextBox
        ? applyMarkdownToScene(
            elements,
            session.containerId,
            session.textId,
            markdownToSave,
            richText,
          )
        : applyRichTextToScene(elements, session.textId, richText);
      const restored = hidden
        ? withCanvasTextOpacity(next, hidden.id, hidden.opacity)
        : next;

      applyingRef.current = true;
      // Restore the DOM preview before dispatching the scene change. TextBox
      // glyphs intentionally aren't drawn on canvas, so waiting for the
      // updateScene callback creates a visible blank frame.
      editingRef.current = null;
      latestEditorContentRef.current = null;
      setEditing(null);
      try {
        excalidrawAPI.updateScene({
          elements: restored as unknown as Parameters<
            ExcalidrawImperativeAPI["updateScene"]
          >[0]["elements"],
          appState: {
            editingTextElement: null,
            selectedElementIds: {},
            selectedGroupIds: {},
            editingGroupId: null,
            selectedLinearElement: null,
            activeEmbeddable: null,
          } as any,
          captureUpdate: CaptureUpdateAction.IMMEDIATELY,
        });
      } catch (err) {
        console.error("[CommitEditing] updateScene threw:", err);
      } finally {
        queueMicrotask(() => {
          applyingRef.current = false;
          setRichTextEditing(false);
        });
      }
    },
    [excalidrawAPI]
  );

  useEffect(
    () =>
      subscribeRichTextCommitRequests(() => {
        const submit = editorSubmitTriggerRef.current;
        if (submit) {
          submit();
          return;
        }
        const session = editingRef.current;
        if (session) {
          const latest = latestEditorContentRef.current;
          commitEditing(
            latest?.markdown ?? session.markdown,
            latest?.richText ?? session.richText,
          );
        }
      }),
    [commitEditing],
  );

  const beginThumbDrag = (
    event: ReactPointerEvent<HTMLDivElement>,
    containerId: string,
    thumbHeight: number
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const element = scrollElementsRef.current.get(containerId);
    const thumb = event.currentTarget;
    const track = thumb.parentElement;
    if (!element || !track) {
      return;
    }
    thumb.setPointerCapture(event.pointerId);
    const startClientY = event.clientY;
    const startScrollTop = element.scrollTop;
    const maxScroll = element.scrollHeight - element.clientHeight;
    const draggableRange = Math.max(
      1,
      track.getBoundingClientRect().height - thumbHeight
    );
    const handleMove = (moveEvent: PointerEvent) => {
      const deltaY = moveEvent.clientY - startClientY;
      const nextScrollTop =
        startScrollTop + (deltaY / draggableRange) * maxScroll;
      element.scrollTop = Math.max(0, Math.min(maxScroll, nextScrollTop));
      updateScrollMetric(containerId, element);
    };
    const handleUp = () => {
      thumb.removeEventListener("pointermove", handleMove);
      thumb.removeEventListener("pointerup", handleUp);
      thumb.removeEventListener("pointercancel", handleUp);
    };
    thumb.addEventListener("pointermove", handleMove);
    thumb.addEventListener("pointerup", handleUp);
    thumb.addEventListener("pointercancel", handleUp);
  };

  if (!excalidrawAPI) {
    return null;
  }

  return (
    <>
      <div className="textbox-scroll-views" aria-hidden={!!editing}>
        {views.map((view) => {
          const metric = scrollMetrics[view.containerId];
          const overflowTolerance = Math.max(
            4,
            (view.fontSize * view.lineHeight) / 2,
          );
          const hasOverflow =
            !!metric &&
            metric.scrollHeight > metric.clientHeight + overflowTolerance;
          const thumbHeight = hasOverflow
            ? Math.max(
                24,
                (metric.clientHeight / metric.scrollHeight) *
                  metric.clientHeight
              )
            : 0;
          const maxScroll = hasOverflow
            ? metric.scrollHeight - metric.clientHeight
            : 0;
          const thumbTop =
            hasOverflow && maxScroll > 0
              ? (metric.scrollTop / maxScroll) *
                (metric.clientHeight - thumbHeight)
              : 0;

          return (
            <div
              key={view.containerId}
              className="textbox-scroll-view-shell"
              data-textbox-id={view.containerId}
              style={{
                left: view.left,
                top: view.top,
                width: view.width,
                height: view.height,
                transform: `rotate(${view.angle}rad)`,
                borderRadius: view.borderRadius,
                pointerEvents: view.interactive ? "auto" : "none",
              }}
            >
              <div
                ref={(element) => {
                  if (element) {
                    scrollElementsRef.current.set(view.containerId, element);
                    if (!initializedScrollIdsRef.current.has(view.containerId)) {
                      initializedScrollIdsRef.current.add(view.containerId);
                      element.scrollTop = view.initialScrollTop;
                    }
                    requestAnimationFrame(() =>
                      updateScrollMetric(view.containerId, element)
                    );
                  } else {
                    scrollElementsRef.current.delete(view.containerId);
                  }
                }}
                className="textbox-scroll-view"
                style={{
                  fontSize: view.fontSize,
                  lineHeight: view.lineHeight,
                  fontFamily: view.fontFamily,
                  color: view.color,
                  background: view.background,
                  borderRadius: view.borderRadius,
                }}
                onScroll={(event) => {
                  updateScrollMetric(view.containerId, event.currentTarget);
                  if (!view.isTextBox) {
                    persistStandaloneScrollTop(
                      view.textId,
                      event.currentTarget.scrollTop,
                    );
                  }
                }}
                onLoadCapture={(event) => {
                  if (event.target instanceof HTMLImageElement) {
                    updateScrollMetric(view.containerId, event.currentTarget);
                  }
                }}
                onPointerDown={(event) => {
                  if (view.interactive) {
                    event.stopPropagation();
                  }
                }}
                onDoubleClick={(event: ReactMouseEvent) => {
                  if (event.cancelable) {
                    event.preventDefault();
                  }
                  event.stopPropagation();
                  if (view.isTextBox) {
                    openEditorForContainer(view.containerId);
                  } else {
                    openEditorForText(view.textId);
                  }
                }}
                onWheel={(event) => {
                  event.stopPropagation();
                }}
              >
                <div
                  className={`textbox-rich-view textbox-rich-view--halign-${view.textAlign} textbox-rich-view--valign-${view.verticalAlign}`}
                  style={{
                    textAlign: view.textAlign,
                    justifyContent: verticalAlignToJustify(view.verticalAlign),
                  }}
                  dangerouslySetInnerHTML={{ __html: view.html }}
                />
              </div>
              {hasOverflow && (
                <div
                  className="textbox-scrollbar"
                  aria-hidden="true"
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                >
                  <div
                    className="textbox-scrollbar__thumb"
                    style={{ height: thumbHeight, top: thumbTop }}
                    onPointerDown={(event) =>
                      beginThumbDrag(event, view.containerId, thumbHeight)
                    }
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {editing && (
        <div className="textbox-rich-editor-layer">
          {/* Fullscreen backdrop: any click outside the editor shell closes it. */}
          <div
            className="textbox-rich-editor-backdrop"
            onPointerDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const submit = editorSubmitTriggerRef.current;
              if (submit) {
                submit();
                return;
              }
              const session = editingRef.current;
              if (session) {
                const latest = latestEditorContentRef.current;
                commitEditing(
                  latest?.markdown ?? session.markdown,
                  latest?.richText ?? session.richText,
                );
              }
            }}
          />
          <TextBoxRichEditor
            markdown={editing.markdown}
            left={editing.left}
            top={editing.top}
            width={editing.width}
            height={editing.height}
            angle={editing.angle}
            fontSize={editing.fontSize}
            lineHeight={editing.lineHeight}
            fontFamily={editing.fontFamily}
            color={editing.color}
            background={editing.background}
            borderRadius={editing.borderRadius}
            textAlign={editing.textAlign}
            verticalAlign={editing.verticalAlign}
            initialScrollTop={editing.initialScrollTop}
            richText={editing.richText}
            onSubmit={commitEditing}
            onContentChange={(markdown, richText) => {
              latestEditorContentRef.current = { markdown, richText };
              // Persist immediately, including image-only rich documents whose
              // markdown serialization may be empty.
              persistEditingContent(markdown, richText);
            }}
            onRegisterSubmitTrigger={(fn) => {
              editorSubmitTriggerRef.current = fn;
            }}
          />
        </div>
      )}
    </>
  );
}

// Re-export request helper for tools.
export { requestTextBoxRichEdit };
