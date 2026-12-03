/** @vitest-environment happy-dom */
import { afterEach, expect, it, vi } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { schema } from '../../../editor/EditorSchema';
import { TableOfContents } from './TableOfContents';

afterEach(() => {
  document.body.replaceChildren();
  window.localStorage.clear();
  vi.useRealTimers();
});

function setupDoc() {
  document.body.innerHTML =
    '<div id="editor-body"><div id="editor-scroll-area"><div id="editor"></div></div></div>';
  const doc = schema.node('doc', null, [
    schema.node('heading', { level: 1 }, schema.text('需求说明')),
    schema.node('paragraph', null, schema.text('intro')),
    schema.node('heading', { level: 2 }, schema.text('分类分级字典表')),
    schema.node('paragraph', null, schema.text('dict')),
    schema.node('heading', { level: 2 }, schema.text('平台基座')),
    schema.node('paragraph', null, schema.text('base')),
  ]);
  const view = new EditorView(document.getElementById('editor')!, {
    state: EditorState.create({ schema, doc }),
  });
  const toc = new TableOfContents(view, { position: 'right' });
  toc.open();
  toc.update(view);
  return { view, toc };
}

function activeTocLabel(): string | null {
  return document.querySelector('.toc-item.active .toc-item-text')?.textContent ?? null;
}

function lastHeadingPos(view: EditorView): number {
  let pos = -1;
  view.state.doc.descendants((node, nodePos) => {
    if (node.type.name === 'heading') pos = nodePos;
  });
  return pos;
}

function placeCursorUnderLastHeading(view: EditorView): void {
  const headingPos = lastHeadingPos(view);
  const heading = view.state.doc.nodeAt(headingPos)!;
  const cursor = headingPos + heading.nodeSize + 1;
  view.dispatch(
    view.state.tr.setSelection(TextSelection.create(view.state.doc, cursor)),
  );
}

it('keeps TOC on the cursor chapter while editing under the last heading', () => {
  vi.useFakeTimers();
  const { view, toc } = setupDoc();
  try {
    placeCursorUnderLastHeading(view);
    toc.update(view, { selectionSet: true });
    expect(activeTocLabel()).toBe('平台基座');

    // Simulate a caret scroll-into-view that would otherwise resolve to the first chapter.
    const resolveSpy = vi
      .spyOn(
        toc as unknown as { resolveActiveHeadingPos: () => number },
        'resolveActiveHeadingPos',
      )
      .mockReturnValue(0);

    toc.update(view, { docChanged: true, selectionSet: true });
    expect(activeTocLabel()).toBe('平台基座');

    // Scroll listener must not override selection-driven active heading during the hold window.
    document.getElementById('editor-scroll-area')!.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(150);
    expect(activeTocLabel()).toBe('平台基座');

    resolveSpy.mockRestore();
  } finally {
    toc.destroy();
    view.destroy();
  }
});

it('stays on the cursor chapter after a headingsDirty rebuild from mid-doc edits', () => {
  const { view, toc } = setupDoc();
  try {
    // Edit before the last heading so later heading positions shift (headingsDirty).
    const bodyPos = 1 + view.state.doc.child(0).nodeSize + 1;
    const tr = view.state.tr.insertText('更多内容', bodyPos);
    tr.setSelection(TextSelection.create(tr.doc, bodyPos + '更多内容'.length));
    view.dispatch(tr);

    placeCursorUnderLastHeading(view);
    toc.update(view, { docChanged: true, selectionSet: true });
    expect(activeTocLabel()).toBe('平台基座');

    view.dispatch(view.state.tr.insertText('！', view.state.selection.from));
    toc.update(view, { docChanged: true, selectionSet: true });
    expect(activeTocLabel()).toBe('平台基座');
  } finally {
    toc.destroy();
    view.destroy();
  }
});
