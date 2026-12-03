/**
 * x-data-spreadsheet refocuses the selector's hidden IME input whenever the selection is placed,
 * including on load and reload. Opening a workbook would then pull focus out of a field the user is
 * typing in elsewhere (the file tree's rename box), and blurring that field ends the edit.
 */
import { isTextField } from './spreadsheetPaste';

function isProtectedSpreadsheetFocusTarget(active: Element | null, mount: HTMLElement): boolean {
  if (!active || active === mount) return false;
  if (active.closest('.preview-spreadsheet-find, .preview-spreadsheet-find-host, .docx-find-replace-dialog')) return true;
  return isTextField(active) && !mount.contains(active);
}

/**
 * Keep the sheet's hidden inputs from taking focus away from a text field outside `mount`
 * (rename box, find bar, …), or from another webview / window while the sheet is backgrounded.
 */
export function guardSpreadsheetFocus(mount: HTMLElement): void {
  for (const input of mount.querySelectorAll<HTMLInputElement>('.hide-input input')) {
    const focus = input.focus.bind(input);
    input.focus = (options?: FocusOptions) => {
      const ownerDocument = input.ownerDocument;
      const active = ownerDocument.activeElement;
      if (!ownerDocument.hasFocus()) return;
      if (active !== input && isProtectedSpreadsheetFocusTarget(active, mount)) return;
      focus(options);
    };
  }
}
