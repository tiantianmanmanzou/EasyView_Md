/** Full markdown source for text-box rich content. */
export const TEXT_BOX_MARKDOWN_KEY = "textBoxMarkdown";
/** Legacy plain-text full content (pre-rich-text). */
export const TEXT_BOX_FULL_TEXT_KEY = "textBoxFullText";

type TextLike = {
  text?: string;
  originalText?: string;
  customData?: Record<string, unknown>;
};

export function getTextBoxMarkdown(textElement: TextLike | null | undefined) {
  if (!textElement) {
    return "";
  }
  const data = textElement.customData ?? {};
  const markdown = data[TEXT_BOX_MARKDOWN_KEY];
  if (typeof markdown === "string") {
    return markdown;
  }
  const legacy = data[TEXT_BOX_FULL_TEXT_KEY];
  if (typeof legacy === "string" && (legacy.length > 0 || !String(textElement.originalText ?? "").trim())) {
    return legacy;
  }
  return String(textElement.originalText ?? textElement.text ?? "");
}

/** Strip markdown markers to approximate plain text for canvas placeholder. */
export function plainTextFromMarkdown(markdown: string) {
  return markdown
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/^```\w*\n?/, "").replace(/```$/, "")
    )
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^(-{3,}|\*{3,}|_{3,})$/gm, "")
    // Drop GFM table separator rows (| --- | --- |).
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/gm, "")
    .replace(/^[\t ]*([-*+]|\d+\.)\s+/gm, "")
    .replace(/\|/g, " ")
    .replace(/(`{1,3})(.*?)\1/g, "$2")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/\r\n/g, "\n")
    .trimEnd();
}

export function firstPlainLineFromMarkdown(markdown: string) {
  const plain = plainTextFromMarkdown(markdown);
  const line = plain.split("\n").find((part) => part.trim().length > 0) ?? "";
  return line;
}

export function withTextBoxMarkdown(
  customData: Record<string, unknown> | undefined,
  markdown: string
) {
  return {
    ...(customData ?? {}),
    [TEXT_BOX_MARKDOWN_KEY]: markdown,
    // Keep legacy key in sync so older readers still see content.
    [TEXT_BOX_FULL_TEXT_KEY]: markdown,
  };
}
