/**
 * HeadingExtension
 *
 * Handles heading nodes: fold/unfold, anchor links, widget decorations.
 * Schema node, input rules, keymaps, plugins, and serializer.
 */

import {
  Plugin,
  PluginKey,
} from 'prosemirror-state';
import {
  Decoration,
  DecorationSet,
  type EditorView,
} from 'prosemirror-view';
import { textblockTypeInputRule, type InputRule } from 'prosemirror-inputrules';
import type { NodeSpec, Schema, Node as ProsemirrorNode } from 'prosemirror-model';
import type { Command } from 'prosemirror-state';
import { setBlockType } from 'prosemirror-commands';
import { findCollapsedNodes } from './FindCollapsedNodes';
import { getHeadingAnchors, anchorPlugin } from './AnchorPlugin';
import { tHeading } from './heading.i18n';
import {
  Extension,
  type SerializerNodeHandler,
} from '../../../editor/EditorExtension';
import { changedRangesMatchNode } from '../../../editor/lib/NodeFinder';

export interface HeadingExtensionOptions {
  document?: Document;
  onToast?: (message: string) => void;
  onCopyOutlinePath?: (headingPos: number) => void;
  onInsertIntoITerm?: (headingPos: number) => void;
  onSendHeadingToChat?: (headingPos: number) => void;
}

const OUTLINE_PATH_COPY_ICON =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h5"/><path d="M8 12h5"/><path d="M12 18h8"/><path d="M14 6l3 3-3 3"/><path d="M18 12l3 3-3 3"/></svg>';

// ─── Heading Extension ──────────────────────────────────────────────────────

export class HeadingExtension extends Extension {
  constructor(private readonly options: HeadingExtensionOptions = {}) {
    super();
  }

  get name() {
    return 'heading';
  }

  get nodes(): Record<string, NodeSpec> {
    return {
      heading: {
        attrs: {
          level: { default: 1, validate: 'number' },
          collapsed: { default: undefined },
        },
        content: 'inline*',
        group: 'block',
        defining: true,
        parseDOM: [
          { tag: 'h1', attrs: { level: 1 } },
          { tag: 'h2', attrs: { level: 2 } },
          { tag: 'h3', attrs: { level: 3 } },
          { tag: 'h4', attrs: { level: 4 } },
          { tag: 'h5', attrs: { level: 5 } },
          { tag: 'h6', attrs: { level: 6 } },
        ],
        toDOM(node) {
          return [
            `h${node.attrs.level}`,
            { class: 'heading-content', dir: 'auto' },
            0,
          ];
        },
      },
    };
  }

  inputRules(schema: Schema): InputRule[] {
    const rules: InputRule[] = [];
    for (let level = 1; level <= 6; level++) {
      rules.push(
        textblockTypeInputRule(
          new RegExp(`^(#{${level}})\\s$`),
          schema.nodes.heading,
          () => ({ level })
        )
      );
    }
    return rules;
  }

  keymaps(schema: Schema): Record<string, Command> {
    const toggleHeading = (level: number): Command => (state, dispatch) => {
      const { $from } = state.selection;
      const active = $from.parent.type === schema.nodes.heading && $from.parent.attrs.level === level;
      return setBlockType(active ? schema.nodes.paragraph : schema.nodes.heading, active ? undefined : { level })(state, dispatch);
    };
    return {
      'Shift-Ctrl-0': setBlockType(schema.nodes.paragraph),
      'Shift-Ctrl-1': toggleHeading(1),
      'Shift-Ctrl-2': toggleHeading(2),
      'Shift-Ctrl-3': toggleHeading(3),
      'Shift-Ctrl-4': toggleHeading(4),
    };
  }

  plugins(_schema: Schema): Plugin[] {
    return [...this.headingPlugin(), anchorPlugin()];
  }

  get serializerNodes(): Record<string, SerializerNodeHandler> {
    return {
      heading(state, node) {
        if (node.content.size === 0) {
          state.closeBlock(node);
          return;
        }
        state.write('#'.repeat(node.attrs.level) + ' ');
        state.renderInline(node);
        state.closeBlock(node);
      },
    };
  }

  // ── Private: Heading Plugin ──

  private headingPlugin(): Plugin[] {
    const options = this.options;
    const widgetsPlugin = new Plugin({
      key: new PluginKey('headingWidgets'),
      state: {
        init(_, { doc }) {
          return DecorationSet.create(doc, createHeadingWidgets(doc, options));
        },
        apply(tr, oldDecoSet, oldState, newState) {
          if (tr.docChanged) {
            if (
              !changedRangesMatchNode(
                tr,
                oldState.doc,
                newState.doc,
                (node) => node.type.name === 'heading'
              )
            ) {
              return oldDecoSet.map(tr.mapping, tr.doc);
            }
            return DecorationSet.create(tr.doc, createHeadingWidgets(tr.doc, options));
          }
          return oldDecoSet.map(tr.mapping, tr.doc);
        },
      },
      props: {
        decorations(state) {
          return this.getState(state);
        },
      },
    });

    const foldPlugin = new Plugin({
      key: new PluginKey('headingFold'),
      state: {
        init(_, { doc }) {
          const decorations: Decoration[] = findCollapsedNodes(doc).map((block) =>
            Decoration.node(block.pos, block.pos + block.node.nodeSize, {
              class: 'folded-content',
            })
          );
          return DecorationSet.create(doc, decorations);
        },
        apply(tr, oldDecoSet, oldState, newState) {
          if (tr.docChanged) {
            if (
              oldDecoSet === DecorationSet.empty &&
              !changedRangesMatchNode(
                tr,
                oldState.doc,
                newState.doc,
                (node) => node.type.name === 'heading'
              )
            ) {
              return DecorationSet.empty;
            }
            const decorations: Decoration[] = findCollapsedNodes(tr.doc).map(
              (block) =>
                Decoration.node(block.pos, block.pos + block.node.nodeSize, {
                  class: 'folded-content',
                })
            );
            return DecorationSet.create(tr.doc, decorations);
          }
          return oldDecoSet.map(tr.mapping, tr.doc);
        },
      },
      props: {
        decorations(state) {
          return this.getState(state);
        },
      },
    });

    return [widgetsPlugin, foldPlugin];
  }
}

// ─── Fold functions (exported for FileHeader/external use) ──────────────────

export function toggleHeadingFold(view: EditorView, headingPos: number): void {
  const node = view.state.doc.nodeAt(headingPos);
  if (!node || node.type.name !== 'heading') return;

  const collapsed = !node.attrs.collapsed;

  let headingScreenY: number | null = null;
  try {
    const domPos = view.domAtPos(headingPos + 1);
    const el =
      domPos.node instanceof HTMLElement
        ? domPos.node
        : domPos.node.parentElement;
    if (el) {
      headingScreenY = el.getBoundingClientRect().top;
    }
  } catch {
    /* ok */
  }

  const tr = view.state.tr.setNodeMarkup(headingPos, undefined, {
    ...node.attrs,
    collapsed,
  });

  view.dispatch(tr);

  if (headingScreenY !== null) {
    requestAnimationFrame(() => {
      try {
        const domPos = view.domAtPos(headingPos + 1);
        const el =
          domPos.node instanceof HTMLElement
            ? domPos.node
            : domPos.node.parentElement;
        if (el) {
          const newY = el.getBoundingClientRect().top;
          const delta = newY - headingScreenY!;
          if (Math.abs(delta) > 1) {
            const scrollArea = document.getElementById('editor-scroll-area');
            if (scrollArea) {
              scrollArea.scrollTop += delta;
            }
          }
        }
      } catch {
        /* ok */
      }
    });
  }
}

export function toggleAllHeadings(
  view: EditorView,
  collapse: boolean
): void {
  const { doc } = view.state;
  const tr = view.state.tr;

  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        collapsed: collapse,
      });
    }
  });

  if (tr.docChanged) {
    view.dispatch(tr);
  }
}

// ─── Widget creation ────────────────────────────────────────────────────────

function resolveHeadingPos(view: EditorView, el: HTMLElement, fallbackPos: number): number {
  try {
    const headingEl = el.closest('h1, h2, h3, h4, h5, h6');
    const domPos = view.posAtDOM(headingEl ?? el, 0);
    const $pos = view.state.doc.resolve(domPos);
    for (let depth = $pos.depth; depth >= 1; depth--) {
      if ($pos.node(depth).type.name === 'heading') {
        return $pos.before(depth);
      }
    }
    if (view.state.doc.nodeAt(domPos)?.type.name === 'heading') return domPos;
  } catch {
    // Fallback to initial pos if DOM mapping fails.
  }
  return fallbackPos;
}

function createHeadingWidgets(doc: ProsemirrorNode, options: HeadingExtensionOptions): Decoration[] {
  const ownerDocument = options.document ?? document;
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const $pos = doc.resolve(pos);
      if ($pos.depth > 1) return;
      if (node.content.size === 0) return;

      const collapsed = node.attrs.collapsed;
      const headingPos = pos;

      // Rendered at the end of the heading (positioned absolutely by CSS): a
      // non-editable widget right before the text makes Chromium drop the IME
      // composition on the first keystroke when the heading is the first block.
      decorations.push(
        Decoration.widget(
          pos + node.nodeSize - 1,
          (view) => {
            const anchor = ownerDocument.createElement('button');
            anchor.innerText = '#';
            anchor.type = 'button';
            anchor.className = 'heading-anchor';
            anchor.tabIndex = -1;
            anchor.addEventListener('mousedown', (event) => {
              event.preventDefault();
              if (event.button !== 0) return;
              const currentPos = resolveHeadingPos(view, anchor, headingPos);
              const currentNode = view.state.doc.nodeAt(currentPos);
              if (!currentNode || currentNode.type.name !== 'heading') return;
              const anchors = getHeadingAnchors(view.state.doc);
              const found = anchors.find((a) => a.pos === currentPos);
              if (found) {
                const md = `[${currentNode.textContent}](#${found.id})`;
                ownerDocument.defaultView?.navigator.clipboard.writeText(md).then(
                  () => options.onToast?.(tHeading('anchor.linkCopied')),
                  () => {}
                );
              }
            });

            const fold = ownerDocument.createElement('button');
            fold.innerHTML =
              '<svg fill="currentColor" width="16" height="28" viewBox="4 0 16 24" xmlns="http://www.w3.org/2000/svg"><path d="M8.23823905,10.6097108 L11.207376,14.4695888 L11.207376,14.4695888 C11.54411,14.907343 12.1719566,14.989236 12.6097108,14.652502 C12.6783439,14.5997073 12.7398293,14.538222 12.792624,14.4695888 L15.761761,10.6097108 L15.761761,10.6097108 C16.0984949,10.1719566 16.0166019,9.54410997 15.5788477,9.20737601 C15.4040391,9.07290785 15.1896811,9 14.969137,9 L9.03086304,9 L9.03086304,9 C8.47857829,9 8.03086304,9.44771525 8.03086304,10 C8.03086304,10.2205442 8.10377089,10.4349022 8.23823905,10.6097108 Z" /></svg>';
            fold.type = 'button';
            fold.className = `heading-fold${collapsed ? ' collapsed' : ''}`;
            fold.tabIndex = -1;
            fold.addEventListener('mousedown', (event) => {
              event.preventDefault();
              if (event.button !== 0) return;
              toggleHeadingFold(view, resolveHeadingPos(view, fold, headingPos));
            });

            const container = ownerDocument.createElement('span');
            container.contentEditable = 'false';
            container.className = `heading-actions${collapsed ? ' collapsed' : ''}`;
            container.appendChild(anchor);
            container.appendChild(fold);

            return container;
          },
          {
            side: 2,
            ignoreSelection: true,
            key: `heading-${pos}-${collapsed ? 'collapsed' : 'expanded'}`,
          }
        )
      );

      decorations.push(
        Decoration.widget(
          pos + node.nodeSize - 1,
          (view) => {
            const trailing = ownerDocument.createElement('span');
            trailing.className = 'heading-trailing';
            trailing.contentEditable = 'false';

            const copyBtn = ownerDocument.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'heading-copy-outline';
            copyBtn.dataset.tooltip = tHeading('pathAction.clipboard');
            copyBtn.setAttribute('aria-label', copyBtn.dataset.tooltip);
            copyBtn.tabIndex = -1;
            copyBtn.innerHTML = OUTLINE_PATH_COPY_ICON;
            copyBtn.addEventListener('mousedown', (event) => {
              event.preventDefault();
              if (event.button !== 0) return;
              options.onCopyOutlinePath?.(resolveHeadingPos(view, copyBtn, headingPos));
            });

            trailing.appendChild(copyBtn);

            if (options.onSendHeadingToChat) {
              const chatBtn = ownerDocument.createElement('button');
              chatBtn.type = 'button';
              chatBtn.className = 'heading-send-to-chat';
              chatBtn.dataset.tooltip = tHeading('pathAction.cursorChat');
              chatBtn.setAttribute('aria-label', chatBtn.dataset.tooltip);
              chatBtn.tabIndex = -1;
              chatBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/><path d="M8 10h8M8 14h5"/></svg>';
              chatBtn.addEventListener('mousedown', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (event.button !== 0) return;
                options.onSendHeadingToChat?.(resolveHeadingPos(view, chatBtn, headingPos));
              });
              trailing.appendChild(chatBtn);
            }

            if (options.onInsertIntoITerm) {
              const terminalBtn = ownerDocument.createElement('button');
              terminalBtn.type = 'button';
              terminalBtn.className = 'heading-copy-outline heading-insert-iterm';
              terminalBtn.dataset.tooltip = tHeading('pathAction.iTerm2');
              terminalBtn.setAttribute('aria-label', terminalBtn.dataset.tooltip);
              terminalBtn.tabIndex = -1;
              terminalBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="3" width="20" height="18" rx="2"/><path d="m6 8 4 4-4 4m7 0h5"/></svg>';
              terminalBtn.addEventListener('mousedown', (event) => {
                event.preventDefault();
                event.stopPropagation();
                if (event.button === 0) options.onInsertIntoITerm?.(resolveHeadingPos(view, terminalBtn, headingPos));
              });
              trailing.appendChild(terminalBtn);
            }

            return trailing;
          },
          {
            side: 1,
            ignoreSelection: true,
            key: `heading-trailing-${pos}`,
          }
        )
      );
    }
  });

  return decorations;
}
