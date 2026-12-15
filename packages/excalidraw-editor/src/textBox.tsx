import { convertToExcalidrawElements } from "@excalidraw/excalidraw";

export const TEXT_BOX_TOOL_TYPE = "textbox";

/** Default multi-line text area size (approx 4:3). */
const TEXT_BOX_WIDTH = 280;
const TEXT_BOX_HEIGHT = 160;

const STROKE = "#1e1e1e";
const FILL = "#f1f3f5";
/** Excalifont — the hand-drawn font selected by default in the properties panel. */
const FONT_FAMILY_HAND_DRAWN = 5;
/** Middle stroke-width option (bold). */
const STROKE_WIDTH_BOLD = 2;
/** Middle sloppiness option (artist). */
const ROUGHNESS_ARTIST = 1;

type TextBoxSkeleton = Parameters<typeof convertToExcalidrawElements>[0];

export type TextBoxCustomData = {
  isTextBox: true;
  textBoxId: string;
  fixedWidth: number;
  fixedHeight: number;
};

export function isTextBoxContainer(
  element: {
    type?: string;
    isDeleted?: boolean;
    customData?: Record<string, unknown>;
  } | null | undefined
) {
  return (
    !!element &&
    !element.isDeleted &&
    element.type === "rectangle" &&
    element.customData?.isTextBox === true
  );
}

export function createTextBoxElements(startX: number, startY: number) {
  const textBoxId = `textbox_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  const skeletons: NonNullable<TextBoxSkeleton> = [
    {
      type: "rectangle",
      x: startX,
      y: startY,
      width: TEXT_BOX_WIDTH,
      height: TEXT_BOX_HEIGHT,
      strokeColor: STROKE,
      backgroundColor: FILL,
      fillStyle: "solid",
      strokeWidth: STROKE_WIDTH_BOLD,
      strokeStyle: "solid",
      roughness: ROUGHNESS_ARTIST,
      roundness: null,
      label: {
        // Non-empty so Excalidraw creates a bound text; cleared to "" below
        // so placement opens with a caret instead of a selected space.
        text: " ",
        fontSize: 16,
        fontFamily: FONT_FAMILY_HAND_DRAWN,
        textAlign: "left",
        verticalAlign: "top",
        strokeColor: STROKE,
      },
      customData: {
        isTextBox: true,
        textBoxId,
        fixedWidth: TEXT_BOX_WIDTH,
        fixedHeight: TEXT_BOX_HEIGHT,
      },
    },
  ];

  return convertToExcalidrawElements(skeletons, {
    regenerateIds: true,
  }).map((element) =>
    element.type === "text"
      ? {
          ...element,
          // Keep wrapping inside the user-sized rectangle. Height is guarded
          // separately because Excalidraw normally grows bound containers.
          autoResize: false,
          width: TEXT_BOX_WIDTH - 10,
          text: "",
          originalText: "",
          customData: {
            ...(element.customData ?? {}),
            textBoxMarkdown: "",
            textBoxFullText: "",
          },
        }
      : element
  );
}

export function TextBoxIcon() {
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
      <rect x="2.5" y="3.5" width="15" height="13" rx="1.5" strokeWidth="1.25" />
      <path d="M5.5 7.5h9M5.5 10.5h9M5.5 13.5h6" strokeWidth="1.25" />
    </svg>
  );
}
