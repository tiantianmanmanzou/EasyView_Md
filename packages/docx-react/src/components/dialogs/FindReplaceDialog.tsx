/**
 * Find and Replace Dialog Component
 *
 * Modal dialog for searching and replacing text in the document.
 * Supports find, find next/previous, replace, and replace all operations.
 *
 * Logic and utilities are in separate files:
 * - findReplaceUtils.ts — Pure search/replace functions and types
 * - useFindReplace.ts   — React hook for dialog state management
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { CSSProperties, KeyboardEvent, ChangeEvent } from 'react';
import { useTranslation } from '../../i18n';

// Re-export types and utilities so existing imports still work
export type { FindMatch, FindOptions, FindResult, HighlightOptions } from './findReplaceUtils';
export {
  createDefaultFindOptions,
  findAllMatches,
  escapeRegexString,
  createSearchPattern,
  replaceAllInContent,
  replaceFirstInContent,
  getMatchCountText,
  isEmptySearch,
  getDefaultHighlightOptions,
  findInDocument,
  findInParagraph,
  scrollToMatch,
} from './findReplaceUtils';

export type {
  FindReplaceOptions,
  FindReplaceState,
  UseFindReplaceReturn,
} from '../../hooks/useFindReplace';
export { useFindReplace } from '../../hooks/useFindReplace';

import type { FindOptions, FindResult, FindMatch } from './findReplaceUtils';

// ============================================================================
// PROPS
// ============================================================================

/**
 * Props for the FindReplaceDialog component
 */
export interface FindReplaceDialogProps {
  /** Whether the dialog is open */
  isOpen: boolean;
  /** Callback when dialog is closed */
  onClose: () => void;
  /** Callback when searching for text */
  onFind: (searchText: string, options: FindOptions) => FindResult | null;
  /** Callback when navigating to next match */
  onFindNext: () => FindMatch | null;
  /** Callback when navigating to previous match */
  onFindPrevious: () => FindMatch | null;
  /** Callback when replacing current match */
  onReplace: (replaceText: string) => boolean;
  /** Callback when replacing all matches */
  onReplaceAll: (searchText: string, replaceText: string, options: FindOptions) => number;
  /** Callback to highlight matches in document */
  onHighlightMatches?: (matches: FindMatch[]) => void;
  /** Callback to clear highlights */
  onClearHighlights?: () => void;
  /** Initial search text (e.g., from selected text) */
  initialSearchText?: string;
  /** Whether to start in replace mode */
  replaceMode?: boolean;
  /** Current match result (from external state) */
  currentResult?: FindResult | null;
  /** Additional CSS class */
  className?: string;
  /** Additional inline styles */
  style?: CSSProperties;
}

// ============================================================================
// STYLES — match Markdown find-replace floating panel
// ============================================================================

const DIALOG_OVERLAY_STYLE: CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  backgroundColor: 'transparent',
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'flex-end',
  zIndex: 10000,
  pointerEvents: 'none',
};

const DIALOG_CONTENT_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '8px',
  width: 'max-content',
  maxWidth: 'calc(100vw - 16px)',
  margin: '12px 16px',
  padding: '10px 12px',
  backgroundColor: 'var(--doc-surface, var(--vscode-editorWidget-background, #252526))',
  border: '1px solid var(--doc-border, var(--vscode-editorWidget-border, #454545))',
  borderRadius: '12px',
  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.28)',
  pointerEvents: 'auto',
  boxSizing: 'border-box',
};

const ROW_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
};

const INPUT_GROUP_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flex: '0 0 220px',
  width: '220px',
  minWidth: '220px',
  maxWidth: '220px',
  height: '28px',
  boxSizing: 'border-box',
  overflow: 'hidden',
  backgroundColor: 'var(--doc-bg-input, var(--vscode-input-background, #3c3c3c))',
  border: '1px solid var(--doc-border-input, var(--vscode-input-border, rgba(128, 128, 128, 0.35)))',
  borderRadius: '8px',
  padding: '0 8px',
};

const INPUT_GROUP_FOCUS_STYLE: CSSProperties = {
  ...INPUT_GROUP_STYLE,
  borderColor: 'var(--doc-link, var(--vscode-focusBorder, #65aaf5))',
};

const INPUT_STYLE: CSSProperties = {
  display: 'block',
  boxSizing: 'border-box',
  width: '100%',
  minWidth: 0,
  height: '26px',
  margin: 0,
  padding: 0,
  border: 'none',
  outline: 'none',
  boxShadow: 'none',
  background: 'transparent',
  color: 'var(--doc-text, var(--vscode-input-foreground, #cccccc))',
  font: 'inherit',
  fontSize: '13px',
  lineHeight: '26px',
  caretColor: 'var(--doc-text, var(--vscode-input-foreground, #cccccc))',
};

const ICON_BUTTON_STYLE: CSSProperties = {
  width: '24px',
  height: '24px',
  padding: 0,
  margin: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'transparent',
  border: 'none',
  borderRadius: '3px',
  color: 'var(--doc-text, var(--vscode-foreground, #cccccc))',
  fontSize: '11px',
  fontWeight: 600,
  cursor: 'pointer',
  flexShrink: 0,
};

const ICON_BUTTON_ACTIVE_STYLE: CSSProperties = {
  ...ICON_BUTTON_STYLE,
  backgroundColor: 'var(--doc-bg-hover, rgba(128, 128, 128, 0.28))',
  color: 'var(--doc-link, var(--vscode-focusBorder, #65aaf5))',
};

const NAV_BUTTON_STYLE: CSSProperties = {
  ...ICON_BUTTON_STYLE,
  fontSize: '14px',
  fontWeight: 500,
};

const NAV_BUTTON_DISABLED_STYLE: CSSProperties = {
  ...NAV_BUTTON_STYLE,
  color: 'var(--doc-text-placeholder, #6c6c6c)',
  cursor: 'not-allowed',
  opacity: 0.55,
};

const COUNTER_STYLE: CSSProperties = {
  minWidth: '70px',
  padding: '0 8px',
  fontSize: '12px',
  color: 'var(--doc-text-muted, var(--vscode-descriptionForeground, #999999))',
  textAlign: 'center',
  flexShrink: 0,
};

const ACTION_BUTTON_STYLE: CSSProperties = {
  height: '28px',
  padding: '0 12px',
  background: 'transparent',
  border: '1px solid var(--doc-border, var(--vscode-button-border, #454545))',
  borderRadius: '4px',
  color: 'var(--doc-text, var(--vscode-foreground, #cccccc))',
  fontSize: '12px',
  cursor: 'pointer',
};

const ACTION_BUTTON_DISABLED_STYLE: CSSProperties = {
  ...ACTION_BUTTON_STYLE,
  color: 'var(--doc-text-placeholder, #6c6c6c)',
  cursor: 'not-allowed',
  opacity: 0.55,
};

const CLOSE_BUTTON_STYLE: CSSProperties = {
  ...ICON_BUTTON_STYLE,
  fontSize: '20px',
  lineHeight: 1,
  fontWeight: 400,
};

const TOGGLE_BUTTON_STYLE: CSSProperties = {
  ...ICON_BUTTON_STYLE,
  fontSize: '10px',
};

const DIALOG_CSS = `
.docx-find-replace-dialog-input::placeholder {
  color: var(--doc-text-placeholder, var(--vscode-input-placeholderForeground, #6c6c6c));
}
.docx-find-replace-dialog-icon-btn:hover:not(:disabled),
.docx-find-replace-dialog-nav:hover:not(:disabled),
.docx-find-replace-dialog-toggle:hover,
.docx-find-replace-dialog-close:hover,
.docx-find-replace-dialog-action:hover:not(:disabled) {
  background: var(--doc-bg-hover, rgba(128, 128, 128, 0.22));
}
`;

const AUTO_SEARCH_DELAY_MS = 220;

// ============================================================================
// MAIN COMPONENT
// ============================================================================

/**
 * FindReplaceDialog component - Modal for finding and replacing text
 */
export function FindReplaceDialog({
  isOpen,
  onClose,
  onFind,
  onFindNext,
  onFindPrevious,
  onReplace,
  onReplaceAll,
  onHighlightMatches,
  onClearHighlights,
  initialSearchText = '',
  replaceMode = false,
  currentResult,
  className,
  style,
}: FindReplaceDialogProps): React.ReactElement | null {
  const { t } = useTranslation();

  // State
  const [searchText, setSearchText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [showReplace, setShowReplace] = useState(replaceMode);
  const [matchCase, setMatchCase] = useState(false);
  const [matchWholeWord, setMatchWholeWord] = useState(false);
  const [result, setResult] = useState<FindResult | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const [replaceFocused, setReplaceFocused] = useState(false);

  // Refs
  const searchInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const onFindRef = useRef(onFind);
  const onHighlightMatchesRef = useRef(onHighlightMatches);
  const onClearHighlightsRef = useRef(onClearHighlights);

  useEffect(() => {
    onFindRef.current = onFind;
    onHighlightMatchesRef.current = onHighlightMatches;
    onClearHighlightsRef.current = onClearHighlights;
  }, [onFind, onHighlightMatches, onClearHighlights]);

  // Sync with external result if provided
  useEffect(() => {
    if (currentResult !== undefined) {
      setResult(currentResult);
    }
  }, [currentResult]);

  // Initialize when dialog opens
  useEffect(() => {
    if (isOpen) {
      setSearchText(initialSearchText);
      setReplaceText('');
      setShowReplace(replaceMode);
      setResult(null);

      setTimeout(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }, 100);
    } else {
      onClearHighlightsRef.current?.();
    }
  }, [isOpen, initialSearchText, replaceMode]);

  const clearSearchResult = useCallback(() => {
    setResult(null);
    onClearHighlightsRef.current?.();
  }, []);

  const performSearch = useCallback(
    (nextSearchText: string, options: FindOptions) => {
      if (!nextSearchText.trim()) {
        clearSearchResult();
        return;
      }

      const searchResult = onFindRef.current(nextSearchText, options);
      setResult(searchResult);

      if (searchResult?.matches) {
        onHighlightMatchesRef.current?.(searchResult.matches);
      } else {
        onClearHighlightsRef.current?.();
      }
    },
    [clearSearchResult]
  );

  useEffect(() => {
    if (!isOpen) return;

    if (!searchText.trim()) {
      clearSearchResult();
      return;
    }

    const timeoutId = window.setTimeout(() => {
      performSearch(searchText, { matchCase, matchWholeWord });
    }, AUTO_SEARCH_DELAY_MS);

    return () => window.clearTimeout(timeoutId);
  }, [isOpen, searchText, matchCase, matchWholeWord, performSearch, clearSearchResult]);

  const handleSearchChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    setSearchText(e.target.value);
    setResult(null);
  }, []);

  const handleFindNext = useCallback(() => {
    if (!searchText.trim()) {
      performSearch(searchText, { matchCase, matchWholeWord });
      return;
    }

    if (!result) {
      performSearch(searchText, { matchCase, matchWholeWord });
      return;
    }

    const match = onFindNext();
    if (match && result) {
      const newIndex = (result.currentIndex + 1) % result.totalCount;
      setResult({
        ...result,
        currentIndex: newIndex,
      });
    }
  }, [searchText, matchCase, matchWholeWord, result, performSearch, onFindNext]);

  const handleFindPrevious = useCallback(() => {
    if (!searchText.trim()) {
      performSearch(searchText, { matchCase, matchWholeWord });
      return;
    }

    if (!result) {
      performSearch(searchText, { matchCase, matchWholeWord });
      return;
    }

    const match = onFindPrevious();
    if (match && result) {
      const newIndex = result.currentIndex === 0 ? result.totalCount - 1 : result.currentIndex - 1;
      setResult({
        ...result,
        currentIndex: newIndex,
      });
    }
  }, [searchText, matchCase, matchWholeWord, result, performSearch, onFindPrevious]);

  const handleSearchKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) {
          handleFindPrevious();
        } else {
          if (!result) {
            performSearch(searchText, { matchCase, matchWholeWord });
          } else {
            handleFindNext();
          }
        }
      } else if (e.key === 'Escape') {
        onClose();
      }
    },
    [
      result,
      searchText,
      matchCase,
      matchWholeWord,
      performSearch,
      handleFindNext,
      handleFindPrevious,
      onClose,
    ]
  );

  const handleReplace = useCallback(() => {
    if (!result || result.totalCount === 0) return;

    const success = onReplace(replaceText);
    if (success) {
      const newResult = onFind(searchText, { matchCase, matchWholeWord });
      setResult(newResult);
      if (newResult?.matches && onHighlightMatches) {
        onHighlightMatches(newResult.matches);
      }
    }
  }, [
    result,
    replaceText,
    searchText,
    matchCase,
    matchWholeWord,
    onReplace,
    onFind,
    onHighlightMatches,
  ]);

  const handleReplaceKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleReplace();
      } else if (e.key === 'Escape') {
        onClose();
      }
    },
    [handleReplace, onClose]
  );

  const handleReplaceAll = useCallback(() => {
    if (!searchText.trim()) return;

    const count = onReplaceAll(searchText, replaceText, { matchCase, matchWholeWord });
    if (count > 0) {
      setResult(null);
      onClearHighlightsRef.current?.();
    }
  }, [searchText, replaceText, matchCase, matchWholeWord, onReplaceAll]);

  const toggleReplaceMode = useCallback(() => {
    setShowReplace((prev) => {
      const newValue = !prev;
      if (newValue) {
        setTimeout(() => replaceInputRef.current?.focus(), 100);
      }
      return newValue;
    });
  }, []);

  const handleOverlayClick = useCallback((e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      // Don't close on overlay click - this is a non-modal dialog
    }
  }, []);

  const handleDialogKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        onClose();
      }
    },
    [onClose]
  );

  if (!isOpen) {
    return null;
  }

  const hasMatches = Boolean(result && result.totalCount > 0);
  // Compact counter matches Markdown find panel ("1 / 12" / "无结果").
  const statusText = hasMatches && result
    ? `${result.currentIndex + 1} / ${result.totalCount}`
    : t('dialogs.findReplace.noResults');

  return (
    <div
      className={`docx-find-replace-dialog-overlay ${className || ''}`}
      style={{ ...DIALOG_OVERLAY_STYLE, ...style }}
      onClick={handleOverlayClick}
      onKeyDown={handleDialogKeyDown}
    >
      <style>{DIALOG_CSS}</style>
      <div
        className="docx-find-replace-dialog"
        data-testid="find-replace-dialog"
        style={DIALOG_CONTENT_STYLE}
        role="dialog"
        aria-modal="false"
        aria-label={
          showReplace
            ? t('dialogs.findReplace.titleFindReplace')
            : t('dialogs.findReplace.titleFind')
        }
      >
        <div className="docx-find-replace-dialog-row" style={ROW_STYLE}>
          <div
            className="docx-find-replace-dialog-input-group"
            style={searchFocused ? INPUT_GROUP_FOCUS_STYLE : INPUT_GROUP_STYLE}
          >
            <input
              ref={searchInputRef}
              id="find-text"
              type="text"
              className="docx-find-replace-dialog-input"
              style={INPUT_STYLE}
              value={searchText}
              onChange={handleSearchChange}
              onKeyDown={handleSearchKeyDown}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => {
                setSearchFocused(false);
                if (searchText.trim() && !result) {
                  performSearch(searchText, { matchCase, matchWholeWord });
                }
              }}
              placeholder={t('dialogs.findReplace.findPlaceholder')}
              aria-label={t('dialogs.findReplace.findAriaLabel')}
            />
          </div>

          <button
            type="button"
            className="docx-find-replace-dialog-icon-btn"
            style={matchCase ? ICON_BUTTON_ACTIVE_STYLE : ICON_BUTTON_STYLE}
            onClick={() => setMatchCase((prev) => !prev)}
            aria-pressed={matchCase}
            title={t('dialogs.findReplace.matchCase')}
            aria-label={t('dialogs.findReplace.matchCase')}
          >
            Aa
          </button>
          <button
            type="button"
            className="docx-find-replace-dialog-icon-btn"
            style={matchWholeWord ? ICON_BUTTON_ACTIVE_STYLE : ICON_BUTTON_STYLE}
            onClick={() => setMatchWholeWord((prev) => !prev)}
            aria-pressed={matchWholeWord}
            title={t('dialogs.findReplace.wholeWords')}
            aria-label={t('dialogs.findReplace.wholeWords')}
          >
            W
          </button>

          <button
            type="button"
            className="docx-find-replace-dialog-nav"
            style={hasMatches ? NAV_BUTTON_STYLE : NAV_BUTTON_DISABLED_STYLE}
            onClick={handleFindPrevious}
            disabled={!hasMatches}
            aria-label={t('dialogs.findReplace.findPrevious')}
            title={t('dialogs.findReplace.findPreviousTitle')}
          >
            ↑
          </button>
          <button
            type="button"
            className="docx-find-replace-dialog-nav"
            style={hasMatches ? NAV_BUTTON_STYLE : NAV_BUTTON_DISABLED_STYLE}
            onClick={handleFindNext}
            disabled={!hasMatches}
            aria-label={t('dialogs.findReplace.findNext')}
            title={t('dialogs.findReplace.findNextTitle')}
          >
            ↓
          </button>

          <span className="docx-find-replace-dialog-status" style={COUNTER_STYLE}>
            {statusText}
          </span>

          <button
            type="button"
            className="docx-find-replace-dialog-toggle"
            style={TOGGLE_BUTTON_STYLE}
            onClick={toggleReplaceMode}
            title={t('dialogs.findReplace.toggleReplace')}
            aria-label={t('dialogs.findReplace.toggleReplace')}
            aria-expanded={showReplace}
          >
            {showReplace ? '▼' : '▶'}
          </button>
          <button
            type="button"
            className="docx-find-replace-dialog-close"
            style={CLOSE_BUTTON_STYLE}
            onClick={onClose}
            aria-label={t('common.closeDialog')}
            title={t('common.closeDialog')}
          >
            ×
          </button>
        </div>

        {showReplace && (
          <div className="docx-find-replace-dialog-row" style={ROW_STYLE}>
            <div
              className="docx-find-replace-dialog-input-group"
              style={replaceFocused ? INPUT_GROUP_FOCUS_STYLE : INPUT_GROUP_STYLE}
            >
              <input
                ref={replaceInputRef}
                id="replace-text"
                type="text"
                className="docx-find-replace-dialog-input"
                style={INPUT_STYLE}
                value={replaceText}
                onChange={(e) => setReplaceText(e.target.value)}
                onKeyDown={handleReplaceKeyDown}
                onFocus={() => setReplaceFocused(true)}
                onBlur={() => setReplaceFocused(false)}
                placeholder={t('dialogs.findReplace.replacePlaceholder')}
                aria-label={t('dialogs.findReplace.replaceAriaLabel')}
              />
            </div>
            <button
              type="button"
              className="docx-find-replace-dialog-action"
              style={hasMatches ? ACTION_BUTTON_STYLE : ACTION_BUTTON_DISABLED_STYLE}
              onClick={handleReplace}
              disabled={!hasMatches}
              title={t('dialogs.findReplace.replaceCurrentTitle')}
            >
              {t('dialogs.findReplace.replaceButton')}
            </button>
            <button
              type="button"
              className="docx-find-replace-dialog-action"
              style={hasMatches ? ACTION_BUTTON_STYLE : ACTION_BUTTON_DISABLED_STYLE}
              onClick={handleReplaceAll}
              disabled={!hasMatches}
              title={t('dialogs.findReplace.replaceAllTitle')}
            >
              {t('dialogs.findReplace.replaceAllButton')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default FindReplaceDialog;
