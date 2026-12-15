import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import type { Editor } from "@tiptap/react";
import type { RichTextDocument } from "./richText.ts";
import { createTextBoxExtensions } from "./extensions.ts";

const MAX_PASTE_IMAGE_BYTES = 1_000_000;

type TextBoxRichEditorProps = {
  markdown: string;
  richText?: RichTextDocument | null;
  left: number;
  top: number;
  width: number;
  height: number;
  angle: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: string;
  color: string;
  background: string;
  borderRadius: number;
  textAlign: "left" | "center" | "right";
  verticalAlign: "top" | "middle" | "bottom";
  initialScrollTop?: number;
  onSubmit: (markdown: string, richText: RichTextDocument) => void;
  onContentChange?: (markdown: string, richText: RichTextDocument) => void;
  /** Parent registers a function to imperatively trigger submit (used by backdrop). */
  onRegisterSubmitTrigger?: (trigger: (() => void) | null) => void;
};

function getMarkdown(editor: Editor | null, fallback: string) {
  return (
    (editor?.storage as { markdown?: { getMarkdown?: () => string } })?.markdown
      ?.getMarkdown?.() ?? fallback
  );
}

/**
 * Element typography is owned by Excalidraw's right-side property panel. Keep
 * the editor document free of conflicting per-run typography and alignment.
 */
function normalizeDocumentToElementStyle(
  value: RichTextDocument,
  textAlign: "left" | "center" | "right",
): RichTextDocument {
  const normalizeNode = (node: any): any => {
    const next = { ...node };
    if (Array.isArray(next.marks)) {
      next.marks = next.marks.filter((mark: { type?: string }) => mark.type !== "textStyle");
    }
    if (next.type === "paragraph" || next.type === "heading") {
      next.attrs = { ...(next.attrs ?? {}), textAlign };
    }
    if (Array.isArray(next.content)) {
      next.content = next.content.map(normalizeNode);
    }
    return next;
  };
  return normalizeNode(value) as RichTextDocument;
}

/** In-place TipTap editor shared by text boxes and all component text nodes. */
export function TextBoxRichEditor({
  markdown,
  richText,
  left,
  top,
  width,
  height,
  angle,
  fontSize,
  lineHeight,
  fontFamily,
  color,
  background,
  borderRadius,
  textAlign,
  verticalAlign,
  initialScrollTop = 0,
  onSubmit,
  onContentChange,
  onRegisterSubmitTrigger,
}: TextBoxRichEditorProps) {
  const submittedRef = useRef(false);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: createTextBoxExtensions(),
    content: "",
    editorProps: {
      attributes: { class: "textbox-rich-editor__content" },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      onContentChange?.(
        getMarkdown(updatedEditor, markdown),
        normalizeDocumentToElementStyle(
          updatedEditor.getJSON() as RichTextDocument,
          textAlign,
        ),
      );
    },
  });

  useEffect(() => {
    if (!editor) return;
    const initialContent = richText
      ? normalizeDocumentToElementStyle(richText, textAlign)
      : markdown ?? "";
    editor.commands.setContent(initialContent as JSONContent);
    requestAnimationFrame(() => {
      editor.commands.focus("start", { scrollIntoView: false });
      requestAnimationFrame(() => {
        if (scrollerRef.current) scrollerRef.current.scrollTop = initialScrollTop;
      });
    });
  }, [editor]); // seed only once

  useEffect(() => {
    if (!editor) return;
    editor.setOptions({
      editorProps: {
        attributes: { class: "textbox-rich-editor__content" },
        handlePaste: (_view, event) => {
          const items = event.clipboardData?.items;
          if (!items) return false;
          for (const item of Array.from(items)) {
            if (!item.type.startsWith("image/")) continue;
            event.preventDefault();
            const file = item.getAsFile();
            if (!file) return true;
            if (file.size > MAX_PASTE_IMAGE_BYTES) {
              window.alert("粘贴图片过大（超过 1MB），请改用图片 URL。");
              return true;
            }
            const reader = new FileReader();
            reader.onload = () => {
              const src = String(reader.result ?? "");
              if (src) editor.chain().focus().setImage({ src }).run();
            };
            reader.readAsDataURL(file);
            return true;
          }
          return false;
        },
      },
    });
  }, [editor]);

  const submit = useCallback(
    (editorInstance: Editor | null) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      onSubmit(
        getMarkdown(editorInstance, markdown),
        normalizeDocumentToElementStyle(
          (editorInstance?.getJSON() ?? richText ?? {
            type: "doc",
            content: [],
          }) as RichTextDocument,
          textAlign,
        ),
      );
    },
    [markdown, onSubmit, richText, textAlign],
  );

  // Register a trigger function with the parent so it can close us via a backdrop click.
  useLayoutEffect(() => {
    if (!editor) {
      onRegisterSubmitTrigger?.(null);
      return;
    }
    onRegisterSubmitTrigger?.(() => submit(editor));
    return () => {
      onRegisterSubmitTrigger?.(null);
    };
  }, [editor, submit, onRegisterSubmitTrigger]);

  // Escape key to close.
  useEffect(() => {
    if (!editor) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      submit(editor);
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [editor, submit]);

  if (!editor) return null;


  return (
    <div
      ref={shellRef}
      className="textbox-rich-editor-shell"
      style={{
        left,
        top,
        width,
        height,
        ...(Math.abs(angle) > 0.0001
          ? { transform: `rotate(${angle}rad)`, transformOrigin: "center center" }
          : null),
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <div
        ref={scrollerRef}
        className={`textbox-rich-editor textbox-rich-editor--halign-${textAlign} textbox-rich-editor--valign-${verticalAlign}`}
        style={{ height, borderRadius, background, color, fontSize, lineHeight, fontFamily, textAlign }}
        onWheel={(event) => {
          event.stopPropagation();
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
