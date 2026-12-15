import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import {
  deleteTableColumn,
  deleteTableRow,
  getActionColumnIndex,
  getTableCellData,
  insertTableColumn,
  isDataTable,
} from "../table.tsx";

export function TableActionsBar({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [selection, setSelection] = useState<{
    tableId: string;
    row: number;
    col: number;
  } | null>(null);

  useEffect(() => {
    if (!excalidrawAPI) return;

    const sync = () => {
      const elements = excalidrawAPI.getSceneElements() as any[];
      const editing = excalidrawAPI.getAppState().editingTextElement as
        | { id: string; containerId?: string | null }
        | null
        | undefined;

      // Only show while a table cell is in text-edit mode (cursor visible).
      if (!editing) {
        setSelection(null);
        return;
      }

      let cell =
        elements.find((el) => el.id === editing.id && !el.isDeleted) ?? null;
      let data = getTableCellData(cell);

      // Editing the bound text inside a cell rectangle.
      if (!data && editing.containerId) {
        cell =
          elements.find(
            (el) => el.id === editing.containerId && !el.isDeleted
          ) ?? null;
        data = getTableCellData(cell);
      }

      if (!data) {
        setSelection(null);
        return;
      }

      setSelection({
        tableId: data.tableId,
        row: data.row,
        col: data.col,
      });
    };

    sync();
    return excalidrawAPI.onChange(() => sync());
  }, [excalidrawAPI]);

  if (!excalidrawAPI || !selection) {
    return null;
  }

  const elements = excalidrawAPI.getSceneElements() as any[];
  const actionsLabel = isDataTable(elements, selection.tableId)
    ? "表格"
    : "表格页面";

  const applyElements = (next: any[] | null) => {
    if (!next) return;
    excalidrawAPI.updateScene({
      elements: next,
      appState: {
        selectedElementIds: {},
        selectedGroupIds: {},
        editingGroupId: null,
        editingTextElement: null,
      },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };

  // pointerdown + preventDefault so the bar is not torn down by blur
  // before the delete action runs.
  const onDeleteRow = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const elements = excalidrawAPI.getSceneElements() as any[];
    applyElements(
      deleteTableRow(elements, selection.tableId, selection.row)
    );
  };

  const onInsertCol = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const elements = excalidrawAPI.getSceneElements() as any[];
    const actionCol = getActionColumnIndex(elements, selection.tableId);
    // Always insert to the left of the action column.
    let col = selection.col;
    if (actionCol !== null && col >= actionCol) {
      col = Math.max(0, actionCol - 1);
    }
    applyElements(insertTableColumn(elements, selection.tableId, col));
  };

  const onDeleteCol = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const elements = excalidrawAPI.getSceneElements() as any[];
    const actionCol = getActionColumnIndex(elements, selection.tableId);
    if (actionCol !== null && selection.col === actionCol) {
      return;
    }
    applyElements(
      deleteTableColumn(elements, selection.tableId, selection.col)
    );
  };

  return (
    <div className="table-actions-bar" role="toolbar" aria-label={`${actionsLabel}操作`}>
      <span className="table-actions-bar__label">{actionsLabel}</span>
      <button
        type="button"
        className="table-actions-bar__button"
        title="删除当前单元格所在行"
        onPointerDown={onDeleteRow}
      >
        删除整行
      </button>
      <button
        type="button"
        className="table-actions-bar__button"
        title="在当前列右侧新增一列"
        onPointerDown={onInsertCol}
      >
        新增整列
      </button>
      <button
        type="button"
        className="table-actions-bar__button"
        title="删除当前单元格所在列"
        onPointerDown={onDeleteCol}
      >
        删除整列
      </button>
    </div>
  );
}

