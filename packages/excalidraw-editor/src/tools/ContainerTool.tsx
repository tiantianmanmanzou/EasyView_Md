import type { CustomToolDefinition } from "@excalidraw/excalidraw/types";
import {
  CONTAINER_TOOL_TYPE,
  ContainerIcon,
  createContainerElements,
} from "../container.tsx";
import { createComponentPlacement } from "./createPlacement.ts";

export const containerTool: CustomToolDefinition = {
  customType: CONTAINER_TOOL_TYPE,
  label: "容器",
  icon: <ContainerIcon />,
  testId: "toolbar-container",
  onCanvasPointerDown: ({ x, y }) => {
    const elements = createContainerElements(x, y);
    const frame = elements.find((element) => element.type === "frame");
    return {
      ...createComponentPlacement(elements),
      editingFrameId: frame?.id,
    };
  },
};
