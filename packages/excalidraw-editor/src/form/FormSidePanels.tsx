import { useEffect, useRef, useState } from "react";
import {
  CaptureUpdateAction,
  sceneCoordsToViewportCoords,
} from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import {
  DEFAULT_FORM_FIELDS,
  DEFAULT_FORM_FIELD_TYPE,
  FORM_FIELD_TYPE_OPTIONS,
  findSelectedFormId,
  getFormButtonLines,
  getFormComponentBounds,
  getFormFieldLines,
  getFormFieldTypes,
  getFormTitle,
  getFormUploadIconBinaryFile,
  normalizeFormFieldTypes,
  syncFormFieldsFromLines,
  syncFormFieldTypes,
  syncFormButtonsFromLines,
  syncFormTitle,
  type FormFieldType,
} from "../form.tsx";
import { isMultiComponentGroupSelected } from "../componentInfo/ComponentInfoPanel.tsx";
import { getComponentPanelCollapsed } from "../componentPanelState.ts";

function padFieldLines(lines: string[], count: number) {
  const next = [...lines];
  while (next.length < count) {
    next.push("");
  }
  return next;
}

function ensureUploadIconFile(excalidrawAPI: ExcalidrawImperativeAPI) {
  const file = getFormUploadIconBinaryFile();
  const existing = excalidrawAPI.getFiles()?.[file.id as keyof ReturnType<
    ExcalidrawImperativeAPI["getFiles"]
  >];
  if (existing?.dataURL) {
    return;
  }
  excalidrawAPI.addFiles([
    {
      id: file.id as any,
      mimeType: file.mimeType as any,
      dataURL: file.dataURL as any,
      created: file.created,
    },
  ]);
}

function keepFormSelected(
  excalidrawAPI: ExcalidrawImperativeAPI,
  next: any[],
  formId: string
) {
  ensureUploadIconFile(excalidrawAPI);
  const groupId = next.find((el) => {
    const data = (el as any).customData;
    return (
      data?.isForm === true && data.formId === formId && !el.isDeleted
    );
  }) as { groupIds?: string[] } | undefined;
  const gid = groupId?.groupIds?.[0];
  const selectedElementIds: Record<string, true> = {};
  for (const el of next) {
    if (el.isDeleted) continue;
    const data = (el as any).customData;
    if (data?.isForm === true && data.formId === formId) {
      selectedElementIds[el.id] = true;
    }
  }
  excalidrawAPI.updateScene({
    elements: next,
    appState: {
      selectedElementIds,
      selectedGroupIds: gid ? { [gid]: true } : {},
      editingGroupId: null,
    },
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}

export function FormSidePanels({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [formId, setFormId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [fieldText, setFieldText] = useState(DEFAULT_FORM_FIELDS.join("\n"));
  const [fieldTypes, setFieldTypes] = useState<FormFieldType[]>(
    DEFAULT_FORM_FIELDS.map(() => DEFAULT_FORM_FIELD_TYPE)
  );
  const [titleText, setTitleText] = useState("表单");
  const [buttonText, setButtonText] = useState("关闭\n确认");
  const [anchor, setAnchor] = useState<{
    left: number;
    top: number;
    height: number;
  } | null>(null);
  const fieldFocusedRef = useRef(false);
  const titleFocusedRef = useRef(false);
  const buttonFocusedRef = useRef(false);
  const applyingRef = useRef(false);
  const minFieldsRef = useRef(1);
  const activeFormIdRef = useRef<string | null>(null);
  const formIdRef = useRef<string | null>(null);
  const fieldTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fieldTypeColumnRef = useRef<HTMLDivElement | null>(null);
  const syncingScrollRef = useRef(false);

  useEffect(() => {
    if (!excalidrawAPI) return;

    const syncFromScene = () => {
      const elements = excalidrawAPI.getSceneElements() as any[];
      const appState = excalidrawAPI.getAppState();
      if (
        isMultiComponentGroupSelected(
          elements,
          appState.selectedGroupIds,
          appState.editingGroupId
        )
      ) {
        setFormId(null);
        setAnchor(null);
        return;
      }
      const id = findSelectedFormId(elements, appState);
      setFormId(id);
      formIdRef.current = id;

      if (!id) {
        setAnchor(null);
        setCollapsed(false);
        activeFormIdRef.current = null;
        fieldFocusedRef.current = false;
        titleFocusedRef.current = false;
        buttonFocusedRef.current = false;
        return;
      }

      setCollapsed(getComponentPanelCollapsed(elements, "form", id));
      const bounds = getFormComponentBounds(elements, id);
      const wrapper = document.querySelector(
        ".excalidraw-wrapper"
      ) as HTMLElement | null;
      if (!bounds || !wrapper) {
        setAnchor(null);
        return;
      }

      const fieldLines = getFormFieldLines(elements, id);
      const fieldCount = Math.max(fieldLines.length, 1);
      const switchedForm = activeFormIdRef.current !== id;
      if (switchedForm) {
        activeFormIdRef.current = id;
        minFieldsRef.current = fieldCount;
        fieldFocusedRef.current = false;
        titleFocusedRef.current = false;
        buttonFocusedRef.current = false;
        applyingRef.current = false;
      }

      const wrapperRect = wrapper.getBoundingClientRect();
      const topRight = sceneCoordsToViewportCoords(
        { sceneX: bounds.x + bounds.width, sceneY: bounds.y },
        appState
      );
      const bottomRight = sceneCoordsToViewportCoords(
        { sceneX: bounds.x + bounds.width, sceneY: bounds.y + bounds.height },
        appState
      );
      const gap = 12;
      const minHeight = 200;
      setAnchor({
        left: topRight.x - wrapperRect.left + gap,
        top: topRight.y - wrapperRect.top,
        height: Math.max(minHeight, bottomRight.y - topRight.y),
      });

      if (applyingRef.current && !switchedForm) {
        return;
      }

      if (switchedForm || !fieldFocusedRef.current) {
        const padded = padFieldLines(
          fieldLines,
          Math.max(fieldCount, minFieldsRef.current)
        );
        setFieldText(padded.join("\n"));
        setFieldTypes(
          normalizeFormFieldTypes(getFormFieldTypes(elements, id), padded.length)
        );
      }
      if (switchedForm || !titleFocusedRef.current) {
        setTitleText(getFormTitle(elements, id));
      }
      if (switchedForm || !buttonFocusedRef.current) {
        setButtonText(getFormButtonLines(elements, id).join("\n"));
      }
    };

    syncFromScene();
    return excalidrawAPI.onChange(() => syncFromScene());
  }, [excalidrawAPI]);

  if (!excalidrawAPI || !formId || !anchor || collapsed) {
    return null;
  }

  const syncFieldScroll = (
    source: "fields" | "types",
    scrollTop: number
  ) => {
    if (syncingScrollRef.current) {
      return;
    }
    syncingScrollRef.current = true;
    if (source !== "fields" && fieldTextareaRef.current) {
      fieldTextareaRef.current.scrollTop = scrollTop;
    }
    if (source !== "types" && fieldTypeColumnRef.current) {
      fieldTypeColumnRef.current.scrollTop = scrollTop;
    }
    requestAnimationFrame(() => {
      syncingScrollRef.current = false;
    });
  };

  const applyFieldLines = (value: string) => {
    const targetId = formIdRef.current;
    if (!targetId) return;
    const lines = value.split("\n");
    setFieldText(value);
    setFieldTypes((current) => normalizeFormFieldTypes(current, lines.length));
    applyingRef.current = true;
    const elements = excalidrawAPI.getSceneElements() as any[];
    const next = syncFormFieldsFromLines(elements, targetId, lines);
    if (next) {
      keepFormSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

  const applyFieldType = (index: number, type: FormFieldType) => {
    const targetId = formIdRef.current;
    if (!targetId) return;
    const nextTypes = [...fieldTypes];
    while (nextTypes.length <= index) {
      nextTypes.push(DEFAULT_FORM_FIELD_TYPE);
    }
    nextTypes[index] = type;
    setFieldTypes(nextTypes);
    applyingRef.current = true;
    const next = syncFormFieldTypes(
      excalidrawAPI.getSceneElements() as any[],
      targetId,
      nextTypes
    );
    if (next) {
      keepFormSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

  const applyTitle = (value: string) => {
    const targetId = formIdRef.current;
    if (!targetId) return;
    const normalized = value.replace(/\r?\n/g, " ");
    setTitleText(normalized);
    applyingRef.current = true;
    const elements = excalidrawAPI.getSceneElements() as any[];
    const next = syncFormTitle(elements, targetId, normalized);
    if (next) {
      keepFormSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

  const applyButtonLines = (value: string) => {
    const targetId = formIdRef.current;
    if (!targetId) return;
    setButtonText(value);
    applyingRef.current = true;
    const next = syncFormButtonsFromLines(
      excalidrawAPI.getSceneElements() as any[],
      targetId,
      value.split("\n")
    );
    if (next) {
      keepFormSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

  const fieldLines = fieldText.split(/\r?\n/);

  return (
    <div
      className="table-side-panels"
      style={{
        left: anchor.left,
        top: anchor.top,
        height: anchor.height,
      }}
    >
      <aside
        className="table-header-panel table-header-panel--with-field-type"
        aria-label="表单字段编辑"
      >
        <div className="table-header-panel__title table-header-panel__title--with-options table-header-panel__title--field-type">
          <span>字段</span>
          <span className="table-header-panel__type-heading">类型</span>
        </div>
        <div className="table-header-panel__body table-header-panel__body--field-type">
          <textarea
            className="table-header-panel__textarea"
            ref={fieldTextareaRef}
            value={fieldText}
            spellCheck={false}
            wrap="off"
            onFocus={() => {
              fieldFocusedRef.current = true;
            }}
            onBlur={() => {
              fieldFocusedRef.current = false;
              const elements = excalidrawAPI.getSceneElements() as any[];
              const lines = getFormFieldLines(elements, formId);
              const padded = padFieldLines(
                lines,
                Math.max(lines.length, minFieldsRef.current)
              );
              setFieldText(padded.join("\n"));
              setFieldTypes(
                normalizeFormFieldTypes(
                  getFormFieldTypes(elements, formId),
                  padded.length
                )
              );
            }}
            onChange={(event) => applyFieldLines(event.target.value)}
            onScroll={(event) =>
              syncFieldScroll("fields", event.currentTarget.scrollTop)
            }
            onPointerDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
          />
          <div
            className="table-header-panel__option-column table-header-panel__option-column--field-type"
            aria-label="字段类型"
            ref={fieldTypeColumnRef}
            onScroll={(event) =>
              syncFieldScroll("types", event.currentTarget.scrollTop)
            }
            onWheel={(event) => event.stopPropagation()}
          >
            {fieldLines.map((line, index) => (
              <label
                className="table-header-panel__option-row table-header-panel__option-row--field-type"
                key={`field-type-${index}`}
                title={`设置“${line || `字段${index + 1}`}”的控件类型`}
              >
                <select
                  className="table-header-panel__type-select"
                  value={fieldTypes[index] ?? DEFAULT_FORM_FIELD_TYPE}
                  aria-label={`${line || `字段${index + 1}`}类型`}
                  onChange={(event) =>
                    applyFieldType(
                      index,
                      event.target.value as FormFieldType
                    )
                  }
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  {FORM_FIELD_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </div>
      </aside>

      <aside className="table-header-panel" aria-label="表单标题编辑">
        <div className="table-header-panel__title">标题</div>
        <textarea
          className="table-header-panel__textarea"
          value={titleText}
          spellCheck={false}
          wrap="off"
          onFocus={() => {
            titleFocusedRef.current = true;
          }}
          onBlur={() => {
            titleFocusedRef.current = false;
            const elements = excalidrawAPI.getSceneElements() as any[];
            setTitleText(getFormTitle(elements, formId));
          }}
          onChange={(event) => applyTitle(event.target.value)}
          onPointerDown={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
        />
      </aside>

      <aside className="table-header-panel" aria-label="表单按钮编辑">
        <div className="table-header-panel__title">表单按钮</div>
        <textarea
          className="table-header-panel__textarea"
          value={buttonText}
          spellCheck={false}
          wrap="off"
          onFocus={() => {
            buttonFocusedRef.current = true;
          }}
          onBlur={() => {
            buttonFocusedRef.current = false;
            const elements = excalidrawAPI.getSceneElements() as any[];
            setButtonText(getFormButtonLines(elements, formId).join("\n"));
          }}
          onChange={(event) => applyButtonLines(event.target.value)}
          onPointerDown={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
        />
      </aside>
    </div>
  );
}
