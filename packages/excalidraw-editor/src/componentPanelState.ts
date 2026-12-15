export type ComponentPanelKind = "table" | "form" | "container" | "group";

type SceneElement = {
  id: string;
  isDeleted?: boolean;
  groupIds?: readonly string[];
  customData?: Record<string, unknown>;
};

const isPanelRoot = (
  element: SceneElement,
  kind: ComponentPanelKind,
  id: string,
) => {
  const data = element.customData;
  if (!data || element.isDeleted) {
    return false;
  }
  switch (kind) {
    case "table":
      return (
        data.isTableChrome === true &&
        data.tableId === id &&
        data.chromePart === "frame"
      );
    case "form":
      return data.isForm === true && data.formId === id && data.part === "frame";
    case "container":
      return element.id === id;
    case "group":
      return element.groupIds?.includes(id) ?? false;
  }
};

export const getComponentPanelCollapsed = (
  elements: readonly SceneElement[],
  kind: ComponentPanelKind,
  id: string,
) =>
  elements.find((element) => isPanelRoot(element, kind, id))?.customData
    ?.sidePanelCollapsed === true;

export const setComponentPanelCollapsed = <T extends SceneElement>(
  elements: readonly T[],
  kind: ComponentPanelKind,
  id: string,
  collapsed: boolean,
) =>
  elements.map((element) =>
    isPanelRoot(element, kind, id)
      ? {
          ...element,
          customData: {
            ...(element.customData ?? {}),
            sidePanelCollapsed: collapsed,
          },
        }
      : element,
  );
