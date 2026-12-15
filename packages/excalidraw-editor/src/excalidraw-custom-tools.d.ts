import type React from "react";
import "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/types";
import type { UIAppState, CustomToolDefinition } from "@excalidraw/excalidraw/types";

declare module "@excalidraw/excalidraw/types" {
  interface ExcalidrawProps {
    customTools?: readonly CustomToolDefinition[];
    renderToolbarControls?: (appState: UIAppState) => React.ReactNode;
    renderSidePanelControls?: (appState: UIAppState) => React.ReactNode;
    renderSidePanelFooter?: (appState: UIAppState) => React.ReactNode;
  }
}
