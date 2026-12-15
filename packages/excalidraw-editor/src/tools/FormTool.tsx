import type { CustomToolDefinition } from "@excalidraw/excalidraw/types";
import { createFormElements, FormIcon, FORM_TOOL_TYPE } from "../form.tsx";
import { createComponentPlacement } from "./createPlacement.ts";

export const formTool: CustomToolDefinition = {
  customType: FORM_TOOL_TYPE,
  label: "表单",
  icon: <FormIcon />,
  testId: "toolbar-form",
  onCanvasPointerDown: ({ x, y }) =>
    createComponentPlacement(createFormElements(x, y)),
};
