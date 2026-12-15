import type {
  RichTextDocument,
  RichTextNode,
  RichTextViewport,
} from "@excalidraw/excalidraw/element/richText";
import {
  getRichTextDocument,
  getRichTextViewport,
  richTextDocumentFromPlainText,
  richTextHasRenderableContent,
  richTextToPlainText,
  withRichTextViewport,
} from "@excalidraw/excalidraw/element/richText";

export {
  getRichTextDocument,
  getRichTextViewport,
  richTextDocumentFromPlainText,
  richTextHasRenderableContent,
  richTextToPlainText,
  withRichTextViewport,
};
export type { RichTextDocument, RichTextNode, RichTextViewport };

export function getRichTextFromElement(element: {
  customData?: Record<string, unknown>;
  text?: string;
  originalText?: string;
}) {
  return (
    getRichTextDocument(element.customData) ??
    richTextDocumentFromPlainText(element.originalText ?? element.text ?? "")
  );
}

export function withRichText(
  customData: Record<string, unknown> | undefined,
  document: RichTextDocument,
) {
  return {
    ...(customData ?? {}),
    richText: document,
  };
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderMarks(
  text: string,
  marks: Array<{ type: string; attrs?: Record<string, unknown> | null }> = [],
  fontScale = 1,
) {
  let html = escapeHtml(text);
  for (const mark of marks) {
    if (mark.type === "bold") html = `<strong>${html}</strong>`;
    else if (mark.type === "italic") html = `<em>${html}</em>`;
    else if (mark.type === "underline") html = `<u>${html}</u>`;
    else if (mark.type === "strike") html = `<s>${html}</s>`;
    else if (mark.type === "link") {
      const href = typeof mark.attrs?.href === "string" ? mark.attrs.href : "#";
      html = `<a href="${escapeHtml(href)}">${html}</a>`;
    } else if (mark.type === "textStyle") {
      const style: string[] = [];
      if (typeof mark.attrs?.color === "string") style.push(`color:${escapeHtml(mark.attrs.color)}`);
      if (typeof mark.attrs?.fontSize === "string" || typeof mark.attrs?.fontSize === "number") {
        const fontSize = Number(mark.attrs.fontSize);
        const scaledFontSize =
          Number.isFinite(fontSize) && fontSize > 0
            ? fontSize * fontScale
            : mark.attrs.fontSize;
        style.push(`font-size:${escapeHtml(String(scaledFontSize))}px`);
      }
      if (typeof mark.attrs?.fontFamily === "string") style.push(`font-family:${escapeHtml(mark.attrs.fontFamily)}`);
      if (style.length) html = `<span style="${style.join(";")}">${html}</span>`;
    }
  }
  return html;
}

function renderNode(node: RichTextNode, fontScale: number): string {
  if (node.type === "text") {
    return renderMarks(node.text ?? "", node.marks ?? [], fontScale);
  }
  if (node.type === "hardBreak") return "<br />";
  if (node.type === "image") {
    const src = typeof node.attrs?.src === "string" ? node.attrs.src : "";
    const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
    return src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" />` : "";
  }
  const content = (node.content ?? [])
    .map((child) => renderNode(child, fontScale))
    .join("");
  const align = ["left", "center", "right"].includes(String(node.attrs?.textAlign))
    ? ` style="text-align:${node.attrs?.textAlign}"`
    : "";
  switch (node.type) {
    case "heading": return `<h${Math.min(6, Math.max(1, Number(node.attrs?.level) || 1))}${align}>${content}</h${Math.min(6, Math.max(1, Number(node.attrs?.level) || 1))}>`;
    case "paragraph": return `<p${align}>${content || "<br />"}</p>`;
    case "bulletList": return `<ul>${content}</ul>`;
    case "orderedList": return `<ol>${content}</ol>`;
    case "listItem": return `<li>${content}</li>`;
    case "blockquote": return `<blockquote>${content}</blockquote>`;
    case "codeBlock": return `<pre><code>${content}</code></pre>`;
    case "horizontalRule": return "<hr />";
    case "table": return `<table><tbody>${content}</tbody></table>`;
    case "tableRow": return `<tr>${content}</tr>`;
    case "tableHeader": return `<th>${content}</th>`;
    case "tableCell": return `<td>${content}</td>`;
    default: return content;
  }
}

/** Safe read-only HTML for a TipTap JSON document. Text and attribute values are escaped. */
export function renderRichTextHtml(
  document: RichTextDocument,
  fontScale = 1,
) {
  return (document.content ?? [])
    .map((node) => renderNode(node, fontScale))
    .join("");
}
