import { useEffect, useRef, useState } from "react";
import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

type SceneImage = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  angle?: number;
  isDeleted?: boolean;
  fileId?: string | null;
  opacity?: number;
};

type ZoomView = {
  scale: number;
  /** Pan offset in CSS pixels relative to the centered image. */
  offsetX: number;
  offsetY: number;
};

const ZOOM_SCALE = 2.5;
const DRAG_THRESHOLD = 3;

function isPointInsideImage(
  point: { x: number; y: number },
  element: SceneImage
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

function findTopImageAt(
  elements: readonly SceneImage[],
  point: { x: number; y: number }
) {
  for (let index = elements.length - 1; index >= 0; index--) {
    const element = elements[index];
    if (
      element.isDeleted ||
      element.type !== "image" ||
      !element.fileId ||
      element.opacity === 0
    ) {
      continue;
    }
    if (isPointInsideImage(point, element)) {
      return element;
    }
  }
  return null;
}

/**
 * Double-click canvas image → lightbox.
 * Click to zoom in; when zoomed, drag / wheel to pan; click (no drag) to zoom out.
 */
export function ImageLightbox({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState<ZoomView | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const zoomRef = useRef<ZoomView | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
    moved: boolean;
  } | null>(null);

  zoomRef.current = zoom;

  const close = () => {
    dragRef.current = null;
    setIsDragging(false);
    setZoom(null);
    setPreviewUrl(null);
  };

  useEffect(() => {
    if (!excalidrawAPI || !previewUrl) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (zoomRef.current) {
          setZoom(null);
          return;
        }
        close();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [excalidrawAPI, previewUrl]);

  useEffect(() => {
    if (!excalidrawAPI) {
      return;
    }

    const onDoubleClick = (event: MouseEvent) => {
      const appState = excalidrawAPI.getAppState();
      if (appState.viewModeEnabled || appState.editingTextElement) {
        return;
      }

      const scenePoint = viewportCoordsToSceneCoords(
        { clientX: event.clientX, clientY: event.clientY },
        appState
      );
      const elements =
        excalidrawAPI.getSceneElements() as unknown as SceneImage[];
      const image = findTopImageAt(elements, scenePoint);
      if (!image?.fileId) {
        return;
      }

      const files = excalidrawAPI.getFiles();
      const file = files[image.fileId as keyof typeof files] as
        | { dataURL?: string }
        | undefined;
      const dataURL = file?.dataURL;
      if (!dataURL) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      setZoom(null);
      setPreviewUrl(dataURL);
    };

    document.addEventListener("dblclick", onDoubleClick, true);
    return () => document.removeEventListener("dblclick", onDoubleClick, true);
  }, [excalidrawAPI]);

  // Wheel / trackpad pan while zoomed (non-passive so we can prevent canvas zoom).
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !zoom) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const current = zoomRef.current;
      if (!current) {
        return;
      }
      setZoom({
        ...current,
        offsetX: current.offsetX - event.deltaX,
        offsetY: current.offsetY - event.deltaY,
      });
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [zoom, previewUrl]);

  const zoomTowardPoint = (clientX: number, clientY: number) => {
    const img = imgRef.current;
    const stage = stageRef.current;
    if (!img || !stage) {
      setZoom({ scale: ZOOM_SCALE, offsetX: 0, offsetY: 0 });
      return;
    }
    const imgRect = img.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const fromCenterX = clientX - (imgRect.left + imgRect.width / 2);
    const fromCenterY = clientY - (imgRect.top + imgRect.height / 2);
    const offsetX = fromCenterX * (1 - ZOOM_SCALE);
    const offsetY = fromCenterY * (1 - ZOOM_SCALE);
    const maxX = Math.max(0, (imgRect.width * ZOOM_SCALE - stageRect.width) / 2);
    const maxY = Math.max(
      0,
      (imgRect.height * ZOOM_SCALE - stageRect.height) / 2
    );
    setZoom({
      scale: ZOOM_SCALE,
      offsetX: Math.max(-maxX, Math.min(maxX, offsetX)),
      offsetY: Math.max(-maxY, Math.min(maxY, offsetY)),
    });
  };

  if (!previewUrl) {
    return null;
  }

  const isZoomed = !!zoom;

  return (
    <div
      className="image-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      onPointerDown={(event) => {
        if (event.target !== event.currentTarget) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <button
        type="button"
        className="image-lightbox__close"
        aria-label="关闭"
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
      >
        ×
      </button>
      <div
        ref={stageRef}
        className={[
          "image-lightbox__stage",
          isZoomed ? "image-lightbox__stage--zoomed" : "",
          isDragging ? "image-lightbox__stage--dragging" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();

          // Not zoomed yet: click (pointer up without drag) will zoom in.
          if (!zoomRef.current) {
            dragRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              originOffsetX: 0,
              originOffsetY: 0,
              moved: false,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
            return;
          }

          // Zoomed: prepare pan; short click zooms out on pointerup.
          const current = zoomRef.current;
          dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originOffsetX: current.offsetX,
            originOffsetY: current.offsetY,
            moved: false,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }
          const dx = event.clientX - drag.startX;
          const dy = event.clientY - drag.startY;
          if (
            !drag.moved &&
            (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD)
          ) {
            drag.moved = true;
            // Only enter drag-pan mode when already zoomed.
            if (zoomRef.current) {
              setIsDragging(true);
            }
          }
          if (!drag.moved || !zoomRef.current) {
            return;
          }
          setZoom({
            scale: zoomRef.current.scale,
            offsetX: drag.originOffsetX + dx,
            offsetY: drag.originOffsetY + dy,
          });
        }}
        onPointerUp={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }
          const wasMoved = drag.moved;
          const wasZoomed = !!zoomRef.current;
          dragRef.current = null;
          setIsDragging(false);
          try {
            event.currentTarget.releasePointerCapture(event.pointerId);
          } catch {
            // ignore
          }

          if (wasMoved) {
            return;
          }

          // Click without drag: zoom in or zoom out.
          if (wasZoomed) {
            setZoom(null);
            return;
          }
          zoomTowardPoint(event.clientX, event.clientY);
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          setIsDragging(false);
        }}
      >
        <img
          ref={imgRef}
          className={`image-lightbox__img${
            isZoomed ? " image-lightbox__img--zoomed" : ""
          }`}
          src={previewUrl}
          alt="图片预览"
          title={
            isZoomed
              ? "拖拽或滚轮平移，单击缩小"
              : "单击放大"
          }
          style={
            zoom
              ? {
                  transform: `translate(${zoom.offsetX}px, ${zoom.offsetY}px) scale(${zoom.scale})`,
                }
              : undefined
          }
          draggable={false}
          onDragStart={(event) => event.preventDefault()}
        />
      </div>
    </div>
  );
}
