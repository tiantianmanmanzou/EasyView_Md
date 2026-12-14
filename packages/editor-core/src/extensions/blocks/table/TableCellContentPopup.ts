import type { Node as ProsemirrorNode } from 'prosemirror-model';
import type { EditorRuntimeContext } from '../../../runtime/editorRuntimeContext';
import {
  createCellPopupEditor,
  disposeCellPopupEditor,
  getCellPopupEditor,
  locateCellNode,
  saveCellPopupContent,
} from './cellPopupEditor';
import { tTable } from './table.i18n';

/** Dispatched on window while a cell popup exists; the main floating toolbar stays hidden in between. */
export const TABLE_CELL_POPUP_OPEN_EVENT = 'easyview-table-cell-popup-open';
export const TABLE_CELL_POPUP_CLOSE_EVENT = 'easyview-table-cell-popup-close';

let activePopup: HTMLDivElement | null = null;
let activeCell: HTMLTableCellElement | null = null;
let activeRuntimeContext: EditorRuntimeContext | null = null;
let outsidePointerHandler: ((event: PointerEvent) => void) | null = null;
let escapeHandler: ((event: KeyboardEvent) => void) | null = null;
let repositionHandler: ((event: Event) => void) | null = null;

function closeActivePopup(): void {
  if (!activePopup) return;

  // Save edited content back into the cell on every exit path.
  const view = activeRuntimeContext?.getEditorView() ?? null;
  if (view && activeCell) {
    saveCellPopupContent(view, activeCell);
    view.focus();
  }
  disposeCellPopupEditor();
  activePopup.remove();
  activePopup = null;
  activeCell = null;
  activeRuntimeContext = null;
  if (outsidePointerHandler) document.removeEventListener('pointerdown', outsidePointerHandler, true);
  if (escapeHandler) document.removeEventListener('keydown', escapeHandler, true);
  if (repositionHandler) {
    document.removeEventListener('scroll', repositionHandler, true);
    window.removeEventListener('resize', repositionHandler);
    repositionHandler = null;
  }
  outsidePointerHandler = null;
  escapeHandler = null;
  window.dispatchEvent(new Event(TABLE_CELL_POPUP_CLOSE_EVENT));
}

function ensureStyles(): void {
  if (document.getElementById('easyview-table-cell-popup-styles')) return;
  const style = document.createElement('style');
  style.id = 'easyview-table-cell-popup-styles';
  style.textContent = `
    /* The doubled linear-gradient flattens semi-transparent theme widget backgrounds
       the same way webview.scss does for its floating layers, so the popup is fully
       opaque and never shows the table/cell behind it. z-index sits above every
       webview layer (max elsewhere: 10050). */
    .easyview-table-cell-popup { position:fixed; z-index:100000; box-sizing:border-box; max-width:calc(100vw - 20px); overflow:auto; padding:16px 32px 16px 20px; border:1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.3)); border-radius:8px; background:linear-gradient(var(--vscode-editorWidget-background, #252526), var(--vscode-editorWidget-background, #252526)), var(--vscode-editor-background, #1e1e1e); color:var(--vscode-editor-foreground, #1f2328); box-shadow:0 10px 28px rgba(0,0,0,.22); font:inherit; line-height:inherit; white-space:normal; overflow-wrap:anywhere; cursor:text; text-align:left; }
    .easyview-table-cell-popup:focus, .easyview-table-cell-popup .ProseMirror { outline:none; }
    /* #editor-scroll-area sets scrollbar-color, which is inherited and makes Chromium draw the
       15px standard scrollbar and ignore ::-webkit-scrollbar. Reset it so the vertical bar can
       be 20% of that width (3px). */
    .easyview-table-cell-popup { scrollbar-color:auto; scrollbar-width:auto; }
    /* Two classes: must outrank the desktop shell's body.easyview-desktop ::-webkit-scrollbar. */
    .easyview-table-cell-popup.ProseMirror::-webkit-scrollbar { width:3px; height:3px; }
    .easyview-table-cell-popup.ProseMirror::-webkit-scrollbar-thumb { background:transparent; border-radius:2px; }
    .easyview-table-cell-popup.ProseMirror:hover::-webkit-scrollbar-thumb,
    .easyview-table-cell-popup.ProseMirror.is-scrolling::-webkit-scrollbar-thumb {
      background:var(--vscode-scrollbarSlider-background, rgba(128,128,128,.3));
    }
    /* Zero-height sticky row: keeps the close button pinned to the popup's top-right while the content scrolls. */
    .easyview-table-cell-popup-actions { position:sticky; top:0; z-index:3; height:0; display:flex; justify-content:flex-end; }
    .easyview-table-cell-popup-close { position:relative; top:-12px; right:-28px; display:inline-flex; align-items:center; justify-content:center; flex:none; width:22px; height:22px; padding:0; border:0; border-radius:4px; background:transparent; color:var(--vscode-icon-foreground, currentColor); opacity:.7; cursor:pointer; }
    .easyview-table-cell-popup-close:hover { opacity:1; background:var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.2)); }
    .easyview-table-cell-popup-close:focus-visible { opacity:1; outline:1px solid var(--vscode-focusBorder, #4080d0); outline-offset:-1px; }
    .easyview-table-cell-popup-close svg { display:block; width:12px; height:12px; }
    .easyview-table-cell-popup--small { width:min(42vw, 480px); max-height:min(38vh, 320px); }
    .easyview-table-cell-popup--medium { width:min(62vw, 760px); max-height:min(52vh, 520px); }
    .easyview-table-cell-popup--large { width:min(72vw, 1080px); max-height:min(64vh, 680px); }
    /* EditorView nests a .ProseMirror inside the mount. Cancel the canvas's
       centered 832px reading column for every block in that nested editor. */
    .easyview-table-cell-popup.ProseMirror > *,
    .easyview-table-cell-popup .ProseMirror > * { max-width:none !important; margin-left:0 !important; margin-right:0 !important; text-align:left !important; }
    .easyview-table-cell-popup > :first-child { margin-top:0; }
    .easyview-table-cell-popup > :last-child { margin-bottom:0; }
    .easyview-table-cell-popup p { margin:0 0 12px; text-align:left !important; }
    .easyview-table-cell-popup ul,.easyview-table-cell-popup ol { margin:0 0 12px; padding-left:1.6em; text-align:left !important; }
    .easyview-table-cell-popup blockquote { margin:0 0 12px; padding-left:12px; border-left:3px solid var(--vscode-textBlockQuote-border, #888); text-align:left !important; }
    .easyview-table-cell-popup pre { max-width:100%; overflow:auto; padding:10px; border-radius:4px; background:var(--vscode-textCodeBlock-background, rgba(128,128,128,.12)); text-align:left !important; }
    .easyview-table-cell-popup img,.easyview-table-cell-popup video { max-width:100%; height:auto; }
    .easyview-table-cell-popup .table-wrapper { width:100% !important; max-width:none !important; overflow:auto; margin:8px 0 !important; }
    .easyview-table-cell-popup table { border-collapse:collapse; border-spacing:0; table-layout:fixed; width:100%; max-width:none; margin-left:0 !important; margin-right:0 !important; }
    /* !important beats cell alignment attrs written as inline text-align. */
    .easyview-table-cell-popup th,.easyview-table-cell-popup td { position:relative; box-sizing:border-box; min-width:0; max-width:none; padding:8px 12px; border:1px solid var(--vscode-editorWidget-border, rgba(128,128,128,.3)); text-align:left !important; vertical-align:top; white-space:normal; overflow-wrap:anywhere; word-break:break-word; }
    .easyview-table-cell-popup th { background:var(--vscode-editor-inactiveSelectionBackground, rgba(128,128,128,.12)); font-weight:600; }
    .easyview-table-cell-popup .easyview-table-cell-content { text-align:left !important; align-items:stretch !important; }
  `;
  document.head.appendChild(style);
}

function createCloseActions(): HTMLDivElement {
  const actions = document.createElement('div');
  actions.className = 'easyview-table-cell-popup-actions';
  actions.contentEditable = 'false';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'easyview-table-cell-popup-close';
  close.title = tTable('cellPopup.close');
  close.setAttribute('aria-label', tTable('cellPopup.close'));
  close.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>';
  close.addEventListener('click', closeActivePopup);
  actions.appendChild(close);
  return actions;
}

function getPopupSize(node: ProsemirrorNode): 'small' | 'medium' | 'large' {
  const textLength = node.textContent?.trim().length ?? 0;
  let hasComplexBlock = false;
  let blockCount = 0;
  node.descendants((child) => {
    if (child.isBlock && child.type.name !== 'paragraph') blockCount += 1;
    if (['table', 'code_block', 'image', 'video', 'audio', 'math_block'].includes(child.type.name)) {
      hasComplexBlock = true;
    }
    return true;
  });
  if (!hasComplexBlock && textLength <= 160 && blockCount <= 2) return 'small';
  if (!hasComplexBlock && textLength <= 900 && blockCount <= 10) return 'medium';
  return 'large';
}

export function showTableCellContentPopup(cell: HTMLTableCellElement, runtime: EditorRuntimeContext): void {
  closeActivePopup();
  ensureStyles();

  const view = runtime.getEditorView();
  if (!view) return;
  const located = locateCellNode(view, cell);
  if (!located) return;

  // A dedicated ProseMirror editor mounted inside the popup, giving the same
  // typing experience as the main editor (markdown shortcuts, undo, paste).
  const popup = document.createElement('div');
  popup.className = `easyview-table-cell-popup easyview-table-cell-popup--${getPopupSize(located.node)} ProseMirror`;
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-label', tTable('cellPopup.label'));
  const popupEditor = createCellPopupEditor(located.node, popup);
  if (!popupEditor) return;
  popup.prepend(createCloseActions());
  view.dom.parentElement!.appendChild(popup);
  activePopup = popup;
  window.dispatchEvent(new Event(TABLE_CELL_POPUP_OPEN_EVENT));
  activeCell = cell;
  activeRuntimeContext = runtime;

  const padding = 10;

  // Anchor the popup to the cell's top-left corner so it reads as an
  // expansion of the cell itself rather than a detached second window.
  // Clamp only to keep the whole popup on screen when the cell hugs an edge.
  const placePopup = (): void => {
    if (!activePopup || !activeCell) return;
    const rect = activeCell.getBoundingClientRect();
    // Once the cell scrolls out of the viewport there is no anchor left;
    // close (and save) instead of leaving a floating window.
    if (
      rect.right < padding ||
      rect.bottom < padding ||
      rect.left > window.innerWidth - padding ||
      rect.top > window.innerHeight - padding
    ) {
      closeActivePopup();
      return;
    }
    const size = activePopup.getBoundingClientRect();
    const left = Math.max(0, Math.min(rect.left, window.innerWidth - size.width - padding));
    const top = Math.max(0, Math.min(rect.top, window.innerHeight - size.height - padding));
    activePopup.style.left = `${left}px`;
    activePopup.style.top = `${top}px`;
  };
  placePopup();

  // The popup sits on the cell, so keep it glued to the cell while the
  // document scrolls; the illusion breaks if it is left behind.
  repositionHandler = (event: Event) => {
    // Scrolling inside the popup must not move its anchor.
    if (event.target instanceof Node && activePopup?.contains(event.target)) return;
    placePopup();
  };
  document.addEventListener('scroll', repositionHandler, true);
  window.addEventListener('resize', repositionHandler);

  outsidePointerHandler = (event) => {
    if (!activePopup?.contains(event.target as Node)) closeActivePopup();
  };
  escapeHandler = (event) => {
    if (event.key === 'Escape') closeActivePopup();
  };
  requestAnimationFrame(() => {
    if (!activePopup) return;
    document.addEventListener('pointerdown', outsidePointerHandler!, true);
    document.addEventListener('keydown', escapeHandler!, true);
    // Focus the popup editor with the caret at the end of its content.
    getCellPopupEditor()?.focus();
  });
}

export function closeTableCellContentPopup(_runtime?: EditorRuntimeContext): void {
  closeActivePopup();
}
