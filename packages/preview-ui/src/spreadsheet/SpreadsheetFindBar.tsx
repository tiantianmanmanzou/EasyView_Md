import * as React from 'react';
import { LocaleProvider } from '@easyview/docx-react';
import {
  FindReplaceDialog,
  type FindMatch,
  type FindOptions,
  type FindResult,
} from '@easyview/docx-react/ui';
import { zhCN } from '@easyview/docx-i18n';
import { getLocale } from '@easyview/contracts/i18n';
import { h } from '../viewers/shared';
import { tPreview } from '../preview.i18n';

const SEARCH_ICON = '<svg class="preview-search-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>';

export interface SpreadsheetFindBarProps {
  open: boolean;
  /** Sheet-native matches kept in parallel with dialog FindMatch indexes. */
  matches: ReadonlyArray<{ ri: number; ci: number; text: string }>;
  matchIndex: number;
  onFind(query: string, options: FindOptions): FindResult | null;
  onFindNext(): FindMatch | null;
  onFindPrevious(): FindMatch | null;
  onReplace(replaceText: string): boolean;
  onReplaceAll(query: string, replaceText: string, options: FindOptions): number;
  onClose(): void;
  onInputFocus?(): void;
}

/**
 * Same Find / Find-and-Replace dialog as editable Word (top-right panel with
 * Match case / Whole words / + Replace). Sheet navigation stays in SpreadsheetViewer.
 */
export function SpreadsheetFindBar(props: SpreadsheetFindBarProps): React.ReactElement | null {
  if (!props.open) return null;

  const currentResult: FindResult | null = props.matches.length === 0
    ? null
    : {
        matches: props.matches.map((match, index) => spreadsheetMatchToFindMatch(match, index)),
        totalCount: props.matches.length,
        currentIndex: Math.min(props.matchIndex, props.matches.length - 1),
      };
  const locale = getLocale() === 'en' ? undefined : { ...zhCN, _lang: 'zh-CN' as const };

  const dialog = h(FindReplaceDialog, {
    isOpen: props.open,
    onClose: props.onClose,
    onFind: props.onFind,
    onFindNext: props.onFindNext,
    onFindPrevious: props.onFindPrevious,
    onReplace: props.onReplace,
    onReplaceAll: props.onReplaceAll,
    currentResult,
    className: 'preview-spreadsheet-find-dialog',
  });

  return h('div', {
    className: 'preview-spreadsheet-find-host',
    onMouseDown: (event: React.MouseEvent) => {
      // Keep the sheet from taking focus / entering edit via overlayer handlers.
      event.stopPropagation();
      props.onInputFocus?.();
    },
  }, h(LocaleProvider, { i18n: locale, children: dialog }));
}

export function SpreadsheetFindToolbarButton(props: {
  onClick(event: React.MouseEvent<HTMLButtonElement>): void;
}): React.ReactElement {
  return h('button', {
    type: 'button',
    className: 'preview-chrome-btn preview-chrome-btn--icon preview-spreadsheet-find-toggle',
    title: tPreview('spreadsheet.find.label'),
    'aria-label': tPreview('spreadsheet.find.label'),
    onClick: props.onClick,
    dangerouslySetInnerHTML: { __html: SEARCH_ICON },
  });
}

export function spreadsheetMatchToFindMatch(
  match: { ri: number; ci: number; text: string },
  index: number,
): FindMatch {
  return {
    paragraphIndex: match.ri,
    contentIndex: match.ci,
    startOffset: 0,
    endOffset: match.text.length,
    text: match.text,
  };
}
