// i18n-ignore-file — toolbar chrome labels stay in product Chinese until editor i18n lands.
import { useEffect, useState, useRef } from "react";
import {
  CaptureUpdateAction,
  Excalidraw,
  THEME,
  viewportCoordsToSceneCoords,
} from "@excalidraw/excalidraw";

import "./styles.css";
import {
  AppState,
  BinaryFiles,
  ExcalidrawImperativeAPI,
  ExcalidrawInitialDataState,
} from "@excalidraw/excalidraw/types";
import {
  findTableCellAt,
  getTableCellData,
  TABLE_CELL_FONT_SIZE,
} from "./table.tsx";
import { TextBoxRichLayer } from "./textBox/TextBoxRichLayer.tsx";
import { ConnectionPorts } from "./connectionPorts.tsx";
import { CUSTOM_TOOLS } from "./tools/registry.ts";
import { TableSidePanels } from "./table/TableSidePanels.tsx";
import { TableActionsBar } from "./table/TableActionsBar.tsx";
import { FormSidePanels } from "./form/FormSidePanels.tsx";
import { ContainerMembershipInfo } from "./container/ContainerMembershipInfo.tsx";
import { ComponentInfoPanel, GroupNameLabels } from "./componentInfo/ComponentInfoPanel.tsx";
import { ImageLightbox } from "./ImageLightbox.tsx";
import { remapDuplicatedComponentIds } from "./componentDuplication.ts";

const IS_MAC =
  typeof navigator !== "undefined" &&
  (/Mac|iPhone|iPad|iPod/.test(navigator.platform) ||
    navigator.userAgent.includes("Mac"));

/** Left-hand friendly on Mac: Option+1 / Option+2 */
const LEFT_TOOLBAR_SHORTCUT = IS_MAC ? "⌥1" : "Alt+1";
const PROPS_PANEL_SHORTCUT = IS_MAC ? "⌥2" : "Alt+2";

function isEditableKeyboardTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable || target.closest("[contenteditable='true']")) {
    return true;
  }
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/** Theme is driven exclusively by host props ('light' | 'dark'). No body-class detection. */
function useTheme(initialThemeConfig: string) {
  const [themeConfig, setThemeConfig] = useState(initialThemeConfig);
  const theme =
    themeConfig === "dark" ? THEME.DARK : THEME.LIGHT;
  return { theme, setThemeConfig };
}

function LeftToolbarToggle({
  expanded,
  onToggle,
}: {
  expanded: boolean;
  onToggle: () => void;
}) {
  const label = expanded
    ? `收起左侧工具栏 (${LEFT_TOOLBAR_SHORTCUT})`
    : `展开左侧工具栏 (${LEFT_TOOLBAR_SHORTCUT})`;
  return (
    <button
      type="button"
      className={[
        "left-toolbar-toggle",
        "native-toolbar-control",
        expanded
          ? "left-toolbar-toggle--collapse"
          : "left-toolbar-toggle--expand",
      ].join(" ")}
      title={label}
      aria-label={label}
      aria-expanded={expanded}
      onClick={onToggle}
    >
      <svg
        className="left-toolbar-toggle__icon"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path
          d={expanded ? "M14.5 5.5 8 12l6.5 6.5" : "m9.5 5.5 6.5 6.5-6.5 6.5"}
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

function LeftToolbarExpandButton({ onExpand }: { onExpand: () => void }) {
  const label = `向右展开左侧工具栏 (${LEFT_TOOLBAR_SHORTCUT})`;
  return (
    <button
      type="button"
      className="left-toolbar-edge-expand"
      title={label}
      aria-label={label}
      onClick={onExpand}
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="m9.5 5.5 6.5 6.5-6.5 6.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

function PropsPanelChevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={direction === "left" ? "M14.5 5.5 8 12l6.5 6.5" : "m9.5 5.5 6.5 6.5-6.5 6.5"} />
    </svg>
  );
}

function PropsPanelCollapseButton({ onCollapse }: { onCollapse: () => void }) {
  const label = `向右收起属性面板 (${PROPS_PANEL_SHORTCUT})`;
  return (
    <button
      type="button"
      className="props-panel-collapse"
      title={label}
      aria-label={label}
      onClick={onCollapse}
    >
      <PropsPanelChevron direction="right" />
    </button>
  );
}

function PropsPanelExpandButton({ onExpand }: { onExpand: () => void }) {
  const label = `向左展开属性面板 (${PROPS_PANEL_SHORTCUT})`;
  return (
    <button
      type="button"
      className="props-panel-expand"
      title={label}
      aria-label={label}
      onClick={onExpand}
    >
      <PropsPanelChevron direction="left" />
    </button>
  );
}

export default function App(props: {
  initialData?: ExcalidrawInitialDataState;
  name: string;
  theme: string;
  langCode: string;
  viewModeEnabled: boolean;
  imageParams: {
    exportBackground: boolean;
    exportWithDarkMode: boolean;
    exportScale: 1 | 2 | 3;
  };
  dirty: boolean;
  onChange: (
    elements: readonly any[],
    appState: Partial<AppState>,
    files?: BinaryFiles
  ) => void;
  onLinkOpen?: (url: string) => void;
  onError?: (message: string) => void;
  onApiReady?: (api: ExcalidrawImperativeAPI) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [excalidrawAPI, setExcalidrawAPI] = useState<ExcalidrawImperativeAPI>();
  const { theme, setThemeConfig } = useTheme(props.theme);
  const [imageParams, setImageParams] = useState(props.imageParams);
  const [langCode, setLangCode] = useState(props.langCode);

  // Drive theme / lang / imageParams from props (host-controlled)
  useEffect(() => {
    setThemeConfig(props.theme);
  }, [props.theme]);
  useEffect(() => {
    setLangCode(props.langCode);
  }, [props.langCode]);
  useEffect(() => {
    setImageParams(props.imageParams);
  }, [props.imageParams]);
  const [propsPanelExpanded, setPropsPanelExpanded] = useState(false);
  const [hasCanvasSelection, setHasCanvasSelection] = useState(false);
  const propsPanelPrefRef = useRef<boolean | null>(
    (() => {
      try {
        const stored = localStorage.getItem("excalidraw.propsPanelUserPref");
        if (stored === null) {
          return null;
        }
        return stored !== "0";
      } catch {
        return null;
      }
    })(),
  );
  const hadCanvasSelectionRef = useRef(false);
  const [leftToolbarExpanded, setLeftToolbarExpanded] = useState(() => {
    try {
      return localStorage.getItem("excalidraw.leftToolbarExpanded") !== "0";
    } catch {
      return true;
    }
  });
  const pendingTextEditRef = useRef<{
    clientX: number;
    clientY: number;
    cellId: string;
  } | null>(null);
  const synthesizingDblClickRef = useRef(false);

  useEffect(() => {
    if (!props.dirty) {
      return;
    }
    if (props.initialData) {
      const { elements, appState, files } = props.initialData;
      props.onChange(elements || [], appState || {}, files);
    } else {
      props.onChange([], { viewBackgroundColor: "#ffffff" }, {});
    }
  }, []);

  // Notify host when API is ready
  useEffect(() => {
    if (excalidrawAPI && props.onApiReady) {
      props.onApiReady(excalidrawAPI);
    }
  }, [excalidrawAPI]);



  // After double-click enters table group edit, immediately open cell text editor.
  // Also force default cell font size to Excalidraw "S" (12).
  useEffect(() => {
    if (!excalidrawAPI) return;

    const preferSmallFontForTableCell = () => {
      if (
        excalidrawAPI.getAppState().currentItemFontSize === TABLE_CELL_FONT_SIZE
      ) {
        return;
      }
      excalidrawAPI.updateScene({
        appState: { currentItemFontSize: TABLE_CELL_FONT_SIZE },
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
    };

    const onDblClickCapture = (event: Event) => {
      if (synthesizingDblClickRef.current) {
        return;
      }
      if (!(event instanceof MouseEvent)) {
        return;
      }

      const appState = excalidrawAPI.getAppState();
      if (appState.editingTextElement || appState.viewModeEnabled) {
        return;
      }

      const { x, y } = viewportCoordsToSceneCoords(
        { clientX: event.clientX, clientY: event.clientY },
        appState
      );
      const hit = findTableCellAt(
        excalidrawAPI.getSceneElements() as any[],
        x,
        y
      );
      if (!hit) {
        pendingTextEditRef.current = null;
        return;
      }

      preferSmallFontForTableCell();

      // Already inside a group: Excalidraw will open the text editor itself.
      if (appState.editingGroupId) {
        pendingTextEditRef.current = null;
        return;
      }

      // Only need the synthetic second double-click when the whole table
      // group is selected (Excalidraw would otherwise only enter group edit).
      const groupId = (hit.cell as { groupIds?: string[] }).groupIds?.[0];
      const groupSelected = !!(groupId && appState.selectedGroupIds[groupId]);
      if (!groupSelected) {
        pendingTextEditRef.current = null;
        return;
      }

      pendingTextEditRef.current = {
        clientX: event.clientX,
        clientY: event.clientY,
        cellId: hit.cell.id,
      };
    };

    const wrapper = wrapperRef.current;
    wrapper?.addEventListener("dblclick", onDblClickCapture, true);

    const unsubscribe = excalidrawAPI.onChange((_elements, appState) => {
      const pending = pendingTextEditRef.current;
      if (!pending) {
        return;
      }
      if (appState.editingTextElement) {
        pendingTextEditRef.current = null;
        return;
      }
      if (
        !appState.editingGroupId ||
        !appState.selectedElementIds[pending.cellId]
      ) {
        return;
      }

      pendingTextEditRef.current = null;
      preferSmallFontForTableCell();
      requestAnimationFrame(() => {
        const canvas = document.querySelector(
          ".excalidraw__canvas.interactive"
        ) as HTMLCanvasElement | null;
        if (!canvas) {
          return;
        }
        synthesizingDblClickRef.current = true;
        canvas.dispatchEvent(
          new MouseEvent("dblclick", {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: pending.clientX,
            clientY: pending.clientY,
          })
        );
        queueMicrotask(() => {
          synthesizingDblClickRef.current = false;
        });
      });
    });

    return () => {
      wrapper?.removeEventListener("dblclick", onDblClickCapture, true);
      unsubscribe();
    };
  }, [excalidrawAPI]);

  // If Excalidraw still creates bound text with the global default (M=20),
  // snap empty table-cell text down to S once when editing starts.
  useEffect(() => {
    if (!excalidrawAPI) return;

    let lastFixedId: string | null = null;

    return excalidrawAPI.onChange((elements, appState) => {
      const editing = appState.editingTextElement as
        | {
            id: string;
            type?: string;
            text?: string;
            fontSize?: number;
            containerId?: string | null;
          }
        | null
        | undefined;
      if (!editing) {
        lastFixedId = null;
        return;
      }
      if (editing.id === lastFixedId) {
        return;
      }

      const els = elements as any[];
      const containerId = editing.containerId;
      const container = containerId
        ? els.find((el) => el.id === containerId && !el.isDeleted)
        : null;
      const cellData =
        getTableCellData(container) ||
        getTableCellData(els.find((el) => el.id === editing.id));
      if (!cellData) {
        return;
      }

      lastFixedId = editing.id;
      const textEl = els.find((el) => el.id === editing.id && !el.isDeleted);
      if (!textEl || textEl.type !== "text") {
        return;
      }

      const isEmpty = !String(textEl.originalText ?? textEl.text ?? "").trim();
      if (!isEmpty || textEl.fontSize === TABLE_CELL_FONT_SIZE) {
        if (appState.currentItemFontSize !== TABLE_CELL_FONT_SIZE) {
          excalidrawAPI.updateScene({
            appState: { currentItemFontSize: TABLE_CELL_FONT_SIZE },
            captureUpdate: CaptureUpdateAction.EVENTUALLY,
          });
        }
        return;
      }

      const nextElements = els.map((el) =>
        el.id === textEl.id ? { ...el, fontSize: TABLE_CELL_FONT_SIZE } : el
      );
      excalidrawAPI.updateScene({
        elements: nextElements,
        appState: {
          currentItemFontSize: TABLE_CELL_FONT_SIZE,
          editingTextElement: {
            ...textEl,
            fontSize: TABLE_CELL_FONT_SIZE,
          } as any,
        },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    });
  }, [excalidrawAPI]);

  const persistPropsPanelPref = (expanded: boolean) => {
    propsPanelPrefRef.current = expanded;
    try {
      localStorage.setItem(
        "excalidraw.propsPanelUserPref",
        expanded ? "1" : "0",
      );
    } catch {
      // ignore storage failures in restricted webviews
    }
  };

  const collapsePropsPanel = () => {
    setPropsPanelExpanded(false);
    persistPropsPanelPref(false);
  };

  const expandPropsPanel = () => {
    setPropsPanelExpanded(true);
    persistPropsPanelPref(true);
  };

  const toggleLeftToolbar = () => {
    setLeftToolbarExpanded((expanded) => !expanded);
  };

  const togglePropsPanel = () => {
    if (hasCanvasSelection) {
      if (propsPanelExpanded) {
        collapsePropsPanel();
      } else {
        expandPropsPanel();
      }
      return;
    }
    // No selection: only remember preference for the next selection.
    persistPropsPanelPref(!(propsPanelPrefRef.current ?? true));
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) {
        return;
      }
      // Only fire when the event target or focus is inside our wrapper.
      const wrapper = wrapperRef.current;
      const active = document.activeElement;
      if (
        wrapper &&
        !(
          (event.target instanceof Node && wrapper.contains(event.target)) ||
          (active instanceof Node && wrapper.contains(active))
        )
      ) {
        return;
      }
      // Option/Alt + 1/2 — left-hand friendly on Mac; ignore other modifiers.
      if (
        !event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        isEditableKeyboardTarget(event.target)
      ) {
        return;
      }

      if (excalidrawAPI?.getAppState().editingTextElement) {
        return;
      }

      if (event.code === "Digit1") {
        event.preventDefault();
        event.stopPropagation();
        toggleLeftToolbar();
        return;
      }

      if (event.code === "Digit2") {
        event.preventDefault();
        event.stopPropagation();
        togglePropsPanel();
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [excalidrawAPI, hasCanvasSelection, propsPanelExpanded]);

  useEffect(() => {
    if (!excalidrawAPI) {
      setHasCanvasSelection(false);
      return;
    }

    const syncSelection = (
      _elements: readonly unknown[],
      appState: { selectedElementIds: Record<string, boolean> },
    ) => {
      const selected = Object.values(appState.selectedElementIds).some(Boolean);
      setHasCanvasSelection(selected);

      if (!selected) {
        // Hide while empty, but keep the last expand/collapse preference.
        setPropsPanelExpanded(false);
        hadCanvasSelectionRef.current = false;
        return;
      }

      // Transition into a selection: apply first-time default or remembered pref.
      if (!hadCanvasSelectionRef.current) {
        const pref = propsPanelPrefRef.current;
        // No user preference yet → expand by default; otherwise restore last toggle.
        setPropsPanelExpanded(pref === null ? true : pref);
      }
      hadCanvasSelectionRef.current = true;
    };

    syncSelection(
      excalidrawAPI.getSceneElements(),
      excalidrawAPI.getAppState(),
    );
    return excalidrawAPI.onChange(syncSelection);
  }, [excalidrawAPI]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "excalidraw.leftToolbarExpanded",
        leftToolbarExpanded ? "1" : "0"
      );
    } catch {
      // ignore storage failures in restricted webviews
    }
  }, [leftToolbarExpanded]);

  // Prefer Excalidraw's Stack_vertical class over fighting horizontal grid with flex.
  // Only apply the custom left rail while Excalidraw is in desktop UI; on the mobile
  // breakpoint MobileMenu owns the toolbar/footer and our rail CSS would break it.
  useEffect(() => {
    let scheduled = false;

    const applyVerticalToolbar = () => {
      const root = wrapperRef.current;
      if (!root) return;

      const isMobileEditor = !!root.querySelector(".excalidraw--mobile");
      root.classList.toggle("layout-custom--desktop-rail", !isMobileEditor);

      // Do not tag .App-toolbar-container itself with Stack_* — that collapses its
      // grid height to 0 while the Island still paints. Only flip inner stacks.
      const stacks = root.querySelectorAll<HTMLElement>(
        ".App-toolbar > .Stack_horizontal, .App-toolbar > .Stack_vertical"
      );

      if (isMobileEditor) {
        // Restore native horizontal stacks for MobileMenu top/bottom bars.
        stacks.forEach((el) => {
          if (el.closest(".dropdown-menu")) return;
          el.classList.remove("Stack_vertical");
          el.classList.add("Stack_horizontal");
          el.style.removeProperty("flex-direction");
          el.style.removeProperty("align-items");
          el.style.removeProperty("width");
        });
        return;
      }

      stacks.forEach((el) => {
        if (el.closest(".dropdown-menu")) return;
        el.classList.add("Stack_vertical");
        el.classList.remove("Stack_horizontal");
        el.style.removeProperty("flex-direction");
        el.style.removeProperty("align-items");
        el.style.removeProperty("width");
      });

    };

    const scheduleApply = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        applyVerticalToolbar();
      });
    };

    applyVerticalToolbar();
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const observer = new MutationObserver(scheduleApply);
    observer.observe(wrapper, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, [excalidrawAPI]);

  return (
    <div
      ref={wrapperRef}
      className={[
        "excalidraw-wrapper",
        "layout-custom",
        // Default on: host forces desktop UI so the left rail stays valid at all widths.
        "layout-custom--desktop-rail",
        propsPanelExpanded ? "props-panel-expanded" : "props-panel-collapsed",
        leftToolbarExpanded
          ? "left-toolbar-expanded"
          : "left-toolbar-collapsed",
      ].join(" ")}
    >
      <Excalidraw
        excalidrawAPI={(api) => setExcalidrawAPI(api)}
        customTools={CUSTOM_TOOLS}
        renderToolbarControls={() =>
          leftToolbarExpanded ? (
            <LeftToolbarToggle
              expanded
              onToggle={() => setLeftToolbarExpanded(false)}
            />
          ) : null
        }
        renderSidePanelFooter={() =>
          propsPanelExpanded ? (
            <div className="props-panel-footer">
              <ContainerMembershipInfo excalidrawAPI={excalidrawAPI} />
              <PropsPanelCollapseButton onCollapse={collapsePropsPanel} />
            </div>
          ) : null
        }
        UIOptions={{
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            toggleTheme: false,
          },
          // Local packages support this; published npm types do not.
          ...({ forceDesktopUI: true } as Record<string, unknown>),
        }}
        langCode={langCode}
        name={props.name}
        theme={theme}
        viewModeEnabled={props.viewModeEnabled}
        initialData={{
          ...props.initialData,
          scrollToContent:
            props.initialData?.scrollToContent ?? true,
        }}
        onDuplicate={(nextElements, previousElements) =>
          remapDuplicatedComponentIds(nextElements, previousElements) as any
        }
        onChange={(elements, appState, files) =>
          props.onChange(
            elements,
            { ...appState, ...imageParams, exportEmbedScene: true },
            files
          )
        }
        onLinkOpen={(element, event) => {
          event.preventDefault();
          const url = (element as { link?: string | null }).link;
          if (url) {
            props.onLinkOpen?.(url);
          }
        }}
      />
      {!leftToolbarExpanded && (
        <LeftToolbarExpandButton
          onExpand={() => setLeftToolbarExpanded(true)}
        />
      )}
      {!propsPanelExpanded && hasCanvasSelection && (
        <PropsPanelExpandButton onExpand={expandPropsPanel} />
      )}
      <TextBoxRichLayer excalidrawAPI={excalidrawAPI} />
      <ImageLightbox excalidrawAPI={excalidrawAPI} />
      <TableSidePanels excalidrawAPI={excalidrawAPI} />
      <FormSidePanels excalidrawAPI={excalidrawAPI} />
      <ComponentInfoPanel excalidrawAPI={excalidrawAPI} />
      <GroupNameLabels excalidrawAPI={excalidrawAPI} />
      <TableActionsBar excalidrawAPI={excalidrawAPI} />
      <ConnectionPorts excalidrawAPI={excalidrawAPI} />
    </div>
  );
}
