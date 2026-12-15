import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import {
  bump,
  DEFAULT_TABLE_PAGE_TITLE,
  estimateTablePageTitleWidth,
  getTableCellData,
  isActionButton,
  normalizeTablePageTitle,
  type AnyElement,
  type TableKind,
} from "../table.tsx";

const TABLE_PAGE_TITLE_FONT_SIZE = 20;
const TABLE_PAGE_TITLE_GAP = 10;

/** Whether the selected table is the compact data-table variant. */
export function isDataTable(
  elements: readonly AnyElement[],
  tableId: string
): boolean {
  for (const el of elements) {
    if (el.isDeleted) continue;
    const cell = getTableCellData(el);
    if (cell?.tableId === tableId) {
      return cell.tableKind === "data";
    }
    const chrome = getTableChromeMeta(el);
    if (chrome?.tableId === tableId) {
      return (el.customData as { tableKind?: TableKind } | undefined)
        ?.tableKind === "data";
    }
  }
  return false;
}

export function findTableCellAt(
  elements: readonly AnyElement[],
  x: number,
  y: number
) {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (el.isDeleted || el.type !== "rectangle") {
      continue;
    }
    const data = getTableCellData(el);
    if (!data) {
      continue;
    }
    if (x >= el.x && x <= el.x + el.width && y >= el.y && y <= el.y + el.height) {
      return { cell: el, data };
    }
  }
  return null;
}

export function getTableGroupId(elements: readonly AnyElement[], tableId: string) {
  const cell = elements.find(
    (el) => !el.isDeleted && getTableCellData(el)?.tableId === tableId
  );
  const groupIds = (cell as AnyElement & { groupIds?: string[] })?.groupIds;
  return groupIds?.[0] ?? null;
}

export function isTablePageTitle(
  element: AnyElement | null | undefined,
  tableId?: string
) {
  const data = element?.customData;
  return (
    !!element &&
    !element.isDeleted &&
    element.type === "text" &&
    data?.isTablePageTitle === true &&
    typeof data.tableId === "string" &&
    (!tableId || data.tableId === tableId)
  );
}

export function getTablePageTitle(
  elements: readonly AnyElement[],
  tableId: string
) {
  const title = elements.find((element) =>
    isTablePageTitle(element, tableId)
  );
  return title
    ? String(title.originalText ?? title.text ?? "")
    : DEFAULT_TABLE_PAGE_TITLE;
}

export function syncTablePageTitle(
  elements: readonly AnyElement[],
  tableId: string,
  value: string
): AnyElement[] | null {
  const text = normalizeTablePageTitle(value);
  const width = estimateTablePageTitleWidth(text);
  let found = false;
  const next = elements.map((element) => {
    if (!isTablePageTitle(element, tableId)) {
      return element;
    }
    found = true;
    if (
      element.text === text &&
      element.originalText === text &&
      element.width === width
    ) {
      return element;
    }
    return bump({
      ...element,
      text,
      originalText: text,
      width,
      height: Math.ceil(TABLE_PAGE_TITLE_FONT_SIZE * 1.25),
    });
  });
  if (found) {
    return next;
  }

  const bounds = getTableComponentBounds(elements, tableId);
  if (!bounds) {
    return null;
  }
  const groupId = getTableGroupId(elements, tableId);
  const created = convertToExcalidrawElements(
    [
      {
        type: "text",
        x: bounds.x,
        y: bounds.y - TABLE_PAGE_TITLE_FONT_SIZE - TABLE_PAGE_TITLE_GAP,
        text,
        fontSize: TABLE_PAGE_TITLE_FONT_SIZE,
        strokeColor: "#1e1e1e",
        width,
        height: Math.ceil(TABLE_PAGE_TITLE_FONT_SIZE * 1.25),
        customData: {
          isTablePageTitle: true,
          tableId,
        },
      } as any,
    ],
    { regenerateIds: true }
  ).map((element) => ({
    ...element,
    ...(groupId ? { groupIds: [groupId] } : {}),
  })) as AnyElement[];

  return [...elements, ...created];
}

export function collectDeleteIds(
  cells: AnyElement[],
  allElements: readonly AnyElement[]
) {
  const ids = new Set<string>();
  for (const cell of cells) {
    ids.add(cell.id);
    for (const be of cell.boundElements || []) {
      if (be.type === "text") {
        ids.add(be.id);
      }
    }
  }
  for (const el of allElements) {
    if (
      el.type === "text" &&
      el.containerId &&
      ids.has(el.containerId) &&
      !el.isDeleted
    ) {
      ids.add(el.id);
    }
  }
  return ids;
}

export function collectRowActionButtonIds(
  elements: readonly AnyElement[],
  tableId: string,
  rowIndex: number
) {
  const ids = new Set<string>();
  for (const el of elements) {
    if (el.isDeleted || !isActionButton(el, tableId)) {
      continue;
    }
    if (el.customData?.row === rowIndex) {
      ids.add(el.id);
    }
  }
  return ids;
}

function isElementSelected(
  el: AnyElement,
  selectedElementIds: Record<string, boolean>,
  elements: readonly AnyElement[]
) {
  if (selectedElementIds[el.id]) {
    return true;
  }
  // Bound text of a table cell may be the selected element while editing.
  return elements.some(
    (candidate) =>
      !candidate.isDeleted &&
      selectedElementIds[candidate.id] &&
      candidate.type === "text" &&
      candidate.containerId === el.id
  );
}

/**
 * Resolve the active table cell for row/column delete.
 * Only returns a cell while the user is actually in table context
 * (selected table cell / editing that table group) — never from a
 * stale preferred id alone after switching to other tools.
 */
export function resolveSelectedTableCell(
  elements: readonly AnyElement[],
  selectedElementIds: Record<string, boolean>,
  preferredCellId?: string | null,
  editingGroupId?: string | null
) {
  const selected = elements.filter(
    (el) => !el.isDeleted && selectedElementIds[el.id]
  );

  // Prefer the last-clicked cell when it is still part of the current selection.
  if (preferredCellId) {
    const preferred = elements.find(
      (el) => el.id === preferredCellId && !el.isDeleted
    );
    const preferredData = getTableCellData(preferred);
    if (preferred && preferredData) {
      const groupId = (preferred as { groupIds?: string[] }).groupIds?.[0];
      const inEditingGroup = !!(
        editingGroupId &&
        groupId &&
        editingGroupId === groupId
      );
      if (
        isElementSelected(preferred, selectedElementIds, elements) ||
        inEditingGroup
      ) {
        return { cell: preferred, data: preferredData };
      }
    }
  }

  for (const el of selected) {
    const data = getTableCellData(el);
    if (data) {
      return { cell: el, data };
    }
    if (el.type === "text" && el.containerId) {
      const container = elements.find(
        (candidate) => candidate.id === el.containerId && !candidate.isDeleted
      );
      const containerData = getTableCellData(container);
      if (container && containerData) {
        return { cell: container, data: containerData };
      }
    }
  }

  return null;
}

export function getTableChromeMeta(el: AnyElement | null | undefined) {
  const data = el?.customData;
  if (
    data &&
    data.isTableChrome === true &&
    typeof data.tableId === "string" &&
    (data.chromePart === "frame" ||
      data.chromePart === "stretch" ||
      data.chromePart === "right" ||
      data.chromePart === "fixed")
  ) {
    return data as {
      isTableChrome: true;
      tableId: string;
      chromePart: "frame" | "stretch" | "right" | "fixed";
    };
  }
  return null;
}

export function getTableWidthBounds(
  elements: readonly AnyElement[],
  tableId: string
) {
  const cells = elements.filter(
    (el) => !el.isDeleted && getTableCellData(el)?.tableId === tableId
  );
  if (cells.length === 0) {
    return null;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  for (const cell of cells) {
    minX = Math.min(minX, cell.x);
    maxX = Math.max(maxX, cell.x + cell.width);
  }
  return { x: minX, width: maxX - minX };
}

/** Full table component bounds (chrome + grid), in scene coordinates. */
export function getTableComponentBounds(
  elements: readonly AnyElement[],
  tableId: string
) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;

  for (const el of elements) {
    if (el.isDeleted) {
      continue;
    }
    const cell = getTableCellData(el);
    const chrome = getTableChromeMeta(el);
    // Skip collapsed/hidden chrome (empty page-button bar) so bounds hug the grid.
    if (chrome && chrome.tableId === tableId && (el.opacity ?? 100) === 0) {
      continue;
    }
    if (
      (cell && cell.tableId === tableId) ||
      (chrome && chrome.tableId === tableId)
    ) {
      found = true;
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + (el.width || 0));
      maxY = Math.max(maxY, el.y + (el.height || 0));
    }
  }

  if (!found) {
    return null;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function getActionButtonsForRow(
  elements: readonly AnyElement[],
  tableId: string,
  row: number,
) {
  return elements
    .filter(
      (el) =>
        !el.isDeleted &&
        isActionButton(el, tableId) &&
        el.customData?.row === row,
    )
    .sort(
      (a, b) =>
        Number(a.customData?.actionIndex ?? 0) -
        Number(b.customData?.actionIndex ?? 0),
    );
}

export function findBoundTextForContainer(
  elements: readonly AnyElement[],
  containerId: string,
) {
  return (
    elements.find(
      (el) =>
        !el.isDeleted && el.type === "text" && el.containerId === containerId,
    ) ?? null
  );
}

export function getCellPlainText(
  elements: readonly AnyElement[],
  cell: AnyElement,
) {
  const textElement = findBoundTextForContainer(elements, cell.id);
  if (!textElement) {
    return "";
  }
  return String(
    (textElement as { originalText?: string; text?: string }).originalText ??
      (textElement as { text?: string }).text ??
      "",
  ).replace(/\n/g, " ");
}
