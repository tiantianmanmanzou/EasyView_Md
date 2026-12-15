import { useEffect, useRef, useState } from "react";
import {
  CaptureUpdateAction,
  sceneCoordsToViewportCoords,
} from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import {
  DEFAULT_TABLE_HEADERS,
  DEFAULT_TABLE_PAGE_TITLE,
  findSelectedTableId,
  getActionButtonLines,
  getFieldColumnCount,
  getTableCellData,
  getTableComponentBounds,
  getTableHeaderLines,
  getTableSearchableHeaderIndices,
  getTableVisibleHeaderIndices,
  getTablePageTitle,
  getToolbarButtonLines,
  hasToolbarButtonElements,
  isDataTable,
  syncActionButtonsFromLines,
  syncTableHeadersFromLines,
  syncTableSearchableHeaderIndices,
  syncTableVisibleHeaderIndices,
  syncTableColumnWidths,
  syncTablePageTitle,
  syncToolbarButtonsFromLines,
  syncTableChromeWidth,
} from "../table.tsx";
import { isMultiComponentGroupSelected } from "../componentInfo/ComponentInfoPanel.tsx";
import { getComponentPanelCollapsed } from "../componentPanelState.ts";

function padHeaderLines(lines: string[], cols: number) {
  const next = [...lines];
  while (next.length < cols) {
    next.push(DEFAULT_TABLE_HEADERS[next.length] ?? `字段${next.length + 1}`);
  }
  return next;
}

function defaultHeaderLines(cols: number) {
  return Array.from(
    { length: Math.max(cols, 1) },
    (_, c) => DEFAULT_TABLE_HEADERS[c] ?? `字段${c + 1}`
  );
}

function resolvePanelHeaderLines(
  elements: readonly any[],
  tableId: string,
  cols: number
) {
  const stored = getTableHeaderLines(elements, tableId);
  if (stored.some((line) => line.trim().length > 0)) {
    return padHeaderLines(stored, cols);
  }
  return defaultHeaderLines(cols);
}

function keepTableSelected(
  excalidrawAPI: ExcalidrawImperativeAPI,
  next: any[],
  tableId: string
) {
  const groupId = next.find((el) => {
    const data = getTableCellData(el as any);
    return data?.tableId === tableId && !el.isDeleted;
  }) as { groupIds?: string[] } | undefined;
  const gid = groupId?.groupIds?.[0];
  const selectedElementIds: Record<string, true> = {};
  for (const el of next) {
    if (el.isDeleted) continue;
    const data = getTableCellData(el as any);
    const chrome = (el as any).customData;
    const inTable =
      data?.tableId === tableId ||
      (chrome?.isTableChrome === true && chrome.tableId === tableId) ||
      (chrome?.isTableActionButton === true && chrome.tableId === tableId) ||
      (chrome?.isTablePageTitle === true && chrome.tableId === tableId);
    if (inTable || (gid && (el as any).groupIds?.includes(gid))) {
      selectedElementIds[el.id] = true;
    }
  }
  excalidrawAPI.updateScene({
    elements: next as any,
    appState: {
      selectedElementIds,
      selectedGroupIds: gid ? { [gid]: true } : {},
    },
    captureUpdate: CaptureUpdateAction.EVENTUALLY,
  });
}

function ColumnDisplayIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
      <rect x="2" y="3" width="12" height="10" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2 6h12M6 3v10M10 3v10" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

function SearchConditionIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
      <circle cx="7" cy="7" r="4" stroke="currentColor" strokeWidth="1.5" />
      <path d="m10 10 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function TableSidePanels({
  excalidrawAPI,
}: {
  excalidrawAPI: ExcalidrawImperativeAPI | undefined;
}) {
  const [tableId, setTableId] = useState<string | null>(null);
  const [showPageTitlePanel, setShowPageTitlePanel] = useState(true);
  const [collapsed, setCollapsed] = useState(false);
  const [headerText, setHeaderText] = useState("");
  const [searchableHeaderIndices, setSearchableHeaderIndices] = useState<
    number[]
  >([]);
  const [visibleHeaderIndices, setVisibleHeaderIndices] = useState<number[]>(
    []
  );
  const [buttonText, setButtonText] = useState("");
  const [toolbarText, setToolbarText] = useState("");
  const [pageTitleText, setPageTitleText] = useState(DEFAULT_TABLE_PAGE_TITLE);
  const [anchor, setAnchor] = useState<{
    left: number;
    top: number;
    height: number;
  } | null>(null);
  const headerFocusedRef = useRef(false);
  const buttonFocusedRef = useRef(false);
  const toolbarFocusedRef = useRef(false);
  const pageTitleFocusedRef = useRef(false);
  const applyingRef = useRef(false);
  const activeTableIdRef = useRef<string | null>(null);
  /** Always point apply* at the currently selected table. */
  const tableIdRef = useRef<string | null>(null);
  const headerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const visibleOptionsRef = useRef<HTMLDivElement | null>(null);
  const searchOptionsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!excalidrawAPI) return;

    const updateAnchor = (
      bounds: NonNullable<ReturnType<typeof getTableComponentBounds>>,
      wrapper: HTMLElement,
      appState: ReturnType<ExcalidrawImperativeAPI["getAppState"]>
    ) => {
      const wrapperRect = wrapper.getBoundingClientRect();
      const topRight = sceneCoordsToViewportCoords(
        { sceneX: bounds.x + bounds.width, sceneY: bounds.y },
        appState
      );
      const bottomRight = sceneCoordsToViewportCoords(
        {
          sceneX: bounds.x + bounds.width,
          sceneY: bounds.y + bounds.height,
        },
        appState
      );
      const gap = 12;
      const minHeight = 200;
      setAnchor({
        left: topRight.x - wrapperRect.left + gap,
        top: topRight.y - wrapperRect.top,
        height: Math.max(minHeight, bottomRight.y - topRight.y),
      });
    };

    const hydratePanelFromTable = (elements: any[], id: string) => {
      const headerLines = getTableHeaderLines(elements, id);
      const cols = Math.max(
        headerLines.length,
        getFieldColumnCount(elements, id),
        1
      );
      const nextHeaders = resolvePanelHeaderLines(elements, id, cols);
      const nextVisible = getTableVisibleHeaderIndices(elements, id);
      setHeaderText(nextHeaders.join("\n"));
      setSearchableHeaderIndices(
        getTableSearchableHeaderIndices(elements, id)
      );
      setVisibleHeaderIndices(
        nextVisible.length > 0
          ? nextVisible
          : nextHeaders.map((_, index) => index)
      );
      setButtonText(getActionButtonLines(elements, id).join("\n"));
      setToolbarText(getToolbarButtonLines(elements, id).join("\n"));
      setPageTitleText(getTablePageTitle(elements, id));
    };

    const clearPanelState = () => {
      setHeaderText("");
      setButtonText("");
      setToolbarText("");
      setPageTitleText(DEFAULT_TABLE_PAGE_TITLE);
      setSearchableHeaderIndices([]);
      setVisibleHeaderIndices([]);
      headerFocusedRef.current = false;
      buttonFocusedRef.current = false;
      toolbarFocusedRef.current = false;
      pageTitleFocusedRef.current = false;
      applyingRef.current = false;
    };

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
        setTableId(null);
        setAnchor(null);
        clearPanelState();
        activeTableIdRef.current = null;
        return;
      }
      const id = findSelectedTableId(elements, appState);
      setTableId(id);
      tableIdRef.current = id;

      if (!id) {
        setAnchor(null);
        setCollapsed(false);
        setShowPageTitlePanel(true);
        activeTableIdRef.current = null;
        clearPanelState();
        return;
      }

      setCollapsed(getComponentPanelCollapsed(elements, "table", id));
      setShowPageTitlePanel(!isDataTable(elements, id));

      const bounds = getTableComponentBounds(elements, id);
      const wrapper = document.querySelector(
        ".excalidraw-wrapper"
      ) as HTMLElement | null;
      if (!bounds || !wrapper) {
        setAnchor(null);
        return;
      }

      const switchedTable = activeTableIdRef.current !== id;
      if (switchedTable) {
        activeTableIdRef.current = id;
        // Drop stale focus/apply locks from the previous table so the
        // panels always reload this table's own defaults/fields.
        headerFocusedRef.current = false;
        buttonFocusedRef.current = false;
        toolbarFocusedRef.current = false;
        pageTitleFocusedRef.current = false;
        applyingRef.current = false;

        // Hydrate UI from the newly selected table before any scene write
        // that might return early — prevents previous-table cache bleed.
        hydratePanelFromTable(elements, id);
        updateAnchor(bounds, wrapper, appState);

        let normalized = syncTableColumnWidths(elements, id);
        const tableFrame = normalized.find((el) => {
          const chrome = el.customData;
          return (
            !el.isDeleted &&
            chrome?.isTableChrome === true &&
            chrome.tableId === id &&
            chrome.chromePart === "frame"
          );
        });
        // Legacy tables had three implicit search fields. Initialize the new
        // explicit configuration once so those old fields disappear too.
        if (!Array.isArray(tableFrame?.customData?.searchableHeaderIndices)) {
          const migrated = syncTableSearchableHeaderIndices(
            normalized,
            id,
            []
          );
          if (migrated) {
            normalized = migrated;
          }
        }
        // Persist headerLines + all-checked visible indices when missing
        // (older tables / freshly placed tables before metadata was written).
        if (
          !Array.isArray(tableFrame?.customData?.headerLines) ||
          !Array.isArray(tableFrame?.customData?.visibleHeaderIndices)
        ) {
          const cols = Math.max(
            getTableHeaderLines(normalized, id).length,
            getFieldColumnCount(normalized, id),
            1
          );
          const ensured = resolvePanelHeaderLines(normalized, id, cols);
          const withHeaders = syncTableHeadersFromLines(
            normalized,
            id,
            ensured
          );
          if (withHeaders) {
            normalized = withHeaders;
            hydratePanelFromTable(normalized, id);
          }
        }
        if (normalized !== elements) {
          applyingRef.current = true;
          keepTableSelected(excalidrawAPI, normalized, id);
          queueMicrotask(() => {
            applyingRef.current = false;
          });
          return;
        }
      }

      updateAnchor(bounds, wrapper, appState);

      if (applyingRef.current && !switchedTable) {
        return;
      }

      const isMutatingScene =
        !!appState.isResizing ||
        !!appState.isRotating ||
        !!appState.resizingElement ||
        !!appState.editingTextElement;
      if (!isMutatingScene) {
        const restored = syncTableChromeWidth(elements, id);
        if (restored !== elements) {
          applyingRef.current = true;
          keepTableSelected(excalidrawAPI, restored, id);
          queueMicrotask(() => {
            applyingRef.current = false;
          });
          return;
        }
      }

      if (switchedTable || !headerFocusedRef.current) {
        const headerLines = getTableHeaderLines(elements, id);
        const cols = Math.max(
          headerLines.length,
          getFieldColumnCount(elements, id),
          1
        );
        setHeaderText(resolvePanelHeaderLines(elements, id, cols).join("\n"));
      }
      const nextVisible = getTableVisibleHeaderIndices(elements, id);
      const headerCount = Math.max(
        getTableHeaderLines(elements, id).length,
        getFieldColumnCount(elements, id),
        1
      );
      setSearchableHeaderIndices(
        getTableSearchableHeaderIndices(elements, id)
      );
      setVisibleHeaderIndices(
        nextVisible.length > 0
          ? nextVisible
          : Array.from({ length: headerCount }, (_, index) => index)
      );
      if (switchedTable || !buttonFocusedRef.current) {
        setButtonText(getActionButtonLines(elements, id).join("\n"));
      }
      if (switchedTable || !toolbarFocusedRef.current) {
        const nextToolbar = getToolbarButtonLines(elements, id).join("\n");
        setToolbarText(nextToolbar);
        // Panel empty but leftover graphics remain → clear them.
        if (
          !nextToolbar.trim() &&
          hasToolbarButtonElements(elements, id) &&
          !applyingRef.current
        ) {
          applyingRef.current = true;
          const cleared = syncToolbarButtonsFromLines(elements, id, []);
          if (cleared) {
            keepTableSelected(excalidrawAPI, cleared, id);
          }
          queueMicrotask(() => {
            applyingRef.current = false;
          });
        }
      }
      if (switchedTable || !pageTitleFocusedRef.current) {
        setPageTitleText(getTablePageTitle(elements, id));
      }
    };

    syncFromScene();
    return excalidrawAPI.onChange(() => syncFromScene());
  }, [excalidrawAPI]);

  if (!excalidrawAPI || !tableId || !anchor || collapsed) {
    return null;
  }

  const syncHeaderScroll = (
    source: "headers" | "visible" | "search",
    scrollTop: number
  ) => {
    const targets = [
      ["headers", headerTextareaRef.current],
      ["visible", visibleOptionsRef.current],
      ["search", searchOptionsRef.current],
    ] as const;
    for (const [name, target] of targets) {
      if (name !== source && target && target.scrollTop !== scrollTop) {
        target.scrollTop = scrollTop;
      }
    }
  };

  const applyHeaderLines = (value: string) => {
    const targetId = tableIdRef.current;
    if (!targetId) return;
    setHeaderText(value);
    applyingRef.current = true;
    const elements = excalidrawAPI.getSceneElements() as any[];
    const next = syncTableHeadersFromLines(
      elements,
      targetId,
      value.split("\n")
    );
    if (next) {
      keepTableSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

  const applyButtonLines = (value: string) => {
    const targetId = tableIdRef.current;
    if (!targetId) return;
    setButtonText(value);
    applyingRef.current = true;
    const elements = excalidrawAPI.getSceneElements() as any[];
    const next = syncActionButtonsFromLines(
      elements,
      targetId,
      value.split("\n")
    );
    if (next) {
      keepTableSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

  const applySearchableHeader = (index: number, checked: boolean) => {
    const targetId = tableIdRef.current;
    if (!targetId) return;
    const elements = excalidrawAPI.getSceneElements() as any[];
    const current = getTableSearchableHeaderIndices(elements, targetId);
    const nextIndices = checked
      ? [...new Set([...current, index])].sort((a, b) => a - b)
      : current.filter((item) => item !== index);
    setSearchableHeaderIndices(nextIndices);
    applyingRef.current = true;
    const next = syncTableSearchableHeaderIndices(
      elements,
      targetId,
      nextIndices
    );
    if (next) {
      keepTableSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

  const applyVisibleHeader = (index: number, checked: boolean) => {
    const targetId = tableIdRef.current;
    if (!targetId) return;
    const elements = excalidrawAPI.getSceneElements() as any[];
    const current = getTableVisibleHeaderIndices(elements, targetId);
    const nextIndices = checked
      ? [...new Set([...current, index])].sort((a, b) => a - b)
      : current.filter((item) => item !== index);
    setVisibleHeaderIndices(nextIndices);
    applyingRef.current = true;
    const next = syncTableVisibleHeaderIndices(
      elements,
      targetId,
      nextIndices
    );
    if (next) {
      keepTableSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

  const applyToolbarLines = (value: string) => {
    const targetId = tableIdRef.current;
    if (!targetId) return;
    setToolbarText(value);
    applyingRef.current = true;
    const elements = excalidrawAPI.getSceneElements() as any[];
    // Empty / whitespace-only → remove all toolbar buttons.
    const lines = value.trim() ? value.split("\n") : [];
    const next = syncToolbarButtonsFromLines(elements, targetId, lines);
    if (next) {
      keepTableSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

  const applyPageTitle = (value: string) => {
    const targetId = tableIdRef.current;
    if (!targetId) return;
    const normalized = value.replace(/\r?\n/g, " ");
    setPageTitleText(normalized);
    applyingRef.current = true;
    const elements = excalidrawAPI.getSceneElements() as any[];
    const next = syncTablePageTitle(elements, targetId, normalized);
    if (next) {
      keepTableSelected(excalidrawAPI, next, targetId);
    }
    queueMicrotask(() => {
      applyingRef.current = false;
    });
  };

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
        className="table-header-panel table-header-panel--with-search"
        aria-label="表头编辑"
      >
        <div className="table-header-panel__title table-header-panel__title--with-options">
          <span>表头</span>
          <div
            className="table-header-panel__option-icon"
            title="在列表表头显示"
          >
            <ColumnDisplayIcon />
          </div>
          <div
            className="table-header-panel__option-icon"
            title="作为搜索条件"
          >
            <SearchConditionIcon />
          </div>
        </div>
        <div className="table-header-panel__body">
          <textarea
            className="table-header-panel__textarea"
            ref={headerTextareaRef}
            value={headerText}
            wrap="off"
            spellCheck={false}
            onFocus={() => {
              headerFocusedRef.current = true;
            }}
            onBlur={() => {
              headerFocusedRef.current = false;
              const elements = excalidrawAPI.getSceneElements() as any[];
              const lines = getTableHeaderLines(elements, tableId);
              const cols = Math.max(
                lines.length,
                getFieldColumnCount(elements, tableId),
                1
              );
              setHeaderText(
                resolvePanelHeaderLines(elements, tableId, cols).join("\n")
              );
            }}
            onChange={(event) => applyHeaderLines(event.target.value)}
            onScroll={(event) =>
              syncHeaderScroll("headers", event.currentTarget.scrollTop)
            }
            onPointerDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
          />
          <div
            className="table-header-panel__option-column"
            aria-label="列表表头显示"
            ref={visibleOptionsRef}
            onScroll={(event) =>
              syncHeaderScroll("visible", event.currentTarget.scrollTop)
            }
            onWheel={(event) => event.stopPropagation()}
          >
            {headerText.split(/\r?\n/).map((line, index) => (
              <label
                className="table-header-panel__option-row"
                key={`visible-${index}`}
                title={`在列表表头显示“${line || `字段${index + 1}`}”`}
              >
                <input
                  type="checkbox"
                  checked={visibleHeaderIndices.includes(index)}
                  aria-label={`在列表表头显示${line || `字段${index + 1}`}`}
                  onChange={(event) =>
                    applyVisibleHeader(index, event.target.checked)
                  }
                  onPointerDown={(event) => event.stopPropagation()}
                />
              </label>
            ))}
          </div>
          <div
            className="table-header-panel__option-column"
            aria-label="搜索条件"
            ref={searchOptionsRef}
            onScroll={(event) =>
              syncHeaderScroll("search", event.currentTarget.scrollTop)
            }
            onWheel={(event) => event.stopPropagation()}
          >
            {headerText.split(/\r?\n/).map((line, index) => (
              <label
                className="table-header-panel__option-row"
                key={`search-${index}`}
                title={`将“${line || `字段${index + 1}`}”作为搜索条件`}
              >
                <input
                  type="checkbox"
                  checked={searchableHeaderIndices.includes(index)}
                  aria-label={`将${line || `字段${index + 1}`}作为搜索条件`}
                  onChange={(event) =>
                    applySearchableHeader(index, event.target.checked)
                  }
                  onPointerDown={(event) => event.stopPropagation()}
                />
              </label>
            ))}
          </div>
        </div>
      </aside>

      <aside className="table-header-panel" aria-label="操作栏按钮编辑">
        <div className="table-header-panel__title">操作栏按钮</div>
          <textarea
            className="table-header-panel__textarea"
            value={buttonText}
            wrap="off"
            spellCheck={false}
          onFocus={() => {
            buttonFocusedRef.current = true;
          }}
          onBlur={() => {
            buttonFocusedRef.current = false;
            const elements = excalidrawAPI.getSceneElements() as any[];
            setButtonText(getActionButtonLines(elements, tableId).join("\n"));
          }}
          onChange={(event) => applyButtonLines(event.target.value)}
          onPointerDown={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
        />
      </aside>

      <aside className="table-header-panel" aria-label="页面按钮编辑">
        <div className="table-header-panel__title">页面按钮</div>
          <textarea
            className="table-header-panel__textarea"
            value={toolbarText}
            wrap="off"
            spellCheck={false}
          onFocus={() => {
            toolbarFocusedRef.current = true;
          }}
          onBlur={() => {
            toolbarFocusedRef.current = false;
            const elements = excalidrawAPI.getSceneElements() as any[];
            const lines = getToolbarButtonLines(elements, tableId);
            setToolbarText(lines.join("\n"));
            if (
              lines.length === 0 &&
              hasToolbarButtonElements(elements, tableId)
            ) {
              applyToolbarLines("");
            }
          }}
          onChange={(event) => applyToolbarLines(event.target.value)}
          onPointerDown={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
        />
      </aside>

      {showPageTitlePanel && (
        <aside className="table-header-panel" aria-label="页面标题编辑">
          <div className="table-header-panel__title">页面标题</div>
          <textarea
            className="table-header-panel__textarea"
            value={pageTitleText}
            wrap="off"
            spellCheck={false}
            onFocus={() => {
              pageTitleFocusedRef.current = true;
            }}
            onBlur={() => {
              pageTitleFocusedRef.current = false;
              const elements = excalidrawAPI.getSceneElements() as any[];
              setPageTitleText(getTablePageTitle(elements, tableId));
            }}
            onChange={(event) => applyPageTitle(event.target.value)}
            onPointerDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
          />
        </aside>
      )}
    </div>
  );
}
