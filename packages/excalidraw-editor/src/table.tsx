import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import {
  getRichTextDocument,
  richTextToPlainText,
} from "@excalidraw/excalidraw/element/richText";
export { DataTableIcon, TableIcon } from "./table/TableIcons.tsx";
import {
  deleteTableColumn,
  deleteTableRow,
  insertTableColumn,
  syncTableChromeWidth,
} from "./table/TableStructureMutations.ts";
import {
  findTableCellAt,
  findBoundTextForContainer,
  getCellPlainText,
  getActionButtonsForRow,
  isTablePageTitle,
  getTableChromeMeta,
  getTableComponentBounds,
  getTableGroupId,
  getTablePageTitle,
  getTableWidthBounds,
  isDataTable,
  resolveSelectedTableCell,
  syncTablePageTitle,
} from "./table/TableSelectors.ts";
import {
  getSelectedGroupIds,
  isElementInSelectedGroup,
} from "./componentSelection.ts";

export {
  deleteTableColumn,
  deleteTableRow,
  insertTableColumn,
  syncTableChromeWidth,
  findTableCellAt,
  getTableComponentBounds,
  getTableGroupId,
  getTablePageTitle,
  isDataTable,
  resolveSelectedTableCell,
  syncTablePageTitle,
  getTableChromeMeta,
  getTableWidthBounds,
  isTablePageTitle,
};

export const TABLE_TOOL_TYPE = "table";
/** Compact table component (filter bar + grid, no browser chrome / page title). */
export const DATA_TABLE_TOOL_TYPE = "dataTable";
export type TableKind = "page" | "data";

/** Excalidraw UI size "S" */
export const TABLE_CELL_FONT_SIZE = 12;
/** Horizontal inset used by Excalidraw rectangle labels. */
const TABLE_HEADER_HORIZONTAL_PADDING = 24;
const TABLE_FIELD_MIN_WIDTH = 64;

export type TableCellData = {
  isTableCell: true;
  tableId: string;
  row: number;
  col: number;
  rows: number;
  cols: number;
  /** Rightmost fixed actions column — never removed by header sync. */
  isActionColumn?: boolean;
  /** "page" = full table page; "data" = compact table component. */
  tableKind?: TableKind;
};

type TableSkeleton = Parameters<typeof convertToExcalidrawElements>[0];
export type AnyElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isDeleted?: boolean;
  version?: number;
  versionNonce?: number;
  customData?: Record<string, unknown>;
  boundElements?: readonly { id: string; type: string }[] | null;
  containerId?: string | null;
  groupIds?: readonly string[];
  [key: string]: unknown;
};

function randomNonce() {
  return Math.floor(Math.random() * 2_000_000_000);
}

export function bump(el: AnyElement): AnyElement {
  return {
    ...el,
    version: (el.version ?? 1) + 1,
    versionNonce: randomNonce(),
  };
}

export function getTableCellData(
  el: AnyElement | null | undefined
): TableCellData | null {
  const data = el?.customData;
  if (
    data &&
    data.isTableCell === true &&
    typeof data.tableId === "string" &&
    typeof data.row === "number" &&
    typeof data.col === "number"
  ) {
    return data as TableCellData;
  }
  return null;
}

export function isActionColumnCell(el: AnyElement | null | undefined) {
  return getTableCellData(el)?.isActionColumn === true;
}

export function isActionButton(
  el: AnyElement | null | undefined,
  tableId?: string
) {
  const data = el?.customData;
  if (!data || data.isTableActionButton !== true) {
    return false;
  }
  if (tableId && data.tableId !== tableId) {
    return false;
  }
  return typeof data.tableId === "string" && typeof data.row === "number";
}

export function getActionColumnIndex(
  elements: readonly AnyElement[],
  tableId: string
) {
  for (const el of elements) {
    if (el.isDeleted) {
      continue;
    }
    const data = getTableCellData(el);
    if (data?.tableId === tableId && data.isActionColumn) {
      return data.col;
    }
  }
  return null;
}

export function getFieldColumnCount(
  elements: readonly AnyElement[],
  tableId: string
) {
  const total =
    getTableCellData(
      elements.find(
        (el) => !el.isDeleted && getTableCellData(el)?.tableId === tableId
      )
    )?.cols ?? 0;
  const actionCol = getActionColumnIndex(elements, tableId);
  if (actionCol === null) {
    return total;
  }
  return Math.max(0, total - 1);
}

/** Default field headers (action column is separate and always last). */
export const DEFAULT_TABLE_HEADERS = ["字段一", "字段二", "字段三", "字段四"];
export const ACTION_COLUMN_HEADER = "操作";
/** Empty by default — side panel fills operation-column buttons. */
export const DEFAULT_ACTION_BUTTONS: string[] = [];
/** Empty by default — side panel fills page/toolbar buttons. */
export const DEFAULT_TOOLBAR_BUTTONS: string[] = [];
export const DEFAULT_TABLE_PAGE_TITLE = "页面标题";
const TABLE_PAGE_TITLE_FONT_SIZE = 20;
const TABLE_PAGE_TITLE_GAP = 10;
const ACTION_BTN_COLOR = "#1971c2";
const ACTION_BTN_FONT_SIZE = 14;
const ACTION_BTN_PAD_X = 12;
const ACTION_BTN_GAP = 12;
const ACTION_COL_MIN_WIDTH = 100;
const TOOLBAR_BTN_FONT_SIZE = 9;
const TOOLBAR_BTN_HEIGHT = 16;
const TOOLBAR_BTN_GAP = 5;
const TOOLBAR_BTN_MIN_WIDTH = 36;
const TOOLBAR_BTN_PAD_X = 6;
/** Max visible characters on a page/toolbar button. */
const TOOLBAR_BTN_MAX_CHARS = 5;

export function normalizeTablePageTitle(value: string) {
  return value.replace(/\r?\n/g, " ");
}

export function estimateTablePageTitleWidth(value: string) {
  const text = normalizeTablePageTitle(value);
  let width = 0;
  for (const char of text) {
    width += /[\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(char)
      ? TABLE_PAGE_TITLE_FONT_SIZE
      : TABLE_PAGE_TITLE_FONT_SIZE * 0.62;
  }
  return Math.max(1, Math.ceil(width));
}

/** Enough room for the header label and its Excalidraw insets. */
function estimateTableHeaderWidth(value: string) {
  let width = 0;
  for (const char of value.replace(/\r?\n/g, " ")) {
    width += /[\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(char)
      ? TABLE_CELL_FONT_SIZE
      : TABLE_CELL_FONT_SIZE * 0.62;
  }
  return Math.ceil(width + TABLE_HEADER_HORIZONTAL_PADDING);
}

function getTableFieldWidth(header: string, minimum = TABLE_FIELD_MIN_WIDTH) {
  return Math.max(minimum, estimateTableHeaderWidth(header));
}

/** Approximate rendered width of a button label in the operation column. */
function measureButtonLabelWidth(label: string): number {
  let width = 0;
  for (const ch of label) {
    // CJK ≈ 1em; latin/digits ≈ 0.7em (Excalidraw default fonts).
    width += /[\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch)
      ? ACTION_BTN_FONT_SIZE
      : ACTION_BTN_FONT_SIZE * 0.72;
  }
  // Extra padding so glyphs are never clipped by the text box width.
  return Math.max(width + 4, ACTION_BTN_FONT_SIZE);
}

function actionButtonTextBox(label: string) {
  return {
    width: Math.ceil(measureButtonLabelWidth(label)),
    height: Math.ceil(ACTION_BTN_FONT_SIZE * 1.35),
  };
}

/** Total width of the action-button label group (no outer padding). */
function actionButtonsContentWidth(labels: string[]): number {
  const list = labels.length > 0 ? labels : [""];
  return list.reduce((sum, label, index) => {
    return (
      sum +
      measureButtonLabelWidth(label || " ") +
      (index > 0 ? ACTION_BTN_GAP : 0)
    );
  }, 0);
}

/** Column width that fits every action button without clipping. */
export function estimateActionColumnWidth(labels: string[]): number {
  if (labels.length === 0) {
    return ACTION_COL_MIN_WIDTH;
  }
  const list = labels.map((l) => l || " ");
  const contentWidth = actionButtonsContentWidth(list);
  return Math.max(
    ACTION_COL_MIN_WIDTH,
    Math.ceil(ACTION_BTN_PAD_X * 2 + contentWidth)
  );
}

/** Horizontal offset of the i-th button, centered as a group in the cell. */
function actionButtonOffset(
  labels: string[],
  index: number,
  cellWidth: number
): number {
  const contentWidth = actionButtonsContentWidth(labels);
  let x = Math.max(0, (cellWidth - contentWidth) / 2);
  for (let i = 0; i < index; i++) {
    x += measureButtonLabelWidth(labels[i] || " ") + ACTION_BTN_GAP;
  }
  return x;
}

/** Compact mock chrome — single nav row + filter bar. */
const BROWSER_NAV_HEIGHT = 28;
const BROWSER_FILTER_HEIGHT = 24;
/** Empty space so filter controls never overlap the table top edge. */
const BROWSER_GAP_BEFORE_TABLE = 4;
const BROWSER_GRAY = "#e3e3e3";
const BROWSER_STROKE = "#1e1e1e";
const PRIMARY_BG = "#1971c2";
const FILTER_LABEL_FALLBACK = "XX";
const FILTER_MAX_FIELDS = 3;
const FILTER_LABEL_FONT = 10;
const FILTER_PLACEHOLDER_FONT = 9;
const FILTER_INPUT_W = 52;
const FILTER_SELECT_W = 48;
const FILTER_QUERY_W = 36;
const FILTER_ITEM_GAP = 10;
const FILTER_LABEL_GAP = 4;
const FILTER_FIELD_H = 14;

/**
 * Top of the filter/search bar inside the chrome frame.
 * Data tables have no nav row — the filter starts at the frame top.
 */
function getFrameTableKind(
  frame: AnyElement,
  elements?: readonly AnyElement[],
  tableId?: string
): TableKind {
  const kind = (frame.customData as { tableKind?: TableKind } | undefined)
    ?.tableKind;
  if (kind === "data" || kind === "page") {
    return kind;
  }
  if (elements && tableId) {
    for (const el of elements) {
      const cell = getTableCellData(el);
      if (cell?.tableId === tableId && cell.tableKind) {
        return cell.tableKind;
      }
    }
    const hasNav = elements.some((el) => {
      if (el.isDeleted) {
        return false;
      }
      const chrome = getTableChromeMeta(el);
      if (!chrome || chrome.tableId !== tableId) {
        return false;
      }
      if (el.type === "ellipse") {
        const color = String(el.backgroundColor || "").toLowerCase();
        return color === "#ff5f57" || color === "#febc2e" || color === "#28c840";
      }
      if (el.type === "text") {
        const text = String((el as { text?: string }).text || "");
        return text === "←" || text === "→";
      }
      return false;
    });
    return hasNav ? "page" : "data";
  }
  if ((frame.height || 0) <= BROWSER_FILTER_HEIGHT + 4) {
    return "data";
  }
  return "page";
}

function getFilterBarTopY(frame: AnyElement): number {
  if (getFrameTableKind(frame) === "data") {
    return frame.y;
  }
  return frame.y + BROWSER_NAV_HEIGHT;
}

function isFilterChromeElement(el: AnyElement) {
  const data = el.customData;
  return (
    typeof data?.filterLabelIndex === "number" ||
    typeof data?.filterControlIndex === "number" ||
    typeof data?.filterPlaceholderIndex === "number" ||
    data?.isFilterQuery === true
  );
}

function isToolbarChromeElement(el: AnyElement) {
  return el.customData?.isTableToolbarButton === true;
}

function applyChromePatch(
  el: AnyElement,
  patch: Record<string, unknown>
): AnyElement {
  let changed = false;
  for (const [key, value] of Object.entries(patch)) {
    const current = el[key];
    if (typeof current === "number" && typeof value === "number") {
      if (Math.abs(current - value) >= 0.5) {
        changed = true;
      }
    } else if (Array.isArray(current) && Array.isArray(value)) {
      if (JSON.stringify(current) !== JSON.stringify(value)) {
        changed = true;
      }
    } else if (current !== value) {
      changed = true;
    }
  }
  return changed ? bump({ ...el, ...patch }) : el;
}

function filterLabelText(header: string | undefined) {
  const value = (header ?? "").trim();
  return value || FILTER_LABEL_FALLBACK;
}

function measureFilterLabelWidth(label: string): number {
  let width = 0;
  for (const ch of label) {
    width += /[\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch)
      ? FILTER_LABEL_FONT * 1.4
      : FILTER_LABEL_FONT * 0.7;
  }
  return Math.max(Math.ceil(width + 2), FILTER_LABEL_FONT);
}

function getFilterFieldLabels(
  headers: string[],
  searchableHeaderIndices: readonly number[] = []
): string[] {
  return searchableHeaderIndices
    .slice(0, FILTER_MAX_FIELDS)
    .map((index) => filterLabelText(headers[index]));
}

function filterControlWidth(index: number): number {
  // Match mock: first/third are inputs, second is a select.
  return index === 1 ? FILTER_SELECT_W : FILTER_INPUT_W;
}

type FilterFieldLayout = {
  label: string;
  labelX: number;
  labelW: number;
  controlX: number;
  controlW: number;
};

function layoutFilterFields(
  startX: number,
  labels: string[],
  maxX?: number
): { fields: FilterFieldLayout[]; queryX: number } {
  let cursor = startX;
  const fields = labels.map((label, index) => {
    const labelW = measureFilterLabelWidth(label);
    const controlW = filterControlWidth(index);
    const labelX = cursor;
    cursor += labelW + FILTER_LABEL_GAP;
    const controlX = cursor;
    cursor += controlW + FILTER_ITEM_GAP;
    return {
      label,
      labelX,
      labelW,
      controlX,
      controlW,
    };
  });
  let queryX = cursor;
  if (maxX != null && labels.length > 0) {
    const queryRight = queryX + FILTER_QUERY_W;
    if (queryRight > maxX) {
      queryX = Math.max(startX, maxX - FILTER_QUERY_W);
    }
  }
  return { fields, queryX };
}

function toolbarRowWidth(labels: string[]): number {
  if (labels.length === 0) {
    return 0;
  }
  return (
    labels.reduce((sum, label) => sum + estimateToolbarButtonWidth(label), 0) +
    Math.max(0, labels.length - 1) * TOOLBAR_BTN_GAP
  );
}

function truncateToolbarLabel(label: string): string {
  return Array.from(label).slice(0, TOOLBAR_BTN_MAX_CHARS).join("");
}

function measureToolbarLabelWidth(label: string): number {
  let width = 0;
  for (const ch of label) {
    // Virgil + roughness renders CJK wider than 1em; keep headroom.
    width += /[\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch)
      ? TOOLBAR_BTN_FONT_SIZE * 1.4
      : TOOLBAR_BTN_FONT_SIZE * 0.9;
  }
  return Math.max(width + 2, TOOLBAR_BTN_FONT_SIZE);
}

function toolbarButtonTextBox(label: string) {
  return {
    width: Math.ceil(measureToolbarLabelWidth(label || " ")),
    height: Math.ceil(TOOLBAR_BTN_FONT_SIZE * 1.4),
  };
}

function estimateToolbarButtonWidth(label: string): number {
  return Math.max(
    TOOLBAR_BTN_MIN_WIDTH,
    Math.ceil(toolbarButtonTextBox(label).width + TOOLBAR_BTN_PAD_X * 2)
  );
}

function toolbarButtonStyle(_index: number) {
  return { bg: PRIMARY_BG, color: "#ffffff" };
}

function createBrowserChromeSkeletons(
  x: number,
  y: number,
  width: number,
  tableId: string,
  toolbarLabels: string[] = [],
  options: {
    includeNav?: boolean;
    tableKind?: TableKind;
    includeFilterBar?: boolean;
    headerLines?: string[];
    fieldColCount?: number;
  } = {}
): NonNullable<TableSkeleton> {
  const includeNav = options.includeNav !== false;
  const tableKind = options.tableKind ?? "page";
  const includeFilterBar =
    options.includeFilterBar ?? toolbarLabels.length > 0;
  const pad = 8;
  const meta = (chromePart: "frame" | "stretch" | "right" | "fixed") => ({
    isTableChrome: true,
    tableId,
    chromePart,
    tableKind,
  });

  const skeletons: NonNullable<TableSkeleton> = [];
  const navH = includeNav ? BROWSER_NAV_HEIGHT : 0;
  const filterH = includeFilterBar ? BROWSER_FILTER_HEIGHT : 0;
  const chromeH = navH + filterH;

  // Outer frame wraps nav + filter only (gap before table is outside).
  // Height may be 0 for compact tables with no page buttons yet — kept as a
  // metadata anchor so searchable indices / later toolbar sync still work.
  const initialHeaders =
    options.headerLines ??
    Array.from(
      { length: options.fieldColCount ?? DEFAULT_TABLE_HEADERS.length },
      (_, c) => DEFAULT_TABLE_HEADERS[c] ?? `字段${c + 1}`
    );
  skeletons.push({
    type: "rectangle",
    x,
    y,
    width,
    height: Math.max(chromeH, 0),
    strokeColor: BROWSER_STROKE,
    backgroundColor: "#ffffff",
    fillStyle: "solid",
    strokeWidth: chromeH > 0 ? 1 : 0,
    strokeStyle: "solid",
    roughness: 1,
    roundness: null,
    opacity: chromeH > 0 ? 100 : 0,
    customData: {
      ...meta("frame"),
      headerLines: initialHeaders,
      visibleHeaderIndices: initialHeaders.map((_, index) => index),
      searchableHeaderIndices: [],
    },
  });

  // ========== Optional nav row: traffic lights · ← → · search · ☰ ==========
  if (includeNav) {
    const midY = y + navH / 2;

    const tlW = 42;
    const tlH = 14;
    const tlX = x + pad;
    const tlY = y + (navH - tlH) / 2;
    skeletons.push({
      type: "rectangle",
      x: tlX,
      y: tlY,
      width: tlW,
      height: tlH,
      strokeColor: BROWSER_STROKE,
      backgroundColor: BROWSER_GRAY,
      fillStyle: "solid",
      strokeWidth: 1,
      roughness: 1,
      roundness: null,
      customData: meta("fixed"),
    });

    const dotColors = ["#ff5f57", "#febc2e", "#28c840"];
    const dotSize = 6;
    dotColors.forEach((color, index) => {
      skeletons.push({
        type: "ellipse",
        x: tlX + 6 + index * 12,
        y: tlY + (tlH - dotSize) / 2,
        width: dotSize,
        height: dotSize,
        strokeColor: color,
        backgroundColor: color,
        fillStyle: "solid",
        strokeWidth: 0.5,
        roughness: 1,
        customData: meta("fixed"),
      });
    });

    const arrowX = tlX + tlW + 8;
    skeletons.push({
      type: "text",
      x: arrowX,
      y: midY - 7,
      text: "←",
      fontSize: 13,
      strokeColor: BROWSER_STROKE,
      customData: meta("fixed"),
    });
    skeletons.push({
      type: "text",
      x: arrowX + 16,
      y: midY - 7,
      text: "→",
      fontSize: 13,
      strokeColor: BROWSER_STROKE,
      customData: meta("fixed"),
    });

    const addrX = arrowX + 38;
    const menuSpace = 24;
    const addrW = Math.max(80, width - (addrX - x) - pad - menuSpace);
    const addrH = 16;
    const addrY = y + (navH - addrH) / 2;
    skeletons.push({
      type: "rectangle",
      x: addrX,
      y: addrY,
      width: addrW,
      height: addrH,
      strokeColor: BROWSER_STROKE,
      backgroundColor: BROWSER_GRAY,
      fillStyle: "solid",
      strokeWidth: 1,
      roughness: 1,
      roundness: { type: 3 },
      customData: meta("stretch"),
    });

    const glassSize = 7;
    const glassX = addrX + 6;
    const glassY = addrY + (addrH - glassSize) / 2;
    skeletons.push({
      type: "ellipse",
      x: glassX,
      y: glassY,
      width: glassSize,
      height: glassSize,
      strokeColor: BROWSER_STROKE,
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      roughness: 1,
      customData: meta("fixed"),
    });
    skeletons.push({
      type: "line",
      x: glassX + glassSize - 1,
      y: glassY + glassSize - 1,
      width: 3,
      height: 3,
      strokeColor: BROWSER_STROKE,
      strokeWidth: 1,
      roughness: 1,
      customData: meta("fixed"),
    });

    const menuX = x + width - pad - 12;
    const menuY = midY - 5;
    for (let i = 0; i < 3; i++) {
      skeletons.push({
        type: "line",
        x: menuX,
        y: menuY + i * 5,
        width: 12,
        height: 0,
        strokeColor: BROWSER_STROKE,
        strokeWidth: 1.25,
        roughness: 1,
        customData: meta("right"),
      });
    }

    skeletons.push({
      type: "line",
      x,
      y: y + navH,
      width,
      height: 0,
      strokeColor: BROWSER_STROKE,
      strokeWidth: 1,
      roughness: 1,
      customData: meta("stretch"),
    });
  }

  // ========== Filter / search bar (up to 3 fields, full labels) ==========
  // Use plain text (not bound labels) so convertToExcalidrawElements
  // does not expand control heights and overlap the table.
  // Controls stay in the scene (opacity 0) even when the bar is collapsed,
  // so enabling search later can reveal them without recreating chrome.
  const filterY = y + navH;
  const filterMidY = filterY + (includeFilterBar ? filterH : BROWSER_FILTER_HEIGHT) / 2;
  const fieldY =
    filterY +
    ((includeFilterBar ? filterH : BROWSER_FILTER_HEIGHT) - FILTER_FIELD_H) / 2;
  const textY = filterMidY - 5;
  // Keep three reusable filter controls in the scene, but start them hidden.
  // Their visibility is driven only by the header checkbox configuration.
  const filterLabels = getFilterFieldLabels(DEFAULT_TABLE_HEADERS, [0, 1, 2]);
  const { fields: filterLayouts, queryX } = layoutFilterFields(
    x + pad,
    filterLabels
  );

  filterLayouts.forEach((field, index) => {
    skeletons.push({
      type: "text",
      x: field.labelX,
      y: textY,
      text: field.label,
      fontSize: FILTER_LABEL_FONT,
      strokeColor: BROWSER_STROKE,
      width: field.labelW,
      height: Math.ceil(FILTER_LABEL_FONT * 1.3),
      opacity: 0,
      customData: { ...meta("fixed"), filterLabelIndex: index },
    } as any);
    skeletons.push({
      type: "rectangle",
      x: field.controlX,
      y: fieldY,
      width: field.controlW,
      height: FILTER_FIELD_H,
      strokeColor: BROWSER_STROKE,
      backgroundColor: "#ffffff",
      fillStyle: "solid",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 0,
      roundness: { type: 3 },
      opacity: 0,
      customData: { ...meta("fixed"), filterControlIndex: index },
    });
  });

  skeletons.push({
    type: "rectangle",
    x: queryX,
    y: fieldY,
    width: FILTER_QUERY_W,
    height: FILTER_FIELD_H,
    strokeColor: BROWSER_STROKE,
    backgroundColor: PRIMARY_BG,
    fillStyle: "solid",
    strokeWidth: 1,
    roughness: 1,
    roundness: { type: 3 },
    // Hidden until at least one search-field checkbox is enabled.
    opacity: 0,
    customData: { ...meta("fixed"), isFilterQuery: true },
  });
  skeletons.push({
    type: "text",
    x: queryX + 6,
    y: textY,
    text: "查询",
    fontSize: FILTER_PLACEHOLDER_FONT,
    strokeColor: "#ffffff",
    width: FILTER_QUERY_W - 8,
    height: Math.ceil(FILTER_PLACEHOLDER_FONT * 1.3),
    opacity: 0,
    customData: { ...meta("fixed"), isFilterQuery: true },
  } as any);

  const buttons = toolbarLabels
    .map((label) => truncateToolbarLabel(label.trim()))
    .filter((label) => label.length > 0);
  if (buttons.length > 0) {
    const widths = buttons.map((text) => estimateToolbarButtonWidth(text));
    const totalW =
      widths.reduce((sum, w) => sum + w, 0) +
      Math.max(0, buttons.length - 1) * TOOLBAR_BTN_GAP;
    let btnX = x + width - pad - totalW;
    buttons.forEach((text, index) => {
      const btnW = widths[index];
      const style = toolbarButtonStyle(index);
      const textBox = toolbarButtonTextBox(text);
      const toolbarMeta = {
        ...meta("right"),
        isTableToolbarButton: true,
        toolbarIndex: index,
      };
      skeletons.push({
        type: "rectangle",
        x: btnX,
        y: fieldY - (TOOLBAR_BTN_HEIGHT - FILTER_FIELD_H) / 2,
        width: btnW,
        height: TOOLBAR_BTN_HEIGHT,
        strokeColor: BROWSER_STROKE,
        backgroundColor: style.bg,
        fillStyle: "solid",
        strokeWidth: 1,
        roughness: 1,
        roundness: { type: 3 },
        customData: toolbarMeta,
      });
      skeletons.push({
        type: "text",
        x: btnX + (btnW - textBox.width) / 2,
        y: textY,
        text,
        fontSize: TOOLBAR_BTN_FONT_SIZE,
        strokeColor: style.color,
        width: textBox.width,
        height: textBox.height,
        customData: toolbarMeta,
      } as any);
      btnX += btnW + TOOLBAR_BTN_GAP;
    });
  }

  return skeletons;
}

export function createTableElements(
  startX: number,
  startY: number,
  rows = 5,
  fieldCols = DEFAULT_TABLE_HEADERS.length,
  cellWidth = 100,
  cellHeight = 40
) {
  return createTableElementsInternal(startX, startY, {
    rows,
    fieldCols,
    cellWidth,
    cellHeight,
    tableKind: "page",
    includeNav: true,
    includePageTitle: true,
  });
}

/** Compact table: filter bar + grid (no browser chrome / page title). */
export function createDataTableElements(
  startX: number,
  startY: number,
  rows = 5,
  fieldCols = DEFAULT_TABLE_HEADERS.length,
  cellWidth = 100,
  cellHeight = 40
) {
  return createTableElementsInternal(startX, startY, {
    rows,
    fieldCols,
    cellWidth,
    cellHeight,
    tableKind: "data",
    includeNav: false,
    includePageTitle: false,
  });
}

function createTableElementsInternal(
  startX: number,
  startY: number,
  options: {
    rows: number;
    fieldCols: number;
    cellWidth: number;
    cellHeight: number;
    tableKind: TableKind;
    includeNav: boolean;
    includePageTitle: boolean;
  }
) {
  const {
    rows,
    fieldCols,
    cellWidth,
    cellHeight,
    tableKind,
    includeNav,
    includePageTitle,
  } = options;
  const actionButtons = [...DEFAULT_ACTION_BUTTONS];
  const hasActionCol = actionButtons.length > 0;
  const cols = hasActionCol ? fieldCols + 1 : fieldCols;
  const actionCol = hasActionCol ? cols - 1 : -1;
  const actionColWidth = hasActionCol
    ? estimateActionColumnWidth(actionButtons)
    : 0;
  const fieldMinimumWidth = Math.min(cellWidth, TABLE_FIELD_MIN_WIDTH);
  const colWidths = Array.from({ length: cols }, (_, c) =>
    c === actionCol
      ? actionColWidth
      : getTableFieldWidth(
          DEFAULT_TABLE_HEADERS[c] ?? `字段${c + 1}`,
          fieldMinimumWidth
        )
  );
  const colXs: number[] = [];
  for (let c = 0; c < cols; c++) {
    colXs.push(c === 0 ? startX : colXs[c - 1] + colWidths[c - 1]);
  }
  const tableId = `table_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 9)}`;
  const groupId = `table_group_${tableId}`;
  const tableWidth = colWidths.reduce((sum, w) => sum + w, 0);
  const toolbarLabels = [...DEFAULT_TOOLBAR_BUTTONS];
  const includeFilterBar = toolbarLabels.length > 0;
  const navH = includeNav ? BROWSER_NAV_HEIGHT : 0;
  const filterH = includeFilterBar ? BROWSER_FILTER_HEIGHT : 0;
  const chromeAbove = navH + filterH;
  const chromeHeight =
    chromeAbove > 0 ? chromeAbove + BROWSER_GAP_BEFORE_TABLE : 0;
  const tableTop = startY + chromeHeight;

  const skeletons: NonNullable<TableSkeleton> = [];

  if (includePageTitle) {
    skeletons.push({
      type: "text",
      x: startX,
      y: startY - TABLE_PAGE_TITLE_FONT_SIZE - TABLE_PAGE_TITLE_GAP,
      text: DEFAULT_TABLE_PAGE_TITLE,
      fontSize: TABLE_PAGE_TITLE_FONT_SIZE,
      strokeColor: "#1e1e1e",
      width: estimateTablePageTitleWidth(DEFAULT_TABLE_PAGE_TITLE),
      height: Math.ceil(TABLE_PAGE_TITLE_FONT_SIZE * 1.25),
      customData: {
        isTablePageTitle: true,
        tableId,
        tableKind,
      },
    } as any);
  }

  const fieldHeaders = Array.from(
    { length: fieldCols },
    (_, c) => DEFAULT_TABLE_HEADERS[c] ?? `字段${c + 1}`
  );

  skeletons.push(
    ...createBrowserChromeSkeletons(
      startX,
      startY,
      tableWidth,
      tableId,
      toolbarLabels,
      {
        includeNav,
        tableKind,
        includeFilterBar,
        headerLines: fieldHeaders,
        fieldColCount: fieldCols,
      }
    )
  );

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isAction = c === actionCol;
      const cellX = colXs[c];
      const thisWidth = colWidths[c];
      const cellY = tableTop + r * cellHeight;

      let label:
        | {
            text: string;
            fontSize: number;
            textAlign: "center";
            verticalAlign: "middle";
            strokeColor: string;
          }
        | undefined;

      if (r === 0) {
        label = {
          text: isAction
            ? ACTION_COLUMN_HEADER
            : DEFAULT_TABLE_HEADERS[c] ?? `字段${c + 1}`,
          fontSize: TABLE_CELL_FONT_SIZE,
          textAlign: "center",
          verticalAlign: "middle",
          strokeColor: "#1e1e1e",
        };
      }

      skeletons.push({
        type: "rectangle",
        x: cellX,
        y: cellY,
        width: thisWidth,
        height: cellHeight,
        strokeColor: "#1e1e1e",
        backgroundColor: "transparent",
        fillStyle: "solid",
        strokeWidth: 1,
        strokeStyle: "solid",
        roughness: 0,
        roundness: null,
        ...(label ? { label } : {}),
        customData: {
          isTableCell: true,
          tableId,
          row: r,
          col: c,
          rows,
          cols,
          tableKind,
          ...(isAction ? { isActionColumn: true } : {}),
        } satisfies TableCellData,
      });

      // Body rows: blue action "buttons" inside the operation column.
      if (isAction && r > 0) {
        const btnY = cellY + (cellHeight - ACTION_BTN_FONT_SIZE) / 2;
        actionButtons.forEach((btnLabel, index) => {
          const box = actionButtonTextBox(btnLabel);
          skeletons.push({
            type: "text",
            x: cellX + actionButtonOffset(actionButtons, index, thisWidth),
            y: btnY,
            text: btnLabel,
            fontSize: ACTION_BTN_FONT_SIZE,
            strokeColor: ACTION_BTN_COLOR,
            width: box.width,
            height: box.height,
            customData: {
              isTableActionButton: true,
              tableId,
              row: r,
              actionIndex: index,
              tableKind,
            },
          } as any);
        });
      }
    }
  }

  return convertToExcalidrawElements(skeletons, {
    regenerateIds: true,
  }).map((el) => ({
    ...el,
    groupIds: [groupId],
  }));
}

/** Detect which table (if any) is currently selected / being group-edited. */
export function findSelectedTableId(
  elements: readonly AnyElement[],
  appState: {
    selectedElementIds: Record<string, boolean>;
    selectedGroupIds?: Record<string, boolean>;
    editingGroupId?: string | null;
  }
): string | null {
  const selectedGroupIds = getSelectedGroupIds(appState.selectedGroupIds);

  for (const el of elements) {
    if (
      el.isDeleted ||
      !appState.selectedElementIds[el.id] ||
      !isElementInSelectedGroup(el, selectedGroupIds)
    ) {
      continue;
    }
    const cell = getTableCellData(el);
    if (cell) {
      return cell.tableId;
    }
    const chrome = getTableChromeMeta(el);
    if (chrome) {
      return chrome.tableId;
    }
    if (isTablePageTitle(el)) {
      return el.customData?.tableId as string;
    }
    if (el.type === "text" && el.containerId) {
      const container = elements.find(
        (candidate) => candidate.id === el.containerId && !candidate.isDeleted
      );
      const data = getTableCellData(container);
      if (
        data &&
        container &&
        isElementInSelectedGroup(container, selectedGroupIds)
      ) {
        return data.tableId;
      }
    }
  }

  // When drilling into a user-created group, Excalidraw keeps the outer
  // group in `editingGroupId`.  The selected element(s) above are the only
  // source of truth for the active child; do not fall back to the outer
  // group's members, otherwise another child (for example a table beside a
  // form) can open a second configuration panel at the same time.
  if (appState.editingGroupId) {
    return null;
  }

  const groupIds = new Set<string>();
  for (const groupId of selectedGroupIds) {
    groupIds.add(groupId);
  }

  for (const groupId of groupIds) {
    const cell = elements.find((el) => {
      if (el.isDeleted || !getTableCellData(el)) {
        return false;
      }
      return ((el as { groupIds?: string[] }).groupIds || []).includes(groupId);
    });
    const data = getTableCellData(cell);
    if (data) {
      return data.tableId;
    }
  }

  return null;
}

function findTableChromeFrame(
  elements: readonly AnyElement[],
  tableId: string
) {
  return (
    elements.find((el) => {
      if (el.isDeleted) return false;
      const chrome = getTableChromeMeta(el);
      return chrome?.tableId === tableId && chrome.chromePart === "frame";
    }) ?? null
  );
}

function readHeaderLinesFromCustomData(el: AnyElement | null): string[] | null {
  const lines = el?.customData?.headerLines;
  return Array.isArray(lines) && lines.every((line) => typeof line === "string")
    ? (lines as string[])
    : null;
}

function getVisibleTableHeaderLines(
  elements: readonly AnyElement[],
  tableId: string
): string[] {
  return elements
    .filter((el) => {
      if (el.isDeleted) return false;
      const data = getTableCellData(el);
      return (
        !!data &&
        data.tableId === tableId &&
        data.row === 0 &&
        !data.isActionColumn
      );
    })
    .sort(
      (a, b) =>
        (getTableCellData(a)?.col ?? 0) - (getTableCellData(b)?.col ?? 0)
    )
    .map((cell) => getCellPlainText(elements, cell));
}

export function getTableHeaderLines(
  elements: readonly AnyElement[],
  tableId: string
): string[] {
  return (
    readHeaderLinesFromCustomData(findTableChromeFrame(elements, tableId)) ??
    getVisibleTableHeaderLines(elements, tableId)
  );
}

/** Returns the header column indexes explicitly enabled as search fields. */
export function getTableSearchableHeaderIndices(
  elements: readonly AnyElement[],
  tableId: string
): number[] {
  const frame = findTableChromeFrame(elements, tableId);
  const value = frame?.customData?.searchableHeaderIndices;
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((index): index is number => Number.isInteger(index) && index >= 0)
    .sort((a, b) => a - b);
}

/** Returns the header indexes shown as columns in the table. */
export function getTableVisibleHeaderIndices(
  elements: readonly AnyElement[],
  tableId: string
): number[] {
  const headers = getTableHeaderLines(elements, tableId);
  const frame = findTableChromeFrame(elements, tableId);
  const value = frame?.customData?.visibleHeaderIndices;
  if (!Array.isArray(value)) {
    return headers.map((_, index) => index);
  }
  return normalizeHeaderIndices(value, headers.length);
}

function normalizeHeaderIndices(
  indices: readonly number[],
  headerCount: number
) {
  return [...new Set(indices)]
    .filter(
      (index): index is number =>
        Number.isInteger(index) && index >= 0 && index < headerCount
    )
    .sort((a, b) => a - b);
}

function normalizeSearchableHeaderIndices(
  indices: readonly number[],
  headerCount: number
) {
  return normalizeHeaderIndices(indices, headerCount);
}

function setStoredTableHeaderLines(
  elements: readonly AnyElement[],
  tableId: string,
  headers: string[]
): AnyElement[] {
  const frame = findTableChromeFrame(elements, tableId);
  if (!frame) {
    return elements as AnyElement[];
  }
  return elements.map((el) =>
    el.id === frame.id
      ? bump({
          ...el,
          customData: {
            ...(el.customData || {}),
            headerLines: headers,
          },
        })
      : el
  );
}

function setHeaderCellText(
  elements: readonly AnyElement[],
  cell: AnyElement,
  text: string
): AnyElement[] {
  const existing = findBoundTextForContainer(elements, cell.id);
  const value = text;
  const groupId = (cell as { groupIds?: string[] }).groupIds?.[0];

  // Drop the cell + old bound text; we re-append them at the end so the
  // text always paints above its rectangle (avoids being covered).
  const others = elements.filter(
    (el) => el.id !== cell.id && el.id !== existing?.id
  );

  if (!value) {
    const cleared = bump({
      ...cell,
      boundElements: (cell.boundElements || []).filter(
        (bound) => bound.type !== "text" && bound.id !== existing?.id
      ),
    });
    return [...others, cleared];
  }

  const created = convertToExcalidrawElements(
    [
      {
        type: "rectangle",
        x: cell.x,
        y: cell.y,
        width: cell.width,
        height: cell.height,
        strokeColor: "#1e1e1e",
        backgroundColor: "transparent",
        fillStyle: "solid",
        strokeWidth: 1,
        strokeStyle: "solid",
        roughness: 0,
        roundness: null,
        label: {
          text: value,
          fontSize: TABLE_CELL_FONT_SIZE,
          textAlign: "center",
          verticalAlign: "middle",
          strokeColor: "#1e1e1e",
        },
      },
    ],
    { regenerateIds: true }
  );

  const freshRect = created.find((el) => el.type === "rectangle") as
    | AnyElement
    | undefined;
  const freshText = created.find((el) => el.type === "text") as
    | AnyElement
    | undefined;
  if (!freshRect || !freshText) {
    return elements as AnyElement[];
  }

  const textId = existing?.id ?? (freshText.id as string);

  // Keep convertToExcalidrawElements metrics/binding; only stabilize ids.
  const boundText: AnyElement = {
    ...freshText,
    id: textId,
    containerId: cell.id,
    groupIds: groupId ? [groupId] : [],
  };

  const nextCell: AnyElement = {
    ...freshRect,
    id: cell.id,
    x: cell.x,
    y: cell.y,
    width: cell.width,
    height: cell.height,
    groupIds: groupId ? [groupId] : [],
    customData: cell.customData,
    boundElements: [{ type: "text", id: textId }],
  };

  // Cell first, then text — text stays on top.
  return [...others, bump(nextCell), bump(boundText)];
}

/** Align a field column to its header and move the following cells as needed. */
function syncFieldColumnHeaderWidth(
  elements: readonly AnyElement[],
  tableId: string,
  col: number,
  header: string
): AnyElement[] {
  const columnCells = elements.filter((el) => {
    const data = getTableCellData(el);
    return (
      !!data &&
      !el.isDeleted &&
      data.tableId === tableId &&
      !data.isActionColumn &&
      data.col === col
    );
  });
  const referenceCell = columnCells[0];
  if (!referenceCell) {
    return elements as AnyElement[];
  }

  const currentWidth = referenceCell.width;
  const targetWidth = getTableFieldWidth(header);
  const delta = targetWidth - currentWidth;
  if (Math.abs(delta) < 0.5) {
    return elements as AnyElement[];
  }

  const boundaryX = referenceCell.x + currentWidth;
  const cellsById = new Map(
    elements
      .filter((el) => {
        const data = getTableCellData(el);
        return !!data && !el.isDeleted && data.tableId === tableId;
      })
      .map((el) => [el.id, el])
  );

  return elements.map((el) => {
    const data = getTableCellData(el);
    if (data && !el.isDeleted && data.tableId === tableId) {
      if (!data.isActionColumn && data.col === col) {
        return bump({ ...el, width: el.width + delta });
      }
      if (data.col > col) {
        return bump({ ...el, x: el.x + delta });
      }
      return el;
    }

    // Bound text follows its cell. The target column's header is recreated
    // immediately afterwards by setHeaderCellText with the new width.
    if (
      el.type === "text" &&
      typeof el.containerId === "string" &&
      !el.isDeleted
    ) {
      const container = cellsById.get(el.containerId);
      const containerData = getTableCellData(container);
      if (containerData && containerData.col > col) {
        return bump({ ...el, x: el.x + delta });
      }
    }

    // Operation buttons are not bound to a cell, but must follow the field
    // column whether it grew or shrank.
    if (
      !el.isDeleted &&
      el.customData?.isTableActionButton &&
      el.customData?.tableId === tableId &&
      el.x >= boundaryX
    ) {
      return bump({ ...el, x: el.x + delta });
    }
    return el;
  }) as AnyElement[];
}

function syncFilterBarLabels(
  elements: readonly AnyElement[],
  tableId: string,
  headers: string[],
  searchableHeaderIndices: readonly number[],
  toolbarWidth = 0
): AnyElement[] {
  const frame = elements.find((el) => {
    const chrome = getTableChromeMeta(el);
    return (
      !!chrome &&
      chrome.tableId === tableId &&
      chrome.chromePart === "frame" &&
      !el.isDeleted
    );
  });

  const labels = getFilterFieldLabels(headers, searchableHeaderIndices);
  const pad = 8;
  const startX = frame ? frame.x + pad : null;
  const filterY = frame ? getFilterBarTopY(frame) : null;
  const fieldY =
    filterY !== null
      ? filterY + (BROWSER_FILTER_HEIGHT - FILTER_FIELD_H) / 2
      : null;
  const textY =
    filterY !== null ? filterY + BROWSER_FILTER_HEIGHT / 2 - 5 : null;
  const toolbarGap = toolbarWidth > 0 ? FILTER_ITEM_GAP : 0;
  const maxX =
    frame && startX !== null
      ? frame.x + frame.width - pad - toolbarWidth - toolbarGap
      : undefined;
  const layout =
    startX !== null ? layoutFilterFields(startX, labels, maxX) : null;

  return elements.map((el) => {
    const data = el.customData;
    if (
      !data ||
      data.isTableChrome !== true ||
      data.tableId !== tableId ||
      el.isDeleted
    ) {
      return el;
    }

    if (typeof data.filterLabelIndex === "number" && el.type === "text") {
      const index = data.filterLabelIndex as number;
      const field = layout?.fields[index];
      const visible = !!field;
      const label = field?.label ?? "";
      const labelW = field?.labelW ?? measureFilterLabelWidth(label || " ");
      const parkedX = startX ?? el.x;
      return applyChromePatch(el, {
        text: label,
        originalText: label,
        width: labelW,
        height: Math.ceil(FILTER_LABEL_FONT * 1.3),
        fontSize: FILTER_LABEL_FONT,
        opacity: visible ? 100 : 0,
        x: field?.labelX ?? parkedX,
        y: textY ?? el.y,
      });
    }

    if (
      typeof data.filterControlIndex === "number" &&
      el.type === "rectangle"
    ) {
      const index = data.filterControlIndex as number;
      const field = layout?.fields[index];
      const visible = !!field;
      const parkedX = startX ?? el.x;
      return applyChromePatch(el, {
        x: field?.controlX ?? parkedX,
        y: fieldY ?? el.y,
        width: field?.controlW ?? filterControlWidth(index),
        height: FILTER_FIELD_H,
        strokeColor: BROWSER_STROKE,
        backgroundColor: "#ffffff",
        fillStyle: "solid",
        strokeWidth: 1,
        strokeStyle: "solid",
        roughness: 0,
        opacity: visible ? 100 : 0,
      });
    }

    if (typeof data.filterPlaceholderIndex === "number" && el.type === "text") {
      // Empty inputs stay blank — clear legacy "请输入" / "全部" hint text.
      return bump({ ...el, text: "", originalText: "", opacity: 0 });
    }

    if (data.isFilterQuery === true && layout && fieldY !== null && textY !== null) {
      const visible = labels.length > 0;
      const opacity = visible ? 100 : 0;
      if (el.type === "rectangle") {
        return applyChromePatch(el, {
          x: layout.queryX,
          y: fieldY,
          width: FILTER_QUERY_W,
          height: FILTER_FIELD_H,
          opacity,
        });
      }
      if (el.type === "text") {
        return applyChromePatch(el, {
          x: layout.queryX + 6,
          y: textY,
          width: FILTER_QUERY_W - 8,
          height: Math.ceil(FILTER_PLACEHOLDER_FONT * 1.3),
          fontSize: FILTER_PLACEHOLDER_FONT,
          opacity,
        });
      }
    }

    return el;
  });
}

function chromeItemOf(el: AnyElement): string {
  return String(el.customData?.chromeItem || "");
}

function patchLineElement(
  el: AnyElement,
  x: number,
  y: number,
  width: number,
  height: number
) {
  return applyChromePatch(el, {
    x,
    y,
    width,
    height,
    points: [
      [0, 0],
      [width, height],
    ],
  });
}

function relayoutNavChrome(
  elements: readonly AnyElement[],
  frame: AnyElement,
  tableId: string
): AnyElement[] {
  const pad = 8;
  const x = frame.x;
  const y = frame.y;
  const width = frame.width;
  const navH = BROWSER_NAV_HEIGHT;
  const midY = y + navH / 2;
  const tlW = 42;
  const tlH = 14;
  const tlX = x + pad;
  const tlY = y + (navH - tlH) / 2;
  const dotSize = 6;
  const arrowX = tlX + tlW + 8;
  const addrX = arrowX + 38;
  const menuSpace = 24;
  const addrW = Math.max(80, width - (addrX - x) - pad - menuSpace);
  const addrH = 16;
  const addrY = y + (navH - addrH) / 2;
  const glassSize = 7;
  const glassX = addrX + 6;
  const glassY = addrY + (addrH - glassSize) / 2;
  const menuX = x + width - pad - 12;
  const menuY = midY - 5;

  const navEls = elements.filter((el) => {
    if (el.isDeleted) {
      return false;
    }
    const chrome = getTableChromeMeta(el);
    return (
      !!chrome &&
      chrome.tableId === tableId &&
      chrome.chromePart !== "frame" &&
      !isFilterChromeElement(el) &&
      !isToolbarChromeElement(el)
    );
  });

  const used = new Set<string>();
  const take = (predicate: (el: AnyElement) => boolean) => {
    const found = navEls.find((el) => !used.has(el.id) && predicate(el));
    if (found) {
      used.add(found.id);
    }
    return found;
  };

  const patches = new Map<string, AnyElement>();
  const assign = (el: AnyElement | undefined, next: AnyElement | undefined) => {
    if (el && next) {
      patches.set(el.id, next);
    }
  };

  const trafficBg = take(
    (el) =>
      chromeItemOf(el) === "trafficBg" ||
      (el.type === "rectangle" &&
        el.customData?.chromePart === "fixed" &&
        String(el.backgroundColor || "").toLowerCase() === BROWSER_GRAY)
  );
  if (trafficBg) {
    assign(
      trafficBg,
      applyChromePatch(trafficBg, { x: tlX, y: tlY, width: tlW, height: tlH })
    );
  }

  const dotColors = ["#ff5f57", "#febc2e", "#28c840"];
  dotColors.forEach((color, index) => {
    const dot = take(
      (el) =>
        chromeItemOf(el) === `navDot-${index}` ||
        (el.type === "ellipse" &&
          String(el.backgroundColor || "").toLowerCase() === color)
    );
    if (dot) {
      assign(
        dot,
        applyChromePatch(dot, {
          x: tlX + 6 + index * 12,
          y: tlY + (tlH - dotSize) / 2,
          width: dotSize,
          height: dotSize,
        })
      );
    }
  });

  const leftArrow = take(
    (el) =>
      chromeItemOf(el) === "navArrow-0" ||
      (el.type === "text" && String((el as { text?: string }).text) === "←")
  );
  if (leftArrow) {
    assign(
      leftArrow,
      applyChromePatch(leftArrow, { x: arrowX, y: midY - 7, fontSize: 13 })
    );
  }
  const rightArrow = take(
    (el) =>
      chromeItemOf(el) === "navArrow-1" ||
      (el.type === "text" && String((el as { text?: string }).text) === "→")
  );
  if (rightArrow) {
    assign(
      rightArrow,
      applyChromePatch(rightArrow, {
        x: arrowX + 16,
        y: midY - 7,
        fontSize: 13,
      })
    );
  }

  const addrBar = take(
    (el) =>
      chromeItemOf(el) === "addrBar" ||
      (el.type === "rectangle" && el.customData?.chromePart === "stretch")
  );
  if (addrBar) {
    assign(
      addrBar,
      applyChromePatch(addrBar, {
        x: addrX,
        y: addrY,
        width: addrW,
        height: addrH,
      })
    );
  }

  const glass = take(
    (el) =>
      chromeItemOf(el) === "addrGlass" ||
      (el.type === "ellipse" &&
        String(el.backgroundColor || "").toLowerCase() === "transparent")
  );
  if (glass) {
    assign(
      glass,
      applyChromePatch(glass, {
        x: glassX,
        y: glassY,
        width: glassSize,
        height: glassSize,
      })
    );
  }

  const glassHandle = take(
    (el) =>
      chromeItemOf(el) === "addrGlassHandle" ||
      (el.type === "line" && el.customData?.chromePart === "fixed")
  );
  if (glassHandle) {
    assign(
      glassHandle,
      patchLineElement(
        glassHandle,
        glassX + glassSize - 1,
        glassY + glassSize - 1,
        3,
        3
      )
    );
  }

  for (let i = 0; i < 3; i++) {
    const line = take(
      (el) =>
        chromeItemOf(el) === `menuLine-${i}` ||
        (el.type === "line" && el.customData?.chromePart === "right")
    );
    if (line) {
      assign(line, patchLineElement(line, menuX, menuY + i * 5, 12, 0));
    }
  }

  const divider = take(
    (el) =>
      chromeItemOf(el) === "navDivider" ||
      (el.type === "line" && el.customData?.chromePart === "stretch")
  );
  if (divider) {
    assign(divider, patchLineElement(divider, x, y + navH, width, 0));
  }

  let changed = false;
  const next = elements.map((el) => {
    const patched = patches.get(el.id);
    if (!patched || patched === el) {
      return el;
    }
    changed = true;
    return patched;
  });
  return changed ? next : (elements as AnyElement[]);
}

function positionExistingToolbarButtons(
  elements: readonly AnyElement[],
  tableId: string
): AnyElement[] {
  const frame = findTableChromeFrame(elements, tableId);
  if (!frame) {
    return elements as AnyElement[];
  }
  const { rects, texts } = getToolbarButtonParts(elements, tableId);
  if (rects.length === 0 && texts.length === 0) {
    return elements as AnyElement[];
  }
  const labels = texts.map((el) =>
    truncateToolbarLabel(
      String(
        (el as { originalText?: string; text?: string }).originalText ??
          (el as { text?: string }).text ??
          ""
      )
    )
  );
  const pad = 8;
  const filterY = getFilterBarTopY(frame);
  const fieldY = filterY + (BROWSER_FILTER_HEIGHT - TOOLBAR_BTN_HEIGHT) / 2;
  const textY =
    filterY + (BROWSER_FILTER_HEIGHT - TOOLBAR_BTN_FONT_SIZE * 1.4) / 2;
  const widths = labels.map((label) => estimateToolbarButtonWidth(label || " "));
  const totalW = toolbarRowWidth(labels.map((label) => label || " "));
  let btnX = frame.x + frame.width - pad - totalW;
  const byId = new Map<string, AnyElement>();

  for (let i = 0; i < Math.max(rects.length, texts.length); i++) {
    const btnW = widths[i] ?? TOOLBAR_BTN_MIN_WIDTH;
    const rect = rects[i];
    if (rect) {
      byId.set(
        rect.id,
        applyChromePatch(rect, {
          x: btnX,
          y: fieldY,
          width: btnW,
          height: TOOLBAR_BTN_HEIGHT,
        })
      );
    }
    const text = texts[i];
    if (text) {
      const textBox = toolbarButtonTextBox(labels[i] || " ");
      byId.set(
        text.id,
        applyChromePatch(text, {
          x: btnX + (btnW - textBox.width) / 2,
          y: textY,
          width: textBox.width,
          height: textBox.height,
          fontSize: TOOLBAR_BTN_FONT_SIZE,
        })
      );
    }
    btnX += btnW + TOOLBAR_BTN_GAP;
  }

  let changed = false;
  const next = elements.map((el) => {
    const patched = byId.get(el.id);
    if (!patched || patched === el) {
      return el;
    }
    changed = true;
    return patched;
  });
  return changed ? next : (elements as AnyElement[]);
}

/** True when the filter/page-button bar should take vertical space. */
function shouldShowTableFilterBar(
  elements: readonly AnyElement[],
  tableId: string
): boolean {
  if (
    getToolbarButtonLines(elements, tableId).some((line) => line.trim().length > 0)
  ) {
    return true;
  }
  // Search fields live in the same bar — keep it visible when any are enabled.
  return getTableSearchableHeaderIndices(elements, tableId).length > 0;
}

/** Restore compact browser chrome above the grid after resize / field edits. */
export function restoreTableChromeLayout(
  elements: readonly AnyElement[],
  tableId: string
): AnyElement[] {
  const bounds = getTableWidthBounds(elements, tableId);
  const frame = findTableChromeFrame(elements, tableId);
  if (!bounds || !frame) {
    return elements as AnyElement[];
  }
  const cells = elements.filter(
    (el) => !el.isDeleted && getTableCellData(el)?.tableId === tableId
  );
  if (cells.length === 0) {
    return elements as AnyElement[];
  }

  const tableTop = Math.min(...cells.map((cell) => cell.y));
  const kind = getFrameTableKind(frame, elements, tableId);
  const navH = kind === "data" ? 0 : BROWSER_NAV_HEIGHT;
  const showFilter = shouldShowTableFilterBar(elements, tableId);
  const filterH = showFilter ? BROWSER_FILTER_HEIGHT : 0;
  const chromeH = navH + filterH;
  const gap = chromeH > 0 ? BROWSER_GAP_BEFORE_TABLE : 0;
  const framePatch = {
    x: bounds.x,
    y: tableTop - gap - chromeH,
    width: bounds.width,
    height: chromeH,
    opacity: chromeH > 0 ? 100 : 0,
    strokeWidth: chromeH > 0 ? 1 : 0,
  };

  let next = elements.map((el) =>
    el.id === frame.id ? applyChromePatch(el, framePatch) : el
  );
  const liveFrame = next.find((el) => el.id === frame.id) ?? frame;

  if (kind === "page") {
    next = relayoutNavChrome(next, liveFrame, tableId);
  }

  const headers = getTableHeaderLines(next, tableId);
  const searchable = normalizeSearchableHeaderIndices(
    getTableSearchableHeaderIndices(next, tableId),
    headers.length
  );
  const filterHeaders = searchable.map((index) => headers[index]);
  const toolbarLabels = getToolbarButtonLines(elements, tableId).map((line) =>
    truncateToolbarLabel(line)
  );
  next = syncFilterBarLabels(
    next,
    tableId,
    filterHeaders,
    filterHeaders.map((_, index) => index),
    toolbarRowWidth(toolbarLabels.filter(Boolean))
  );
  next = positionExistingToolbarButtons(next, tableId);

  // When the bar is collapsed, park filter controls so they don't inflate bounds.
  if (!showFilter) {
    next = next.map((el) => {
      if (el.isDeleted || !isFilterChromeElement(el)) {
        return el;
      }
      const chrome = getTableChromeMeta(el);
      if (!chrome || chrome.tableId !== tableId) {
        return el;
      }
      return applyChromePatch(el, {
        opacity: 0,
        x: liveFrame.x,
        y: liveFrame.y,
        width: el.type === "text" ? el.width : 0,
        height: el.type === "text" ? el.height : 0,
      });
    });
  }

  const unchanged =
    next.length === elements.length &&
    next.every((el, index) => el === elements[index]);
  return unchanged ? (elements as AnyElement[]) : next;
}

/**
 * Sync field headers from panel lines (1 line = 1 field column).
 * Inserts/deletes only to the left of the fixed action column.
 * Canvas shows every header index checked in the side panel; the full
 * list is kept in chrome customData for the side panel / JSON / MD export.
 */
export function syncTableHeadersFromLines(
  elements: readonly AnyElement[],
  tableId: string,
  lines: string[]
): AnyElement[] | null {
  const headers = lines.length > 0 ? lines : [""];
  const previousHeaderCount = getTableHeaderLines(elements, tableId).length;
  // A newly appended field is a list column by default. Existing explicit
  // display choices are preserved, including fields the user already hid.
  const visibleHeaderIndices = normalizeHeaderIndices(
    [
      ...getTableVisibleHeaderIndices(elements, tableId),
      ...Array.from(
        { length: Math.max(0, headers.length - previousHeaderCount) },
        (_, offset) => previousHeaderCount + offset
      ),
    ],
    headers.length
  );
  const visibleHeaders = visibleHeaderIndices.map((index) => headers[index]);
  let next = setStoredTableHeaderLines(
    elements as AnyElement[],
    tableId,
    headers
  );

  const readFieldCols = () => getFieldColumnCount(next, tableId);
  const readActionCol = () => getActionColumnIndex(next, tableId);

  let fieldCols = readFieldCols();
  if (fieldCols === 0 && readActionCol() === null) {
    // Legacy table without action column — fall back to total cols.
    const cell = next.find(
      (el) => !el.isDeleted && getTableCellData(el)?.tableId === tableId
    );
    fieldCols = getTableCellData(cell)?.cols ?? 0;
  }
  if (fieldCols === 0 && readActionCol() === null) {
    return null;
  }

  // Retain one editable field column, but never lock the count that happened
  // to exist when the table was selected. Each deleted header line removes
  // its matching field column; the fixed action column remains untouched.
  const minCols = 1;

  // Grow field columns to the left of the action column (visible only).
  while (readFieldCols() < visibleHeaders.length) {
    const actionCol = readActionCol();
    const insertAfter =
      actionCol !== null ? Math.max(0, actionCol - 1) : readFieldCols() - 1;
    const inserted = insertTableColumn(next, tableId, insertAfter);
    if (!inserted) {
      break;
    }
    next = inserted;
  }

  // Shrink only field columns; never remove the action column.
  const shrinkTo = Math.max(visibleHeaders.length, minCols);
  while (readFieldCols() > shrinkTo) {
    const actionCol = readActionCol();
    const deleteAt = actionCol !== null ? actionCol - 1 : readFieldCols() - 1;
    if (deleteAt < 0) {
      break;
    }
    const deleted = deleteTableColumn(next, tableId, deleteAt);
    if (!deleted) {
      break;
    }
    next = deleted;
  }

  fieldCols = readFieldCols();
  for (let c = 0; c < fieldCols; c++) {
    const header = visibleHeaders[c] ?? "";
    next = syncFieldColumnHeaderWidth(next, tableId, c, header);
    const headerCell = next.find((el) => {
      const data = getTableCellData(el);
      return (
        !!data &&
        !el.isDeleted &&
        data.tableId === tableId &&
        data.row === 0 &&
        data.col === c &&
        !data.isActionColumn
      );
    });
    if (headerCell) {
      next = setHeaderCellText(next, headerCell, header);
    }
  }

  const searchableHeaderIndices = normalizeSearchableHeaderIndices(
    getTableSearchableHeaderIndices(next, tableId),
    headers.length
  );
  next = next.map((el) => {
    const chrome = getTableChromeMeta(el);
    if (!chrome || chrome.tableId !== tableId || chrome.chromePart !== "frame") {
      return el;
    }
    return bump({
      ...el,
      customData: {
        ...(el.customData || {}),
        searchableHeaderIndices,
        visibleHeaderIndices: normalizeHeaderIndices(
          visibleHeaderIndices,
          headers.length
        ),
      },
    });
  });
  next = restoreTableChromeLayout(next, tableId);
  // Re-anchor page/toolbar buttons to the filter bar so data tables
  // (no nav chrome) don't leave buttons drifted onto the header row.
  const toolbarLines = getToolbarButtonLines(next, tableId);
  if (toolbarLines.length > 0) {
    const syncedToolbar = syncToolbarButtonsFromLines(
      next,
      tableId,
      toolbarLines
    );
    if (syncedToolbar) {
      next = syncedToolbar;
    }
  }

  // Final pass: keep every header bound-text above the rest of the table.
  const headerCellIds = new Set(
    next
      .filter((el) => {
        const data = getTableCellData(el);
        return (
          !!data && !el.isDeleted && data.tableId === tableId && data.row === 0
        );
      })
      .map((el) => el.id)
  );
  const headerTexts: AnyElement[] = [];
  const withoutHeaderTexts: AnyElement[] = [];
  for (const el of next) {
    if (
      !el.isDeleted &&
      el.type === "text" &&
      typeof el.containerId === "string" &&
      headerCellIds.has(el.containerId)
    ) {
      headerTexts.push(el);
    } else {
      withoutHeaderTexts.push(el);
    }
  }

  return [...withoutHeaderTexts, ...headerTexts];
}

/** Persist explicit search-field choices and immediately refresh the filter bar. */
export function syncTableSearchableHeaderIndices(
  elements: readonly AnyElement[],
  tableId: string,
  indices: readonly number[]
): AnyElement[] | null {
  const headers = getTableHeaderLines(elements, tableId);
  const frame = findTableChromeFrame(elements, tableId);
  if (!frame) {
    return null;
  }
  const searchableHeaderIndices = normalizeSearchableHeaderIndices(
    indices,
    headers.length
  );
  let next = elements.map((el) =>
    el.id === frame.id
      ? bump({
          ...el,
          customData: {
            ...(el.customData || {}),
            searchableHeaderIndices,
          },
        })
      : el
  );
  return restoreTableChromeLayout(next, tableId);
}

/** Persist the columns enabled for display and rebuild the visible table. */
export function syncTableVisibleHeaderIndices(
  elements: readonly AnyElement[],
  tableId: string,
  indices: readonly number[]
): AnyElement[] | null {
  const headers = getTableHeaderLines(elements, tableId);
  const frame = findTableChromeFrame(elements, tableId);
  if (!frame) {
    return null;
  }
  const visibleHeaderIndices = normalizeHeaderIndices(indices, headers.length);
  const next = elements.map((el) =>
    el.id === frame.id
      ? bump({
          ...el,
          customData: {
            ...(el.customData || {}),
            visibleHeaderIndices,
          },
        })
      : el
  );
  return syncTableHeadersFromLines(next, tableId, headers);
}

/** Reflow existing field columns to the widths their current headers need. */
export function syncTableColumnWidths(
  elements: readonly AnyElement[],
  tableId: string
): AnyElement[] {
  return (
    syncTableHeadersFromLines(
      elements,
      tableId,
      getTableHeaderLines(elements, tableId)
    ) ?? (elements as AnyElement[])
  );
}

/** Read action-button labels from the first body row. */
export function getActionButtonLines(
  elements: readonly AnyElement[],
  tableId: string
): string[] {
  const bodyRow = elements.find((el) => {
    const data = getTableCellData(el);
    return (
      !!data &&
      !el.isDeleted &&
      data.tableId === tableId &&
      data.isActionColumn === true &&
      data.row > 0
    );
  });
  const row = getTableCellData(bodyRow)?.row;
  if (row === undefined) {
    return [];
  }

  const buttons = getActionButtonsForRow(elements, tableId, row);
  return buttons.map(getActionButtonLabel);
}

function getActionButtonLabel(el: AnyElement) {
  const richText = getRichTextDocument(el.customData);
  return richText
    ? richTextToPlainText(richText)
    : String(
        (el as { originalText?: string; text?: string }).originalText ??
          (el as { text?: string }).text ??
          "",
      );
}

function withoutRichTextPreview(customData: Record<string, unknown> | undefined) {
  const {
    richText: _richText,
    richTextViewport: _richTextViewport,
    richTextDomPreview: _richTextDomPreview,
    ...nextCustomData
  } = customData ?? {};
  return nextCustomData;
}

function normalizeActionButtonLines(lines: readonly string[]) {
  return lines.map((line) => line.trim()).filter(Boolean);
}

function removeActionColumn(
  elements: readonly AnyElement[],
  tableId: string,
  actionCells: readonly AnyElement[]
) {
  const actionCellIds = new Set(actionCells.map((cell) => cell.id));
  const actionCol = Math.max(
    ...actionCells.map((cell) => getTableCellData(cell)?.col ?? 0)
  );

  const next = elements.map((el) => {
    if (actionCellIds.has(el.id) || isActionButton(el, tableId)) {
      return bump({ ...el, isDeleted: true });
    }
    if (
      el.type === "text" &&
      el.containerId &&
      actionCellIds.has(el.containerId)
    ) {
      return bump({ ...el, isDeleted: true });
    }

    const data = getTableCellData(el);
    if (data && !el.isDeleted && data.tableId === tableId) {
      return bump({
        ...el,
        customData: { ...data, cols: actionCol },
      });
    }
    return el;
  }) as AnyElement[];

  return syncTableChromeWidth(next, tableId);
}

function addActionColumn(
  elements: readonly AnyElement[],
  tableId: string,
  labels: readonly string[]
) {
  const cells = elements.filter((el) => {
    const data = getTableCellData(el);
    return !!data && !el.isDeleted && data.tableId === tableId;
  });
  if (cells.length === 0) {
    return null;
  }

  const firstCellData = getTableCellData(cells[0])!;
  const actionCol = Math.max(
    ...cells.map((cell) => getTableCellData(cell)?.col ?? 0)
  ) + 1;
  const cols = actionCol + 1;
  const rows = Math.max(
    ...cells.map((cell) => getTableCellData(cell)?.row ?? 0)
  ) + 1;
  const width = estimateActionColumnWidth([...labels]);
  const groupId = (cells[0] as { groupIds?: string[] }).groupIds?.[0];
  const skeletons: NonNullable<TableSkeleton> = [];

  for (let row = 0; row < rows; row++) {
    const rowCells = cells.filter(
      (cell) => getTableCellData(cell)?.row === row
    );
    if (rowCells.length === 0) continue;
    const x = Math.max(...rowCells.map((cell) => cell.x + cell.width));
    const referenceCell = rowCells[0];

    skeletons.push({
      type: "rectangle",
      x,
      y: referenceCell.y,
      width,
      height: referenceCell.height,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 0,
      roundness: null,
      ...(row === 0
        ? {
            label: {
              text: ACTION_COLUMN_HEADER,
              fontSize: TABLE_CELL_FONT_SIZE,
              textAlign: "center",
              verticalAlign: "middle",
              strokeColor: "#1e1e1e",
            },
          }
        : {}),
      customData: {
        isTableCell: true,
        tableId,
        row,
        col: actionCol,
        rows,
        cols,
        tableKind: firstCellData.tableKind,
        isActionColumn: true,
      } satisfies TableCellData,
    });

    if (row > 0) {
      const y = referenceCell.y + (referenceCell.height - ACTION_BTN_FONT_SIZE) / 2;
      labels.forEach((label, index) => {
        const box = actionButtonTextBox(label);
        skeletons.push({
          type: "text",
          x: x + actionButtonOffset([...labels], index, width),
          y,
          text: label,
          fontSize: ACTION_BTN_FONT_SIZE,
          strokeColor: ACTION_BTN_COLOR,
          width: box.width,
          height: box.height,
          customData: {
            isTableActionButton: true,
            tableId,
            row,
            actionIndex: index,
            tableKind: firstCellData.tableKind,
          },
        } as any);
      });
    }
  }

  const next = elements.map((el) => {
    const data = getTableCellData(el);
    if (data && !el.isDeleted && data.tableId === tableId) {
      return bump({ ...el, customData: { ...data, cols } });
    }
    return el;
  }) as AnyElement[];
  const actionColumn = convertToExcalidrawElements(skeletons, {
    regenerateIds: true,
  }).map((el) => ({
    ...el,
    groupIds: groupId ? [groupId] : [],
  })) as AnyElement[];

  return syncTableChromeWidth([...next, ...actionColumn], tableId);
}

/**
 * Sync operation-column buttons from panel lines (1 line = 1 button).
 * An empty operation bar removes the whole trailing action column; adding a
 * button later recreates it. Otherwise labels apply to every body row and the
 * column grows to keep every button fully visible.
 */
export function syncActionButtonsFromLines(
  elements: readonly AnyElement[],
  tableId: string,
  lines: string[]
): AnyElement[] | null {
  const labels = normalizeActionButtonLines(lines);

  const actionCells = elements.filter((el) => {
    const data = getTableCellData(el);
    return (
      !!data &&
      !el.isDeleted &&
      data.tableId === tableId &&
      data.isActionColumn === true
    );
  });
  if (labels.length === 0) {
    return actionCells.length > 0
      ? removeActionColumn(elements, tableId, actionCells)
      : (elements as AnyElement[]);
  }
  if (actionCells.length === 0) {
    return addActionColumn(elements, tableId, labels);
  }

  const bodyActionCells = actionCells.filter((el) => {
    const data = getTableCellData(el);
    return (data?.row ?? 0) > 0;
  });
  if (bodyActionCells.length === 0) {
    return null;
  }

  const buttonLabels = labels;
  const targetWidth = estimateActionColumnWidth(buttonLabels);
  const currentWidth = Math.max(...actionCells.map((cell) => cell.width));
  const delta = targetWidth - currentWidth;

  const groupId = (actionCells[0] as { groupIds?: string[] }).groupIds?.[0];
  let next = elements.map((el) => {
    const data = getTableCellData(el);
    if (
      data &&
      data.tableId === tableId &&
      data.isActionColumn === true &&
      !el.isDeleted
    ) {
      return bump({ ...el, width: targetWidth });
    }

    // Keep header label centered when the action column grows/shrinks.
    if (
      el.type === "text" &&
      el.containerId &&
      Math.abs(delta) >= 0.5 &&
      !el.isDeleted
    ) {
      const container = elements.find(
        (candidate) => candidate.id === el.containerId
      );
      const containerData = getTableCellData(container);
      if (
        containerData?.tableId === tableId &&
        containerData.isActionColumn === true &&
        containerData.row === 0
      ) {
        return bump({ ...el, x: el.x + delta / 2 });
      }
    }

    return el;
  }) as AnyElement[];

  const newButtons: AnyElement[] = [];

  for (const cell of bodyActionCells) {
    const data = getTableCellData(cell)!;
    // Prefer the resized cell from `next`.
    const liveCell =
      next.find((el) => el.id === cell.id && !el.isDeleted) ?? cell;
    const existing = getActionButtonsForRow(next, tableId, data.row);
    const btnY = liveCell.y + (liveCell.height - ACTION_BTN_FONT_SIZE) / 2;

    for (let i = 0; i < buttonLabels.length; i++) {
      const label = buttonLabels[i] || " ";
      const x =
        liveCell.x + actionButtonOffset(buttonLabels, i, liveCell.width);
      const current = existing[i];
      if (current) {
        const box = actionButtonTextBox(label);
        next = next.map((el) => {
          if (el.id !== current.id) {
            return el;
          }
          return bump({
            ...el,
            x,
            y: btnY,
            width: box.width,
            height: box.height,
            text: label,
            originalText: label,
            fontSize: ACTION_BTN_FONT_SIZE,
            strokeColor: ACTION_BTN_COLOR,
            // Avoid wrapping a long label into a narrow box (shows as "2" only).
            autoResize: true,
            customData: {
              ...withoutRichTextPreview(el.customData),
              isTableActionButton: true,
              tableId,
              row: data.row,
              actionIndex: i,
            },
          });
        });
      } else {
        const box = actionButtonTextBox(label);
        const created = convertToExcalidrawElements(
          [
            {
              type: "text",
              x,
              y: btnY,
              text: label,
              fontSize: ACTION_BTN_FONT_SIZE,
              strokeColor: ACTION_BTN_COLOR,
              width: box.width,
              height: box.height,
            } as any,
          ],
          { regenerateIds: true }
        );
        const textEl = created.find((el) => el.type === "text") as
          | AnyElement
          | undefined;
        if (textEl) {
          newButtons.push({
            ...textEl,
            x,
            y: btnY,
            width: Math.max(textEl.width || 0, box.width),
            height: Math.max(textEl.height || 0, box.height),
            text: label,
            originalText: label,
            groupIds: groupId ? [groupId] : [],
            customData: {
              isTableActionButton: true,
              tableId,
              row: data.row,
              actionIndex: i,
            },
          });
        }
      }
    }

    for (let i = buttonLabels.length; i < existing.length; i++) {
      const extraId = existing[i].id;
      next = next.map((el) =>
        el.id === extraId ? bump({ ...el, isDeleted: true }) : el
      );
    }
  }

  if (newButtons.length > 0) {
    next = [...next, ...newButtons];
  }

  return syncTableChromeWidth(next, tableId);
}

function isToolbarButtonEl(el: AnyElement | null | undefined, tableId: string) {
  const data = el?.customData as
    | { isTableToolbarButton?: boolean; tableId?: string }
    | undefined;
  return (
    !!el &&
    !el.isDeleted &&
    data?.isTableToolbarButton === true &&
    data.tableId === tableId
  );
}

function mergeById(list: AnyElement[]) {
  const map = new Map<string, AnyElement>();
  for (const el of list) {
    map.set(el.id, el);
  }
  return [...map.values()];
}

/** Collect every toolbar button rect/text (marked + legacy filter-bar leftovers). */
function getToolbarButtonParts(
  elements: readonly AnyElement[],
  tableId: string
) {
  const markedRects = elements.filter(
    (el) => el.type === "rectangle" && isToolbarButtonEl(el, tableId)
  );
  const markedTexts = elements.filter(
    (el) => el.type === "text" && isToolbarButtonEl(el, tableId)
  );

  const frame = elements.find((el) => {
    const chrome = getTableChromeMeta(el);
    return (
      !!chrome &&
      chrome.tableId === tableId &&
      chrome.chromePart === "frame" &&
      !el.isDeleted
    );
  });

  let legacyRects: AnyElement[] = [];
  let legacyTexts: AnyElement[] = [];
  if (frame) {
    const filterY = getFilterBarTopY(frame);
    const filterBottom = filterY + BROWSER_FILTER_HEIGHT;
    const inFilterBand = (el: AnyElement) =>
      el.y + el.height >= filterY - 4 && el.y <= filterBottom + 4;
    const nearRight = (el: AnyElement) =>
      el.x + el.width >= frame.x + frame.width * 0.45;

    legacyRects = elements.filter((el) => {
      const chrome = getTableChromeMeta(el);
      if (
        el.type !== "rectangle" ||
        el.isDeleted ||
        chrome?.tableId !== tableId ||
        el.customData?.isFilterQuery === true ||
        !inFilterBand(el) ||
        !nearRight(el)
      ) {
        return false;
      }
      // Marked or chrome "right" filter controls, or primary-blue leftover pills.
      if (chrome?.chromePart === "right") {
        return true;
      }
      const bg = String(el.backgroundColor || "").toLowerCase();
      return bg === PRIMARY_BG.toLowerCase() || bg === "#1971c2";
    });

    legacyTexts = elements.filter((el) => {
      const chrome = getTableChromeMeta(el);
      return (
        el.type === "text" &&
        !el.isDeleted &&
        chrome?.tableId === tableId &&
        (chrome.chromePart === "right" || isToolbarButtonEl(el, tableId)) &&
        inFilterBand(el) &&
        nearRight(el)
      );
    });
  }

  const rects = mergeById([...markedRects, ...legacyRects]).sort((a, b) => {
    const ai = Number(a.customData?.toolbarIndex);
    const bi = Number(b.customData?.toolbarIndex);
    if (Number.isFinite(ai) && Number.isFinite(bi) && ai !== bi) {
      return ai - bi;
    }
    return a.x - b.x;
  });
  const texts = mergeById([...markedTexts, ...legacyTexts]).sort((a, b) => {
    const ai = Number(a.customData?.toolbarIndex);
    const bi = Number(b.customData?.toolbarIndex);
    if (Number.isFinite(ai) && Number.isFinite(bi) && ai !== bi) {
      return ai - bi;
    }
    return a.x - b.x;
  });

  return { rects, texts };
}

/** True when the table still has any toolbar button graphics. */
export function hasToolbarButtonElements(
  elements: readonly AnyElement[],
  tableId: string
) {
  const { rects, texts } = getToolbarButtonParts(elements, tableId);
  return rects.length > 0 || texts.length > 0;
}

/** Read filter-bar toolbar button labels (empty if none). */
export function getToolbarButtonLines(
  elements: readonly AnyElement[],
  tableId: string
): string[] {
  const { texts } = getToolbarButtonParts(elements, tableId);
  return texts.map((el) =>
    String(
      (el as { originalText?: string; text?: string }).originalText ??
        (el as { text?: string }).text ??
        ""
    )
  );
}

/**
 * Sync filter-bar toolbar buttons from panel lines (1 line = 1 button).
 * Empty input removes all toolbar buttons. All buttons use blue fill.
 */
export function syncToolbarButtonsFromLines(
  elements: readonly AnyElement[],
  tableId: string,
  lines: string[]
): AnyElement[] | null {
  const labels = lines
    .map((line) => truncateToolbarLabel(line.trim()))
    .filter((line) => line.length > 0);

  const frame = elements.find((el) => {
    const chrome = getTableChromeMeta(el);
    return (
      !!chrome &&
      chrome.tableId === tableId &&
      chrome.chromePart === "frame" &&
      !el.isDeleted
    );
  });
  if (!frame) {
    return null;
  }

  const { rects, texts } = getToolbarButtonParts(elements, tableId);
  let next = elements as AnyElement[];

  // No input → remove every toolbar button graphic on the table.
  if (labels.length === 0) {
    const removeIds = new Set([...rects, ...texts].map((el) => el.id));
    // Also sweep any marked toolbar elements that filters might have missed.
    for (const el of elements) {
      if (isToolbarButtonEl(el, tableId)) {
        removeIds.add(el.id);
      }
    }
    if (removeIds.size === 0) {
      return next;
    }

    next = next.map((el) =>
      removeIds.has(el.id) ? bump({ ...el, isDeleted: true }) : el
    );
    return syncTableChromeWidth(next, tableId);
  }

  const groupId = (frame as { groupIds?: string[] }).groupIds?.[0];
  const pad = 8;
  const filterY = getFilterBarTopY(frame);
  const tableKind = getFrameTableKind(frame);
  const fieldY = filterY + (BROWSER_FILTER_HEIGHT - TOOLBAR_BTN_HEIGHT) / 2;
  const textY =
    filterY + (BROWSER_FILTER_HEIGHT - TOOLBAR_BTN_FONT_SIZE * 1.4) / 2;
  const widths = labels.map((text) => estimateToolbarButtonWidth(text));
  const totalW =
    widths.reduce((sum, w) => sum + w, 0) +
    Math.max(0, labels.length - 1) * TOOLBAR_BTN_GAP;
  let btnX = frame.x + frame.width - pad - totalW;

  const created: AnyElement[] = [];

  for (let i = 0; i < labels.length; i++) {
    const label = labels[i];
    const btnW = widths[i];
    const textBox = toolbarButtonTextBox(label);
    const style = toolbarButtonStyle(i);
    const toolbarMeta = {
      isTableChrome: true,
      tableId,
      chromePart: "right" as const,
      isTableToolbarButton: true,
      toolbarIndex: i,
      tableKind,
    };

    const rect = rects[i];
    if (rect) {
      next = next.map((el) => {
        if (el.id !== rect.id) return el;
        return bump({
          ...el,
          x: btnX,
          y: fieldY,
          width: btnW,
          height: TOOLBAR_BTN_HEIGHT,
          strokeColor: BROWSER_STROKE,
          backgroundColor: style.bg,
          fillStyle: "solid",
          customData: {
            ...el.customData,
            ...toolbarMeta,
          },
        });
      });
    } else {
      const made = convertToExcalidrawElements(
        [
          {
            type: "rectangle",
            x: btnX,
            y: fieldY,
            width: btnW,
            height: TOOLBAR_BTN_HEIGHT,
            strokeColor: BROWSER_STROKE,
            backgroundColor: style.bg,
            fillStyle: "solid",
            strokeWidth: 1,
            roughness: 1,
            roundness: { type: 3 },
          } as any,
        ],
        { regenerateIds: true }
      );
      const rectEl = made.find((el) => el.type === "rectangle") as
        | AnyElement
        | undefined;
      if (rectEl) {
        created.push({
          ...rectEl,
          x: btnX,
          y: fieldY,
          width: btnW,
          height: TOOLBAR_BTN_HEIGHT,
          groupIds: groupId ? [groupId] : [],
          customData: toolbarMeta,
        });
      }
    }

    const text = texts[i];
    const textX = btnX + (btnW - textBox.width) / 2;
    if (text) {
      next = next.map((el) => {
        if (el.id !== text.id) return el;
        return bump({
          ...el,
          x: textX,
          y: textY,
          width: textBox.width,
          height: textBox.height,
          text: label,
          originalText: label,
          fontSize: TOOLBAR_BTN_FONT_SIZE,
          strokeColor: style.color,
          autoResize: true,
          customData: {
            ...el.customData,
            ...toolbarMeta,
          },
        });
      });
    } else {
      const made = convertToExcalidrawElements(
        [
          {
            type: "text",
            x: textX,
            y: textY,
            text: label,
            fontSize: TOOLBAR_BTN_FONT_SIZE,
            strokeColor: style.color,
            width: textBox.width,
            height: textBox.height,
          } as any,
        ],
        { regenerateIds: true }
      );
      const textEl = made.find((el) => el.type === "text") as
        | AnyElement
        | undefined;
      if (textEl) {
        created.push({
          ...textEl,
          x: textX,
          y: textY,
          width: Math.max(textEl.width || 0, textBox.width),
          height: Math.max(textEl.height || 0, textBox.height),
          text: label,
          originalText: label,
          fontSize: TOOLBAR_BTN_FONT_SIZE,
          strokeColor: style.color,
          groupIds: groupId ? [groupId] : [],
          customData: toolbarMeta,
        });
      }
    }

    btnX += btnW + TOOLBAR_BTN_GAP;
  }

  for (let i = labels.length; i < rects.length; i++) {
    const id = rects[i].id;
    next = next.map((el) =>
      el.id === id ? bump({ ...el, isDeleted: true }) : el
    );
  }
  for (let i = labels.length; i < texts.length; i++) {
    const id = texts[i].id;
    next = next.map((el) =>
      el.id === id ? bump({ ...el, isDeleted: true }) : el
    );
  }

  if (created.length > 0) {
    next = [...next, ...created];
  }

  return syncTableChromeWidth(next, tableId);
}
