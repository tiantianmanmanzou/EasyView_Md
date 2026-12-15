import { useEffect, useRef, useState } from "react";
import { CaptureUpdateAction, sceneCoordsToViewportCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import {
  getActionButtonLines,
  getTableComponentBounds,
  getTableHeaderLines,
  getTablePageTitle,
  getToolbarButtonLines,
  isDataTable,
  syncActionButtonsFromLines,
  syncTableHeadersFromLines,
  syncTablePageTitle,
  syncTableSearchableHeaderIndices,
  syncTableVisibleHeaderIndices,
  syncToolbarButtonsFromLines,
} from "../table.tsx";
import {
  getFormComponentBounds,
  getFormButtonLines,
  getFormFieldLines,
  getFormTitle,
} from "../form.tsx";
import { getSelectedGroupIds } from "../componentSelection.ts";
import { ComponentPanelToggle } from "../ComponentPanelToggle.tsx";
import {
  getComponentPanelCollapsed,
  setComponentPanelCollapsed,
  type ComponentPanelKind,
} from "../componentPanelState.ts";

type SceneElement = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  name?: string | null;
  frameId?: string | null;
  groupIds?: readonly string[];
  containerId?: string | null;
  boundElements?: readonly { id: string; type: string }[] | null;
  text?: string | null;
  originalText?: string | null;
  startBinding?: { elementId?: string } | null;
  endBinding?: { elementId?: string } | null;
  isDeleted?: boolean;
  customData?: Record<string, unknown>;
};

type TableSummary = {
  kind: "table" | "table-page";
  列表字段: string[];
  页面按钮: string[];
  操作栏: string[];
  页面标题?: string;
};

type ImportedTableConfiguration = {
  列表字段: string[];
  页面按钮: string[];
  操作栏: string[];
  页面标题: string;
};

type FormSummary = {
  kind: "form";
  表单标题: string;
  表单字段: string[];
  表单按钮: string[];
};

type ContainerSummary = {
  kind: "container";
  描述对象: string;
  对象详情: ComponentSummary[];
};

type GroupSummary = {
  kind: "group";
  对象名称: string;
  子组件: ComponentSummary[];
};

type FlowchartSummary = {
  kind: "flowchart";
  流程节点: string[];
  节点说明: string[];
  流程连线: string[];
};

type ComponentSummary =
  | TableSummary
  | FormSummary
  | ContainerSummary
  | GroupSummary
  | FlowchartSummary;

type SummaryTarget =
  | { kind: "table"; id: string }
  | { kind: "form"; id: string }
  | { kind: "container"; element: SceneElement }
  | { kind: "group"; id: string; elements: SceneElement[] };

type PanelTarget = { kind: ComponentPanelKind; id: string };

const PANEL_WIDTH = 336;
const CONFIG_PANEL_WIDTH = 156;
const COMPACT_TABLE_CONFIG_PANEL_WIDTH = 120;
/** Form field panel with type selects (wider than compact panels). */
const FORM_FIELD_PANEL_WIDTH = 208;
const PANEL_GAP = 12;
const PREVIEW_ITEMS = 3;
const GROUP_NAME_PANEL_HEIGHT = 64;

const compactLines = (lines: readonly string[]) =>
  lines.map((line) => line.trim()).filter(Boolean);

const isContainer = (element: SceneElement | undefined) =>
  element?.type === "frame" && element.customData?.isContainer === true;

function parseImportedLines(value: unknown, name: string, required = false) {
  if (value === undefined && !required) {
    return [];
  }
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`“${name}”必须是字符串数组`);
  }
  const lines = value.map((item) => item.trim()).filter(Boolean);
  if (required && lines.length === 0) {
    throw new Error("“列表字段”至少需要一个字段");
  }
  return lines;
}

function parseImportedTableConfiguration(value: string): ImportedTableConfiguration {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("请输入有效的 JSON 数据");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("导入内容必须是“复制为JSON”生成的对象");
  }
  const source = parsed as Record<string, unknown>;
  return {
    列表字段: parseImportedLines(source.列表字段, "列表字段", true),
    页面按钮: parseImportedLines(source.页面按钮, "页面按钮"),
    操作栏: parseImportedLines(source.操作栏, "操作栏"),
    页面标题:
      source.页面标题 === undefined
        ? ""
        : typeof source.页面标题 === "string"
          ? source.页面标题.trim()
          : (() => {
              throw new Error("“页面标题”必须是字符串");
            })(),
  };
}

export function isMultiComponentGroupSelected(
  elements: readonly SceneElement[],
  selectedGroupIds: Record<string, boolean>,
  editingGroupId?: string | null
) {
  // While drilling into a group, Excalidraw keeps the group in
  // `editingGroupId` and selects only the clicked child.  In that state the
  // child component must keep its own configuration panel instead of being
  // treated as the outer business group.
  if (editingGroupId) return false;
  return getSelectedGroupIds(selectedGroupIds)
    .some((groupId) => {
      const keys = new Set<string>();
      return elements
        .filter((element) => !element.isDeleted && element.groupIds?.includes(groupId))
        .some((element) => {
          const data = element.customData;
          if (typeof data?.tableId === "string") keys.add(`table:${data.tableId}`);
          if (data?.isForm === true && typeof data.formId === "string") keys.add(`form:${data.formId}`);
          return keys.size > 1;
        });
    });
}

function targetForElement(
  element: SceneElement | undefined,
  byId: ReadonlyMap<string, SceneElement>,
  visited = new Set<string>()
): SummaryTarget | null {
  if (!element || element.isDeleted || visited.has(element.id)) {
    return null;
  }
  visited.add(element.id);

  if (isContainer(element)) {
    return { kind: "container", element };
  }

  const data = element.customData;
  if (typeof data?.tableId === "string") {
    return { kind: "table", id: data.tableId };
  }
  if (data?.isForm === true && typeof data.formId === "string") {
    return { kind: "form", id: data.formId };
  }

  return element.containerId
    ? targetForElement(byId.get(element.containerId), byId, visited)
    : null;
}

function getSelectedTarget(
  elements: readonly SceneElement[],
  selectedElementIds: Record<string, boolean>,
  selectedGroupIds: Record<string, boolean>,
  editingGroupId?: string | null
): SummaryTarget | null {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const groupIds = getSelectedGroupIds(selectedGroupIds);
  // A selected group is the summary target only when the canvas is not in
  // native group-edit mode.  In group-edit mode the selected child resolves
  // through the normal component target path below.
  if (!editingGroupId) {
    for (const groupId of groupIds) {
      const allGroupElements = elements.filter(
        (element) => !element.isDeleted && element.groupIds?.includes(groupId)
      );
      const componentKeys = new Set<string>();
      for (const groupElement of allGroupElements) {
        const childTarget = targetForElement(groupElement, byId);
        if (childTarget && childTarget.kind !== "container" && childTarget.kind !== "group") {
          componentKeys.add(`${childTarget.kind}:${childTarget.id}`);
        }
      }
      // A business component's own native group contains only that component.
      // A user-created group containing multiple components is promoted to a
      // named-group target even before its name is entered.
      if (componentKeys.size > 1) {
        return { kind: "group", id: groupId, elements: allGroupElements };
      }
    }
  }
  const targets = new Map<string, SummaryTarget>();

  for (const element of elements) {
    if (!selectedElementIds[element.id] || element.isDeleted) {
      continue;
    }
    const target = targetForElement(element, byId);
    if (!target) {
      continue;
    }
    const key =
      target.kind === "container"
        ? `container:${target.element.id}`
        : `${target.kind}:${target.id}`;
    targets.set(key, target);
  }

  return targets.size === 1 ? [...targets.values()][0] : null;
}

function toPanelTarget(target: SummaryTarget): PanelTarget {
  switch (target.kind) {
    case "table":
      return { kind: "table", id: target.id };
    case "form":
      return { kind: "form", id: target.id };
    case "container":
      return { kind: "container", id: target.element.id };
    case "group":
      return { kind: "group", id: target.id };
  }
}

function tableSummary(
  elements: readonly SceneElement[],
  tableId: string
): TableSummary {
  const tableElements = elements as any[];
  const isData = isDataTable(tableElements, tableId);
  const shared = {
    列表字段: compactLines(getTableHeaderLines(tableElements, tableId)),
    页面按钮: compactLines(getToolbarButtonLines(tableElements, tableId)),
    操作栏: compactLines(getActionButtonLines(tableElements, tableId)),
  };
  if (isData) {
    return { kind: "table", ...shared };
  }
  return {
    kind: "table-page",
    页面标题: getTablePageTitle(tableElements, tableId).trim(),
    ...shared,
  };
}

function formSummary(elements: readonly SceneElement[], formId: string): FormSummary {
  const formElements = elements as any[];
  return {
    kind: "form",
    表单标题: getFormTitle(formElements, formId).trim(),
    表单字段: compactLines(getFormFieldLines(formElements, formId)),
    表单按钮: compactLines(getFormButtonLines(formElements, formId)),
  };
}

function elementText(element: SceneElement | undefined) {
  return String(element?.originalText ?? element?.text ?? "")
    .replace(/\r?\n/g, " ")
    .trim();
}

function getBoundText(
  elements: readonly SceneElement[],
  element: SceneElement,
  byId: ReadonlyMap<string, SceneElement>
) {
  const boundIds = new Set(getBoundTextIds(element));
  return elements.find(
    (candidate) =>
      !candidate.isDeleted &&
      candidate.type === "text" &&
      (boundIds.has(candidate.id) || candidate.containerId === element.id)
  ) || (boundIds.size ? byId.get([...boundIds][0]) : undefined);
}

function getBoundTextIds(element: SceneElement) {
  return (element.boundElements || [])
    .filter((bound) => bound.type === "text")
    .map((bound) => bound.id);
}

function flowchartSummary(
  elements: readonly SceneElement[],
  directChildren: readonly SceneElement[],
  byId: ReadonlyMap<string, SceneElement>
) {
  const nodes = directChildren
    .filter(
      (element) =>
        element.type === "rectangle" &&
        !element.customData?.isForm &&
        !element.customData?.tableId &&
        !element.customData?.isTableChrome
    )
    .map((element) => ({ element, text: elementText(getBoundText(elements, element, byId)) }))
    .filter(({ text }) => text)
    .sort((a, b) => horizontalSort(a.element, b.element));
  const arrows = directChildren.filter((element) => element.type === "arrow");
  if (nodes.length < 2 || arrows.length === 0) {
    return null;
  }

  const nodeLabels = new Map(nodes.map(({ element, text }) => [element.id, text]));
  const groupSizes = new Map<string, number>();
  for (const element of directChildren) {
    for (const groupId of element.groupIds || []) {
      groupSizes.set(groupId, (groupSizes.get(groupId) || 0) + 1);
    }
  }
  const textElements = directChildren.filter(
    (element) => element.type === "text" && !element.isDeleted
  );
  const nodeTextIds = new Set(nodes.flatMap(({ element }) => getBoundTextIds(element)));
  const nodeDescriptions = nodes
    .map(({ element, text: nodeText }) => {
      const groupId = [...(element.groupIds || [])].sort(
        (a, b) => (groupSizes.get(a) || Infinity) - (groupSizes.get(b) || Infinity)
      )[0];
      if (!groupId) return "";
      const descriptions = textElements
        .filter(
          (candidate) =>
            candidate.id !== element.id &&
            !nodeTextIds.has(candidate.id) &&
            candidate.containerId !== element.id &&
            candidate.groupIds?.includes(groupId)
        )
        .map(elementText)
        .filter(Boolean);
      return descriptions.length ? `${nodeText}：${descriptions.join("、")}` : "";
    })
    .filter(Boolean);
  const connections = arrows
    .sort((a, b) => {
      const aStart = a.startBinding?.elementId
        ? nodes.findIndex(({ element }) => element.id === a.startBinding?.elementId)
        : Number.MAX_SAFE_INTEGER;
      const bStart = b.startBinding?.elementId
        ? nodes.findIndex(({ element }) => element.id === b.startBinding?.elementId)
        : Number.MAX_SAFE_INTEGER;
      return aStart === bStart ? horizontalSort(a, b) : aStart - bStart;
    })
    .map((arrow) => {
      const from = arrow.startBinding?.elementId
        ? nodeLabels.get(arrow.startBinding.elementId)
        : undefined;
      const to = arrow.endBinding?.elementId
        ? nodeLabels.get(arrow.endBinding.elementId)
        : undefined;
      return from && to ? `${from} → ${to}` : "";
    })
    .filter(Boolean);
  const memberIds = new Set([
    ...nodes.map(({ element }) => element.id),
    ...arrows.map((element) => element.id),
    ...directChildren
      .filter((element) => element.type === "text" && !element.containerId)
      .map((element) => element.id),
  ]);
  return {
    summary: {
      kind: "flowchart" as const,
      流程节点: nodes.map(({ text }) => text),
      节点说明: nodeDescriptions,
      流程连线: connections,
    },
    memberIds,
  };
}

function horizontalSort(a: SceneElement, b: SceneElement) {
  return a.x === b.x ? a.y - b.y : a.x - b.x;
}

function getGroupName(
  elements: readonly SceneElement[],
  groupId: string
) {
  const named = elements.find(
    (element) =>
      !element.isDeleted &&
      element.groupIds?.includes(groupId) &&
      typeof element.customData?.groupName === "string" &&
      element.customData.groupName.trim()
  );
  return named?.customData?.groupName?.toString().trim() || null;
}

function getBusinessGroupIds(
  elements: readonly SceneElement[],
  byId: ReadonlyMap<string, SceneElement>
) {
  const componentKeysByGroup = new Map<string, Set<string>>();

  for (const element of elements) {
    if (element.isDeleted) continue;
    for (const groupId of element.groupIds || []) {
      const target = targetForElement(element, byId);
      if (!target || target.kind === "container" || target.kind === "group") {
        continue;
      }
      const keys = componentKeysByGroup.get(groupId) || new Set<string>();
      keys.add(`${target.kind}:${target.id}`);
      componentKeysByGroup.set(groupId, keys);
    }
  }

  return new Set(
    [...componentKeysByGroup]
      .filter(([, keys]) => keys.size > 1)
      .map(([groupId]) => groupId)
  );
}

/** Prefer an explicit groupId on the element; otherwise any business group that owns this component. */
function findBusinessGroupIdForComponent(
  elements: readonly SceneElement[],
  byId: ReadonlyMap<string, SceneElement>,
  target: { kind: "table" | "form"; id: string },
  businessGroupIds: Set<string>,
  preferredGroupIds?: readonly string[]
) {
  const preferred = (preferredGroupIds || []).find((id) => businessGroupIds.has(id));
  if (preferred) {
    return preferred;
  }

  for (const element of elements) {
    if (element.isDeleted) continue;
    const hit = targetForElement(element, byId);
    if (!hit || hit.kind !== target.kind || hit.id !== target.id) {
      continue;
    }
    const groupId = (element.groupIds || []).find((id) => businessGroupIds.has(id));
    if (groupId) {
      return groupId;
    }
  }
  return undefined;
}

function pushGroupIntoContainer(
  elements: readonly SceneElement[],
  byId: ReadonlyMap<string, SceneElement>,
  businessGroupIds: Set<string>,
  groupId: string,
  children: ComponentSummary[],
  seenGroups: Set<string>,
  seenComponents: Set<string>
) {
  const groupName = getGroupName(elements, groupId);
  const logicalGroupKey = groupName ? `name:${groupName}` : `id:${groupId}`;
  if (seenGroups.has(logicalGroupKey)) {
    return;
  }
  seenGroups.add(logicalGroupKey);

  const relatedGroupIds = [...businessGroupIds].filter((candidateId) =>
    groupName
      ? getGroupName(elements, candidateId) === groupName
      : candidateId === groupId
  );
  const members = elements.filter(
    (candidate) =>
      !candidate.isDeleted &&
      (candidate.groupIds || []).some((id) => relatedGroupIds.includes(id))
  );

  for (const member of members) {
    const target = targetForElement(member, byId);
    if (target && (target.kind === "table" || target.kind === "form")) {
      seenComponents.add(`${target.kind}:${target.id}`);
    }
  }

  children.push(groupSummary(elements, groupId, members));
}

function containerSummary(
  elements: readonly SceneElement[],
  container: SceneElement,
  ancestors = new Set<string>()
): ContainerSummary {
  const nextAncestors = new Set(ancestors);
  nextAncestors.add(container.id);
  const byId = new Map(elements.map((item) => [item.id, item]));
  const businessGroupIds = getBusinessGroupIds(elements, byId);
  const directChildren = elements
    .filter(
      (element) =>
        !element.isDeleted &&
        element.frameId === container.id &&
        element.id !== container.id
    )
    .sort(horizontalSort);
  const flowchart = flowchartSummary(elements, directChildren, byId);
  const seenComponents = new Set<string>();
  const seenGroups = new Set<string>();
  let flowchartAdded = false;
  const children: ComponentSummary[] = [];

  for (const element of directChildren) {
    if (isContainer(element)) {
      if (!nextAncestors.has(element.id)) {
        children.push(containerSummary(elements, element, nextAncestors));
      }
      continue;
    }

    if (flowchart?.memberIds.has(element.id)) {
      if (!flowchartAdded) {
        flowchartAdded = true;
        children.push(flowchart.summary);
      }
      continue;
    }

    const target = targetForElement(element, byId);
    if (!target || target.kind === "container" || target.kind === "group") {
      continue;
    }

    // Multi-component groups inside a container must stay nested under the
    // group summary. Some form/table parts may lack the shared groupId, so
    // resolve ownership by the whole component, not only this element.
    const businessGroupId = findBusinessGroupIdForComponent(
      elements,
      byId,
      target,
      businessGroupIds,
      element.groupIds
    );
    if (businessGroupId) {
      pushGroupIntoContainer(
        elements,
        byId,
        businessGroupIds,
        businessGroupId,
        children,
        seenGroups,
        seenComponents
      );
      continue;
    }

    const key = `${target.kind}:${target.id}`;
    if (seenComponents.has(key)) {
      continue;
    }
    seenComponents.add(key);
    children.push(
      target.kind === "table"
        ? tableSummary(elements, target.id)
        : formSummary(elements, target.id)
    );
  }

  return {
    kind: "container",
    描述对象: container.name?.trim() || "未命名容器",
    对象详情: children,
  };
}

function groupSummary(
  elements: readonly SceneElement[],
  groupId: string,
  memberElements?: readonly SceneElement[]
): GroupSummary {
  const members = [
    ...(memberElements || elements.filter(
      (element) => !element.isDeleted && element.groupIds?.includes(groupId)
    )),
  ].sort(horizontalSort);
  const seen = new Set<string>();
  const children: ComponentSummary[] = [];
  for (const element of members) {
    const target = targetForElement(element, new Map(elements.map((item) => [item.id, item])));
    if (!target || target.kind === "group" || target.kind === "container") continue;
    const key = `${target.kind}:${target.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    children.push(target.kind === "table" ? tableSummary(elements, target.id) : formSummary(elements, target.id));
  }
  const named = members.find((element) => typeof element.customData?.groupName === "string");
  return { kind: "group", 对象名称: String(named?.customData?.groupName || "未命名组"), 子组件: children };
}

function buildSummary(
  elements: readonly SceneElement[],
  target: SummaryTarget
): ComponentSummary {
  switch (target.kind) {
    case "table":
      return tableSummary(elements, target.id);
    case "form":
      return formSummary(elements, target.id);
    case "container":
      return containerSummary(elements, target.element);
    case "group":
      return groupSummary(elements, target.id);
  }
}

function getTargetBounds(
  elements: readonly SceneElement[],
  target: SummaryTarget
) {
  if (target.kind === "container") {
    const { x, y, width, height } = target.element;
    return { x, y, width, height };
  }
  if (target.kind === "group") {
    const members = target.elements;
    return {
      x: Math.min(...members.map((element) => element.x)),
      y: Math.min(...members.map((element) => element.y)),
      width: Math.max(...members.map((element) => element.x + element.width)) - Math.min(...members.map((element) => element.x)),
      height: Math.max(...members.map((element) => element.y + element.height)) - Math.min(...members.map((element) => element.y)),
    };
  }
  return target.kind === "table"
    ? getTableComponentBounds(elements as any[], target.id)
    : getFormComponentBounds(elements as any[], target.id);
}

function configPanelCount(
  elements: readonly SceneElement[],
  target: SummaryTarget
) {
  if (target.kind === "form") {
    return 3;
  }
  if (target.kind === "group") return 0;
  if (target.kind === "table") {
    return isDataTable(elements as any[], target.id) ? 3 : 4;
  }
  return 0;
}

function configPanelOffset(
  elements: readonly SceneElement[],
  target: SummaryTarget
) {
  const count = configPanelCount(elements, target);
  // Form: first panel is wider (field names + type selects), others compact.
  if (target.kind === "form") {
    return (
      FORM_FIELD_PANEL_WIDTH +
      Math.max(0, count - 1) * COMPACT_TABLE_CONFIG_PANEL_WIDTH
    );
  }
  if (target.kind !== "table") {
    return count * CONFIG_PANEL_WIDTH;
  }
  return (
    CONFIG_PANEL_WIDTH +
    Math.max(0, count - 1) * COMPACT_TABLE_CONFIG_PANEL_WIDTH
  );
}

function previewList(values: readonly string[]) {
  const visible = values.slice(0, PREVIEW_ITEMS);
  return values.length > PREVIEW_ITEMS ? [...visible, "…"].join("、") : visible.join("、");
}

function SummaryFields({ summary, depth = 0 }: { summary: ComponentSummary; depth?: number }) {
  const style = depth ? { marginLeft: `${depth * 12}px` } : undefined;
  if (summary.kind === "container") {
    return (
      <>
        {summary.对象详情.map((child, index) => (
          <SummaryFields key={`${child.kind}-${index}`} summary={child} depth={depth} />
        ))}
      </>
    );
  }

  if (summary.kind === "group") {
    return (
      <div className="component-info-panel__node" style={style}>
        <div className="component-info-panel__field"><span>对象名称：</span><span>{summary.对象名称}</span></div>
        {summary.子组件.map((child, index) => (
          <SummaryFields key={`${child.kind}-${index}`} summary={child} depth={depth + 1} />
        ))}
      </div>
    );
  }

  if (summary.kind === "flowchart") {
    return (
      <div className="component-info-panel__node" style={style}>
        <div className="component-info-panel__field"><span>流程节点：</span><span>{previewList(summary.流程节点) || "无"}</span></div>
        <div className="component-info-panel__field"><span>节点说明：</span><span>{previewList(summary.节点说明) || "无"}</span></div>
        <div className="component-info-panel__field"><span>流程连线：</span><span>{previewList(summary.流程连线) || "无"}</span></div>
      </div>
    );
  }

  if (summary.kind === "form") {
    return (
      <div className="component-info-panel__node" style={style}>
        <div className="component-info-panel__field"><span>表单标题：</span><span>{summary.表单标题 || "未命名"}</span></div>
        <div className="component-info-panel__field"><span>表单字段：</span><span>{previewList(summary.表单字段) || "无"}</span></div>
        <div className="component-info-panel__field"><span>表单按钮：</span><span>{previewList(summary.表单按钮) || "无"}</span></div>
      </div>
    );
  }

  return (
    <div className="component-info-panel__node" style={style}>
      {summary.页面标题 !== undefined && <div className="component-info-panel__field"><span>页面标题：</span><span>{summary.页面标题 || "未命名"}</span></div>}
      <div className="component-info-panel__field"><span>列表字段：</span><span>{previewList(summary.列表字段) || "无"}</span></div>
      <div className="component-info-panel__field"><span>页面按钮：</span><span>{previewList(summary.页面按钮) || "无"}</span></div>
      <div className="component-info-panel__field"><span>操作栏：</span><span>{previewList(summary.操作栏) || "无"}</span></div>
    </div>
  );
}

function isEmptySummaryValue(value: unknown): boolean {
  if (value == null) {
    return true;
  }
  if (typeof value === "string") {
    return value.trim() === "";
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).every(
      ([key, item]) => key === "kind" || isEmptySummaryValue(item)
    );
  }
  return false;
}

function summaryObjectEntries(value: object) {
  return Object.entries(value as Record<string, unknown>).filter(
    ([key, item]) => key !== "kind" && !isEmptySummaryValue(item)
  );
}

function summaryToMarkdown(value: unknown, depth = 0): string {
  const indent = "  ".repeat(depth);
  if (Array.isArray(value)) {
    return value.length
      ? value
          .map((item) =>
            typeof item === "object" && item !== null
              ? `${indent}-\n${summaryToMarkdown(item, depth + 1)}`
              : `${indent}- ${String(item)}`
          )
          .join("\n")
      : "";
  }
  if (typeof value === "object" && value !== null) {
    return summaryObjectEntries(value)
      .map(([key, item]) => {
        if (Array.isArray(item) || (typeof item === "object" && item !== null)) {
          const nested = summaryToMarkdown(item, depth + 1);
          return nested ? `${indent}- ${key}：\n${nested}` : "";
        }
        return `${indent}- ${key}：${String(item ?? "")}`;
      })
      .filter(Boolean)
      .join("\n");
  }
  return `${indent}- ${String(value ?? "")}`;
}

/** Pretty JSON that keeps primitive arrays on one line to reduce line count. */
function summaryToJson(value: unknown, depth = 0): string {
  const indent = "  ".repeat(depth);
  const nextIndent = "  ".repeat(depth + 1);

  if (value === null) {
    return "null";
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return "[]";
    }
    const isPrimitiveArray = value.every(
      (item) =>
        item === null ||
        typeof item === "string" ||
        typeof item === "number" ||
        typeof item === "boolean"
    );
    if (isPrimitiveArray) {
      return `[${value.map((item) => JSON.stringify(item)).join(",")}]`;
    }
    return `[\n${value
      .map((item) => `${nextIndent}${summaryToJson(item, depth + 1)}`)
      .join(",\n")}\n${indent}]`;
  }
  if (typeof value === "object") {
    const entries = summaryObjectEntries(value);
    if (entries.length === 0) {
      return "{}";
    }
    return `{\n${entries
      .map(
        ([key, item]) =>
          `${nextIndent}${JSON.stringify(key)}: ${summaryToJson(item, depth + 1)}`
      )
      .join(",\n")}\n${indent}}`;
  }
  return JSON.stringify(value);
}

export function ComponentInfoPanel({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [summary, setSummary] = useState<ComponentSummary | null>(null);
  const [anchor, setAnchor] = useState<{ left: number; top: number; height: number } | null>(null);
  const [componentAnchor, setComponentAnchor] = useState<{ left: number; top: number } | null>(null);
  const [panelTarget, setPanelTarget] = useState<PanelTarget | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "json-copied" | "md-copied" | "failed">("idle");
  const [showImportDialog, setShowImportDialog] = useState(false);
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");
  const resetTimerRef = useRef<number | null>(null);
  const tableTargetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!excalidrawAPI) return;
    const sync = () => {
      const elements = excalidrawAPI.getSceneElements() as unknown as SceneElement[];
      const appState = excalidrawAPI.getAppState();
      const target = getSelectedTarget(
        elements,
        appState.selectedElementIds,
        appState.selectedGroupIds,
        appState.editingGroupId
      );
      tableTargetIdRef.current = target?.kind === "table" ? target.id : null;
      const bounds = target ? getTargetBounds(elements, target) : null;
      const wrapper = document.querySelector(".excalidraw-wrapper") as HTMLElement | null;
      if (!target || !bounds || !wrapper) {
        setSummary(null);
        setAnchor(null);
        setComponentAnchor(null);
        setPanelTarget(null);
        setCollapsed(false);
        return;
      }

      const nextPanelTarget = toPanelTarget(target);
      const wrapperRect = wrapper.getBoundingClientRect();
      const topRight = sceneCoordsToViewportCoords({ sceneX: bounds.x + bounds.width, sceneY: bounds.y }, appState);
      const bottomRight = sceneCoordsToViewportCoords({ sceneX: bounds.x + bounds.width, sceneY: bounds.y + bounds.height }, appState);
      setSummary(buildSummary(elements, target));
      setAnchor({
        left: topRight.x - wrapperRect.left + PANEL_GAP + configPanelOffset(elements, target),
        top: topRight.y - wrapperRect.top,
        height: Math.max(200, bottomRight.y - topRight.y),
      });
      setComponentAnchor({
        left: topRight.x - wrapperRect.left,
        top: topRight.y - wrapperRect.top,
      });
      setPanelTarget(nextPanelTarget);
      setCollapsed(
        getComponentPanelCollapsed(
          elements,
          nextPanelTarget.kind,
          nextPanelTarget.id,
        ),
      );
    };
    sync();
    return excalidrawAPI.onChange(sync);
  }, [excalidrawAPI]);

  useEffect(() => () => {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
  }, []);

  if (!summary || !anchor) {
    return null;
  }

  const togglePanel = () => {
    if (!excalidrawAPI || !panelTarget) {
      return;
    }
    const elements = excalidrawAPI.getSceneElements() as unknown as SceneElement[];
    excalidrawAPI.updateScene({
      elements: setComponentPanelCollapsed(
        elements,
        panelTarget.kind,
        panelTarget.id,
        !collapsed,
      ) as any,
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    });
  };

  const copy = async (format: "json" | "md") => {
    const content =
      format === "json"
        ? summaryToJson(summary)
        : `# 信息摘要\n\n${summaryToMarkdown(summary)}`;
    try {
      await navigator.clipboard.writeText(content);
      setCopyState(format === "json" ? "json-copied" : "md-copied");
    } catch {
      setCopyState("failed");
    }
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => setCopyState("idle"), 1600);
  };

  const renameGroup = (value: string) => {
    if (summary.kind !== "group") return;
    const appState = excalidrawAPI?.getAppState();
    const groupId = Object.keys(appState?.selectedGroupIds || {}).find((id) => appState?.selectedGroupIds[id]);
    if (!groupId || !excalidrawAPI) return;
    const next = excalidrawAPI.getSceneElements().map((element: any) =>
      element.groupIds?.includes(groupId)
        ? { ...element, customData: { ...(element.customData || {}), groupName: value } }
        : element
    );
    excalidrawAPI.updateScene({ elements: next as any, captureUpdate: CaptureUpdateAction.EVENTUALLY });
  };

  const openImportDialog = () => {
    setImportText("");
    setImportError("");
    setShowImportDialog(true);
  };

  const importTableConfiguration = () => {
    const tableId = tableTargetIdRef.current;
    if (!excalidrawAPI || !tableId) {
      setImportError("请先选中需要导入的表格");
      return;
    }
    let imported: ImportedTableConfiguration;
    try {
      imported = parseImportedTableConfiguration(importText);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "导入内容无效");
      return;
    }

    let next = syncTableHeadersFromLines(
      excalidrawAPI.getSceneElements() as any[],
      tableId,
      imported.列表字段
    );
    if (!next) {
      setImportError("未找到可导入的表格");
      return;
    }
    next =
      syncTableVisibleHeaderIndices(
        next,
        tableId,
        imported.列表字段.map((_, index) => index)
      ) ?? next;
    next = syncTableSearchableHeaderIndices(next, tableId, []) ?? next;
    next = syncActionButtonsFromLines(next, tableId, imported.操作栏) ?? next;
    next = syncToolbarButtonsFromLines(next, tableId, imported.页面按钮) ?? next;
    if (!isDataTable(next, tableId)) {
      next = syncTablePageTitle(next, tableId, imported.页面标题) ?? next;
    }
    excalidrawAPI.updateScene({
      elements: next as any,
      captureUpdate: CaptureUpdateAction.EVENTUALLY,
    });
    setShowImportDialog(false);
    setImportText("");
    setImportError("");
  };

  const isGroup = summary.kind === "group";
  const isTable = summary.kind === "table" || summary.kind === "table-page";
  if (collapsed && componentAnchor) {
    return (
      <ComponentPanelToggle
        collapsed
        className="component-panel-expand"
        onToggle={togglePanel}
        style={{ left: componentAnchor.left, top: componentAnchor.top }}
      />
    );
  }
  return (
    <>
      {isGroup && (
        <aside
          className="component-group-name-panel"
          aria-label="对象名称配置"
          style={{ left: anchor.left, top: anchor.top, width: PANEL_WIDTH, height: GROUP_NAME_PANEL_HEIGHT }}
        >
          <input
            className="component-info-panel__group-name"
            value={summary.对象名称 === "未命名组" ? "" : summary.对象名称}
            placeholder="输入对象名称"
            onChange={(event) => renameGroup(event.target.value)}
            onPointerDown={(event) => event.stopPropagation()}
          />
        </aside>
      )}
      <aside
        className="component-info-panel"
        aria-label="基础信息"
        style={{
          left: anchor.left,
          top: anchor.top + (isGroup ? GROUP_NAME_PANEL_HEIGHT : 0),
          height: anchor.height,
          width: PANEL_WIDTH,
        }}
      >
      <div className="component-info-panel__header">
        <span>信息摘要</span>
        <div className="component-info-panel__actions">
          {isTable && (
            <button type="button" onClick={openImportDialog} onPointerDown={(event) => event.stopPropagation()}>
              导入JSON
            </button>
          )}
          <button type="button" onClick={() => copy("json")} onPointerDown={(event) => event.stopPropagation()}>
            {copyState === "json-copied" ? "已复制" : copyState === "failed" ? "复制失败" : "复制为JSON"}
          </button>
          <button type="button" onClick={() => copy("md")} onPointerDown={(event) => event.stopPropagation()}>
            {copyState === "md-copied" ? "已复制" : copyState === "failed" ? "复制失败" : "复制为MD"}
          </button>
        </div>
        <ComponentPanelToggle
          collapsed={false}
          className="component-info-panel__collapse"
          onToggle={togglePanel}
        />
      </div>
      <div className="component-info-panel__content">
        <SummaryFields summary={summary} />
      </div>
      </aside>
      {showImportDialog && (
        <div
          className="component-info-import-backdrop"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowImportDialog(false);
            }
          }}
        >
          <section
            className="component-info-import-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="导入列表配置"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="component-info-import-dialog__title">导入列表配置</div>
            <p>粘贴“复制为JSON”生成的内容，将覆盖当前表格配置。</p>
            <textarea
              value={importText}
              placeholder={'{\n  "列表字段": ["字段一"],\n  "页面按钮": ["新增"],\n  "操作栏": ["编辑"],\n  "页面标题": "页面标题"\n}'}
              spellCheck={false}
              onChange={(event) => {
                setImportText(event.target.value);
                setImportError("");
              }}
            />
            {importError && <div className="component-info-import-dialog__error">{importError}</div>}
            <div className="component-info-import-dialog__footer">
              <button type="button" onClick={() => setShowImportDialog(false)}>取消</button>
              <button type="button" className="component-info-import-dialog__submit" onClick={importTableConfiguration}>导入</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

export function GroupNameLabels({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [labels, setLabels] = useState<
    Array<{ text: string; left: number; top: number; fontSize: number }>
  >([]);
  useEffect(() => {
    if (!excalidrawAPI) return;
    const sync = () => {
      const elements = excalidrawAPI.getSceneElements() as any[];
      const appState = excalidrawAPI.getAppState();
      const wrapper = document.querySelector(".excalidraw-wrapper") as HTMLElement | null;
      if (!wrapper) return;
      const rect = wrapper.getBoundingClientRect();
      const membersByName = new Map<string, any[]>();
      for (const element of elements) {
        const groupName = element.isDeleted
          ? null
          : element.customData?.groupName?.toString().trim();
        if (!groupName || !element.groupIds?.length) continue;
        membersByName.set(groupName, [...(membersByName.get(groupName) || []), element]);
      }
      const zoom = appState.zoom.value;
      setLabels([...membersByName].map(([text, members]) => {
        const x = Math.min(...members.map((element) => element.x));
        const y = Math.min(...members.map((element) => element.y));
        const point = sceneCoordsToViewportCoords({ sceneX: x, sceneY: y }, appState);
        return {
          text,
          left: point.x - rect.left,
          top: point.y - rect.top - 22 * zoom,
          fontSize: 12 * zoom,
        };
      }));
    };
    sync();
    return excalidrawAPI.onChange(sync);
  }, [excalidrawAPI]);
  return <>{labels.map((label) => <div key={label.text} className="group-name-overlay" style={{ left: label.left, top: label.top, fontSize: label.fontSize }}>{label.text}</div>)}</>;
}
