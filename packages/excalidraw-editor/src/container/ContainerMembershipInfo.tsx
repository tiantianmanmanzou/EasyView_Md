import { useEffect, useState } from "react";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

type SceneElement = {
  id: string;
  type: string;
  name?: string | null;
  frameId?: string | null;
  isDeleted?: boolean;
  customData?: Record<string, unknown>;
};

const isContainer = (element: SceneElement | undefined) =>
  element?.type === "frame" && element.customData?.isContainer === true;

function getComponentKey(
  element: SceneElement,
  byId: ReadonlyMap<string, SceneElement>,
): string | null {
  const data = element.customData;
  if (data?.isForm === true && typeof data.formId === "string") {
    return `form:${data.formId}`;
  }
  if (typeof data?.tableId === "string") {
    return `table:${data.tableId}`;
  }

  // Labels are Excalidraw text elements, so their business metadata lives on
  // the rectangle they are bound to. Resolve it before deciding whether a
  // multi-selection represents one business component.
  const containerId = (element as SceneElement & { containerId?: string | null })
    .containerId;
  const container = containerId ? byId.get(containerId) : null;
  return container ? getComponentKey(container, byId) : null;
}

function getMembershipTarget(
  selected: readonly SceneElement[],
  byId: ReadonlyMap<string, SceneElement>,
) {
  if (selected.length === 1) {
    return selected[0];
  }

  const componentKeys = new Set(
    selected
      .map((element) => getComponentKey(element, byId))
      .filter((key): key is string => key !== null),
  );
  if (componentKeys.size !== 1) {
    return null;
  }

  // A business component is represented by multiple Excalidraw elements.
  // They share the same native frameId after being dropped into a container.
  // Prefer an element that already has that relationship, falling back to the
  // first selected part so uncontained components show “未归属”.
  return selected.find((element) => Boolean(element.frameId)) ?? selected[0];
}

function getContainerPath(
  elements: readonly SceneElement[],
  element: SceneElement
) {
  const byId = new Map(
    elements
      .filter((item) => !item.isDeleted)
      .map((item) => [item.id, item])
  );
  const path: string[] = [];
  const visited = new Set<string>();
  let parentId = element.frameId;

  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    if (isContainer(parent)) {
      path.unshift(parent.name?.trim() || "未命名容器");
    }
    parentId = parent.frameId;
  }

  return path.length ? path.join(" / ") : "未归属";
}

export function ContainerMembershipInfo({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [membership, setMembership] = useState<string | null>(null);

  useEffect(() => {
    if (!excalidrawAPI) return;

    const sync = () => {
      const elements = excalidrawAPI.getSceneElements() as unknown as readonly SceneElement[];
      const selectedIds = excalidrawAPI.getAppState().selectedElementIds;
      const selected = elements.filter(
        (element) => !element.isDeleted && selectedIds[element.id],
      );
      const byId = new Map(elements.map((element) => [element.id, element]));
      const target = getMembershipTarget(selected, byId);
      if (!target || isContainer(target)) {
        setMembership(null);
        return;
      }
      setMembership(getContainerPath(elements, target));
    };

    sync();
    return excalidrawAPI.onChange(sync);
  }, [excalidrawAPI]);

  if (!membership) return null;

  return (
    <div className="container-membership-info" aria-label="所属容器">
      <div className="container-membership-info__label">所属容器</div>
      <div className="container-membership-info__value" title={membership}>
        {membership}
      </div>
    </div>
  );
}
