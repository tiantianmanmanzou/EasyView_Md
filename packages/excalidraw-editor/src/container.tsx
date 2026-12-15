import { convertToExcalidrawElements } from "@excalidraw/excalidraw";

/* The tool intentionally exports its factory alongside its icon. */
/* eslint-disable react-refresh/only-export-components */

export const CONTAINER_TOOL_TYPE = "container";
const CONTAINER_WIDTH = 480;
const CONTAINER_HEIGHT = 320;

type ContainerSkeleton = Parameters<typeof convertToExcalidrawElements>[0];

export function createContainerElements(startX: number, startY: number) {
  const skeletons: NonNullable<ContainerSkeleton> = [
    {
      type: "frame",
      children: [],
      x: startX,
      y: startY,
      width: CONTAINER_WIDTH,
      height: CONTAINER_HEIGHT,
      name: "容器",
      strokeColor: "#1971c2",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 0,
      customData: {
        isContainer: true,
      },
    },
  ];

  return convertToExcalidrawElements(skeletons, { regenerateIds: true });
}

export function ContainerIcon() {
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
      <rect
        x="2.25"
        y="2.75"
        width="15.5"
        height="14.5"
        rx="1.75"
        strokeWidth="1.25"
        strokeDasharray="2 1.5"
      />
      <rect x="5" y="6" width="4.5" height="3.5" rx="0.75" strokeWidth="1.25" />
      <rect x="10.75" y="10.5" width="4.25" height="3.5" rx="0.75" strokeWidth="1.25" />
      <path d="M9.5 8.25h1.25v2.25" strokeWidth="1.25" />
    </svg>
  );
}
