/**
 * Shared, deliberately small rich-text document contract used by custom
 * components. The document is TipTap/ProseMirror JSON-compatible so the
 * editor can persist it without converting a selection into a second text
 * element. Legacy text elements continue to render from `text` when this key
 * is absent.
 */
export const RICH_TEXT_DATA_KEY = "richText";
export const RICH_TEXT_VIEWPORT_DATA_KEY = "richTextViewport";

export type RichTextViewport = {
  fixedWidth: number;
  fixedHeight: number;
  scrollTop?: number;
};

export type RichTextMark = {
  type: string;
  attrs?: Record<string, unknown> | null;
};

export type RichTextNode = {
  type: string;
  text?: string;
  attrs?: Record<string, unknown> | null;
  marks?: RichTextMark[];
  content?: RichTextNode[];
};

export type RichTextDocument = RichTextNode & { type: "doc" };

export const getRichTextDocument = (
  customData: Record<string, unknown> | null | undefined,
): RichTextDocument | null => {
  const value = customData?.[RICH_TEXT_DATA_KEY];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const document = value as RichTextDocument;
  return document.type === "doc" && Array.isArray(document.content)
    ? document
    : null;
};

export const getRichTextViewport = (
  customData: Record<string, unknown> | null | undefined,
): RichTextViewport | null => {
  const value = customData?.[RICH_TEXT_VIEWPORT_DATA_KEY];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const viewport = value as Partial<RichTextViewport>;
  if (
    typeof viewport.fixedWidth !== "number" ||
    !Number.isFinite(viewport.fixedWidth) ||
    typeof viewport.fixedHeight !== "number" ||
    !Number.isFinite(viewport.fixedHeight)
  ) {
    return null;
  }
  return {
    fixedWidth: viewport.fixedWidth,
    fixedHeight: viewport.fixedHeight,
    ...(typeof viewport.scrollTop === "number" &&
    Number.isFinite(viewport.scrollTop)
      ? { scrollTop: viewport.scrollTop }
      : null),
  };
};

export const withRichTextViewport = (
  customData: Record<string, unknown> | undefined,
  viewport: RichTextViewport,
) => ({
  ...(customData ?? {}),
  [RICH_TEXT_VIEWPORT_DATA_KEY]: viewport,
});

export const getRichTextMark = (
  marks: readonly RichTextMark[] | undefined,
  type: string,
) => marks?.find((mark) => mark.type === type) ?? null;

export const getRichTextMarkAttr = (
  marks: readonly RichTextMark[] | undefined,
  type: string,
  attr: string,
) => {
  const value = getRichTextMark(marks, type)?.attrs?.[attr];
  return typeof value === "string" || typeof value === "number"
    ? value
    : undefined;
};

export const richTextToPlainText = (document: RichTextDocument): string => {
  const blocks: string[] = [];
  const visit = (node: RichTextNode, parts: string[]) => {
    if (node.type === "text") {
      parts.push(node.text ?? "");
      return;
    }
    if (node.type === "hardBreak") {
      parts.push("\n");
      return;
    }
    node.content?.forEach((child) => visit(child, parts));
  };
  for (const node of document.content ?? []) {
    const parts: string[] = [];
    visit(node, parts);
    blocks.push(parts.join(""));
  }
  return blocks.join("\n");
};

export const richTextHasRenderableContent = (
  document: RichTextDocument,
): boolean => {
  const visit = (node: RichTextNode): boolean => {
    if (node.type === "text") {
      return (node.text ?? "").trim().length > 0;
    }
    if (node.type === "image") {
      return typeof node.attrs?.src === "string" && node.attrs.src.length > 0;
    }
    return node.content?.some(visit) ?? false;
  };
  return document.content?.some(visit) ?? false;
};

export const richTextDocumentFromPlainText = (
  text: string,
): RichTextDocument => ({
  type: "doc",
  content: text.replace(/\r\n?/g, "\n").split("\n").map((line) => ({
    type: "paragraph",
    content: line ? [{ type: "text", text: line }] : [],
  })),
});

export const richTextBlockNodes = (document: RichTextDocument) =>
  (document.content ?? []).filter((node) =>
    ["paragraph", "heading"].includes(node.type),
  );
