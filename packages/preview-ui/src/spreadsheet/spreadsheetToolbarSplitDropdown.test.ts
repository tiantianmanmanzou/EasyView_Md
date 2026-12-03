/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from 'vitest';
import { attachSpreadsheetToolbarSplitDropdowns } from './spreadsheetToolbarSplitDropdown';

function mountValueDropdown(titleText: string, items: string[]): {
  mount: HTMLElement;
  title: HTMLElement;
  arrow: HTMLElement;
  content: HTMLElement;
  itemNodes: HTMLElement[];
} {
  const mount = document.createElement('div');
  const btn = document.createElement('div');
  btn.className = 'x-spreadsheet-toolbar-btn';
  const dropdown = document.createElement('div');
  dropdown.className = 'x-spreadsheet-dropdown';
  const header = document.createElement('div');
  header.className = 'x-spreadsheet-dropdown-header';
  const title = document.createElement('div');
  title.className = 'x-spreadsheet-dropdown-title';
  title.textContent = titleText;
  const arrow = document.createElement('div');
  arrow.className = 'x-spreadsheet-icon arrow-right';
  arrow.innerHTML = '<div class="x-spreadsheet-icon-img arrow-down"></div>';
  const content = document.createElement('div');
  content.className = 'x-spreadsheet-dropdown-content';
  content.style.display = 'none';
  const itemNodes = items.map((label) => {
    const item = document.createElement('div');
    item.className = 'x-spreadsheet-item';
    item.textContent = label;
    content.append(item);
    return item;
  });
  header.append(title, arrow);
  dropdown.append(header, content);
  btn.append(dropdown);
  mount.append(btn);
  document.body.append(mount);
  return { mount, title, arrow, content, itemNodes };
}

describe('attachSpreadsheetToolbarSplitDropdowns', () => {
  it('re-applies the last value when the title is clicked and the menu is closed', () => {
    const { mount, title, content, itemNodes } = mountValueDropdown('Calibri', ['Arial', 'Calibri']);
    const clicks: string[] = [];
    itemNodes.forEach((item) => item.addEventListener('click', () => clicks.push(item.textContent ?? '')));
    const dispose = attachSpreadsheetToolbarSplitDropdowns(mount);
    itemNodes[1]!.click();
    expect(clicks).toEqual(['Calibri']);
    content.style.display = 'none';
    title.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(clicks).toEqual(['Calibri', 'Calibri']);
    dispose();
    mount.remove();
  });

  it('does not force a re-apply when the arrow is clicked', () => {
    const { mount, arrow, itemNodes } = mountValueDropdown('11', ['10', '11', '12']);
    const spy = vi.fn();
    itemNodes[1]!.addEventListener('click', spy);
    const dispose = attachSpreadsheetToolbarSplitDropdowns(mount);
    itemNodes[1]!.click();
    spy.mockClear();
    arrow.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(spy).not.toHaveBeenCalled();
    dispose();
    mount.remove();
  });
});
