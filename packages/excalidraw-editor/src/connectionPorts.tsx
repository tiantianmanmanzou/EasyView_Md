import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  sceneCoordsToViewportCoords,
  viewportCoordsToSceneCoords,
} from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { getHoveredElementForBinding } from "@excalidraw/excalidraw/element/binding";
import {
  isRichTextEditing,
  requestRichTextCommit,
} from "./textBox/editSession.ts";

export type ConnectionSide = "top" | "right" | "bottom" | "left";

const BINDABLE_TYPES = new Set(["rectangle", "diamond", "ellipse"]);
/** Scene gap between source edge and the new node edge. */
const NODE_GAP = 80;
const BIND_GAP = 6;
const MIN_DRAG = 4;
const SIDES: ConnectionSide[] = ["top", "right", "bottom", "left"];
/** Quick-create is on the right side (matches product screenshots). */
const QUICK_SIDE: ConnectionSide = "right";
const DEFAULT_STROKE = "#1e1e1e";

type AnyElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isDeleted?: boolean;
  version?: number;
  versionNonce?: number;
  strokeColor?: string;
  backgroundColor?: string;
  fillStyle?: string;
  strokeWidth?: number;
  strokeStyle?: string;
  roughness?: number;
  opacity?: number;
  roundness?: unknown;
  points?: readonly [number, number][];
  boundElements?: readonly { id: string; type: string }[] | null;
  containerId?: string | null;
  startBinding?: { elementId: string; focus: number; gap: number } | null;
  endBinding?: { elementId: string; focus: number; gap: number } | null;
  [key: string]: unknown;
};

function randomNonce() {
  return Math.floor(Math.random() * 2_000_000_000);
}

function bump(el: AnyElement): AnyElement {
  return {
    ...el,
    version: (el.version ?? 1) + 1,
    versionNonce: randomNonce(),
  };
}

function resolveStrokeColor(
  preferred: string | undefined,
  background: string | undefined
) {
  const stroke = preferred || DEFAULT_STROKE;
  const bg = (background || "").toLowerCase();
  const s = stroke.toLowerCase();
  if (
    !s ||
    s === "#fff" ||
    s === "#ffffff" ||
    s === "white" ||
    (bg && s === bg)
  ) {
    return DEFAULT_STROKE;
  }
  return stroke;
}

export function isBindableShape(el: AnyElement | null | undefined) {
  return !!el && !el.isDeleted && BINDABLE_TYPES.has(el.type);
}

export function resolveSelectedBindable(
  elements: readonly AnyElement[],
  selectedElementIds: Record<string, boolean>
): AnyElement | null {
  const selected = elements.filter(
    (el) => !el.isDeleted && selectedElementIds[el.id]
  );
  if (selected.length === 0) {
    return null;
  }

  const bindables = selected.filter(isBindableShape);
  if (bindables.length === 1) {
    return bindables[0];
  }
  if (bindables.length > 1) {
    return null;
  }

  if (
    selected.length === 1 &&
    selected[0].type === "text" &&
    selected[0].containerId
  ) {
    const container = elements.find(
      (el) => el.id === selected[0].containerId && !el.isDeleted
    );
    if (isBindableShape(container)) {
      return container!;
    }
  }

  return null;
}

export function getSideAnchor(el: AnyElement, side: ConnectionSide) {
  const midX = el.x + el.width / 2;
  const midY = el.y + el.height / 2;
  switch (side) {
    case "top":
      return { x: midX, y: el.y };
    case "right":
      return { x: el.x + el.width, y: midY };
    case "bottom":
      return { x: midX, y: el.y + el.height };
    case "left":
      return { x: el.x, y: midY };
  }
}

function startPointForSide(el: AnyElement, side: ConnectionSide) {
  const anchor = getSideAnchor(el, side);
  switch (side) {
    case "top":
      return { x: anchor.x, y: anchor.y - BIND_GAP };
    case "right":
      return { x: anchor.x + BIND_GAP, y: anchor.y };
    case "bottom":
      return { x: anchor.x, y: anchor.y + BIND_GAP };
    case "left":
      return { x: anchor.x - BIND_GAP, y: anchor.y };
  }
}

function clonePositionForSide(source: AnyElement, side: ConnectionSide) {
  switch (side) {
    case "right":
      return {
        x: source.x + source.width + NODE_GAP,
        y: source.y,
      };
    case "left":
      return {
        x: source.x - source.width - NODE_GAP,
        y: source.y,
      };
    case "top":
      return {
        x: source.x,
        y: source.y - source.height - NODE_GAP,
      };
    case "bottom":
      return {
        x: source.x,
        y: source.y + source.height + NODE_GAP,
      };
  }
}

function endPointTowardClone(
  source: AnyElement,
  clone: { x: number; y: number; width: number; height: number },
  side: ConnectionSide
) {
  switch (side) {
    case "right":
      return { x: clone.x - BIND_GAP, y: source.y + source.height / 2 };
    case "left":
      return {
        x: clone.x + clone.width + BIND_GAP,
        y: source.y + source.height / 2,
      };
    case "top":
      return {
        x: source.x + source.width / 2,
        y: clone.y + clone.height + BIND_GAP,
      };
    case "bottom":
      return { x: source.x + source.width / 2, y: clone.y - BIND_GAP };
  }
}

function buildArrowElement(
  start: { x: number; y: number },
  end: { x: number; y: number },
  strokeColor: string,
  roughness: number
) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const created = convertToExcalidrawElements(
    [
      {
        type: "arrow",
        x: start.x,
        y: start.y,
        width: dx,
        height: dy,
        points: [
          [0, 0],
          [dx, dy],
        ],
        strokeColor,
        backgroundColor: "transparent",
        fillStyle: "solid",
        strokeWidth: 2,
        strokeStyle: "solid",
        roughness,
        opacity: 100,
        endArrowhead: "arrow",
        startArrowhead: null,
      } as any,
    ],
    { regenerateIds: true }
  );

  const arrow = created.find((el) => el.type === "arrow") as
    | AnyElement
    | undefined;
  if (!arrow) {
    return null;
  }

  return bump({
    ...arrow,
    x: start.x,
    y: start.y,
    width: Math.abs(dx),
    height: Math.abs(dy),
    points: [
      [0, 0],
      [dx, dy],
    ],
    strokeColor,
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    opacity: 100,
    endArrowhead: "arrow",
    startArrowhead: null,
    endBinding: null,
  });
}

function withSourceBinding(
  elements: readonly AnyElement[],
  source: AnyElement,
  arrow: AnyElement
) {
  const boundArrow = bump({
    ...arrow,
    startBinding: {
      elementId: source.id,
      focus: 0,
      gap: BIND_GAP,
    },
    endBinding: null,
    strokeColor: resolveStrokeColor(arrow.strokeColor, undefined),
    backgroundColor: "transparent",
    opacity: 100,
  });

  const nextSource = bump({
    ...source,
    boundElements: [
      ...(source.boundElements || []).filter((be) => be.id !== boundArrow.id),
      { id: boundArrow.id, type: "arrow" },
    ],
  });

  const next = elements.map((el) => (el.id === source.id ? nextSource : el));
  next.push(boundArrow);
  return { elements: next, arrowId: boundArrow.id };
}

function updateArrowEnd(
  elements: readonly AnyElement[],
  arrowId: string,
  end: { x: number; y: number },
  strokeColor: string
) {
  return elements.map((el) => {
    if (el.id !== arrowId || el.type !== "arrow") {
      return el;
    }
    const dx = end.x - el.x;
    const dy = end.y - el.y;
    return bump({
      ...el,
      width: Math.abs(dx),
      height: Math.abs(dy),
      points: [
        [0, 0],
        [dx, dy],
      ],
      strokeColor,
      backgroundColor: "transparent",
      opacity: 100,
      endBinding: null,
    });
  });
}

function findBindableForConnection(
  elements: readonly AnyElement[],
  pointer: { x: number; y: number },
  sourceId: string,
  zoom: { value: number },
) {
  const nonDeleted = elements.filter((element) => !element.isDeleted);
  return getHoveredElementForBinding(
    pointer,
    nonDeleted.filter((element) => element.id !== sourceId) as any,
    new Map(nonDeleted.map((element) => [element.id, element])) as any,
    zoom as any,
  ) as AnyElement | null;
}

function bindArrowEnd(
  elements: readonly AnyElement[],
  arrowId: string,
  target: AnyElement
) {
  return elements.map((el) => {
    if (el.id === arrowId && el.type === "arrow") {
      return bump({
        ...el,
        endBinding: {
          elementId: target.id,
          focus: 0,
          gap: BIND_GAP,
        },
        strokeColor: resolveStrokeColor(el.strokeColor, undefined),
        backgroundColor: "transparent",
        opacity: 100,
      });
    }
    if (el.id === target.id) {
      return bump({
        ...el,
        boundElements: [
          ...(el.boundElements || []).filter((be) => be.id !== arrowId),
          { id: arrowId, type: "arrow" },
        ],
      });
    }
    return el;
  });
}

export function createArrowFromConnectionPort(
  elements: readonly AnyElement[],
  sourceId: string,
  side: ConnectionSide,
  strokeColor = DEFAULT_STROKE,
  end?: { x: number; y: number }
): { elements: AnyElement[]; arrowId: string } | null {
  const source = elements.find((el) => el.id === sourceId && !el.isDeleted);
  if (!isBindableShape(source)) {
    return null;
  }

  const start = startPointForSide(source!, side);
  const endPoint =
    end ??
    endPointTowardClone(
      source!,
      {
        ...clonePositionForSide(source!, side),
        width: source!.width,
        height: source!.height,
      },
      side
    );
  const stroke = resolveStrokeColor(strokeColor, undefined);
  const roughness =
    typeof source!.roughness === "number" ? source!.roughness : 1;
  const arrow = buildArrowElement(start, endPoint, stroke, roughness);
  if (!arrow) {
    return null;
  }
  return withSourceBinding(elements, source!, arrow);
}

/** Clone selected shape to a side and connect with an arrow. */
export function createConnectedClone(
  elements: readonly AnyElement[],
  sourceId: string,
  side: ConnectionSide = QUICK_SIDE
): { elements: AnyElement[]; newShapeId: string; arrowId: string } | null {
  const source = elements.find((el) => el.id === sourceId && !el.isDeleted);
  if (!isBindableShape(source)) {
    return null;
  }

  const pos = clonePositionForSide(source!, side);
  const stroke = resolveStrokeColor(source!.strokeColor, source!.backgroundColor);
  const bg = source!.backgroundColor || "transparent";
  const roughness =
    typeof source!.roughness === "number" ? source!.roughness : 1;

  const created = convertToExcalidrawElements(
    [
      {
        type: source!.type as "rectangle" | "diamond" | "ellipse",
        x: pos.x,
        y: pos.y,
        width: source!.width,
        height: source!.height,
        strokeColor: stroke,
        backgroundColor: bg,
        fillStyle: (source!.fillStyle as any) || "solid",
        strokeWidth: (source!.strokeWidth as any) || 2,
        strokeStyle: (source!.strokeStyle as any) || "solid",
        roughness,
        opacity: 100,
        roundness: source!.roundness ?? null,
      } as any,
    ],
    { regenerateIds: true }
  );

  const newShape = created.find((el) => el.type === source!.type) as
    | AnyElement
    | undefined;
  if (!newShape) {
    return null;
  }

  const clone = bump({
    ...newShape,
    x: pos.x,
    y: pos.y,
    width: source!.width,
    height: source!.height,
    strokeColor: stroke,
    backgroundColor: bg,
    roughness,
    opacity: 100,
    groupIds: [],
  });

  const start = startPointForSide(source!, side);
  const end = endPointTowardClone(source!, clone, side);
  const arrow = buildArrowElement(start, end, stroke, roughness);
  if (!arrow) {
    return null;
  }

  const boundArrow = bump({
    ...arrow,
    startBinding: { elementId: source!.id, focus: 0, gap: BIND_GAP },
    endBinding: { elementId: clone.id, focus: 0, gap: BIND_GAP },
  });

  const nextSource = bump({
    ...source!,
    boundElements: [
      ...(source!.boundElements || []).filter((be) => be.id !== boundArrow.id),
      { id: boundArrow.id, type: "arrow" },
    ],
  });

  const nextClone = bump({
    ...clone,
    boundElements: [{ id: boundArrow.id, type: "arrow" }],
  });

  const next = elements.map((el) => (el.id === source!.id ? nextSource : el));
  next.push(boundArrow, nextClone);

  return {
    elements: next,
    newShapeId: nextClone.id,
    arrowId: boundArrow.id,
  };
}

type PortScreen = {
  side: ConnectionSide;
  left: number;
  top: number;
};

type PreviewScreen = {
  line: { x1: number; y1: number; x2: number; y2: number };
  shape: {
    left: number;
    top: number;
    width: number;
    height: number;
    type: string;
    strokeColor: string;
    backgroundColor: string;
  };
};

type DragState = {
  arrowId: string;
  sourceId: string;
  side: ConnectionSide;
  strokeColor: string;
  pointerId: number;
};

export function ConnectionPorts({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [ports, setPorts] = useState<{
    elementId: string;
    source: AnyElement;
    items: PortScreen[];
  } | null>(null);
  /** Side currently shown as the blue arrow button (default: right). */
  const [activeSide, setActiveSide] = useState<ConnectionSide>(QUICK_SIDE);
  const [hovering, setHovering] = useState(false);
  const [preview, setPreview] = useState<PreviewScreen | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const draggingRef = useRef(false);
  const pendingRef = useRef<{
    side: ConnectionSide;
    pointerId: number;
    startClientX: number;
    startClientY: number;
  } | null>(null);

  useEffect(() => {
    if (!excalidrawAPI) return;

    let rafId = 0;

    const sync = () => {
      if (draggingRef.current) {
        return;
      }

      const appState = excalidrawAPI.getAppState();
      if (
        appState.viewModeEnabled ||
        appState.editingTextElement ||
        isRichTextEditing() ||
        appState.newElement
      ) {
        setPorts(null);
        setPreview(null);
        return;
      }

      const toolType = appState.activeTool.type;
      if (toolType !== "selection" && toolType !== "custom") {
        setPorts(null);
        setPreview(null);
        return;
      }

      const elements =
        excalidrawAPI.getSceneElements() as unknown as AnyElement[];
      const target = resolveSelectedBindable(
        elements,
        appState.selectedElementIds
      );
      if (!target) {
        setPorts(null);
        setPreview(null);
        setActiveSide(QUICK_SIDE);
        return;
      }

      const wrapper = document.querySelector(
        ".excalidraw-wrapper"
      ) as HTMLElement | null;
      if (!wrapper) {
        setPorts(null);
        return;
      }
      const wrapperRect = wrapper.getBoundingClientRect();

      const items: PortScreen[] = SIDES.map((side) => {
        const anchor = getSideAnchor(target, side);
        const screen = sceneCoordsToViewportCoords(
          { sceneX: anchor.x, sceneY: anchor.y },
          appState
        );
        return {
          side,
          left: screen.x - wrapperRect.left,
          top: screen.y - wrapperRect.top,
        };
      });

      setPorts((previous) => {
        if (
          previous &&
          previous.elementId === target.id &&
          previous.items.length === items.length &&
          previous.items.every(
            (item, index) =>
              item.side === items[index].side &&
              Math.abs(item.left - items[index].left) < 0.25 &&
              Math.abs(item.top - items[index].top) < 0.25
          )
        ) {
          return previous;
        }
        return { elementId: target.id, source: target, items };
      });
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
    const unsubscribe = excalidrawAPI.onChange(() => scheduleSync());
    return () => {
      unsubscribe();
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [excalidrawAPI]);

  // Build hover preview for the active side.
  useEffect(() => {
    if (!excalidrawAPI || !ports || !hovering) {
      setPreview(null);
      return;
    }

    const appState = excalidrawAPI.getAppState();
    const wrapper = document.querySelector(
      ".excalidraw-wrapper"
    ) as HTMLElement | null;
    if (!wrapper) {
      setPreview(null);
      return;
    }
    const wrapperRect = wrapper.getBoundingClientRect();
    const source = ports.source;
    const side = activeSide;
    const clonePos = clonePositionForSide(source, side);
    const start = startPointForSide(source, side);
    const end = endPointTowardClone(
      source,
      { ...clonePos, width: source.width, height: source.height },
      side
    );

    const startScreen = sceneCoordsToViewportCoords(
      { sceneX: start.x, sceneY: start.y },
      appState
    );
    const endScreen = sceneCoordsToViewportCoords(
      { sceneX: end.x, sceneY: end.y },
      appState
    );
    const shapeTopLeft = sceneCoordsToViewportCoords(
      { sceneX: clonePos.x, sceneY: clonePos.y },
      appState
    );
    const shapeBottomRight = sceneCoordsToViewportCoords(
      {
        sceneX: clonePos.x + source.width,
        sceneY: clonePos.y + source.height,
      },
      appState
    );

    setPreview({
      line: {
        x1: startScreen.x - wrapperRect.left,
        y1: startScreen.y - wrapperRect.top,
        x2: endScreen.x - wrapperRect.left,
        y2: endScreen.y - wrapperRect.top,
      },
      shape: {
        left: shapeTopLeft.x - wrapperRect.left,
        top: shapeTopLeft.y - wrapperRect.top,
        width: Math.max(8, shapeBottomRight.x - shapeTopLeft.x),
        height: Math.max(8, shapeBottomRight.y - shapeTopLeft.y),
        type: source.type,
        strokeColor: resolveStrokeColor(
          source.strokeColor,
          source.backgroundColor
        ),
        backgroundColor: source.backgroundColor || "transparent",
      },
    });
  }, [excalidrawAPI, ports, activeSide, hovering]);

  useEffect(() => {
    if (!excalidrawAPI) return;

    const startArrowDrag = (
      side: ConnectionSide,
      pointerId: number,
      clientX: number,
      clientY: number
    ) => {
      const appState = excalidrawAPI.getAppState();
      const strokeColor = resolveStrokeColor(
        appState.currentItemStrokeColor,
        appState.viewBackgroundColor
      );
      const scene = viewportCoordsToSceneCoords(
        { clientX, clientY },
        appState
      );
      const elements =
        excalidrawAPI.getSceneElements() as unknown as AnyElement[];
      const source = elements.find((el) => el.id === ports?.elementId);
      if (!source || !ports) return;

      const start = startPointForSide(source, side);
      const seedEnd = {
        x: start.x + (scene.x - start.x || MIN_DRAG),
        y: start.y + (scene.y - start.y || 0),
      };
      const result = createArrowFromConnectionPort(
        elements,
        ports.elementId,
        side,
        strokeColor,
        seedEnd
      );
      if (!result) return;

      pendingRef.current = null;
      draggingRef.current = true;
      dragRef.current = {
        arrowId: result.arrowId,
        sourceId: ports.elementId,
        side,
        strokeColor,
        pointerId,
      };
      setPreview(null);

      excalidrawAPI.updateScene({
        elements: result.elements as any,
        appState: {
          selectedElementIds: { [result.arrowId]: true },
          selectedGroupIds: {},
          selectedLinearElement: null,
          activeTool: { ...appState.activeTool, type: "selection" } as any,
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    };

    const commitQuickCreate = (side: ConnectionSide) => {
      if (!ports) return;
      const elements =
        excalidrawAPI.getSceneElements() as unknown as AnyElement[];
      const result = createConnectedClone(elements, ports.elementId, side);
      if (!result) return;

      setPreview(null);
      excalidrawAPI.updateScene({
        elements: result.elements as any,
        appState: {
          selectedElementIds: { [result.newShapeId]: true },
          selectedGroupIds: {},
          selectedLinearElement: null,
          editingGroupId: null,
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    };

    const onMove = (event: PointerEvent) => {
      const pending = pendingRef.current;
      if (pending && event.pointerId === pending.pointerId && !dragRef.current) {
        const dx = event.clientX - pending.startClientX;
        const dy = event.clientY - pending.startClientY;
        if (Math.hypot(dx, dy) >= MIN_DRAG) {
          startArrowDrag(
            pending.side,
            pending.pointerId,
            event.clientX,
            event.clientY
          );
        }
        return;
      }

      const drag = dragRef.current;
      if (!drag) return;

      const appState = excalidrawAPI.getAppState();
      const scene = viewportCoordsToSceneCoords(
        { clientX: event.clientX, clientY: event.clientY },
        appState
      );
      const elements =
        excalidrawAPI.getSceneElements() as unknown as AnyElement[];
      const next = updateArrowEnd(
        elements,
        drag.arrowId,
        scene,
        drag.strokeColor
      );
      const target = findBindableForConnection(
        next,
        scene,
        drag.sourceId,
        appState.zoom,
      );
      excalidrawAPI.updateScene({
        elements: next as any,
        appState: {
          selectedElementIds: { [drag.arrowId]: true },
          selectedGroupIds: {},
          selectedLinearElement: null,
          isBindingEnabled: true,
          // The native interactive renderer owns the gray binding ring. Feed
          // it the same near-target result used when the drag is released.
          suggestedBindings: target ? [target] : [],
        } as any,
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    };

    const onUp = (event: PointerEvent) => {
      const pending = pendingRef.current;
      if (pending && event.pointerId === pending.pointerId && !dragRef.current) {
        // Click without drag → quick create line + next shape.
        pendingRef.current = null;
        commitQuickCreate(pending.side);
        return;
      }

      const drag = dragRef.current;
      if (!drag || event.pointerId !== drag.pointerId) {
        return;
      }

      const appState = excalidrawAPI.getAppState();
      const scene = viewportCoordsToSceneCoords(
        { clientX: event.clientX, clientY: event.clientY },
        appState
      );
      let elements =
        excalidrawAPI.getSceneElements() as unknown as AnyElement[];
      elements = updateArrowEnd(
        elements,
        drag.arrowId,
        scene,
        drag.strokeColor
      );

      const target = findBindableForConnection(
        elements,
        scene,
        drag.sourceId,
        appState.zoom,
      );
      if (target) {
        elements = bindArrowEnd(elements, drag.arrowId, target);
      }

      excalidrawAPI.updateScene({
        elements: elements as any,
        appState: {
          selectedElementIds: { [drag.sourceId]: true },
          selectedGroupIds: {},
          selectedLinearElement: null,
          suggestedBindings: [],
        } as any,
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });

      dragRef.current = null;
      draggingRef.current = false;
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [excalidrawAPI, ports]);

  if (!excalidrawAPI || !ports) {
    return null;
  }

  const onPortPointerDown = (
    event: ReactPointerEvent<HTMLButtonElement>,
    side: ConnectionSide
  ) => {
    // Connection ports sit above the rich-text overlay. Commit the editor
    // before mutating the scene so an invisible native wysiwyg cannot submit
    // its stale empty value and delete the bound label.
    requestRichTextCommit();
    event.preventDefault();
    event.stopPropagation();
    setActiveSide(side);
    pendingRef.current = {
      side,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
    };
  };

  const arrowIcon = (side: ConnectionSide) => {
    switch (side) {
      case "right":
        return "→";
      case "left":
        return "←";
      case "top":
        return "↑";
      case "bottom":
        return "↓";
    }
  };

  const previewShapeClass =
    preview?.shape.type === "ellipse"
      ? "connection-ports__preview-shape--ellipse"
      : preview?.shape.type === "diamond"
        ? "connection-ports__preview-shape--diamond"
        : "connection-ports__preview-shape--rect";

  return (
    <div className="connection-ports">
      {preview && hovering && (
        <div className="connection-ports__preview" aria-hidden="true">
          <svg className="connection-ports__preview-svg">
            <defs>
              <marker
                id="connection-preview-arrowhead"
                markerWidth="8"
                markerHeight="8"
                refX="6"
                refY="3"
                orient="auto"
              >
                <path d="M0,0 L6,3 L0,6 Z" fill="#adb5bd" />
              </marker>
            </defs>
            <line
              x1={preview.line.x1}
              y1={preview.line.y1}
              x2={preview.line.x2}
              y2={preview.line.y2}
              stroke="#adb5bd"
              strokeWidth="2"
              strokeLinecap="round"
              markerEnd="url(#connection-preview-arrowhead)"
              opacity="0.85"
            />
          </svg>
          <div
            className={`connection-ports__preview-shape ${previewShapeClass}`}
            style={{
              left: preview.shape.left,
              top: preview.shape.top,
              width: preview.shape.width,
              height: preview.shape.height,
              borderColor: preview.shape.strokeColor,
              backgroundColor:
                preview.shape.backgroundColor === "transparent"
                  ? "rgba(173, 181, 189, 0.12)"
                  : preview.shape.backgroundColor,
            }}
          />
        </div>
      )}

      {ports.items.map((port) => {
        const isActive = port.side === activeSide;
        return (
          <button
            key={port.side}
            type="button"
            className={
              isActive
                ? `connection-ports__quick connection-ports__quick--${port.side}`
                : `connection-ports__dot connection-ports__dot--${port.side}`
            }
            title={
              isActive
                ? "点击：创建连线与下一个图形；拖拽：拉出连接线"
                : "移入后可点击创建或拖拽连线"
            }
            aria-label={`${port.side}边连接点`}
            style={{ left: port.left, top: port.top }}
            onPointerEnter={() => {
              setActiveSide(port.side);
              setHovering(true);
            }}
            onPointerLeave={() => {
              setHovering(false);
              // Keep right as the default highlighted side when not hovering.
              setActiveSide(QUICK_SIDE);
            }}
            onPointerDown={(event) => onPortPointerDown(event, port.side)}
          >
            {isActive ? (
              <span className="connection-ports__quick-icon" aria-hidden="true">
                {arrowIcon(port.side)}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
