/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { schema } from '../../../editor/EditorSchema';
import { TableCellView } from './TableCellView';

function headerCell() {
  const paragraph = schema.nodes.paragraph.create(null, schema.text('列名'));
  return schema.nodes.table_header.create(null, paragraph);
}

describe('table header filter button mutations', () => {
  it('ignores filter-button childList changes on the header cell', () => {
    const view = new TableCellView(headerCell());
    const button = document.createElement('button');
    button.className = 'easyview-table-filter-btn';

    expect(
      view.ignoreMutation({
        type: 'childList',
        target: view.dom,
        addedNodes: [button] as unknown as NodeList,
        removedNodes: [] as unknown as NodeList,
      } as unknown as MutationRecord),
    ).toBe(true);

    expect(
      view.ignoreMutation({
        type: 'childList',
        target: view.dom,
        addedNodes: [] as unknown as NodeList,
        removedNodes: [button] as unknown as NodeList,
      } as unknown as MutationRecord),
    ).toBe(true);
  });

  it('still reports mutations inside the editable content viewport', () => {
    const view = new TableCellView(headerCell());
    const stray = document.createElement('span');
    expect(
      view.ignoreMutation({
        type: 'childList',
        target: view.contentDOM,
        addedNodes: [stray] as unknown as NodeList,
        removedNodes: [] as unknown as NodeList,
      } as unknown as MutationRecord),
    ).toBe(false);
  });
});

