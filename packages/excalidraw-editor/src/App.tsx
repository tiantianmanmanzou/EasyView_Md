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

/** Theme is driven exclusively by host props ('light' | 'dark'). No body-class detection. */
function useTheme(initialThemeConfig: string) {
  const [themeConfig, setThemeConfig] = useState(initialThemeConfig);
  const theme =
    themeConfig === "dark" ? THEME.DARK : THEME.LIGHT;
  return { theme, setThemeConfig };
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

  // Stock Excalidraw chrome (top horizontal toolbar + native footers). The GenAI
  // webview's vertical left-rail CSS used position:fixed and broke beside EasyView's
  // sidebar; keep custom tools/overlays but do not re-layout LayerUI islands.
  return (
    <div ref={wrapperRef} className="excalidraw-wrapper">
      <Excalidraw
        excalidrawAPI={(api) => setExcalidrawAPI(api)}
        customTools={CUSTOM_TOOLS}
        renderSidePanelFooter={() => (
          <ContainerMembershipInfo excalidrawAPI={excalidrawAPI} />
        )}
        UIOptions={{
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            toggleTheme: false,
          },
          // Keep desktop LayerUI (top shapes island) even in a narrow preview pane.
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
