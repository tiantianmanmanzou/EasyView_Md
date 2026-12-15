import type { CustomToolPlacement } from "@excalidraw/excalidraw/types";

type ComponentElement = {
  id: string;
  groupIds?: readonly string[];
};

/**
 * Gives every component tool the same post-placement selection semantics.
 * The Excalidraw Fork performs the actual scene update and history capture.
 */
export function createComponentPlacement(
  elements: readonly ComponentElement[],
  editingTextElementId?: string
): CustomToolPlacement {
  const groupId = elements.find((element) => element.groupIds?.[0])
    ?.groupIds?.[0];
  // When we immediately open the text editor, skip selection chrome so the
  // blinking caret is the only focus affordance (no blue select-all block).
  if (editingTextElementId) {
    return {
      elements: elements as CustomToolPlacement["elements"],
      selectedElementIds: [],
      selectedGroupIds: [],
      editingTextElementId,
    };
  }
  return {
    elements: elements as CustomToolPlacement["elements"],
    selectedElementIds: elements.map((element) => element.id),
    selectedGroupIds: groupId ? [groupId] : [],
  };
}
