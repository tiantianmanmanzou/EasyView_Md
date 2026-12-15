import type { CustomToolDefinition } from "@excalidraw/excalidraw/types";
import {
  createTextBoxElements,
  TextBoxIcon,
  TEXT_BOX_TOOL_TYPE,
} from "../textBox.tsx";
import { createComponentPlacement } from "./createPlacement.ts";
import { requestTextBoxRichEdit } from "../textBox/editSession.ts";

export const textBoxTool: CustomToolDefinition = {
  customType: TEXT_BOX_TOOL_TYPE,
  label: "文本框",
  icon: <TextBoxIcon />,
  testId: "toolbar-textbox",
  onCanvasPointerDown: ({ x, y }) => {
    const elements = createTextBoxElements(x, y);
    const containerId = elements.find(
      (element) =>
        element.type === "rectangle" &&
        (element as { customData?: { isTextBox?: boolean } }).customData
          ?.isTextBox
    )?.id;
    if (containerId) {
      requestTextBoxRichEdit(containerId);
    }
    // Do not open native Excalidraw text editing — rich editor owns focus.
    return createComponentPlacement(elements);
  },
};
