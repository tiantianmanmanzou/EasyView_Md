/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from 'vitest';
import { keymap } from 'prosemirror-keymap';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { schema } from '../../../editor/EditorSchema';
import { SmartTextExtension } from '../smart-text/SmartTextExtension';
import { SlashMenuExtension } from './SlashMenuExtension';

function buildPlugins(order: 'slash-first' | 'smart-first') {
  const slash = new SlashMenuExtension();
  const smart = new SmartTextExtension();
  const exts = order === 'slash-first' ? [slash, smart] : [smart, slash];
  return exts.flatMap((ext) => {
    const maps = ext.keymaps(schema);
    return [
      ...(Object.keys(maps).length ? [keymap(maps)] : []),
      ...ext.plugins(schema),
    ];
  });
}

function createView(order: 'slash-first' | 'smart-first'): EditorView {
  Element.prototype.scrollIntoView = function scrollIntoView() { /* jsdom */ };
  const mount = document.createElement('div');
  document.body.appendChild(mount);
  const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('/')])]);
  const state = EditorState.create({
    doc,
    plugins: buildPlugins(order),
    selection: TextSelection.create(doc, 2),
  });
  return new EditorView(mount, { state });
}

function pressEnter(view: EditorView): boolean | undefined {
  const handled = view.someProp('handleKeyDown', (f) => f(view, new KeyboardEvent('keydown', {
    key: 'Enter',
    code: 'Enter',
    bubbles: true,
    cancelable: true,
  })));
  return handled === true ? true : handled === false ? false : undefined;
}

describe('slash menu Enter vs SmartText splitBlock', () => {
  const views: EditorView[] = [];
  afterEach(() => {
    for (const view of views.splice(0)) {
      view.destroy();
      view.dom.parentElement?.remove();
    }
    document.body.querySelectorAll('.slash-menu').forEach((el) => el.remove());
  });

  it('with slash menu before SmartText, Enter inserts heading and removes "/"', () => {
    const view = createView('slash-first');
    views.push(view);
    view.focus();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));

    expect(document.querySelector('.slash-menu')).not.toBeNull();
    expect(pressEnter(view)).toBe(true);

    const first = view.state.doc.firstChild;
    expect(first?.type.name).toBe('heading');
    expect(first?.attrs.level).toBe(1);
    expect(view.state.doc.textContent).not.toContain('/');
    expect(view.state.doc.childCount).toBe(1);
  });

  it('document capture keydown confirms Enter even when SmartText is registered first', () => {
    // Production also attaches a capture-phase document listener so VS Code webviews
    // and earlier PM plugins cannot steal ↑/↓/Enter while the menu is open.
    const view = createView('smart-first');
    views.push(view);
    view.focus();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));

    const menu = document.querySelector('.slash-menu');
    expect(menu).not.toBeNull();
    expect((menu as HTMLElement).style.display).not.toBe('none');

    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    }));
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      bubbles: true,
      cancelable: true,
    }));

    const first = view.state.doc.firstChild;
    expect(first?.type.name).toBe('heading');
    expect(first?.attrs.level).toBe(2);
    expect(view.state.doc.textContent).not.toContain('/');
  });
});
