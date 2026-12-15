/** Recreated upload icon inspired by the reference mock — not a screenshot asset. */
export const FORM_UPLOAD_ICON_FILE_ID = "form_upload_icon_v2";

export const FORM_UPLOAD_ICON_MIME = "image/svg+xml" as const;

/**
 * Upload glyph filling the full 24×24 canvas so it stays sharp and complete
 * when scaled with the Excalidraw viewport.
 */
const UPLOAD_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#1e1e1e">
  <path d="M10.5 14.5V5.91L7.2 9.2 5.5 7.5 12 1l6.5 6.5-1.7 1.7-3.3-3.29V14.5h-3z"/>
  <path d="M3 16.5h3V21H3v-4.5zm15 0h3V21h-3v-4.5zM6 19.5h12V22H6v-2.5z"/>
</svg>`;

export const FORM_UPLOAD_ICON_DATA_URL =
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(UPLOAD_ICON_SVG)}`;

export function getFormUploadIconBinaryFile() {
  return {
    id: FORM_UPLOAD_ICON_FILE_ID,
    mimeType: FORM_UPLOAD_ICON_MIME,
    dataURL: FORM_UPLOAD_ICON_DATA_URL,
    created: 1,
  };
}
