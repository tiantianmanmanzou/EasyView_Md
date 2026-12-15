import type { CustomToolDefinition } from "@excalidraw/excalidraw/types";
import { createTableElements, TableIcon, TABLE_TOOL_TYPE } from "../table.tsx";
import { createComponentPlacement } from "./createPlacement.ts";

export const tablePageTool: CustomToolDefinition = {
  customType: TABLE_TOOL_TYPE,
  label: "表格页面",
  icon: <TableIcon />,
  testId: "toolbar-table",
  onCanvasPointerDown: ({ x, y }) =>
    createComponentPlacement(createTableElements(x, y)),
};
