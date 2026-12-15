import type { CustomToolDefinition } from "@excalidraw/excalidraw/types";
import { dataTableTool } from "./DataTableTool.tsx";
import { formTool } from "./FormTool.tsx";
import { tablePageTool } from "./TablePageTool.tsx";
import { textBoxTool } from "./TextBoxTool.tsx";
import { containerTool } from "./ContainerTool.tsx";

/**
 * The only registration point for project tools. Excalidraw renders these
 * definitions through its native ShapesSwitcher and ToolButton components.
 */
export const CUSTOM_TOOLS: readonly CustomToolDefinition[] = [
  containerTool,
  tablePageTool,
  dataTableTool,
  formTool,
  textBoxTool,
];
