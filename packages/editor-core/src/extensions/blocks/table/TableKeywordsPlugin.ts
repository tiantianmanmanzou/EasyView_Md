/**
 * TableKeywordsPlugin
 *
 * Highlights standalone keywords (TRUE, FALSE, NULL, etc.) in table cells
 * with colored badge decorations. Only matches when the entire cell content
 * is a single keyword (trimmed).
 */

import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import type { Node as ProsemirrorNode } from 'prosemirror-model';
import { getChangedRanges } from '../../../editor/lib/NodeFinder';

type BadgeColor = 'green' | 'red' | 'gray';

/** Case-insensitive keyword → color mapping */
const KEYWORDS_LOWER: Record<string, BadgeColor> = {
  true: 'green',
  yes: 'green',
  да: 'green',
  false: 'red',
  no: 'red',
  нет: 'red',
  null: 'gray',
  'n/a': 'gray',
  na: 'gray',
  none: 'gray',
};

/** Exact-match keywords (case-sensitive, for symbols) */
const KEYWORDS_EXACT: Record<string, BadgeColor> = {
  '—': 'gray',
  '-': 'gray',
  '--': 'gray',
};

function getKeywordColor(text: string): BadgeColor | null {
  const exact = KEYWORDS_EXACT[text];
  if (exact) return exact;
  return KEYWORDS_LOWER[text.toLowerCase()] ?? null;
}

function createKeywordDecorationsForCell(node: ProsemirrorNode, pos: number, decorations: Decoration[]): void {
  const trimmed = node.textContent.trim();
  if (!trimmed) return;

  const color = getKeywordColor(trimmed);
  if (!color) return;

  node.descendants((child, childOffset) => {
    if (child.isText && child.text) {
      const text = child.text;
      const start = text.search(/\S/);
      const end = text.search(/\S\s*$/) + 1;
      if (start >= 0 && end > start) {
        const from = pos + childOffset + 1 + start;
        const to = pos + childOffset + 1 + end;
        decorations.push(
          Decoration.inline(from, to, { class: `table-kw table-kw-${color}` }),
        );
      }
    }
  });
}

function createKeywordDecorations(doc: ProsemirrorNode): Decoration[] {
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name !== 'table_cell' && node.type.name !== 'table_header') {
      return;
    }
    createKeywordDecorationsForCell(node, pos, decorations);
    return false;
  });

  return decorations;
}

export const tableKeywordsKey = new PluginKey<DecorationSet>('tableKeywords');

export function tableKeywordsPlugin(): Plugin {
  return new Plugin({
    key: tableKeywordsKey,
    state: {
      init(_, state) {
        return DecorationSet.create(state.doc, createKeywordDecorations(state.doc));
      },
      apply(tr, decorationSet, _oldState, newState) {
        if (!tr.docChanged) return decorationSet.map(tr.mapping, tr.doc);
        const ranges = getChangedRanges(tr);
        if (!ranges) {
          return DecorationSet.create(newState.doc, createKeywordDecorations(newState.doc));
        }

        let mapped = decorationSet.map(tr.mapping, newState.doc);
        const seenCells = new Set<number>();
        const staleDecorations: Decoration[] = [];
        const addedDecorations: Decoration[] = [];

        for (const range of ranges) {
          const from = Math.max(0, Math.min(range.newFrom, newState.doc.content.size));
          const to = Math.max(from, Math.min(range.newTo, newState.doc.content.size));

          // Expand to enclosing cell if edit occurred inside one.
          const $from = newState.doc.resolve(from);
          let scanFrom = from;
          let scanTo = to;
          for (let d = $from.depth; d > 0; d--) {
            const parent = $from.node(d);
            if (parent.type.name === 'table_cell' || parent.type.name === 'table_header') {
              scanFrom = Math.min(scanFrom, $from.before(d));
              scanTo = Math.max(scanTo, $from.after(d));
              break;
            }
          }

          newState.doc.nodesBetween(scanFrom, scanTo, (node, pos) => {
            if (node.type.name !== 'table_cell' && node.type.name !== 'table_header') {
              return;
            }
            if (seenCells.has(pos)) return false;
            seenCells.add(pos);
            const cellEnd = pos + node.nodeSize;
            staleDecorations.push(...mapped.find(pos, cellEnd));
            createKeywordDecorationsForCell(node, pos, addedDecorations);
            return false;
          });
        }

        if (staleDecorations.length > 0) mapped = mapped.remove(staleDecorations);
        if (addedDecorations.length > 0) mapped = mapped.add(newState.doc, addedDecorations);
        return mapped;
      },
    },
    props: {
      decorations(state) {
        return tableKeywordsKey.getState(state);
      },
    },
  });
}
