import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import {
  getSelectedGroupIds,
  isElementInSelectedGroup,
} from "./componentSelection.ts";
import { FORM_UPLOAD_ICON_FILE_ID } from "./form/uploadIcon.ts";

export { getFormUploadIconBinaryFile } from "./form/uploadIcon.ts";

export const FORM_TOOL_TYPE = "form";

type FormSkeleton = Parameters<typeof convertToExcalidrawElements>[0];

type AnyElement = {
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
  groupIds?: string[];
  text?: string;
  originalText?: string;
  [key: string]: unknown;
};

type FormMeta = {
  isForm: true;
  formId: string;
  part: string;
  isFormInput?: boolean;
  fieldIndex?: number;
};

/** Default form size uses a 4:3 width:height ratio. */
const FORM_WIDTH = 520;
const FORM_HEIGHT = Math.round((FORM_WIDTH * 3) / 4); // 390
const TITLE_HEIGHT = 28;
const PADDING_X = 24;
const PADDING_TOP = 22;
const PADDING_BOTTOM = 22;
const LABEL_WIDTH = 52;
const FIELD_GAP = 8;
const COLUMN_GAP = 20;
const INPUT_HEIGHT = 30;
const ROW_GAP = 16;
const BUTTON_WIDTH = 56;
const BUTTON_HEIGHT = 24;
const BUTTON_GAP = 12;
const BUTTON_FONT_SIZE = 12;
const BUTTON_HORIZONTAL_PADDING = 16;
const COLUMN_COUNT = 2;
const LABEL_FONT_SIZE = 14;

export const DEFAULT_FORM_FIELDS = [
  "字段一",
  "字段二",
  "字段三",
  "字段四",
  "字段五",
  "字段六",
];

export type FormFieldType = "input" | "select" | "attachment";

export const FORM_FIELD_TYPE_OPTIONS: {
  value: FormFieldType;
  label: string;
}[] = [
  { value: "input", label: "输入框" },
  { value: "select", label: "下拉框" },
  { value: "attachment", label: "附件" },
];

export const DEFAULT_FORM_FIELD_TYPE: FormFieldType = "input";

const STROKE = "#1e1e1e";
const TITLE_BG = "#f0f0f0";
const INPUT_BG = "#ffffff";
const ATTACHMENT_BG = "#f7f7f8";
const BUTTON_BG = "#f5f5f5";
const CONFIRM_BG = "#1971c2";
const AFFORDANCE_FONT_SIZE = 12;
/** Keep icon box equal to “上传” text metrics (updated when laying out). */
const ATTACHMENT_ICON_TEXT_GAP = 5;

function estimateTextWidth(text: string, fontSize: number) {
  let width = 0;
  for (const ch of text || " ") {
    width += /[\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch)
      ? fontSize
      : fontSize * 0.62;
  }
  return Math.ceil(width);
}

function estimateButtonWidth(label: string) {
  return Math.max(
    BUTTON_WIDTH,
    estimateTextWidth(label, BUTTON_FONT_SIZE) + BUTTON_HORIZONTAL_PADDING
  );
}

function getButtonLayout(
  frame: Pick<AnyElement, "x" | "y" | "width" | "height">,
  labels: readonly string[],
  footerY = frame.y + frame.height - PADDING_BOTTOM - BUTTON_HEIGHT
) {
  const widths = labels.map(estimateButtonWidth);
  const totalWidth =
    widths.reduce((total, width) => total + width, 0) +
    Math.max(0, widths.length - 1) * BUTTON_GAP;
  let x = frame.x + (frame.width - totalWidth) / 2;
  return labels.map((label, index) => {
    const width = widths[index];
    const layout = { label, x, y: footerY, width, height: BUTTON_HEIGHT };
    x += width + BUTTON_GAP;
    return layout;
  });
}

function randomNonce() {
  return Math.floor(Math.random() * 2_000_000_000);
}

function bump(el: AnyElement): AnyElement {
  return {
    ...el,
    version: (el.version ?? 1) + 1,
    versionNonce: randomNonce(),
  };
}

function getFormMeta(el: AnyElement | null | undefined): FormMeta | null {
  const data = el?.customData;
  if (
    data &&
    data.isForm === true &&
    typeof data.formId === "string" &&
    typeof data.part === "string"
  ) {
    return data as FormMeta;
  }
  return null;
}

function parseFieldIndex(part: string): number | null {
  const labelMatch = /^label-(\d+)$/.exec(part);
  if (labelMatch) return Number(labelMatch[1]) - 1;
  const inputMatch = /^input-(\d+)$/.exec(part);
  if (inputMatch) return Number(inputMatch[1]) - 1;
  const affordanceIconMatch = /^input-affordance-icon-(\d+)$/.exec(part);
  if (affordanceIconMatch) return Number(affordanceIconMatch[1]) - 1;
  const affordanceMatch = /^input-affordance-(\d+)$/.exec(part);
  if (affordanceMatch) return Number(affordanceMatch[1]) - 1;
  return null;
}

function isFormFieldType(value: unknown): value is FormFieldType {
  return value === "input" || value === "select" || value === "attachment";
}

export function normalizeFormFieldTypes(
  types: readonly unknown[] | undefined,
  count: number
): FormFieldType[] {
  const next: FormFieldType[] = [];
  for (let index = 0; index < count; index++) {
    const value = types?.[index];
    next.push(isFormFieldType(value) ? value : DEFAULT_FORM_FIELD_TYPE);
  }
  return next;
}

function controlStyleForType(type: FormFieldType) {
  if (type === "attachment") {
    return {
      backgroundColor: ATTACHMENT_BG,
      strokeStyle: "dashed" as const,
    };
  }
  return {
    backgroundColor: INPUT_BG,
    strokeStyle: "solid" as const,
  };
}

function formHeightForFieldCount(fieldCount: number) {
  const rows = Math.max(1, Math.ceil(fieldCount / COLUMN_COUNT));
  const fieldsBlock =
    rows * INPUT_HEIGHT + Math.max(0, rows - 1) * ROW_GAP;
  return (
    TITLE_HEIGHT +
    PADDING_TOP +
    fieldsBlock +
    PADDING_BOTTOM +
    BUTTON_HEIGHT
  );
}

function rect(
  opts: {
    x: number;
    y: number;
    width: number;
    height: number;
    backgroundColor?: string;
    strokeStyle?: "solid" | "dashed" | "dotted";
    label?: {
      text: string;
      fontSize?: number;
      textAlign?: "left" | "center" | "right";
      verticalAlign?: "top" | "middle";
      strokeColor?: string;
    };
    customData?: Record<string, unknown>;
  }
) {
  return {
    type: "rectangle" as const,
    x: opts.x,
    y: opts.y,
    width: opts.width,
    height: opts.height,
    strokeColor: STROKE,
    backgroundColor: opts.backgroundColor ?? "transparent",
    fillStyle: "solid" as const,
    strokeWidth: 1 as const,
    strokeStyle: opts.strokeStyle ?? ("solid" as const),
    roughness: 0,
    roundness: null,
    ...(opts.label
      ? {
          label: {
            text: opts.label.text,
            fontSize: opts.label.fontSize ?? 14,
            textAlign: opts.label.textAlign ?? "center",
            verticalAlign: opts.label.verticalAlign ?? "middle",
            strokeColor: opts.label.strokeColor ?? STROKE,
          },
        }
      : {}),
    ...(opts.customData ? { customData: opts.customData } : {}),
  };
}

export function createFormElements(startX: number, startY: number) {
  const formId = `form_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const groupId = `form_group_${formId}`;

  const fieldsTop = startY + TITLE_HEIGHT + PADDING_TOP;
  const rowStride = INPUT_HEIGHT + ROW_GAP;

  const contentWidth = FORM_WIDTH - PADDING_X * 2;
  const columnWidth = (contentWidth - COLUMN_GAP) / COLUMN_COUNT;
  const inputWidth = columnWidth - LABEL_WIDTH - FIELD_GAP;

  const skeletons: NonNullable<FormSkeleton> = [
    rect({
      x: startX,
      y: startY,
      width: FORM_WIDTH,
      height: FORM_HEIGHT,
      backgroundColor: INPUT_BG,
      customData: {
        isForm: true,
        formId,
        part: "frame",
        fieldTypes: DEFAULT_FORM_FIELDS.map(() => DEFAULT_FORM_FIELD_TYPE),
      },
    }),
    rect({
      x: startX,
      y: startY,
      width: FORM_WIDTH,
      height: TITLE_HEIGHT,
      backgroundColor: TITLE_BG,
      label: {
        text: "表单",
        fontSize: 14,
        textAlign: "left",
        verticalAlign: "middle",
      },
      customData: { isForm: true, formId, part: "title" },
    }),
  ];

  // Close button with centered "×" (clamp size after convert so label won't inflate it).
  const closeSize = TITLE_HEIGHT - 8; // 20 when title is 28
  const closeX = startX + FORM_WIDTH - closeSize - 4;
  const closeY = startY + (TITLE_HEIGHT - closeSize) / 2;
  skeletons.push(
    rect({
      x: closeX,
      y: closeY,
      width: closeSize,
      height: closeSize,
      backgroundColor: TITLE_BG,
      label: {
        text: "×",
        fontSize: 12,
        textAlign: "center",
        verticalAlign: "middle",
      },
      customData: { isForm: true, formId, part: "title-close" },
    })
  );

  DEFAULT_FORM_FIELDS.forEach((label, index) => {
    const row = Math.floor(index / COLUMN_COUNT);
    const col = index % COLUMN_COUNT;
    const columnX = startX + PADDING_X + col * (columnWidth + COLUMN_GAP);
    const y = fieldsTop + row * rowStride;
    const inputX = columnX + LABEL_WIDTH + FIELD_GAP;

    skeletons.push(
      {
        type: "text",
        x: columnX,
        y: y + 5,
        text: label,
        fontSize: LABEL_FONT_SIZE,
        strokeColor: STROKE,
        customData: {
          isForm: true,
          formId,
          part: `label-${index + 1}`,
          fieldIndex: index,
        },
      },
      rect({
        x: inputX,
        y,
        width: inputWidth,
        height: INPUT_HEIGHT,
        backgroundColor: INPUT_BG,
        customData: {
          isForm: true,
          formId,
          part: `input-${index + 1}`,
          isFormInput: true,
          fieldIndex: index,
          fieldType: DEFAULT_FORM_FIELD_TYPE,
        },
      })
    );
  });

  const footerY = startY + FORM_HEIGHT - PADDING_BOTTOM - BUTTON_HEIGHT;
  const buttonLayouts = getButtonLayout(
    { x: startX, y: startY, width: FORM_WIDTH, height: FORM_HEIGHT },
    ["关闭", "确认"],
    footerY
  );

  skeletons.push(
    rect({
      x: buttonLayouts[0].x,
      y: buttonLayouts[0].y,
      width: buttonLayouts[0].width,
      height: BUTTON_HEIGHT,
      backgroundColor: BUTTON_BG,
      label: { text: "关闭", fontSize: BUTTON_FONT_SIZE },
      customData: { isForm: true, formId, part: "btn-close" },
    }),
    rect({
      x: buttonLayouts[1].x,
      y: buttonLayouts[1].y,
      width: buttonLayouts[1].width,
      height: BUTTON_HEIGHT,
      backgroundColor: CONFIRM_BG,
      label: {
        text: "确认",
        fontSize: BUTTON_FONT_SIZE,
        strokeColor: "#ffffff",
      },
      customData: { isForm: true, formId, part: "btn-confirm" },
    })
  );

  const converted = convertToExcalidrawElements(skeletons, {
    regenerateIds: true,
  });

  const closeRect = converted.find(
    (el) =>
      el.type === "rectangle" &&
      (el as { customData?: { part?: string } }).customData?.part ===
        "title-close"
  );
  const closeBoundTextIds = new Set(
    (
      (
        closeRect as
          | { boundElements?: { id: string; type: string }[] | null }
          | undefined
      )?.boundElements || []
    )
      .filter((be) => be.type === "text")
      .map((be) => be.id)
  );

  return converted.map((el) => {
    const part = (el as { customData?: { part?: string } }).customData?.part;
    // Bound title text can inflate the title bar; clamp it back.
    if (part === "title" && el.type === "rectangle") {
      return {
        ...el,
        height: TITLE_HEIGHT,
        groupIds: [groupId],
      };
    }
    if (part === "title-close" && el.type === "rectangle") {
      return {
        ...el,
        x: closeX,
        y: closeY,
        width: closeSize,
        height: closeSize,
        groupIds: [groupId],
      };
    }
    // Keep the "×" glyph optically centered in the clamped close button.
    if (
      el.type === "text" &&
      (closeBoundTextIds.has(el.id) ||
        (el as { containerId?: string | null }).containerId === closeRect?.id)
    ) {
      const textW = el.width || 8;
      const textH = el.height || 12;
      return {
        ...el,
        x: closeX + (closeSize - textW) / 2,
        y: closeY + (closeSize - textH) / 2,
        textAlign: "center",
        verticalAlign: "middle",
        groupIds: [groupId],
      };
    }
    return {
      ...el,
      groupIds: [groupId],
    };
  });
}

export function findSelectedFormId(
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
    const meta = getFormMeta(el);
    if (meta) {
      return meta.formId;
    }
    if (el.type === "text" && el.containerId) {
      const container = elements.find(
        (candidate) =>
          candidate.id === el.containerId && !candidate.isDeleted
      );
      const containerMeta = getFormMeta(container);
      if (
        containerMeta &&
        container &&
        isElementInSelectedGroup(container, selectedGroupIds)
      ) {
        return containerMeta.formId;
      }
    }
  }

  // In native group-edit mode only the clicked child should drive the
  // business panel.  Avoid scanning the outer group's members here, which
  // would make both form and table panels appear for one child selection.
  if (appState.editingGroupId) {
    return null;
  }

  const groupIds = new Set<string>();
  for (const groupId of selectedGroupIds) {
    groupIds.add(groupId);
  }

  for (const groupId of groupIds) {
    const formEl = elements.find((el) => {
      if (el.isDeleted || !getFormMeta(el)) {
        return false;
      }
      return (el.groupIds || []).includes(groupId);
    });
    const meta = getFormMeta(formEl);
    if (meta) {
      return meta.formId;
    }
  }

  return null;
}

export function getFormComponentBounds(
  elements: readonly AnyElement[],
  formId: string
) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;

  for (const el of elements) {
    if (el.isDeleted) continue;
    const meta = getFormMeta(el);
    if (!meta || meta.formId !== formId) continue;
    found = true;
    minX = Math.min(minX, el.x);
    minY = Math.min(minY, el.y);
    maxX = Math.max(maxX, el.x + (el.width || 0));
    maxY = Math.max(maxY, el.y + (el.height || 0));
  }

  if (!found) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function getFormFieldLines(
  elements: readonly AnyElement[],
  formId: string
): string[] {
  const labels = elements
    .filter((el) => {
      if (el.isDeleted || el.type !== "text") return false;
      const meta = getFormMeta(el);
      return (
        !!meta &&
        meta.formId === formId &&
        typeof meta.part === "string" &&
        meta.part.startsWith("label-")
      );
    })
    .map((el) => {
      const meta = getFormMeta(el)!;
      const index =
        typeof meta.fieldIndex === "number"
          ? meta.fieldIndex
          : parseFieldIndex(meta.part) ?? 0;
      return {
        index,
        text: String(el.originalText ?? el.text ?? ""),
      };
    })
    .sort((a, b) => a.index - b.index);

  return labels.map((item) => item.text);
}

export function getFormFieldTypes(
  elements: readonly AnyElement[],
  formId: string
): FormFieldType[] {
  const fieldCount = Math.max(1, getFormFieldLines(elements, formId).length);
  const frame = elements.find(
    (el) =>
      !el.isDeleted &&
      el.type === "rectangle" &&
      getFormMeta(el)?.formId === formId &&
      getFormMeta(el)?.part === "frame"
  );
  const stored = frame?.customData?.fieldTypes;
  if (Array.isArray(stored)) {
    return normalizeFormFieldTypes(stored, fieldCount);
  }

  // Fallback for older forms: read per-input fieldType if present.
  const byIndex = new Map<number, FormFieldType>();
  for (const el of elements) {
    if (el.isDeleted || el.type !== "rectangle") continue;
    const meta = getFormMeta(el);
    if (
      !meta ||
      meta.formId !== formId ||
      !meta.part.startsWith("input-") ||
      meta.part.startsWith("input-affordance-")
    ) {
      continue;
    }
    const index =
      typeof meta.fieldIndex === "number"
        ? meta.fieldIndex
        : parseFieldIndex(meta.part);
    if (index === null) continue;
    const type = el.customData?.fieldType;
    if (isFormFieldType(type)) {
      byIndex.set(index, type);
    }
  }
  return normalizeFormFieldTypes(
    Array.from({ length: fieldCount }, (_, index) => byIndex.get(index)),
    fieldCount
  );
}

function collectFormFieldControlMaps(formElements: readonly AnyElement[]) {
  const existingLabels = new Map<number, AnyElement>();
  const existingInputs = new Map<number, AnyElement>();
  const existingAffordances = new Map<number, AnyElement>();
  const existingAffordanceIcons = new Map<number, AnyElement>();
  for (const el of formElements) {
    const meta = getFormMeta(el);
    if (!meta) continue;
    const index =
      typeof meta.fieldIndex === "number"
        ? meta.fieldIndex
        : parseFieldIndex(meta.part);
    if (index === null) continue;
    if (meta.part.startsWith("label-") && el.type === "text") {
      existingLabels.set(index, el);
    } else if (
      meta.part.startsWith("input-affordance-icon-") &&
      el.type === "image"
    ) {
      existingAffordanceIcons.set(index, el);
    } else if (meta.part.startsWith("input-affordance-") && el.type === "text") {
      existingAffordances.set(index, el);
    } else if (meta.part.startsWith("input-") && el.type === "rectangle") {
      existingInputs.set(index, el);
    }
  }
  return {
    existingLabels,
    existingInputs,
    existingAffordances,
    existingAffordanceIcons,
  };
}

function createAffordanceText(opts: {
  formId: string;
  groupId: string;
  index: number;
  type: FormFieldType;
  x: number;
  y: number;
  text: string;
  textWidth: number;
  textHeight: number;
}) {
  const converted = convertToExcalidrawElements(
    [
      {
        type: "text",
        x: opts.x,
        y: opts.y,
        text: opts.text,
        fontSize: AFFORDANCE_FONT_SIZE,
        strokeColor: opts.type === "attachment" ? "#5c5c66" : STROKE,
        customData: {
          isForm: true,
          formId: opts.formId,
          part: `input-affordance-${opts.index + 1}`,
          fieldIndex: opts.index,
          fieldType: opts.type,
        },
      },
    ],
    { regenerateIds: true }
  );
  const el = converted[0] as unknown as AnyElement | undefined;
  if (!el) {
    return null;
  }
  return {
    ...el,
    groupIds: [opts.groupId],
    width: opts.textWidth,
    height: opts.textHeight,
  } as AnyElement;
}

function createAffordanceIcon(opts: {
  formId: string;
  groupId: string;
  index: number;
  x: number;
  y: number;
  size: number;
}) {
  return {
    id: `form_upload_icon_${opts.formId}_${opts.index}_${randomNonce()}`,
    type: "image",
    x: opts.x,
    y: opts.y,
    width: opts.size,
    height: opts.size,
    angle: 0,
    strokeColor: "transparent",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 0,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [opts.groupId],
    frameId: null,
    roundness: null,
    seed: randomNonce(),
    version: 1,
    versionNonce: randomNonce(),
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    fileId: FORM_UPLOAD_ICON_FILE_ID,
    status: "saved",
    scale: [1, 1],
    crop: null,
    customData: {
      isForm: true,
      formId: opts.formId,
      part: `input-affordance-icon-${opts.index + 1}`,
      fieldIndex: opts.index,
      fieldType: "attachment",
    },
  } as AnyElement;
}

function getAttachmentTextMetrics() {
  const text = "上传";
  // Match Excalidraw Chinese glyph box ≈ fontSize for both axes.
  const textWidth = estimateTextWidth(text, AFFORDANCE_FONT_SIZE);
  const textHeight = AFFORDANCE_FONT_SIZE;
  return {
    text,
    textWidth,
    textHeight,
    // Icon square matches the “上传” character height.
    iconSize: textHeight,
  };
}

function layoutAttachmentContent(
  input: Pick<AnyElement, "x" | "y" | "width" | "height">,
  iconSize: number,
  textWidth: number,
  textHeight: number
) {
  // Keep icon fully inside the control with a tiny inset so zoom/stroke
  // never clips the glyph edges.
  const inset = 1;
  const maxIconSize = Math.max(8, input.height - inset * 2);
  const finalIconSize = Math.min(iconSize, maxIconSize);
  const totalWidth = finalIconSize + ATTACHMENT_ICON_TEXT_GAP + textWidth;
  const startX = input.x + Math.max(0, (input.width - totalWidth) / 2);
  const centerY = input.y + input.height / 2;
  return {
    iconSize: finalIconSize,
    iconX: startX,
    iconY: centerY - finalIconSize / 2,
    textX: startX + finalIconSize + ATTACHMENT_ICON_TEXT_GAP,
    textY: centerY - textHeight / 2,
  };
}

/**
 * Refresh control rectangle styles + affordance glyphs (▼ / upload icon+上传)
 * from frame.customData.fieldTypes.
 */
function applyFormFieldControlStyles(
  elements: readonly AnyElement[],
  formId: string,
  types: readonly FormFieldType[]
): AnyElement[] {
  const formElements = elements.filter(
    (el) => !el.isDeleted && getFormMeta(el)?.formId === formId
  );
  const frame = formElements.find(
    (el) => el.type === "rectangle" && getFormMeta(el)?.part === "frame"
  );
  if (!frame) {
    return elements as AnyElement[];
  }
  const groupId = frame.groupIds?.[0] ?? `form_group_${formId}`;
  const {
    existingInputs,
    existingAffordances,
    existingAffordanceIcons,
  } = collectFormFieldControlMaps(formElements);
  const updated = new Map<string, AnyElement>();
  const created: AnyElement[] = [];

  updated.set(
    frame.id,
    bump({
      ...frame,
      customData: {
        ...frame.customData,
        isForm: true,
        formId,
        part: "frame",
        fieldTypes: [...types],
      },
    })
  );

  types.forEach((type, index) => {
    const inputEl = existingInputs.get(index);
    if (!inputEl) {
      return;
    }
    const style = controlStyleForType(type);
    updated.set(
      inputEl.id,
      bump({
        ...inputEl,
        backgroundColor: style.backgroundColor,
        strokeStyle: style.strokeStyle,
        customData: {
          ...inputEl.customData,
          isForm: true,
          formId,
          part: `input-${index + 1}`,
          isFormInput: true,
          fieldIndex: index,
          fieldType: type,
        },
        groupIds: [groupId],
      })
    );

    const existingText = existingAffordances.get(index);
    const existingIcon = existingAffordanceIcons.get(index);

    if (type === "input") {
      if (existingText) {
        updated.set(existingText.id, bump({ ...existingText, isDeleted: true }));
      }
      if (existingIcon) {
        updated.set(existingIcon.id, bump({ ...existingIcon, isDeleted: true }));
      }
      return;
    }

    if (type === "select") {
      if (existingIcon) {
        updated.set(existingIcon.id, bump({ ...existingIcon, isDeleted: true }));
      }
      const affordanceText = "▼";
      const textWidth = estimateTextWidth(affordanceText, AFFORDANCE_FONT_SIZE);
      const textHeight = Math.ceil(AFFORDANCE_FONT_SIZE * 1.25);
      const x = inputEl.x + inputEl.width - textWidth - 8;
      const y = inputEl.y + (inputEl.height - textHeight) / 2;
      if (existingText) {
        updated.set(
          existingText.id,
          bump({
            ...existingText,
            isDeleted: false,
            opacity: 100,
            x,
            y,
            width: textWidth,
            height: textHeight,
            text: affordanceText,
            originalText: affordanceText,
            fontSize: AFFORDANCE_FONT_SIZE,
            strokeColor: STROKE,
            customData: {
              ...existingText.customData,
              isForm: true,
              formId,
              part: `input-affordance-${index + 1}`,
              fieldIndex: index,
              fieldType: type,
            },
            groupIds: [groupId],
          })
        );
      } else {
        const createdText = createAffordanceText({
          formId,
          groupId,
          index,
          type,
          x,
          y,
          text: affordanceText,
          textWidth,
          textHeight,
        });
        if (createdText) {
          created.push(createdText);
        }
      }
      return;
    }

    // attachment: centered upload icon + "上传" (same height, fully visible)
    const metrics = getAttachmentTextMetrics();
    const layout = layoutAttachmentContent(
      inputEl,
      metrics.iconSize,
      metrics.textWidth,
      metrics.textHeight
    );

    if (existingText) {
      updated.set(
        existingText.id,
        bump({
          ...existingText,
          isDeleted: false,
          opacity: 100,
          x: layout.textX,
          y: layout.textY,
          width: metrics.textWidth,
          height: metrics.textHeight,
          text: metrics.text,
          originalText: metrics.text,
          fontSize: AFFORDANCE_FONT_SIZE,
          strokeColor: "#5c5c66",
          customData: {
            ...existingText.customData,
            isForm: true,
            formId,
            part: `input-affordance-${index + 1}`,
            fieldIndex: index,
            fieldType: type,
          },
          groupIds: [groupId],
        })
      );
    } else {
      const createdText = createAffordanceText({
        formId,
        groupId,
        index,
        type,
        x: layout.textX,
        y: layout.textY,
        text: metrics.text,
        textWidth: metrics.textWidth,
        textHeight: metrics.textHeight,
      });
      if (createdText) {
        created.push(createdText);
      }
    }

    if (existingIcon) {
      updated.set(
        existingIcon.id,
        bump({
          ...existingIcon,
          isDeleted: false,
          opacity: 100,
          x: layout.iconX,
          y: layout.iconY,
          width: layout.iconSize,
          height: layout.iconSize,
          strokeColor: "transparent",
          strokeWidth: 0,
          fileId: FORM_UPLOAD_ICON_FILE_ID,
          status: "saved",
          scale: [1, 1],
          crop: null,
          customData: {
            ...existingIcon.customData,
            isForm: true,
            formId,
            part: `input-affordance-icon-${index + 1}`,
            fieldIndex: index,
            fieldType: type,
          },
          groupIds: [groupId],
        })
      );
    } else {
      created.push(
        createAffordanceIcon({
          formId,
          groupId,
          index,
          x: layout.iconX,
          y: layout.iconY,
          size: layout.iconSize,
        })
      );
    }
  });

  for (const [index, affordance] of existingAffordances) {
    if (index >= types.length && !updated.has(affordance.id)) {
      updated.set(affordance.id, bump({ ...affordance, isDeleted: true }));
    }
  }
  for (const [index, icon] of existingAffordanceIcons) {
    if (index >= types.length && !updated.has(icon.id)) {
      updated.set(icon.id, bump({ ...icon, isDeleted: true }));
    }
  }

  const next = elements.map((el) => updated.get(el.id) ?? el);
  return [...next, ...created];
}

export function syncFormFieldTypes(
  elements: readonly AnyElement[],
  formId: string,
  types: readonly FormFieldType[]
): AnyElement[] | null {
  const fieldCount = Math.max(1, getFormFieldLines(elements, formId).length);
  const normalized = normalizeFormFieldTypes(types, fieldCount);
  const frame = elements.find(
    (el) =>
      !el.isDeleted &&
      el.type === "rectangle" &&
      getFormMeta(el)?.formId === formId &&
      getFormMeta(el)?.part === "frame"
  );
  if (!frame) {
    return null;
  }
  return applyFormFieldControlStyles(elements, formId, normalized);
}

function findBoundTextForContainer(
  elements: readonly AnyElement[],
  container: AnyElement
) {
  const boundTextIds = new Set(
    (container.boundElements || [])
      .filter((bound) => bound.type === "text")
      .map((bound) => bound.id)
  );
  return elements.find(
    (el) =>
      !el.isDeleted &&
      el.type === "text" &&
      (boundTextIds.has(el.id) || el.containerId === container.id)
  );
}

/** Returns the title shown in the form title bar. Empty means intentionally cleared. */
export function getFormTitle(
  elements: readonly AnyElement[],
  formId: string
): string {
  const title = elements.find(
    (el) =>
      !el.isDeleted &&
      el.type === "rectangle" &&
      getFormMeta(el)?.formId === formId &&
      getFormMeta(el)?.part === "title"
  );
  if (!title) {
    return "";
  }
  const text = findBoundTextForContainer(elements, title);
  return String(text?.originalText ?? text?.text ?? "");
}

/** Returns footer button labels in their visual left-to-right order. */
export function getFormButtonLines(
  elements: readonly AnyElement[],
  formId: string
): string[] {
  return elements
    .filter(
      (el) =>
        !el.isDeleted &&
        el.type === "rectangle" &&
        getFormMeta(el)?.formId === formId &&
        getFormMeta(el)?.part.startsWith("btn-")
    )
    .sort((a, b) => a.x - b.x)
    .map((button) => {
      const text = findBoundTextForContainer(elements, button);
      return String(text?.originalText ?? text?.text ?? "").trim();
    })
    .filter(Boolean);
}

/**
 * Sync footer buttons from one-line-per-button configuration. Empty lines are
 * ignored; the remaining buttons are centered in the footer left-to-right.
 */
export function syncFormButtonsFromLines(
  elements: readonly AnyElement[],
  formId: string,
  lines: string[]
): AnyElement[] | null {
  const labels = lines.map((line) => line.replace(/\r/g, "").trim()).filter(Boolean);
  const formElements = elements.filter(
    (el) => !el.isDeleted && getFormMeta(el)?.formId === formId
  );
  const frame = formElements.find(
    (el) => el.type === "rectangle" && getFormMeta(el)?.part === "frame"
  );
  if (!frame) return null;

  const groupId = frame.groupIds?.[0] ?? `form_group_${formId}`;
  const existing = formElements
    .filter(
      (el) => el.type === "rectangle" && getFormMeta(el)?.part.startsWith("btn-")
    )
    .sort((a, b) => a.x - b.x);
  const footerY = frame.y + frame.height - PADDING_BOTTOM - BUTTON_HEIGHT;
  const buttonLayouts = getButtonLayout(frame, labels, footerY);
  const updated = new Map<string, AnyElement>();
  const created: AnyElement[] = [];

  labels.forEach((label, index) => {
    const layout = buttonLayouts[index];
    const current = existing[index];
    if (!current) {
      const converted = convertToExcalidrawElements(
        [rect({
          x: layout.x,
          y: layout.y,
          width: layout.width,
          height: layout.height,
          backgroundColor: index === labels.length - 1 ? CONFIRM_BG : BUTTON_BG,
          label: { text: label, fontSize: BUTTON_FONT_SIZE, strokeColor: index === labels.length - 1 ? "#ffffff" : STROKE },
          customData: { isForm: true, formId, part: `btn-${index + 1}` },
        })],
        { regenerateIds: true }
      ) as unknown as AnyElement[];
      created.push(...converted.map((el) => ({ ...el, groupIds: [groupId] })));
      return;
    }

    const text = findBoundTextForContainer(elements, current);
    updated.set(current.id, bump({
      ...current,
      x: layout.x,
      y: layout.y,
      width: layout.width,
      height: layout.height,
      customData: { ...current.customData, isForm: true, formId, part: `btn-${index + 1}` },
      groupIds: [groupId],
    }));
    if (text) {
      const textWidth = estimateTextWidth(label, BUTTON_FONT_SIZE);
      updated.set(text.id, bump({
        ...text,
        text: label,
        originalText: label,
        containerId: current.id,
        width: textWidth,
        x: layout.x + (layout.width - textWidth) / 2,
        y: layout.y + (layout.height - (text.height || BUTTON_FONT_SIZE)) / 2,
        groupIds: [groupId],
      }));
    }
  });

  for (const button of existing.slice(labels.length)) {
    updated.set(button.id, bump({ ...button, isDeleted: true }));
    const text = findBoundTextForContainer(elements, button);
    if (text) updated.set(text.id, bump({ ...text, isDeleted: true }));
  }

  return [...elements.map((el) => updated.get(el.id) ?? el), ...created];
}

/**
 * Updates the title bar through its native bound text element.
 * Empty input clears the title text; it is not restored to the default label.
 */
export function syncFormTitle(
  elements: readonly AnyElement[],
  formId: string,
  title: string
): AnyElement[] | null {
  const titleRect = elements.find(
    (el) =>
      !el.isDeleted &&
      el.type === "rectangle" &&
      getFormMeta(el)?.formId === formId &&
      getFormMeta(el)?.part === "title"
  );
  if (!titleRect) {
    return null;
  }

  const currentText = findBoundTextForContainer(elements, titleRect);
  if (!currentText) {
    return null;
  }

  const value = title.replace(/\r?\n/g, " ");
  // Bound-text measurement needs a non-empty string; keep the stored value empty.
  const measureText = value || " ";
  const converted = convertToExcalidrawElements(
    [
      rect({
        x: titleRect.x,
        y: titleRect.y,
        width: titleRect.width,
        height: titleRect.height,
        backgroundColor: String(titleRect.backgroundColor ?? TITLE_BG),
        label: {
          text: measureText,
          fontSize: Number(currentText.fontSize ?? 14),
          textAlign: "left",
          verticalAlign: "middle",
          strokeColor: String(currentText.strokeColor ?? STROKE),
        },
      }),
    ],
    { regenerateIds: true }
  ) as unknown as AnyElement[];
  const measuredText = converted.find((el) => el.type === "text");
  const groupId = titleRect.groupIds?.[0];
  const nextText = bump({
    ...currentText,
    ...(measuredText
      ? {
          x: measuredText.x,
          y: measuredText.y,
          width: value ? measuredText.width : 0,
          height: measuredText.height,
          fontSize: measuredText.fontSize,
          textAlign: measuredText.textAlign,
          verticalAlign: measuredText.verticalAlign,
        }
      : {}),
    text: value,
    originalText: value,
    containerId: titleRect.id,
    groupIds: groupId ? [groupId] : [],
  });

  return elements.map((el) => (el.id === nextText.id ? nextText : el));
}

function estimateLabelWidth(text: string) {
  return Math.max(LABEL_WIDTH, estimateTextWidth(text, LABEL_FONT_SIZE) + 4);
}

/**
 * Sync form field labels from one-line-per-field text.
 * Adding lines may create fields and grow the form when more rows are needed.
 * Renaming or deleting fields never moves the footer buttons / labels.
 */
export function syncFormFieldsFromLines(
  elements: readonly AnyElement[],
  formId: string,
  lines: string[]
): AnyElement[] | null {
  const nextLabels =
    lines.length > 0
      ? lines.map((line) => line.replace(/\r/g, ""))
      : [...DEFAULT_FORM_FIELDS.slice(0, 1)];

  const formElements = elements.filter(
    (el) => !el.isDeleted && getFormMeta(el)?.formId === formId
  );
  if (formElements.length === 0) {
    return null;
  }

  const frame = formElements.find(
    (el) => getFormMeta(el)?.part === "frame" && el.type === "rectangle"
  );
  if (!frame) {
    return null;
  }

  const groupId = frame.groupIds?.[0] ?? `form_group_${formId}`;
  const startX = frame.x;
  const startY = frame.y;
  const formWidth = frame.width || FORM_WIDTH;
  const contentWidth = formWidth - PADDING_X * 2;
  const columnWidth = (contentWidth - COLUMN_GAP) / COLUMN_COUNT;
  const fieldsTop = startY + TITLE_HEIGHT + PADDING_TOP;
  const rowStride = INPUT_HEIGHT + ROW_GAP;

  const { existingLabels, existingInputs, existingAffordances, existingAffordanceIcons } =
    collectFormFieldControlMaps(formElements);
  const previousTypes = getFormFieldTypes(elements, formId);
  const nextTypes = normalizeFormFieldTypes(previousTypes, nextLabels.length);

  const oldCount = Math.max(
    existingLabels.size,
    existingInputs.size,
    0,
    ...[...existingLabels.keys(), ...existingInputs.keys()].map((i) => i + 1)
  );
  const oldRows = Math.max(1, Math.ceil(oldCount / COLUMN_COUNT));
  const nextRows = Math.max(1, Math.ceil(nextLabels.length / COLUMN_COUNT));
  // Only grow the frame when more rows are needed. Renaming or deleting
  // fields (including going below the default 6) must not move footer buttons.
  const needsMoreRows = nextRows > oldRows;

  const contentHeight = formHeightForFieldCount(nextLabels.length);
  const nextHeight = needsMoreRows
    ? Math.max(frame.height || FORM_HEIGHT, contentHeight)
    : frame.height || FORM_HEIGHT;
  const footerY = startY + nextHeight - PADDING_BOTTOM - BUTTON_HEIGHT;
  const footerButtons = formElements
    .filter(
      (el) =>
        el.type === "rectangle" &&
        getFormMeta(el)?.part.startsWith("btn-")
    )
    .sort((a, b) => a.x - b.x);
  const footerButtonLabels = footerButtons.map((button) => {
    const text = findBoundTextForContainer(formElements, button);
    const value = String(text?.originalText ?? text?.text ?? "").trim();
    if (value) return value;
    return getFormMeta(button)?.part === "btn-confirm" ? "确认" : "关闭";
  });
  const buttonLayouts = getButtonLayout(
    { x: startX, y: startY, width: formWidth, height: nextHeight },
    footerButtonLabels,
    footerY
  );

  const updated = new Map<string, AnyElement>();
  const created: AnyElement[] = [];

  const createFieldPair = (index: number, labelText: string) => {
    const row = Math.floor(index / COLUMN_COUNT);
    const col = index % COLUMN_COUNT;
    const labelW = Math.min(
      estimateLabelWidth(labelText || " "),
      columnWidth - FIELD_GAP - 40
    );
    const inputWidth = Math.max(40, columnWidth - labelW - FIELD_GAP);
    const columnX = startX + PADDING_X + col * (columnWidth + COLUMN_GAP);
    const y = fieldsTop + row * rowStride;
    const inputX = columnX + labelW + FIELD_GAP;
    const fieldType = nextTypes[index] ?? DEFAULT_FORM_FIELD_TYPE;
    const style = controlStyleForType(fieldType);

    const skeletons: NonNullable<FormSkeleton> = [
      {
        type: "text",
        x: columnX,
        y: y + 5,
        text: labelText || " ",
        fontSize: LABEL_FONT_SIZE,
        strokeColor: STROKE,
        customData: {
          isForm: true,
          formId,
          part: `label-${index + 1}`,
          fieldIndex: index,
        },
      },
      rect({
        x: inputX,
        y,
        width: inputWidth,
        height: INPUT_HEIGHT,
        backgroundColor: style.backgroundColor,
        strokeStyle: style.strokeStyle,
        customData: {
          isForm: true,
          formId,
          part: `input-${index + 1}`,
          isFormInput: true,
          fieldIndex: index,
          fieldType,
        },
      }),
    ];

    const converted = convertToExcalidrawElements(skeletons, {
      regenerateIds: true,
    }).map((el) => ({
      ...el,
      groupIds: [groupId],
    })) as AnyElement[];

    for (const el of converted) {
      created.push(el);
    }
  };

  nextLabels.forEach((labelText, index) => {
    const row = Math.floor(index / COLUMN_COUNT);
    const col = index % COLUMN_COUNT;
    const labelW = Math.min(
      estimateLabelWidth(labelText || " "),
      columnWidth - FIELD_GAP - 40
    );
    const inputWidth = Math.max(40, columnWidth - labelW - FIELD_GAP);
    const columnX = startX + PADDING_X + col * (columnWidth + COLUMN_GAP);
    const y = fieldsTop + row * rowStride;
    const inputX = columnX + labelW + FIELD_GAP;

    const labelEl = existingLabels.get(index);
    const inputEl = existingInputs.get(index);
    const fieldType = nextTypes[index] ?? DEFAULT_FORM_FIELD_TYPE;
    const style = controlStyleForType(fieldType);

    if (labelEl && inputEl) {
      updated.set(
        labelEl.id,
        bump({
          ...labelEl,
          x: columnX,
          y: y + 5,
          text: labelText || " ",
          originalText: labelText || " ",
          width: labelW,
          height: Math.ceil(LABEL_FONT_SIZE * 1.3),
          customData: {
            ...labelEl.customData,
            isForm: true,
            formId,
            part: `label-${index + 1}`,
            fieldIndex: index,
          },
          groupIds: [groupId],
        })
      );
      updated.set(
        inputEl.id,
        bump({
          ...inputEl,
          x: inputX,
          y,
          width: inputWidth,
          height: INPUT_HEIGHT,
          backgroundColor: style.backgroundColor,
          strokeStyle: style.strokeStyle,
          customData: {
            ...inputEl.customData,
            isForm: true,
            formId,
            part: `input-${index + 1}`,
            isFormInput: true,
            fieldIndex: index,
            fieldType,
          },
          groupIds: [groupId],
        })
      );
    } else {
      createFieldPair(index, labelText);
    }
  });

  for (let index = nextLabels.length; index < oldCount; index++) {
    const labelEl = existingLabels.get(index);
    const inputEl = existingInputs.get(index);
    const affordanceEl = existingAffordances.get(index);
    const affordanceIconEl = existingAffordanceIcons.get(index);
    if (labelEl) {
      updated.set(labelEl.id, bump({ ...labelEl, isDeleted: true }));
    }
    if (inputEl) {
      updated.set(inputEl.id, bump({ ...inputEl, isDeleted: true }));
    }
    if (affordanceEl) {
      updated.set(affordanceEl.id, bump({ ...affordanceEl, isDeleted: true }));
    }
    if (affordanceIconEl) {
      updated.set(
        affordanceIconEl.id,
        bump({ ...affordanceIconEl, isDeleted: true })
      );
    }
  }

  // Grow the frame only when more rows are needed. Footer geometry is synced
  // below on every field update so older fixed-width buttons are repaired.
  const heightChanged = Math.abs((frame.height || 0) - nextHeight) >= 0.5;
  if (needsMoreRows && heightChanged) {
    updated.set(frame.id, bump({ ...frame, height: nextHeight }));
  }

  // Keep button geometry synchronized even when an older saved form still has
  // the historical fixed width. The footer Y remains unchanged when the form
  // height does not grow.
  if (footerButtons.length > 0) {
    footerButtons.forEach((button, index) => {
      const layout = buttonLayouts[index];
      if (!layout) return;
      updated.set(
        button.id,
        bump({
          ...button,
          x: layout.x,
          y: layout.y,
          width: layout.width,
          height: layout.height,
        })
      );
      const text = findBoundTextForContainer(formElements, button);
      if (!text) return;
      const textWidth = estimateTextWidth(layout.label, BUTTON_FONT_SIZE);
      updated.set(
        text.id,
        bump({
          ...text,
          width: textWidth,
          x: layout.x + (layout.width - textWidth) / 2,
          y: layout.y + (layout.height - (text.height || BUTTON_FONT_SIZE)) / 2,
        })
      );
    });
  }

  const next = elements.map((el) => updated.get(el.id) ?? el);
  const withCreated = [...next, ...created];
  // Persist normalized types and refresh affordance glyphs after layout sync.
  return applyFormFieldControlStyles(withCreated, formId, nextTypes);
}

export function FormIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      role="img"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="2.5" width="14" height="15" rx="1.5" strokeWidth="1.25" />
      <path d="M5.5 6.25h9" strokeWidth="1.25" />
      <path d="M5.5 9.25h2M5.5 13h2" strokeWidth="1.25" />
      <rect x="8.75" y="8" width="5.75" height="2.5" rx="0.6" strokeWidth="1.1" />
      <rect x="8.75" y="11.75" width="5.75" height="2.5" rx="0.6" strokeWidth="1.1" />
    </svg>
  );
}
