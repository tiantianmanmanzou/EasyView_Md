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
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { isTextBoxContainer } from "./textBox.tsx";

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
  text?: string;
  originalText?: string;
  autoResize?: boolean;
  containerId?: string | null;
  customData?: Record<string, unknown>;
  version?: number;
  versionNonce?: number;
  [key: string]: unknown;
};

type ScrollView = {
  containerId: string;
  textId: string;
  text: string;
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
  interactive: boolean;
};

type ScrollMetric = {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
};

const BOUND_TEXT_PADDING = 5;
const FULL_TEXT_DATA_KEY = "textBoxFullText";
const pendingEditContainerIds = new Set<string>();
const pendingFullTextByContainer = new Map<string, string>();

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

// Excalidraw deletes a container's bound text once it's submitted empty
// (e.g. the box was created but the user clicked away before typing). If we
// let that happen, the *next* double-click makes Excalidraw fabricate a
// brand-new text element from its own global defaults -- centered, not the
// left/top anchoring every text box relies on -- which is what made the
// on-canvas caret look like it had "jumped" to the wrong spot. Reviving the
// original (still correctly configured) element instead of letting a new one
// be created keeps re-editing visually stable.
function reviveEmptyTextBoxText(elements: readonly AnyElement[]): {
  elements: AnyElement[];
  changed: boolean;
} {
  const reviveTextIdToContainerId = new Map<string, string>();
  for (const element of elements) {
    if (!isTextBoxContainer(element)) {
      continue;
    }
    const hasLiveText = elements.some(
      (candidate) =>
        candidate.type === "text" &&
        candidate.containerId === element.id &&
        !candidate.isDeleted
    );
    if (hasLiveText) {
      continue;
    }
    const deletedText = elements.find(
      (candidate) =>
        candidate.type === "text" &&
        candidate.containerId === element.id &&
        candidate.isDeleted
    );
    if (deletedText) {
      reviveTextIdToContainerId.set(deletedText.id, element.id);
    }
  }

  if (reviveTextIdToContainerId.size === 0) {
    return { elements: elements as AnyElement[], changed: false };
  }

  const containerIdsToPatch = new Set(reviveTextIdToContainerId.values());
  const nextElements = elements.map((element) => {
    if (reviveTextIdToContainerId.has(element.id)) {
      return bumpElement(element, {
        isDeleted: false,
        text: "",
        originalText: "",
        textAlign: "left",
        verticalAlign: "top",
        autoResize: false,
      });
    }
    if (containerIdsToPatch.has(element.id)) {
      const textId = [...reviveTextIdToContainerId.entries()].find(
        ([, containerId]) => containerId === element.id
      )?.[0];
      const boundElements =
        (element.boundElements as
          | { id: string; type: string }[]
          | null
          | undefined) ?? [];
      if (textId && !boundElements.some((bound) => bound.id === textId)) {
        return bumpElement(element, {
          boundElements: [...boundElements, { id: textId, type: "text" }],
        });
      }
    }
    return element;
  });

  return { elements: nextElements, changed: true };
}

function getEditingContainerId(
  elements: readonly AnyElement[],
  editing: { id: string; containerId?: string | null } | null | undefined
) {
  if (!editing) {
    return null;
  }
  if (editing.containerId) {
    return editing.containerId;
  }
  const element = elements.find((candidate) => candidate.id === editing.id);
  if (isTextBoxContainer(element)) {
    return element?.id ?? null;
  }
  return element?.containerId ?? null;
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

function getStoredFullText(textElement: AnyElement) {
  const stored = textElement.customData?.[FULL_TEXT_DATA_KEY];
  const fallback = String(textElement.originalText ?? textElement.text ?? "");
  if (typeof stored !== "string") {
    return fallback;
  }
  // An empty customData snapshot must not mask non-empty element text.
  // Otherwise, during edit races the scroll guard can clamp originalText
  // back to "" and wipe what the user just typed (e.g. after pressing Enter).
  if (stored.length === 0 && fallback.length > 0) {
    return fallback;
  }
  return stored;
}

// `element.originalText` (and `.text`) are kept fresh by Excalidraw itself on
// every keystroke and on submit -- both go through the same batched
// `onChange`, so by the time our subscriber sees `editingTextElement` become
// null, the textarea has already been removed from the DOM *and* the final
// value has already been written to the element. Reading the DOM or a
// previously cached `customData` snapshot here can race and return stale
// (truncated) text, so the element's own field is the only reliable source.
function getFreshElementText(textElement: AnyElement) {
  return String(textElement.originalText ?? textElement.text ?? "");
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
      element.containerId === container.id
    ) {
      return false;
    }
    return overlaps(containerBounds, getAxisAlignedBounds(element));
  });
}

function clampCanvasText(
  textElement: AnyElement,
  containerHeight: number,
  fullText: string
) {
  const fontSize = textElement.fontSize ?? 20;
  const lineHeight = textElement.lineHeight ?? 1.25;
  const lineHeightPx = fontSize * lineHeight;
  // Excalidraw derives a bound container's minimum resize height from the
  // bound text element. Keep only a one-line canvas placeholder while the
  // read-only HTML layer renders the full text. Otherwise, after editing a
  // multiline value, the rectangle can no longer be dragged shorter.
  const visibleText = fullText.split("\n")[0] ?? "";
  const targetHeight = Math.min(
    Math.max(1, containerHeight - BOUND_TEXT_PADDING * 2),
    lineHeightPx
  );
  if (
    textElement.text === visibleText &&
    textElement.originalText === visibleText &&
    textElement.customData?.[FULL_TEXT_DATA_KEY] === fullText &&
    Math.abs(textElement.height - targetHeight) <= 0.01
  ) {
    return null;
  }
  return {
    text: visibleText,
    // Excalidraw derives the container's resize minimum from originalText,
    // not only from the rendered text. Clamp both while retaining the full
    // value in customData for the HTML scroll view and the next edit.
    originalText: visibleText,
    height: targetHeight,
    customData: {
      ...(textElement.customData ?? {}),
      [FULL_TEXT_DATA_KEY]: fullText,
    },
  };
}

/**
 * Keeps Excalidraw's native editor inside an isTextBox rectangle.
 * The native textarea remains responsible for IME, selection and history.
 */
export function TextBoxScrollGuard({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const applyingRef = useRef(false);
  const lastEditingContainerRef = useRef<string | null>(null);
  const scrollTopRef = useRef(new Map<string, number>());
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const editorTextIdRef = useRef<string | null>(null);
  const editorCleanupRef = useRef<(() => void) | null>(null);
  const patchFrameRef = useRef<number | null>(null);
  const postGuardFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }

    const detachEditor = () => {
      editorCleanupRef.current?.();
      editorCleanupRef.current = null;
      editorRef.current = null;
      editorTextIdRef.current = null;
    };

    const patchNativeEditor = (textId: string, container: AnyElement) => {
      const editor = document.querySelector<HTMLTextAreaElement>(
        "textarea.excalidraw-wysiwyg"
      );
      if (!editor) {
        return;
      }

      const pendingFullText = pendingFullTextByContainer.get(container.id);
      if (pendingFullText !== undefined) {
        pendingFullTextByContainer.delete(container.id);
        pendingEditContainerIds.delete(container.id);
        const placeholder = pendingFullText.split("\n")[0] ?? "";
        if (
          editor.value !== pendingFullText &&
          (editor.value === placeholder ||
            pendingFullText.startsWith(editor.value))
        ) {
          const nativeValueSetter = Object.getOwnPropertyDescriptor(
            HTMLTextAreaElement.prototype,
            "value"
          )?.set;
          nativeValueSetter?.call(editor, pendingFullText);
          editor.setSelectionRange(
            pendingFullText.length,
            pendingFullText.length
          );
          editor.dispatchEvent(
            new InputEvent("input", {
              bubbles: true,
              inputType: "insertText",
              data: null,
            })
          );
        }
      }

      if (editorRef.current !== editor || editorTextIdRef.current !== textId) {
        detachEditor();
        editorRef.current = editor;
        editorTextIdRef.current = textId;

        let beforeInputScroll =
          scrollTopRef.current.get(textId) ?? editor.scrollTop;
        const rememberScroll = () => {
          requestAnimationFrame(() => {
            scrollTopRef.current.set(textId, editor.scrollTop);
          });
        };
        const rememberBeforeInput = () => {
          beforeInputScroll = editor.scrollTop;
          scrollTopRef.current.set(textId, beforeInputScroll);
        };
        const repatchAfterInput = () => {
          requestAnimationFrame(() => {
            const caretAtEnd =
              editor.selectionEnd !== null &&
              editor.selectionEnd >= editor.value.length;
            const desiredScroll = caretAtEnd
              ? Math.max(
                  beforeInputScroll,
                  editor.scrollHeight - editor.clientHeight
                )
              : beforeInputScroll;
            scrollTopRef.current.set(textId, desiredScroll);
            const currentContainer = (
              excalidrawAPI.getSceneElements() as unknown as AnyElement[]
            ).find((element) => element.id === container.id);
            if (currentContainer) {
              patchNativeEditor(textId, currentContainer);
            }
          });
        };
        editor.addEventListener("beforeinput", rememberBeforeInput);
        editor.addEventListener("input", repatchAfterInput);
        editor.addEventListener("wheel", rememberScroll);
        editor.addEventListener("pointerup", rememberScroll);
        editorCleanupRef.current = () => {
          editor.removeEventListener("beforeinput", rememberBeforeInput);
          editor.removeEventListener("input", repatchAfterInput);
          editor.removeEventListener("wheel", rememberScroll);
          editor.removeEventListener("pointerup", rememberScroll);
        };
      }

      // The native textarea is already scaled by Excalidraw's transform.
      // CSS dimensions must therefore stay in scene units: multiplying by
      // zoom here applied the scale twice and made multiline editors drift.
      const innerHeight = Math.max(
        24,
        container.height - BOUND_TEXT_PADDING * 2
      );
      editor.dataset.textboxScroll = "true";
      editor.style.setProperty("height", `${innerHeight}px`, "important");
      editor.style.setProperty("max-height", `${innerHeight}px`, "important");
      editor.style.setProperty("overflow-y", "scroll", "important");
      editor.style.setProperty("overflow-x", "hidden", "important");
      editor.style.setProperty("overscroll-behavior", "contain", "important");
      editor.scrollTop = scrollTopRef.current.get(textId) ?? editor.scrollTop;
    };

    const scheduleEditorPatch = (textId: string, container: AnyElement) => {
      if (patchFrameRef.current !== null) {
        cancelAnimationFrame(patchFrameRef.current);
      }
      patchFrameRef.current = requestAnimationFrame(() => {
        patchFrameRef.current = requestAnimationFrame(() => {
          patchFrameRef.current = null;
          patchNativeEditor(textId, container);
        });
      });
    };

    const schedulePostEditCorrection = (containerId: string) => {
      if (postGuardFrameRef.current !== null) {
        cancelAnimationFrame(postGuardFrameRef.current);
      }
      postGuardFrameRef.current = requestAnimationFrame(() => {
        postGuardFrameRef.current = null;
        const latest =
          excalidrawAPI.getSceneElements() as unknown as AnyElement[];
        const container = latest.find(
          (element) => element.id === containerId && isTextBoxContainer(element)
        );
        if (!container) {
          return;
        }

        const fixedWidth = readFixedDimension(container, "fixedWidth");
        const fixedHeight = readFixedDimension(container, "fixedHeight");
        let changed = false;
        const corrected = latest.map((element) => {
          if (element.id === containerId) {
            if (
              Math.abs(element.width - fixedWidth) > 0.01 ||
              Math.abs(element.height - fixedHeight) > 0.01
            ) {
              changed = true;
              return bumpElement(element, {
                width: fixedWidth,
                height: fixedHeight,
              });
            }
            return element;
          }
          if (element.type === "text" && element.containerId === containerId) {
            const expectedWidth = Math.max(
              1,
              fixedWidth - BOUND_TEXT_PADDING * 2
            );
            const expectedHeight = Math.max(
              1,
              fixedHeight - BOUND_TEXT_PADDING * 2
            );
            if (
              element.autoResize !== false ||
              Math.abs(element.width - expectedWidth) > 0.01 ||
              Math.abs(element.height - expectedHeight) > 0.01
            ) {
              changed = true;
              return bumpElement(element, {
                autoResize: false,
                width: expectedWidth,
                height: expectedHeight,
              });
            }
          }
          return element;
        });

        if (changed) {
          excalidrawAPI.updateScene({
            elements: corrected as unknown as Parameters<
              ExcalidrawImperativeAPI["updateScene"]
            >[0]["elements"],
            captureUpdate: CaptureUpdateAction.NEVER,
          });
        }
      });
    };

    const unsubscribe = excalidrawAPI.onChange((sceneElements, appState) => {
      const revive = reviveEmptyTextBoxText(
        sceneElements as unknown as AnyElement[]
      );
      if (revive.changed && !applyingRef.current) {
        applyingRef.current = true;
        excalidrawAPI.updateScene({
          elements: revive.elements as unknown as Parameters<
            ExcalidrawImperativeAPI["updateScene"]
          >[0]["elements"],
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        queueMicrotask(() => {
          applyingRef.current = false;
        });
      }
      const elements = revive.elements;
      const editing = appState.editingTextElement as
        | { id: string; containerId?: string | null }
        | null
        | undefined;
      const editingContainerId = getEditingContainerId(elements, editing);
      const previousEditingContainerId = lastEditingContainerRef.current;
      const justEndedContainerId = !editingContainerId
        ? previousEditingContainerId
        : null;
      lastEditingContainerRef.current = editingContainerId;

      if (editingContainerId && editing) {
        pendingEditContainerIds.delete(editingContainerId);
        const container = elements.find(
          (element) =>
            element.id === editingContainerId && isTextBoxContainer(element)
        );
        if (container) {
          scheduleEditorPatch(editing.id, container);
          schedulePostEditCorrection(container.id);
        }
      } else {
        detachEditor();
        if (justEndedContainerId) {
          schedulePostEditCorrection(justEndedContainerId);
        }
      }

      if (applyingRef.current) {
        return;
      }

      const resizingId = appState.isResizing
        ? appState.resizingElement?.id ?? null
        : null;
      let changed = false;
      const nextElements = elements.map((element) => {
        if (isTextBoxContainer(element)) {
          const fixedWidth = readFixedDimension(element, "fixedWidth");
          const fixedHeight = readFixedDimension(element, "fixedHeight");
          const data = element.customData ?? {};

          if (
            editingContainerId === element.id ||
            justEndedContainerId === element.id
          ) {
            if (
              Math.abs(element.width - fixedWidth) > 0.01 ||
              Math.abs(element.height - fixedHeight) > 0.01
            ) {
              changed = true;
              return bumpElement(element, {
                width: fixedWidth,
                height: fixedHeight,
                customData: {
                  ...data,
                  fixedWidth,
                  fixedHeight,
                },
              });
            }
          } else if (resizingId === element.id) {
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
            return element;
          } else if (
            data.fixedWidth !== element.width ||
            data.fixedHeight !== element.height
          ) {
            // A non-editing size change is a user resize; it becomes the new
            // fixed viewport used by subsequent text edits.
            changed = true;
            return bumpElement(element, {
              customData: {
                ...data,
                fixedWidth: element.width,
                fixedHeight: element.height,
              },
            });
          }
          return element;
        }

        if (element.type === "text" && element.containerId) {
          const container = elements.find(
            (candidate) =>
              candidate.id === element.containerId &&
              isTextBoxContainer(candidate)
          );
          if (!container) {
            return element;
          }

          const updates: Partial<AnyElement> = {};
          if (element.autoResize !== false) {
            updates.autoResize = false;
          }
          // Excalidraw deletes a container's bound text when it's submitted
          // empty (e.g. the user creates a text box but clicks away before
          // typing). Re-editing that box later makes Excalidraw create a
          // brand-new text element from its own global defaults (centered),
          // ignoring the left/top anchoring every text box is built around.
          // Force it back so re-created text always lands where the scroll
          // view expects it, instead of visibly jumping from the box center.
          if (element.textAlign !== "left") {
            updates.textAlign = "left";
          }
          if (element.verticalAlign !== "top") {
            updates.verticalAlign = "top";
          }
          const expectedWidth = Math.max(
            1,
            readFixedDimension(container, "fixedWidth") - BOUND_TEXT_PADDING * 2
          );
          if (Math.abs(element.width - expectedWidth) > 0.01) {
            updates.width = expectedWidth;
          }
          if (editingContainerId === container.id) {
            const expectedHeight = Math.max(
              1,
              readFixedDimension(container, "fixedHeight") -
                BOUND_TEXT_PADDING * 2
            );
            if (Math.abs(element.height - expectedHeight) > 0.01) {
              updates.height = expectedHeight;
            }
            const pendingFullText = pendingFullTextByContainer.get(
              container.id
            );
            const editorText = pendingFullText ?? getFreshElementText(element);
            if (pendingFullText !== undefined) {
              if (element.text !== pendingFullText) {
                updates.text = pendingFullText;
              }
              if (element.originalText !== pendingFullText) {
                updates.originalText = pendingFullText;
              }
            }
            if (element.customData?.[FULL_TEXT_DATA_KEY] !== editorText) {
              updates.customData = {
                ...(element.customData ?? {}),
                [FULL_TEXT_DATA_KEY]: editorText,
              };
            }
          } else if (
            // Also treat a live wysiwyg for this text box as editing, in case
            // editingTextElement briefly lags behind the DOM editor.
            !!document.querySelector(
              `textarea.excalidraw-wysiwyg[data-textbox-scroll="true"]`
            ) &&
            editorTextIdRef.current === element.id
          ) {
            const editorText = getFreshElementText(element);
            if (element.customData?.[FULL_TEXT_DATA_KEY] !== editorText) {
              updates.customData = {
                ...(element.customData ?? {}),
                [FULL_TEXT_DATA_KEY]: editorText,
              };
            }
          } else if (
            editingContainerId !== container.id &&
            !pendingEditContainerIds.has(container.id)
          ) {
            const fullText =
              justEndedContainerId === container.id
                ? getFreshElementText(element)
                : getStoredFullText(element);
            const clamped = clampCanvasText(
              element,
              readFixedDimension(container, "fixedHeight"),
              fullText
            );
            if (clamped) {
              updates.text = clamped.text;
              updates.originalText = clamped.originalText;
              updates.height = clamped.height;
              updates.customData = clamped.customData;
            }
          }
          if (Object.keys(updates).length > 0) {
            changed = true;
            return bumpElement(element, updates);
          }
        }
        return element;
      });

      if (changed) {
        applyingRef.current = true;
        excalidrawAPI.updateScene({
          elements: nextElements as unknown as Parameters<
            ExcalidrawImperativeAPI["updateScene"]
          >[0]["elements"],
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        queueMicrotask(() => {
          applyingRef.current = false;
        });
      }
    });

    return () => {
      unsubscribe();
      detachEditor();
      if (patchFrameRef.current !== null) {
        cancelAnimationFrame(patchFrameRef.current);
      }
      if (postGuardFrameRef.current !== null) {
        cancelAnimationFrame(postGuardFrameRef.current);
      }
    };
  }, [excalidrawAPI]);

  // A text box that isn't selected yet lets clicks fall through the HTML
  // scroll overlay straight to the canvas (see `TextBoxScrollView`'s
  // `pointerEvents: none`), so a double-click that both selects *and* starts
  // editing in one gesture never runs `beginEditing`'s restore step. Without
  // this guard, Excalidraw's native handler would seed the textarea from the
  // single-line canvas placeholder and permanently commit that truncated
  // text. Intercepting in the capture phase lets us restore the full text
  // before Excalidraw's own (bubble-phase) double-click handler runs, no
  // matter where the double-click lands.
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
        const container = elements[index];
        if (
          !isTextBoxContainer(container) ||
          container.isDeleted ||
          !isPointInsideElement(scenePoint, container)
        ) {
          continue;
        }
        const text = getBoundText(elements, container.id);
        if (!text) {
          break;
        }

        const fullText = getStoredFullText(text);
        pendingEditContainerIds.add(container.id);
        pendingFullTextByContainer.set(container.id, fullText);

        if (text.text !== fullText || text.originalText !== fullText) {
          const restored = elements.map((element) =>
            element.id === text.id
              ? bumpElement(element, {
                  text: fullText,
                  originalText: fullText,
                  customData: {
                    ...(element.customData ?? {}),
                    [FULL_TEXT_DATA_KEY]: fullText,
                  },
                })
              : element
          );
          excalidrawAPI.updateScene({
            elements: restored as unknown as Parameters<
              ExcalidrawImperativeAPI["updateScene"]
            >[0]["elements"],
            captureUpdate: CaptureUpdateAction.NEVER,
          });
        }

        window.setTimeout(() => {
          pendingEditContainerIds.delete(container.id);
          pendingFullTextByContainer.delete(container.id);
        }, 500);
        break;
      }
    };

    document.addEventListener("dblclick", handleCaptureDoubleClick, true);
    return () => {
      document.removeEventListener("dblclick", handleCaptureDoubleClick, true);
    };
  }, [excalidrawAPI]);

  return null;
}

/**
 * Canvas text has no scroll model. This lightweight read-only layer supplies
 * the viewport scrollbar while leaving all editing to Excalidraw's textarea.
 */
export function TextBoxScrollView({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [views, setViews] = useState<ScrollView[]>([]);
  const [scrollMetrics, setScrollMetrics] = useState<
    Record<string, ScrollMetric>
  >({});
  const scrollElementsRef = useRef(new Map<string, HTMLDivElement>());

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

  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }

    const sync = () => {
      const elements =
        excalidrawAPI.getSceneElements() as unknown as AnyElement[];
      const appState = excalidrawAPI.getAppState();
      const wrapper = document.querySelector(
        ".excalidraw-wrapper"
      ) as HTMLElement | null;
      if (!wrapper) {
        setViews([]);
        return;
      }

      const editing = appState.editingTextElement as
        | { id: string; containerId?: string | null }
        | null
        | undefined;
      const editingContainerId = getEditingContainerId(elements, editing);
      const wrapperRect = wrapper.getBoundingClientRect();
      const zoom = appState.zoom.value;
      const next: ScrollView[] = [];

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
        // The HTML scroll layer sits above Excalidraw's canvas. Suppress it
        // whenever a later scene element overlaps this text box so layer
        // actions (bring forward/send backward) behave like native elements.
        if (hasHigherLayerOverlap(elements, container, text)) {
          continue;
        }
        const value = getStoredFullText(text);
        if (!value.trim()) {
          continue;
        }

        const topLeft = sceneCoordsToViewportCoords(
          { sceneX: container.x, sceneY: container.y },
          appState
        );
        const inset = Math.max(2, BOUND_TEXT_PADDING * zoom);
        const selected =
          !!appState.selectedElementIds[container.id] ||
          !!appState.selectedElementIds[text.id];
        const background =
          container.backgroundColor &&
          container.backgroundColor !== "transparent"
            ? container.backgroundColor
            : appState.viewBackgroundColor;

        next.push({
          containerId: container.id,
          textId: text.id,
          text: value,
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
            if (
              !container.roundness ||
              typeof container.roundness !== "object"
            ) {
              return 0;
            }
            const value = (container.roundness as { value?: number }).value;
            return (typeof value === "number" ? value : 32) * zoom;
          })(),
          interactive: selected || appState.viewModeEnabled,
        });
      }
      setViews(next);
    };

    sync();
    return excalidrawAPI.onChange(() => sync());
  }, [excalidrawAPI]);

  if (!excalidrawAPI || views.length === 0) {
    return null;
  }

  const beginEditing = (event: ReactMouseEvent, view: ScrollView) => {
    if (excalidrawAPI.getAppState().viewModeEnabled) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const canvas = document.querySelector(
      ".excalidraw__canvas.interactive"
    ) as HTMLCanvasElement | null;
    if (!canvas) {
      return;
    }
    const elements =
      excalidrawAPI.getSceneElements() as unknown as AnyElement[];
    const fullText = view.text;
    pendingEditContainerIds.add(view.containerId);
    pendingFullTextByContainer.set(view.containerId, fullText);
    const restored = elements.map((element) => {
      if (element.id !== view.textId) {
        return element;
      }
      return bumpElement(element, {
        text: fullText,
        originalText: fullText,
        customData: {
          ...(element.customData ?? {}),
          [FULL_TEXT_DATA_KEY]: fullText,
        },
      });
    });

    // Restore the complete value before Excalidraw creates its textarea.
    excalidrawAPI.updateScene({
      elements: restored as unknown as Parameters<
        ExcalidrawImperativeAPI["updateScene"]
      >[0]["elements"],
      appState: {
        selectedElementIds: { [view.containerId]: true },
        selectedGroupIds: {},
      },
      captureUpdate: CaptureUpdateAction.NEVER,
    });

    canvas.dispatchEvent(
      new MouseEvent("dblclick", {
        bubbles: true,
        cancelable: true,
        view: window,
        clientX: event.clientX,
        clientY: event.clientY,
      })
    );
    window.setTimeout(() => {
      pendingEditContainerIds.delete(view.containerId);
      pendingFullTextByContainer.delete(view.containerId);
    }, 500);
  };

  const scrollToRatio = (containerId: string, ratio: number) => {
    const element = scrollElementsRef.current.get(containerId);
    if (!element) {
      return;
    }
    const maxScroll = element.scrollHeight - element.clientHeight;
    element.scrollTop = Math.max(0, Math.min(maxScroll, ratio * maxScroll));
    updateScrollMetric(containerId, element);
  };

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

  return (
    <div className="textbox-scroll-views" aria-hidden="true">
      {views.map((view) => {
        const metric = scrollMetrics[view.containerId];
        const hasOverflow =
          !!metric && metric.scrollHeight > metric.clientHeight + 1;
        const thumbHeight = hasOverflow
          ? Math.max(
              24,
              (metric.clientHeight / metric.scrollHeight) * metric.clientHeight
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
              onScroll={(event) =>
                updateScrollMetric(view.containerId, event.currentTarget)
              }
              onPointerDown={(event) => {
                if (view.interactive) {
                  event.stopPropagation();
                }
              }}
              onDoubleClick={(event) => beginEditing(event, view)}
              onWheel={(event) => {
                event.stopPropagation();
                const element = event.currentTarget;
                if (element.scrollHeight <= element.clientHeight + 1) {
                  return;
                }

                event.preventDefault();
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
              }}
            >
              {view.text}
            </div>
            {hasOverflow && (
              <div
                className="textbox-scrollbar"
                aria-hidden="true"
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  const track = event.currentTarget;
                  const trackRect = track.getBoundingClientRect();
                  const clickY = event.clientY - trackRect.top;
                  const draggableRange = Math.max(
                    1,
                    trackRect.height - thumbHeight
                  );
                  const targetThumbTop = Math.min(
                    Math.max(0, clickY - thumbHeight / 2),
                    draggableRange
                  );
                  scrollToRatio(
                    view.containerId,
                    targetThumbTop / draggableRange
                  );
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
  );
}
