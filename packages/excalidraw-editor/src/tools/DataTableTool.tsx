import type { CustomToolDefinition } from "@excalidraw/excalidraw/types";
import {
  createDataTableElements,
  DataTableIcon,
  DATA_TABLE_TOOL_TYPE,
} from "../table.tsx";
import { createComponentPlacement } from "./createPlacement.ts";

export const dataTableTool: CustomToolDefinition = {
  customType: DATA_TABLE_TOOL_TYPE,
  label: "表格",
  icon: <DataTableIcon />,
  testId: "toolbar-data-table",
  onCanvasPointerDown: ({ x, y }) =>
    createComponentPlacement(createDataTableElements(x, y)),
};
