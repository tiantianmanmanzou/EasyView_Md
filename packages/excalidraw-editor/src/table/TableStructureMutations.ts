import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import {
  bump,
  getActionColumnIndex,
  getTableCellData,
  isActionButton,
  isActionColumnCell,
  restoreTableChromeLayout,
  type AnyElement,
  type TableCellData,
} from "../table.tsx";
import {
  collectDeleteIds,
  collectRowActionButtonIds,
} from "./TableSelectors.ts";

type TableSkeleton = Parameters<typeof convertToExcalidrawElements>[0];

/** Keep browser chrome aligned with the table grid and reflow search/nav. */
export function syncTableChromeWidth(
  elements: readonly AnyElement[],
  tableId: string
): AnyElement[] {
  return restoreTableChromeLayout(elements, tableId);
}

export function deleteTableRow(
  elements: readonly AnyElement[],
  tableId: string,
  rowIndex: number
): AnyElement[] | null {
  const cells = elements.filter(
    (el) => !el.isDeleted && getTableCellData(el)?.tableId === tableId
  );
  if (cells.length === 0) {
    return null;
  }

  const meta = getTableCellData(cells[0])!;
  const rowCells = cells.filter(
    (el) => getTableCellData(el)?.row === rowIndex
  );
  if (rowCells.length === 0) {
    return null;
  }

  const rowHeight = Math.max(...rowCells.map((cell) => cell.height));
  const deleteIds = collectDeleteIds(rowCells, elements);
  for (const id of collectRowActionButtonIds(elements, tableId, rowIndex)) {
    deleteIds.add(id);
  }
  const nextRows = Math.max(0, (meta.rows ?? 1) - 1);

  return elements.map((el) => {
    if (deleteIds.has(el.id)) {
      return bump({ ...el, isDeleted: true });
    }

    if (isActionButton(el, tableId)) {
      const row = el.customData?.row as number;
      if (row > rowIndex) {
        return bump({
          ...el,
          y: el.y - rowHeight,
          customData: { ...el.customData, row: row - 1 },
        });
      }
      return el;
    }

    const data = getTableCellData(el);
    if (!data || data.tableId !== tableId) {
      // Keep bound text aligned when its container moves.
      if (el.type === "text" && el.containerId) {
        const container = cells.find((cell) => cell.id === el.containerId);
        const containerData = getTableCellData(container);
        if (
          container &&
          containerData &&
          containerData.row > rowIndex &&
          !deleteIds.has(el.id)
        ) {
          return bump({ ...el, y: el.y - rowHeight });
        }
      }
      return el;
    }

    const nextData: TableCellData = {
      ...data,
      rows: nextRows,
      row: data.row > rowIndex ? data.row - 1 : data.row,
    };

    if (data.row > rowIndex) {
      return bump({
        ...el,
        y: el.y - rowHeight,
        customData: nextData,
      });
    }

    return bump({
      ...el,
      customData: nextData,
    });
  });
}

export function deleteTableColumn(
  elements: readonly AnyElement[],
  tableId: string,
  colIndex: number
): AnyElement[] | null {
  const cells = elements.filter(
    (el) => !el.isDeleted && getTableCellData(el)?.tableId === tableId
  );
  if (cells.length === 0) {
    return null;
  }

  const meta = getTableCellData(cells[0])!;
  const colCells = cells.filter(
    (el) => getTableCellData(el)?.col === colIndex
  );
  if (colCells.length === 0) {
    return null;
  }

  // Never delete the fixed action column.
  if (colCells.some((cell) => isActionColumnCell(cell))) {
    return null;
  }

  const colWidth = Math.max(...colCells.map((cell) => cell.width));
  const deleteIds = collectDeleteIds(colCells, elements);
  const nextCols = Math.max(0, (meta.cols ?? 1) - 1);
  const actionCol = getActionColumnIndex(elements, tableId);
  const shiftActionButtons =
    actionCol !== null && actionCol > colIndex;

  const next = elements.map((el) => {
    if (deleteIds.has(el.id)) {
      return bump({ ...el, isDeleted: true });
    }

    if (shiftActionButtons && isActionButton(el, tableId)) {
      return bump({ ...el, x: el.x - colWidth });
    }

    const data = getTableCellData(el);
    if (!data || data.tableId !== tableId) {
      if (el.type === "text" && el.containerId) {
        const container = cells.find((cell) => cell.id === el.containerId);
        const containerData = getTableCellData(container);
        if (
          container &&
          containerData &&
          containerData.col > colIndex &&
          !deleteIds.has(el.id)
        ) {
          return bump({ ...el, x: el.x - colWidth });
        }
      }
      return el;
    }

    const nextData: TableCellData = {
      ...data,
      cols: nextCols,
      col: data.col > colIndex ? data.col - 1 : data.col,
    };

    if (data.col > colIndex) {
      return bump({
        ...el,
        x: el.x - colWidth,
        customData: nextData,
      });
    }

    return bump({
      ...el,
      customData: nextData,
    });
  });

  return syncTableChromeWidth(next, tableId);
}

/** Insert a column to the right of colIndex; chrome width follows the table. */
export function insertTableColumn(
  elements: readonly AnyElement[],
  tableId: string,
  colIndex: number
): AnyElement[] | null {
  const cells = elements.filter(
    (el) => !el.isDeleted && getTableCellData(el)?.tableId === tableId
  );
  if (cells.length === 0) {
    return null;
  }

  const meta = getTableCellData(cells[0])!;
  const colCells = cells.filter(
    (el) => getTableCellData(el)?.col === colIndex
  );
  if (colCells.length === 0) {
    return null;
  }

  // Inserting to the right of the action column is not allowed —
  // always keep action column as the last column.
  if (colCells.some((cell) => isActionColumnCell(cell))) {
    return null;
  }

  const colWidth = Math.max(...colCells.map((cell) => cell.width));
  const nextCols = (meta.cols ?? 1) + 1;
  const groupId = (cells[0] as { groupIds?: string[] }).groupIds?.[0];
  const rowCount = meta.rows ?? 1;
  const actionCol = getActionColumnIndex(elements, tableId);
  const shiftActionButtons =
    actionCol !== null && actionCol > colIndex;

  const newSkeletons: NonNullable<TableSkeleton> = [];
  for (let r = 0; r < rowCount; r++) {
    const rowCell = cells.find((cell) => {
      const data = getTableCellData(cell);
      return data?.row === r && data.col === colIndex;
    });
    if (!rowCell) {
      continue;
    }
    newSkeletons.push({
      type: "rectangle",
      x: rowCell.x + colWidth,
      y: rowCell.y,
      width: colWidth,
      height: rowCell.height,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 0,
      roundness: null,
      customData: {
        isTableCell: true,
        tableId,
        row: r,
        col: colIndex + 1,
        rows: rowCount,
        cols: nextCols,
      } satisfies TableCellData,
    });
  }

  if (newSkeletons.length === 0) {
    return null;
  }

  const newCells = convertToExcalidrawElements(newSkeletons, {
    regenerateIds: true,
  }).map((el) => ({
    ...el,
    groupIds: groupId ? [groupId] : [],
  })) as AnyElement[];

  const shifted = elements.map((el) => {
    if (shiftActionButtons && isActionButton(el, tableId)) {
      return bump({ ...el, x: el.x + colWidth });
    }

    const data = getTableCellData(el);
    if (!data || data.tableId !== tableId) {
      if (el.type === "text" && el.containerId) {
        const container = cells.find((cell) => cell.id === el.containerId);
        const containerData = getTableCellData(container);
        if (container && containerData && containerData.col > colIndex) {
          return bump({ ...el, x: el.x + colWidth });
        }
      }
      return el;
    }

    const nextData: TableCellData = {
      ...data,
      cols: nextCols,
      col: data.col > colIndex ? data.col + 1 : data.col,
    };

    if (data.col > colIndex) {
      return bump({
        ...el,
        x: el.x + colWidth,
        customData: nextData,
      });
    }

    return bump({
      ...el,
      customData: nextData,
    });
  });

  return syncTableChromeWidth([...shifted, ...newCells], tableId);
}
