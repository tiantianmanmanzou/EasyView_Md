import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const pluginKey = new PluginKey("textboxHeadingMarkers");

function headingLevel(attrs: Record<string, unknown>) {
  return Math.min(6, Math.max(1, Number(attrs.level) || 1));
}

/**
 * Show Markdown `#` markers only on the heading line that currently contains
 * the caret. Other headings render as styled titles without `#`.
 * At the start of the active heading line:
 * - Backspace demotes (### → ## → # → paragraph)
 * - `#` promotes (up to H6)
 */
export const HeadingMarkdownMarkers = Extension.create({
  name: "textboxHeadingMarkers",

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: pluginKey,
        props: {
          decorations(state) {
            const { selection, doc } = state;
            if (!(selection instanceof TextSelection) || !selection.empty) {
              return null;
            }

            const $from = selection.$from;
            let headingDepth = -1;
            for (let depth = $from.depth; depth > 0; depth--) {
              if ($from.node(depth).type.name === "heading") {
                headingDepth = depth;
                break;
              }
            }
            if (headingDepth < 0) {
              return null;
            }

            const heading = $from.node(headingDepth);
            const level = headingLevel(heading.attrs);
            const pos = $from.before(headingDepth);
            const marker = document.createElement("span");
            marker.className = "textbox-heading-marker";
            marker.contentEditable = "false";
            marker.textContent = `${"#".repeat(level)} `;
            marker.setAttribute("aria-hidden", "true");

            return DecorationSet.create(doc, [
              Decoration.widget(pos + 1, marker, {
                side: -1,
                key: `heading-marker-${pos}-${level}`,
              }),
            ]);
          },
          handleKeyDown(view, event) {
            const { state, dispatch } = view;
            const { selection } = state;
            if (!(selection instanceof TextSelection) || !selection.empty) {
              return false;
            }

            const $from = selection.$from;
            let headingDepth = -1;
            for (let depth = $from.depth; depth > 0; depth--) {
              if ($from.node(depth).type.name === "heading") {
                headingDepth = depth;
                break;
              }
            }
            if (headingDepth < 0) {
              return false;
            }

            const heading = $from.node(headingDepth);
            const headingStart = $from.before(headingDepth);
            const contentStart = headingStart + 1;
            if (selection.from !== contentStart) {
              return false;
            }

            const level = headingLevel(heading.attrs);

            if (event.key === "Backspace") {
              event.preventDefault();
              if (level <= 1) {
                dispatch(
                  state.tr
                    .setNodeMarkup(headingStart, state.schema.nodes.paragraph)
                    .scrollIntoView()
                );
              } else {
                dispatch(
                  state.tr
                    .setNodeMarkup(headingStart, undefined, {
                      ...heading.attrs,
                      level: level - 1,
                    })
                    .scrollIntoView()
                );
              }
              return true;
            }

            if (
              event.key === "#" &&
              !event.ctrlKey &&
              !event.metaKey &&
              !event.altKey
            ) {
              event.preventDefault();
              if (level >= 6) {
                return true;
              }
              dispatch(
                state.tr
                  .setNodeMarkup(headingStart, undefined, {
                    ...heading.attrs,
                    level: level + 1,
                  })
                  .scrollIntoView()
              );
              return true;
            }

            return false;
          },
        },
      }),
    ];
  },
});
