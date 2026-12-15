import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

type MarkdownSerializeState = {
  out: string;
  inTable?: boolean;
  write: (text: string) => void;
  ensureNewLine: () => void;
  closeBlock: (node: ProseMirrorNode) => void;
  renderInline: (node: ProseMirrorNode) => void;
};

function childNodes(node: ProseMirrorNode): ProseMirrorNode[] {
  const nodes: ProseMirrorNode[] = [];
  node.forEach((child) => nodes.push(child));
  return nodes;
}

function cellColumnSpan(cell: ProseMirrorNode) {
  const span = Number(cell.attrs?.colspan ?? 1);
  return Number.isFinite(span) && span > 0 ? Math.floor(span) : 1;
}

function expandRowCells(row: ProseMirrorNode) {
  const cells: Array<ProseMirrorNode | null> = [];
  row.forEach((cell) => {
    cells.push(cell);
    const extra = cellColumnSpan(cell) - 1;
    for (let i = 0; i < extra; i++) {
      cells.push(null);
    }
  });
  return cells;
}

/** Collapse cell blocks to a single GFM-safe inline segment. */
function renderCellContent(
  state: MarkdownSerializeState,
  cell: ProseMirrorNode | null
) {
  if (!cell) {
    return;
  }
  const start = state.out.length;
  const blocks = childNodes(cell);
  blocks.forEach((block, index) => {
    if (index > 0) {
      state.write(" ");
    }
    if (block.isTextblock) {
      state.renderInline(block);
    } else if (block.textContent) {
      state.write(block.textContent);
    }
  });
  const raw = state.out.slice(start);
  const escaped = raw
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|")
    .replace(/\s+/g, " ")
    .trim();
  state.out = state.out.slice(0, start) + escaped;
}

function writeRow(
  state: MarkdownSerializeState,
  cells: Array<ProseMirrorNode | null>,
  columnCount: number
) {
  const padded = [...cells];
  while (padded.length < columnCount) {
    padded.push(null);
  }
  state.write("| ");
  padded.slice(0, columnCount).forEach((cell, index) => {
    if (index > 0) {
      state.write(" | ");
    }
    renderCellContent(state, cell);
  });
  state.write(" |");
  state.ensureNewLine();
}

/**
 * Serialize TipTap/ProseMirror table nodes to GFM markdown tables.
 * Tolerates body-only tables, multi-paragraph cells, and colspan padding —
 * the stock tiptap-markdown serializer falls back to `[table]` for those.
 */
export function serializeMarkdownTable(
  state: MarkdownSerializeState,
  node: ProseMirrorNode
) {
  const rows = childNodes(node);
  if (rows.length === 0) {
    return;
  }

  const expandedRows = rows.map(expandRowCells);
  const columnCount = Math.max(
    1,
    ...expandedRows.map((cells) => cells.length)
  );

  state.inTable = true;
  writeRow(state, expandedRows[0], columnCount);
  state.write(
    `| ${Array.from({ length: columnCount }, () => "---").join(" | ")} |`
  );
  state.ensureNewLine();
  for (let index = 1; index < expandedRows.length; index++) {
    writeRow(state, expandedRows[index], columnCount);
  }
  state.closeBlock(node);
  state.inTable = false;
}
