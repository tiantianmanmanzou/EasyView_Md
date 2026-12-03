/**
 * Option E interaction for Excel value dropdowns (format / font / size):
 * click the value → re-apply the last chosen item; click the arrow → open/close menu.
 */

const VALUE_DROPDOWN = '.x-spreadsheet-toolbar-btn:has(.x-spreadsheet-dropdown-title) .x-spreadsheet-dropdown';
const LAST_VALUE_ATTR = 'data-easyview-last-value';

function isMenuOpen(content: HTMLElement): boolean {
  return content.style.display === 'block' || getComputedStyle(content).display === 'block';
}

function rememberSelection(dropdown: HTMLElement, label: string): void {
  const value = label.trim();
  if (value) dropdown.setAttribute(LAST_VALUE_ATTR, value);
}

/** Wire split hit-targets on every value dropdown under the spreadsheet toolbar. */
export function attachSpreadsheetToolbarSplitDropdowns(mount: HTMLElement): () => void {
  const onItemClick = (event: Event): void => {
    const item = (event.target as Element | null)?.closest?.('.x-spreadsheet-item');
    if (!(item instanceof HTMLElement) || !mount.contains(item)) return;
    const dropdown = item.closest(VALUE_DROPDOWN);
    if (!(dropdown instanceof HTMLElement)) return;
    rememberSelection(dropdown, item.textContent ?? '');
  };

  const onHeaderClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const header = target.closest('.x-spreadsheet-dropdown-header');
    if (!(header instanceof HTMLElement) || !mount.contains(header)) return;
    const dropdown = header.closest(VALUE_DROPDOWN);
    if (!(dropdown instanceof HTMLElement)) return;
    const content = dropdown.querySelector<HTMLElement>('.x-spreadsheet-dropdown-content');
    if (!content) return;

    const onTitle = Boolean(target.closest('.x-spreadsheet-dropdown-title'));
    const onArrow = Boolean(target.closest('.x-spreadsheet-icon.arrow-right'));
    if (!onTitle && !onArrow) return;

    // Keep the title label in sync as a last-value fallback (toolbar setState updates it).
    const title = header.querySelector('.x-spreadsheet-dropdown-title');
    if (title?.textContent) rememberSelection(dropdown, title.textContent);

    if (onTitle && !onArrow) {
      // Value side: re-apply last choice when the menu is closed (Office split behaviour).
      if (!isMenuOpen(content)) {
        const last = dropdown.getAttribute(LAST_VALUE_ATTR);
        if (last) {
          const match = [...content.querySelectorAll<HTMLElement>('.x-spreadsheet-item')]
            .find((item) => (item.textContent ?? '').trim() === last);
          if (match) {
            event.preventDefault();
            event.stopImmediatePropagation();
            match.click();
            return;
          }
        }
      }
      // Fall through: open/close via the library header handler.
      return;
    }

    // Arrow side: only toggle the menu (default header behaviour).
  };

  // Seed last-value from the visible title once the toolbar exists.
  for (const dropdown of mount.querySelectorAll<HTMLElement>(VALUE_DROPDOWN)) {
    const title = dropdown.querySelector('.x-spreadsheet-dropdown-title');
    if (title?.textContent) rememberSelection(dropdown, title.textContent);
  }

  mount.addEventListener('click', onItemClick, true);
  mount.addEventListener('click', onHeaderClick, true);
  return () => {
    mount.removeEventListener('click', onItemClick, true);
    mount.removeEventListener('click', onHeaderClick, true);
  };
}
