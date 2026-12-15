// i18n-ignore-file — upstream placeholder text; to be migrated to i18n catalog in M5.
import StarterKit from "@tiptap/starter-kit";
import { Mark, mergeAttributes } from "@tiptap/core";
import Paragraph from "@tiptap/extension-paragraph";
import Heading from "@tiptap/extension-heading";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import { Markdown } from "tiptap-markdown";
import { HeadingMarkdownMarkers } from "./headingMarkers.ts";
import { serializeMarkdownTable } from "./tableMarkdown.ts";


const TextStyle = Mark.create({
  name: "textStyle",
  inclusive: true,
  addAttributes() {
    return {
      color: { default: null, parseHTML: (element) => element.style.color || null },
      fontSize: { default: null, parseHTML: (element) => element.style.fontSize?.replace(/px$/, "") || null },
      fontFamily: { default: null, parseHTML: (element) => element.style.fontFamily || null },
    };
  },
  parseHTML() {
    return [{ tag: "span[style]" }];
  },
  renderHTML({ HTMLAttributes }) {
    const style: string[] = [];
    if (HTMLAttributes.color) style.push(`color:${HTMLAttributes.color}`);
    if (HTMLAttributes.fontSize) style.push(`font-size:${String(HTMLAttributes.fontSize).replace(/px$/, "")}px`);
    if (HTMLAttributes.fontFamily) style.push(`font-family:${HTMLAttributes.fontFamily}`);
    return ["span", mergeAttributes({ style: style.join(";") }, HTMLAttributes), 0];
  },
});

const AlignedParagraph = Paragraph.extend({
  addAttributes() {
    return {
      textAlign: {
        default: null,
        parseHTML: (element) => element.style.textAlign || null,
        renderHTML: (attributes) => attributes.textAlign ? { style: `text-align:${attributes.textAlign}` } : {},
      },
    };
  },
});

const AlignedHeading = Heading.extend({
  addAttributes() {
    return {
      textAlign: {
        default: null,
        parseHTML: (element) => element.style.textAlign || null,
        renderHTML: (attributes) => attributes.textAlign ? { style: `text-align:${attributes.textAlign}` } : {},
      },
    };
  },
});

/** TipTap Table with GFM markdown round-trip (avoids stock `[table]` fallback). */
const MarkdownTable = Table.extend({
  addStorage() {
    return {
      markdown: {
        serialize: serializeMarkdownTable,
        parse: {
          // HTML from markdown-it tables is handled by TipTap parseDOM.
        },
      },
    };
  },
});

export function createTextBoxExtensions() {
  return [
    StarterKit.configure({
      heading: false,
      paragraph: false,
      // We register Link below with webview-specific behavior.
      link: false,
      codeBlock: {
        HTMLAttributes: { class: "textbox-code-block" },
      },
    }),
    AlignedParagraph,
    AlignedHeading.configure({ levels: [1, 2, 3, 4, 5, 6] }),
    TextStyle,
    HeadingMarkdownMarkers,
    Link.configure({
      openOnClick: false,
      HTMLAttributes: { class: "textbox-link" },
      autolink: true,
    }),
    Image.configure({
      HTMLAttributes: { class: "textbox-image" },
      allowBase64: true,
    }),
    MarkdownTable.configure({
      resizable: false,
      HTMLAttributes: { class: "textbox-table" },
    }),
    TableRow,
    TableHeader,
    TableCell,
    Placeholder.configure({
      placeholder: "输入内容…",
    }),
    Markdown.configure({
      html: false,
      breaks: true,
      transformPastedText: true,
      transformCopiedText: true,
    }),
  ];
}
