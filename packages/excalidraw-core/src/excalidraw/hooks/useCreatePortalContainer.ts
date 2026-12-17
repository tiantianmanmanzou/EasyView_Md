import { useState, useLayoutEffect } from "react";
import { useDevice, useExcalidrawContainer } from "../components/App";
import { THEME } from "../constants";
import { useUIAppState } from "../context/ui-appState";

export const useCreatePortalContainer = (opts?: {
  className?: string;
  parentSelector?: string;
}) => {
  const [div, setDiv] = useState<HTMLDivElement | null>(null);

  const device = useDevice();
  const { theme } = useUIAppState();

  const { container: excalidrawContainer } = useExcalidrawContainer();

  useLayoutEffect(() => {
    if (div) {
      div.className = "";
      div.classList.add("excalidraw", ...(opts?.className?.split(/\s+/) || []));
      div.classList.toggle("excalidraw--mobile", device.editor.isMobile);
      div.classList.toggle("theme--dark", theme === THEME.DARK);
      // Mirror EasyView light/gray/dark so modal surfaces match the host chrome.
      const productTheme = excalidrawContainer
        ?.closest("[data-product-theme]")
        ?.getAttribute("data-product-theme");
      if (productTheme) {
        div.setAttribute("data-product-theme", productTheme);
      } else {
        div.removeAttribute("data-product-theme");
      }
    }
  }, [div, theme, device.editor.isMobile, opts?.className, excalidrawContainer]);

  useLayoutEffect(() => {
    // Prefer the Excalidraw host (under EasyView theme tokens) over document.body
    // so modal chrome inherits product accent / surface vars.
    const container = opts?.parentSelector
      ? excalidrawContainer?.querySelector(opts.parentSelector)
      : excalidrawContainer ?? document.body;

    if (!container) {
      return;
    }

    const div = document.createElement("div");

    container.appendChild(div);

    setDiv(div);

    return () => {
      container.removeChild(div);
    };
  }, [excalidrawContainer, opts?.parentSelector]);

  return div;
};
