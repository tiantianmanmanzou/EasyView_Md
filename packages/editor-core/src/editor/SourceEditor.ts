/**
 * CodeMirror 6 wrapper for raw markdown source editing.
 * Provides a VS Code-themed editor with markdown syntax highlighting.
 */

import { EditorView, ViewPlugin, ViewUpdate, Decoration, DecorationSet, WidgetType, keymap, highlightActiveLine, lineNumbers } from '@codemirror/view';
import { EditorState, StateField, StateEffect, Transaction, RangeSetBuilder, Compartment, type Extension } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { defaultKeymap, history, historyKeymap, indentWithTab, redo } from '@codemirror/commands';
import { syntaxHighlighting, syntaxTree, HighlightStyle, bracketMatching } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { closeBrackets } from '@codemirror/autocomplete';
import { bindMacCtrlVPaste, clipboardImage, requestImagePaste } from './ImagePaste';
import { findHorizontalRuleLines } from '@easyview/markdown-core/horizontal-rule';
import { EASYVIEW_MONOSPACE_FONT_FAMILY } from '@easyview/contracts';

const EDITOR_MONOSPACE_FONT = `var(--vscode-editor-font-family, ${EASYVIEW_MONOSPACE_FONT_FAMILY})`;
/** Desktop sets the document font; IDE webviews leave it unset and follow the editor font. */
const EDITOR_DOCUMENT_FONT = `var(--easyview-document-font-family, ${EDITOR_MONOSPACE_FONT})`;

const vscodeTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--vscode-editor-background)',
    color: 'var(--vscode-editor-foreground)',
    fontSize: 'inherit',
    fontFamily: EDITOR_DOCUMENT_FONT,
  },
  '.cm-content': {
    caretColor: 'var(--vscode-editorCursor-foreground, #fff)',
    padding: '4px 0',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--vscode-editor-background)',
    color: 'var(--vscode-editorLineNumber-foreground, rgba(128,128,128,0.45))',
    borderRight: '1px solid var(--vscode-editorWidget-border, rgba(128,128,128,0.2))',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'transparent',
    color: 'var(--vscode-editorLineNumber-activeForeground, #c6c6c6)',
  },
  '.cm-activeLine': {
    backgroundColor: 'var(--vscode-editor-lineHighlightBackground, rgba(255,255,255,0.04))',
  },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
    backgroundColor: 'var(--vscode-editor-selectionBackground, rgba(64,128,208,0.3)) !important',
  },
  '.cm-cursor': {
    borderLeftColor: 'var(--vscode-editorCursor-foreground, #fff)',
  },
  '.cm-scroller': {
    overflow: 'auto',
  },
  // Reset CM heading styles inside frontmatter lines
  '.cm-frontmatter-line span': {
    fontSize: 'inherit !important',
    fontWeight: 'inherit !important',
  },
}, { dark: true });

/** Markdown syntax styles shared by the default and document source editors. */
const markdownSyntaxStyles = [
  // **bold** — actually bold
  { tag: tags.strong, fontWeight: 'bold' },
  // *italic* — actually italic
  { tag: tags.emphasis, fontStyle: 'italic' },
  // ~~strikethrough~~ — actually struck through
  { tag: tags.strikethrough, textDecoration: 'line-through', opacity: '0.7' },
  // Links
  { tag: tags.link, color: '#61afef', textDecoration: 'underline' },
  { tag: tags.url, color: '#61afef' },
  // `inline code` — monospace with background
  { tag: tags.monospace, color: '#d19a66', fontFamily: EDITOR_MONOSPACE_FONT },
  // > blockquote — italic, larger
  { tag: tags.quote, color: '#98c379', fontStyle: 'italic', fontSize: '1.05em' },
  // Markdown syntax chars (**, *, `, ~~, ## etc.) — dimmed
  { tag: tags.processingInstruction, color: '#6b7280' },
  // Meta (frontmatter, HTML comments)
  { tag: tags.meta, color: '#7f848e' },
  // --- horizontal rule
  { tag: tags.contentSeparator, color: '#abb2bf' },
  // List markers (-, *, 1.)
  { tag: tags.list, color: '#e5c07b' },
  // Keyword
  { tag: tags.keyword, color: '#c586c0' },
  // String
  { tag: tags.string, color: '#ce9178' },
  // Comment
  { tag: tags.comment, color: '#6a9955', fontStyle: 'italic' },
];

/** Syntax highlight style — render markdown formatting naturally */
const vscodeHighlightStyle = HighlightStyle.define([
  // Headings — bold, blue, scaled
  { tag: tags.heading, fontWeight: 'bold', color: '#4fc1ff' },
  { tag: tags.heading1, fontSize: '1.5em' },
  { tag: tags.heading2, fontSize: '1.3em' },
  { tag: tags.heading3, fontSize: '1.15em' },
  { tag: tags.heading4, fontSize: '1.05em' },
  { tag: tags.heading5, fontSize: '1em' },
  { tag: tags.heading6, fontSize: '0.9em', fontStyle: 'italic' },
  ...markdownSyntaxStyles,
]);

/** A tag matches only its most specific rule, so every heading level repeats the shared heading look. */
const DOCUMENT_SOURCE_HEADING = { fontWeight: 'bold', color: 'var(--easyview-source-heading-color)' };

/** Document source mode: mildly scaled headings whose line height stays close to body lines. */
const documentSourceHighlightStyle = HighlightStyle.define([
  { tag: tags.heading1, ...DOCUMENT_SOURCE_HEADING, fontSize: '1.25em', lineHeight: '1.3' },
  { tag: tags.heading2, ...DOCUMENT_SOURCE_HEADING, fontSize: '1.15em', lineHeight: '1.4' },
  { tag: tags.heading3, ...DOCUMENT_SOURCE_HEADING, fontSize: '1.05em', lineHeight: '1.5' },
  { tag: [tags.heading4, tags.heading5], ...DOCUMENT_SOURCE_HEADING },
  { tag: tags.heading6, ...DOCUMENT_SOURCE_HEADING, fontStyle: 'italic' },
  ...markdownSyntaxStyles,
]);

const changeViewHighlightStyle = HighlightStyle.define([
  // Keep the same syntax colors as the regular source editor so Change View
  // remains readable while the diff background communicates the change.
  { tag: tags.heading, fontWeight: 'bold', color: '#4fc1ff' },
  { tag: [tags.heading1, tags.heading2, tags.heading3, tags.heading4, tags.heading5, tags.heading6], color: 'var(--mdpre-accent-text, var(--vscode-editor-foreground))' },
  { tag: tags.strong, fontWeight: 'bold' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through', opacity: '0.7' },
  { tag: tags.link, color: '#61afef', textDecoration: 'underline' },
  { tag: tags.url, color: '#61afef' },
  { tag: tags.monospace, color: '#d19a66', fontFamily: EDITOR_MONOSPACE_FONT },
  { tag: tags.quote, color: '#98c379', fontStyle: 'italic', fontSize: '1.05em' },
  { tag: tags.processingInstruction, color: '#6b7280' },
  // List/number tokens must stay on the editor foreground. The source-editor
  // gold (`#e5c07b`) would otherwise paint `1.` / `1.1` / `（1）` yellow.
  { tag: tags.list, color: 'var(--vscode-editor-foreground)', fontVariantNumeric: 'tabular-nums' },
  { tag: [tags.integer, tags.number, tags.atom, tags.literal], color: 'var(--vscode-editor-foreground)', fontVariantNumeric: 'tabular-nums' },
  { tag: tags.meta, color: '#7f848e' },
  { tag: tags.contentSeparator, color: '#abb2bf' },
  { tag: tags.keyword, color: '#c586c0' },
  { tag: tags.string, color: 'var(--vscode-editor-foreground)' },
  { tag: tags.comment, color: 'var(--vscode-descriptionForeground)', fontStyle: 'italic' },
]);

const stickyNoteCompactHighlightStyle = HighlightStyle.define([
  // Keep heading emphasis, but do not scale the font size in sticky note mode.
  { tag: tags.heading, fontWeight: 'bold', color: 'var(--easyview-source-heading-color, var(--mdpre-accent-text, var(--vscode-editor-foreground)))' },
  { tag: [tags.heading1, tags.heading2, tags.heading3, tags.heading4, tags.heading5, tags.heading6], fontSize: '1em', fontStyle: 'normal' },
  { tag: tags.strong, fontWeight: 'bold' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through', opacity: '0.7' },
  { tag: tags.link, color: 'var(--easyview-source-list-marker-color, var(--mdpre-accent, var(--vscode-textLink-foreground)))', textDecoration: 'underline' },
  { tag: tags.url, color: 'var(--easyview-source-list-marker-color, var(--mdpre-accent, var(--vscode-textLink-foreground)))' },
  { tag: tags.monospace, color: '#d19a66', fontFamily: EDITOR_MONOSPACE_FONT },
  { tag: tags.quote, color: 'var(--vscode-textBlockQuote-foreground, #98c379)', fontStyle: 'italic' },
  { tag: tags.processingInstruction, color: '#6b7280' },
  { tag: tags.meta, color: '#7f848e' },
  { tag: tags.contentSeparator, color: '#abb2bf' },
  { tag: tags.keyword, color: '#c586c0' },
  { tag: tags.string, color: '#ce9178' },
  { tag: tags.comment, color: '#6a9955', fontStyle: 'italic' },
]);

const changeViewTheme = EditorView.theme({
  '.cm-change-list-marker, .cm-change-list-marker *, .easyview-change-numbering, .easyview-change-numbering *': {
    color: 'var(--vscode-editor-foreground) !important',
    fontWeight: '400',
    fontStyle: 'normal',
    fontVariantNumeric: 'tabular-nums',
    fontVariantLigatures: 'none',
  },
}, { dark: true });

const stickyNoteCompactTheme = EditorView.theme({
  '&': {
    '--easyview-source-heading-color': 'var(--mdpre-accent-text, var(--vscode-editor-foreground))',
    '--easyview-source-list-marker-color': 'var(--mdpre-accent, var(--vscode-editor-foreground))',
  },
  '.cm-line:not(.cm-activeLine) .cm-sticky-heading-marker': {
    display: 'none',
  },
  '.cm-activeLine .cm-sticky-heading-marker': {
    display: 'inline',
  },
  '.cm-sticky-heading-text': {
    color: 'var(--easyview-source-heading-color)',
    fontWeight: '700',
  },
  '.cm-sticky-list-marker': {
    color: 'var(--easyview-source-list-marker-color)',
    fontWeight: '400',
  },
  '.cm-sticky-list-marker, .cm-sticky-list-marker *': {
    color: 'var(--easyview-source-list-marker-color) !important',
    fontWeight: '400 !important',
  },
}, { dark: true });

const headingMarkerDecoration = Decoration.mark({ class: 'cm-heading-marker' });

/** Marks `#`s plus the following spaces of ATX headings; the syntax tree keeps `#` comments inside code blocks untouched. */
function buildHeadingMarkerDecorations(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  let last = -1;
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from, to,
      enter: (node) => {
        if (!/^ATXHeading[1-6]$/.test(node.name)) return;
        const mark = node.node.getChild('HeaderMark');
        if (mark && mark.from > last) {
          const line = view.state.doc.lineAt(mark.from);
          const rest = line.text.slice(mark.to - line.from);
          last = mark.to + rest.length - rest.trimStart().length;
          builder.add(mark.from, last, headingMarkerDecoration);
        }
        return false;
      },
    });
  }
  return builder.finish();
}

const headingMarkerPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = buildHeadingMarkerDecorations(view); }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || syntaxTree(update.startState) !== syntaxTree(update.state)) this.decorations = buildHeadingMarkerDecorations(update.view);
  }
}, { decorations: (plugin) => plugin.decorations });

/** Heading markers show only on the line being edited. */
const documentSourceTheme = EditorView.theme({
  '&': { '--easyview-source-heading-color': 'var(--mdpre-accent-text, #1f6f8b)' },
  '.mdpre-dark &': { '--easyview-source-heading-color': 'var(--mdpre-accent-text, #88c0d0)' },
  '.cm-line:not(.cm-activeLine) .cm-heading-marker': { display: 'none' },
});

// ─── Custom markdown decorations (elements without CM tags) ──────────────

const CALLOUT_RE = /^>\s*\[!(note|tip|warning|caution|important|info|success|danger|bug|example|quote|abstract|todo|faq|question|failure|error)\]/i;
const CALLOUT_COLORS: Record<string, string> = {
  note: '#61afef', info: '#61afef', abstract: '#61afef', faq: '#61afef', question: '#61afef',
  tip: '#4ec9b0', success: '#4ec9b0',
  warning: '#e5c07b', todo: '#e5c07b',
  caution: '#e06c75', danger: '#e06c75', error: '#e06c75', failure: '#e06c75', bug: '#e06c75',
  important: '#c678dd', example: '#c678dd',
  quote: '#98c379',
};

// Inline pattern decorations
const HIGHLIGHT_RE = /==[^=]+==/g;                    // ==highlighted==
const MATH_INLINE_RE = /(?<!\$)\$(?!\$)([^$\n]+)\$/g; // $math$
const MATH_BLOCK_RE = /^\$\$/;                         // $$ block delimiter
const DIFF_ADD_RE = /\{\+[^}]+\+\}/g;                 // {+ added +}
const DIFF_DEL_RE = /\{-[^}]+-\}/g;                   // {- removed -}
const FOOTNOTE_RE = /\[\^[^\]]+\]/g;                   // [^1] or [^label]
const TABLE_RE = /^\|(.+\|)+\s*$/;                     // | col | col |
const CHECKBOX_CHECKED_RE = /^(\s*[-*+]\s+)\[x\]/i;   // - [x]
const CHECKBOX_UNCHECKED_RE = /^(\s*[-*+]\s+)\[ \]/;   // - [ ]
const HEADING_RE = /^(#{1,6})(\s+)(.*)$/;             // # heading
const ORDERED_LIST_RE = /^(\s*)(\d+[.)])(\s+)/;       // 1. item / 1) item
/** Markdown ordered, outline (1.1), Chinese enumeration, and parenthetical numbers. */
const CHANGE_VIEW_NUMBERING_RE = /^(\s*)((?:[（(]\d+[）)]|\d+(?:\.\d+)+(?:[.)、．])?|\d+[.)、．]|[一二三四五六七八九十百千]+、))(\s+)/;
const BULLET_LIST_RE = /^(\s*)([-*+])(\s+)/;          // - item
const TOC_RE = /^\[\[toc\]\]$/i;                       // [[toc]]
const STRIKETHROUGH_RE = /~~[^~]+~~/g;                  // ~~strikethrough~~
const UNDERLINE_RE = /(?<!\w)__(?!_)([^_]+)__(?!\w)/g;  // __underline__ (not ___bold italic___)
const BOLD_ITALIC_RE = /\*\*\*[^*]+\*\*\*/g;            // ***bold italic***
const BOLD_STRIKE_RE = /\*\*~~[^~]+~~\*\*/g;            // **~~bold strikethrough~~**
const ITALIC_STRIKE_RE = /\*~~[^~]+~~\*/g;              // *~~italic strikethrough~~*
const HTML_TAG_RE = /<\/?[a-zA-Z][a-zA-Z0-9]*(?:\s[^>]*)?>/g;  // <tag>, </tag>, <tag attr="v">

const deco = {
  highlight:  Decoration.mark({ attributes: { style: 'background: rgba(255, 213, 0, 0.25); border-radius: 2px; padding: 1px 0;' } }),
  mathInline: Decoration.mark({ attributes: { style: 'color: #c678dd; font-style: italic;' } }),
  diffAdd:    Decoration.mark({ attributes: { style: 'color: #4ec9b0; background: rgba(78, 201, 176, 0.1);' } }),
  diffDel:    Decoration.mark({ attributes: { style: 'color: #e06c75; background: rgba(224, 108, 117, 0.1); text-decoration: line-through;' } }),
  footnote:   Decoration.mark({ attributes: { style: 'color: #61afef; font-size: 0.85em; vertical-align: super;' } }),
  strikethrough: Decoration.mark({ attributes: { style: 'text-decoration: line-through; opacity: 0.7;' } }),
  underline:  Decoration.mark({ attributes: { style: 'text-decoration: underline;' } }),
  boldItalic: Decoration.mark({ attributes: { style: 'font-weight: bold; font-style: italic;' } }),
  boldStrike: Decoration.mark({ attributes: { style: 'font-weight: bold; text-decoration: line-through; opacity: 0.7;' } }),
  italicStrike: Decoration.mark({ attributes: { style: 'font-style: italic; text-decoration: line-through; opacity: 0.7;' } }),
  htmlTag: Decoration.mark({ attributes: { style: 'color: #e06c75;' } }),           // <tag> — red (like tag name in HTML editors)
  htmlAttr: Decoration.mark({ attributes: { style: 'color: #d19a66;' } }),           // attr= — orange
  htmlAttrValue: Decoration.mark({ attributes: { style: 'color: #98c379;' } }),      // "value" — green
  htmlBracket: Decoration.mark({ attributes: { style: 'color: #abb2bf;' } }),        // < > / — grey
};

const HORIZONTAL_RULE_COLOR = 'var(--vscode-textSeparator-foreground, rgba(128, 128, 128, 0.45))';

/** `---` lines render as a full-width rule; the active line keeps its markers visible for editing. */
const horizontalRuleTheme = EditorView.theme({
  '.cm-line.cm-hr-line': {
    backgroundImage: `linear-gradient(to bottom, transparent calc(50% - 1px), ${HORIZONTAL_RULE_COLOR} calc(50% - 1px), ${HORIZONTAL_RULE_COLOR} calc(50% + 1px), transparent calc(50% + 1px))`,
    backgroundRepeat: 'no-repeat',
  },
  '.cm-line.cm-hr-line:not(.cm-activeLine), .cm-line.cm-hr-line:not(.cm-activeLine) *': {
    color: 'transparent !important',
  },
});

function buildMarkdownDecorations(view: EditorView, visualMode: SourceEditorOptions['visualMode'] = 'default'): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const doc = view.state.doc;

  // Pre-scan frontmatter range (line 1 or 2 may be ---, line 1 can be settings comment)
  let frontmatterStart = 0;
  let frontmatterEnd = 0;
  for (let s = 1; s <= Math.min(2, doc.lines); s++) {
    if (doc.line(s).text.trim() === '---') {
      for (let j = s + 1; j <= doc.lines; j++) {
        if (doc.line(j).text.trim() === '---') {
          frontmatterStart = s;
          frontmatterEnd = j;
          break;
        }
      }
      if (frontmatterEnd > 0) break;
    }
  }

  // Callout tracking
  let activeCalloutColor: string | null = null;
  let calloutEnd = 0;

  const horizontalRuleLines = new Set(findHorizontalRuleLines(doc.toString().split('\n')).map((index) => index + 1));

  for (let i = 1; i <= doc.lines; i++) {
    const line = doc.line(i);
    const text = line.text;

    if (horizontalRuleLines.has(i)) {
      builder.add(line.from, line.from, Decoration.line({ class: 'cm-hr-line' }));
    }

    // Collect all mark decorations for this line, sort before adding to builder
    const marks: Array<{from: number; to: number; deco: Decoration}> = [];

    // ── Frontmatter block ──
    if (frontmatterStart > 0 && i >= frontmatterStart && i <= frontmatterEnd) {
      builder.add(line.from, line.from, Decoration.line({
        attributes: { class: 'cm-frontmatter-line', style: 'background: rgba(209, 154, 102, 0.06); border-left: 3px solid rgba(209, 154, 102, 0.4); padding-left: 8px;' },
      }));
      if (i > frontmatterStart && i < frontmatterEnd) {
        const colonIdx = text.indexOf(':');
        if (colonIdx > 0) {
          marks.push({from: line.from, to: line.from + colonIdx, deco: Decoration.mark({
            attributes: { style: 'color: #e06c75; font-weight: 500; ' },
          })});
          if (colonIdx + 1 < text.length) {
            marks.push({from: line.from + colonIdx + 1, to: line.to, deco: Decoration.mark({
              attributes: { style: 'color: #98c379; ' },
            })});
          }
        } else {
          // Lines without colon (e.g. array items)
          marks.push({from: line.from, to: line.to, deco: Decoration.mark({
            attributes: { style: 'color: #98c379; ' },
          })});
        }
      } else {
        // --- delimiters
        marks.push({from: line.from, to: line.to, deco: Decoration.mark({
          attributes: { style: 'color: #d19a66; font-weight: bold; ' },
        })});
      }
      // Sort and flush marks for this line
      marks.sort((a, b) => a.from - b.from || a.to - b.to);
      for (const m of marks) builder.add(m.from, m.to, m.deco);
      continue;
    }

    // ── Callouts (line decorations) ──
    const calloutMatch = text.match(CALLOUT_RE);
    if (calloutMatch) {
      const color = CALLOUT_COLORS[calloutMatch[1].toLowerCase()] || '#61afef';
      activeCalloutColor = color;
      calloutEnd = i;
      for (let j = i + 1; j <= doc.lines; j++) {
        if (doc.line(j).text.startsWith('>')) calloutEnd = j;
        else break;
      }
      builder.add(line.from, line.from, Decoration.line({
        attributes: { style: `border-left: 3px solid ${color}; padding-left: 8px;` },
      }));
    } else if (activeCalloutColor && i <= calloutEnd && text.startsWith('>')) {
      builder.add(line.from, line.from, Decoration.line({
        attributes: { style: `border-left: 3px solid ${activeCalloutColor}; padding-left: 8px; opacity: 0.9;` },
      }));
    } else {
      activeCalloutColor = null;
    }

    // ── Table rows (line decoration) ──
    // Change View paints added/modified lines with a diff background. An inline
    // table background would override that fill, so skip it in this mode.
    if (visualMode !== 'changeViewMarkdown' && TABLE_RE.test(text)) {
      builder.add(line.from, line.from, Decoration.line({
        attributes: { style: 'background: rgba(255,255,255,0.03);' },
      }));
    }

    // ── Math block delimiter $$ ──
    if (MATH_BLOCK_RE.test(text.trim())) {
      marks.push({from: line.from, to: line.to, deco: Decoration.mark({
        attributes: { style: 'color: #c678dd; font-weight: bold;' },
      })});
    }

    // ── Checkbox ──
    const checkedMatch = text.match(CHECKBOX_CHECKED_RE);
    if (checkedMatch) {
      const start = line.from + checkedMatch[1].length;
      marks.push({from: start, to: start + 3, deco: Decoration.mark({
        attributes: { style: 'color: #4ec9b0; font-weight: bold;' },
      })});
    }
    const uncheckedMatch = text.match(CHECKBOX_UNCHECKED_RE);
    if (uncheckedMatch) {
      const start = line.from + uncheckedMatch[1].length;
      marks.push({from: start, to: start + 3, deco: Decoration.mark({
        attributes: { style: 'color: #7f848e;' },
      })});
    }

    // ── [[toc]] ──
    if (TOC_RE.test(text.trim())) {
      marks.push({from: line.from, to: line.to, deco: Decoration.mark({
        attributes: { style: 'color: #61afef; font-style: italic;' },
      })});
    }

    if (visualMode === 'stickyNoteCompactMarkdown') {
      const headingMatch = text.match(HEADING_RE);
      if (headingMatch) {
        const markerStart = line.from;
        const markerEnd = line.from + headingMatch[1].length + headingMatch[2].length;
        if (markerEnd > markerStart) {
          marks.push({
            from: markerStart,
            to: markerEnd,
            deco: Decoration.mark({
              attributes: {
                class: 'cm-sticky-heading-marker',
              },
            }),
          });
        }
        if (headingMatch[3].length > 0) {
          marks.push({
            from: markerEnd,
            to: line.to,
            deco: Decoration.mark({
              attributes: {
                class: 'cm-sticky-heading-text',
              },
            }),
          });
        }
      }

      const orderedListMatch = text.match(ORDERED_LIST_RE);
      if (orderedListMatch) {
        const markerStart = line.from + orderedListMatch[1].length;
        const markerEnd = markerStart + orderedListMatch[2].length;
        marks.push({
          from: markerStart,
          to: markerEnd,
          deco: Decoration.mark({
            attributes: {
              class: 'cm-sticky-list-marker',
              style: 'font-variant-numeric: tabular-nums;',
            },
          }),
        });
      } else {
        const bulletListMatch = text.match(BULLET_LIST_RE);
        if (bulletListMatch) {
          const markerStart = line.from + bulletListMatch[1].length;
          const markerEnd = markerStart + bulletListMatch[2].length;
          marks.push({
            from: markerStart,
            to: markerEnd,
            deco: Decoration.mark({
              attributes: {
                class: 'cm-sticky-list-marker',
              },
            }),
          });
        }
      }
    } else if (visualMode === 'changeViewMarkdown') {
      // Keep list/outline numbers visible and aligned, without the source
      // editor's yellow list color on the numbering glyphs.
      const numberingMatch = text.match(CHANGE_VIEW_NUMBERING_RE);
      const bulletListMatch = numberingMatch ? null : text.match(BULLET_LIST_RE);
      const listMatch = numberingMatch ?? bulletListMatch;
      if (listMatch) {
        const markerStart = line.from + listMatch[1].length;
        const markerEnd = markerStart + listMatch[2].length;
        marks.push({
          from: markerStart,
          to: markerEnd,
          deco: Decoration.mark({ attributes: { class: 'cm-change-list-marker easyview-change-numbering' } }),
        });
      }
    }

    // ── HTML/XML tags ──
    HTML_TAG_RE.lastIndex = 0;
    let htmlM;
    while ((htmlM = HTML_TAG_RE.exec(text))) {
      const tagStr = htmlM[0];
      const tagStart = line.from + htmlM.index;
      const tagParts = tagStr.match(/^(<\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s[^>]*)?)(\s*\/?>)$/);
      if (tagParts) {
        let pos = tagStart;
        marks.push({from: pos, to: pos + tagParts[1].length, deco: deco.htmlBracket});
        pos += tagParts[1].length;
        marks.push({from: pos, to: pos + tagParts[2].length, deco: deco.htmlTag});
        pos += tagParts[2].length;
        if (tagParts[3].length > 0) {
          const attrRe = /(\s+)([a-zA-Z_-]+)(="[^"]*"|='[^']*')?/g;
          let attrM;
          while ((attrM = attrRe.exec(tagParts[3]))) {
            const attrStart = pos + attrM.index + attrM[1].length;
            marks.push({from: attrStart, to: attrStart + attrM[2].length, deco: deco.htmlAttr});
            if (attrM[3]) {
              const eqStart = attrStart + attrM[2].length;
              marks.push({from: eqStart, to: eqStart + 1, deco: deco.htmlBracket});
              marks.push({from: eqStart + 1, to: eqStart + attrM[3].length, deco: deco.htmlAttrValue});
            }
          }
          pos += tagParts[3].length;
        }
        marks.push({from: pos, to: pos + tagParts[4].length, deco: deco.htmlBracket});
      }
    }

    // ── Inline patterns ──
    for (const [re, d] of [
      [BOLD_ITALIC_RE, deco.boldItalic],
      [BOLD_STRIKE_RE, deco.boldStrike],
      [ITALIC_STRIKE_RE, deco.italicStrike],
      [HIGHLIGHT_RE, deco.highlight],
      [MATH_INLINE_RE, deco.mathInline],
      [DIFF_ADD_RE, deco.diffAdd],
      [DIFF_DEL_RE, deco.diffDel],
      [FOOTNOTE_RE, deco.footnote],
      [STRIKETHROUGH_RE, deco.strikethrough],
      [UNDERLINE_RE, deco.underline],
    ] as [RegExp, Decoration][]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        marks.push({from: line.from + m.index, to: line.from + m.index + m[0].length, deco: d});
      }
    }

    // Sort all mark decorations by position, then add to builder
    marks.sort((a, b) => a.from - b.from || a.to - b.to);
    for (const m of marks) builder.add(m.from, m.to, m.deco);
  }

  return builder.finish();
}

function createMarkdownDecoPlugin(visualMode: SourceEditorOptions['visualMode'] = 'default') {
  return ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) {
    this.decorations = buildMarkdownDecorations(view, visualMode);
  }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) {
      this.decorations = buildMarkdownDecorations(update.view, visualMode);
    }
  }
}, { decorations: (v) => v.decorations });
}

// ─── Source search state ──────────────────────────────────────────────────────

interface SourceSearchState {
  results: Array<{ from: number; to: number }>;
  currentIndex: number;
}

const setSourceSearchEffect = StateEffect.define<SourceSearchState>();

const sourceSearchField = StateField.define<SourceSearchState>({
  create() { return { results: [], currentIndex: -1 }; },
  update(state, tr) {
    for (const e of tr.effects) {
      if (e.is(setSourceSearchEffect)) return e.value;
    }
    if (tr.docChanged && state.results.length > 0) {
      const newResults = state.results.map(r => ({
        from: tr.changes.mapPos(r.from),
        to: tr.changes.mapPos(r.to),
      })).filter(r => r.from < r.to);
      return {
        results: newResults,
        currentIndex: newResults.length > 0 ? Math.min(state.currentIndex, newResults.length - 1) : -1,
      };
    }
    return state;
  },
});

const sourceSearchDecorations = EditorView.decorations.compute([sourceSearchField], (state) => {
  const { results, currentIndex } = state.field(sourceSearchField);
  const builder = new RangeSetBuilder<Decoration>();
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const cls = i === currentIndex ? 'find-result current-result' : 'find-result';
    builder.add(r.from, r.to, Decoration.mark({ class: cls }));
  }
  return builder.finish();
});

function searchSourceText(
  text: string,
  query: string,
  caseSensitive: boolean,
  regexEnabled: boolean
): Array<{ from: number; to: number }> {
  if (!query) return [];
  const pattern = regexEnabled ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flags = caseSensitive ? 'g' : 'gi';
  let regex: RegExp;
  try { regex = new RegExp(pattern, flags); } catch { return []; }
  const results: Array<{ from: number; to: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[0] === '') break;
    results.push({ from: match.index, to: match.index + match[0].length });
  }
  return results;
}

export interface SourceEditorOptions {
  parent: HTMLElement;
  onChange: (content: string, edits?: import('@easyview/editor-sync').TextOffsetPatch[]) => void;
  visualMode?: 'default' | 'documentSource' | 'stickyNoteCompactMarkdown' | 'changeViewMarkdown';
  extraExtensions?: Extension[];
  imagePaste?: boolean;
  enableWordWrapToggle?: boolean;
  lineWrapping?: boolean;
  onSelectionOrDocChange?: () => void;
  onDocumentHistoryChange?: (update: import('@codemirror/view').ViewUpdate) => void;
  /** Called when native CM undo stack is exhausted — return true if cross-mode undo was handled */
  onUndoExhausted?: () => boolean;
  /** Called when native CM redo stack is exhausted — return true if cross-mode redo was handled */
  onRedoExhausted?: () => boolean;
  /** Optional VS Code-style tab completion provider (line/character are 0-based) */
  requestTabCompletion?: (context: {
    line: number;
    character: number;
    wordPrefix: string;
  }) => Promise<{
    insertText: string;
    replaceStartCharacter?: number;
    replaceEndCharacter?: number;
  } | null>;
}

interface SourceGhostSuggestion {
  anchor: number;
  replaceFrom: number;
  replaceTo: number;
  insertText: string;
  displayText: string;
}

const setGhostSuggestionEffect = StateEffect.define<SourceGhostSuggestion | null>();

class GhostTextWidget extends WidgetType {
  constructor(private readonly text: string) {
    super();
  }

  eq(other: GhostTextWidget): boolean {
    return this.text === other.text;
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'cm-inline-ghost-text';
    span.textContent = this.text;
    return span;
  }
}

const ghostSuggestionField = StateField.define<SourceGhostSuggestion | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setGhostSuggestionEffect)) {
        return effect.value;
      }
    }

    if (tr.docChanged || tr.selection) {
      return null;
    }

    return value;
  },
  provide: (field) => EditorView.decorations.from(field, (value) => {
    if (!value?.displayText) {
      return Decoration.none;
    }
    return Decoration.set([
      Decoration.widget({
        widget: new GhostTextWidget(value.displayText),
        side: 1,
      }).range(value.anchor),
    ]);
  }),
});

const imagePasteRange = StateEffect.define<{ id: object; from?: number; to?: number }>();
const pendingImageRanges = StateField.define<Map<object, { from: number; to: number }>>({
  create: () => new Map(),
  update(previous, tr) {
    const next = new Map<object, { from: number; to: number }>();
    previous.forEach((range, id) => next.set(id, {
      from: tr.changes.mapPos(range.from, 1), to: tr.changes.mapPos(range.to, 1),
    }));
    for (const effect of tr.effects) if (effect.is(imagePasteRange)) {
      const { id, from, to } = effect.value;
      if (from === undefined || to === undefined) next.delete(id);
      else next.set(id, { from, to });
    }
    return next;
  },
});

export function createSourceEditor(options: SourceEditorOptions) {
  const visualMode = options.visualMode ?? 'default';
  const highlightStyle = visualMode === 'stickyNoteCompactMarkdown'
    ? stickyNoteCompactHighlightStyle
    : visualMode === 'changeViewMarkdown'
      ? changeViewHighlightStyle
      : visualMode === 'documentSource'
        ? documentSourceHighlightStyle
        : vscodeHighlightStyle;
  const visualTheme = visualMode === 'stickyNoteCompactMarkdown'
    ? stickyNoteCompactTheme
    : visualMode === 'changeViewMarkdown'
      ? changeViewTheme
      : visualMode === 'documentSource'
        ? [documentSourceTheme, headingMarkerPlugin]
        : [];
  const markdownDecoPlugin = createMarkdownDecoPlugin(visualMode);
  let suppressChange = false;
  let destroyed = false;
  const lineWrappingCompartment = new Compartment();
  let wrappingEnabled = options.lineWrapping !== false;
  let tabCompletionInFlight = false;
  let previewRequestToken = 0;
  let previewTimeoutId: ReturnType<typeof setTimeout> | null = null;

  const clearGhostSuggestion = (cmView: EditorView) => {
    if (cmView.state.field(ghostSuggestionField, false)) {
      cmView.dispatch({ effects: setGhostSuggestionEffect.of(null) });
    }
  };

  const scheduleGhostSuggestion = (cmView: EditorView) => {
    previewRequestToken++;
    if (previewTimeoutId) {
      clearTimeout(previewTimeoutId);
      previewTimeoutId = null;
    }

    const selection = cmView.state.selection.main;
    if (!selection.empty || !options.requestTabCompletion) {
      clearGhostSuggestion(cmView);
      return;
    }

    const head = selection.head;
    const line = cmView.state.doc.lineAt(head);
    const character = head - line.from;
    const linePrefix = line.text.slice(0, character);
    const wordPrefixMatch = linePrefix.match(/[\p{L}\p{N}_-]+$/u);
    const wordPrefix = wordPrefixMatch?.[0] ?? '';
    const hasContextBeforeCursor = linePrefix.trim().length > 0;

    if (!hasContextBeforeCursor) {
      clearGhostSuggestion(cmView);
      return;
    }

    const requestToken = previewRequestToken;
    previewTimeoutId = setTimeout(() => {
      void (async () => {
        try {
          const completion = await options.requestTabCompletion!({
            line: line.number - 1,
            character,
            wordPrefix,
          });

          if (requestToken !== previewRequestToken) return;

          const activeSelection = cmView.state.selection.main;
          if (!activeSelection.empty || activeSelection.head !== head) return;

          const replaceStartCharacter = completion?.replaceStartCharacter ?? (character - wordPrefix.length);
          const replaceEndCharacter = completion?.replaceEndCharacter ?? character;
          const replaceFrom = Math.max(line.from, Math.min(line.to, line.from + replaceStartCharacter));
          const replaceTo = Math.max(replaceFrom, Math.min(line.to, line.from + replaceEndCharacter));
          const currentText = cmView.state.doc.sliceString(replaceFrom, replaceTo);
          const insertText = completion?.insertText ?? '';
          const displayText = insertText.startsWith(currentText)
            ? insertText.slice(currentText.length)
            : insertText;

          if (!displayText) {
            clearGhostSuggestion(cmView);
            return;
          }

          cmView.dispatch({
            effects: setGhostSuggestionEffect.of({
              anchor: head,
              replaceFrom,
              replaceTo,
              insertText,
              displayText,
            }),
          });
        } catch {
          if (requestToken === previewRequestToken) {
            clearGhostSuggestion(cmView);
          }
        }
      })();
    }, 120);
  };

  const tabCompletionCommand = (cmView: EditorView): boolean => {
    const selection = cmView.state.selection.main;
    if (!selection.empty) return false;

    const ghostSuggestion = cmView.state.field(ghostSuggestionField, false);
    if (ghostSuggestion && selection.head === ghostSuggestion.anchor) {
      cmView.dispatch({
        changes: {
          from: ghostSuggestion.replaceFrom,
          to: ghostSuggestion.replaceTo,
          insert: ghostSuggestion.insertText,
        },
        selection: { anchor: ghostSuggestion.replaceFrom + ghostSuggestion.insertText.length },
      });
      return true;
    }

    if (!options.requestTabCompletion) return false;
    if (tabCompletionInFlight) return true;

    const head = selection.head;
    const line = cmView.state.doc.lineAt(head);
    const character = head - line.from;
    const linePrefix = line.text.slice(0, character);
    const wordPrefixMatch = linePrefix.match(/[\p{L}\p{N}_-]+$/u);
    const wordPrefix = wordPrefixMatch?.[0] ?? '';

    const hasContextBeforeCursor = linePrefix.trim().length > 0;

    // Keep regular indentation behavior when there is no usable completion context.
    if (!hasContextBeforeCursor) return false;

    tabCompletionInFlight = true;
    void (async () => {
      try {
        const completion = await options.requestTabCompletion!({
          line: line.number - 1,
          character,
          wordPrefix,
        });

        const activeSelection = cmView.state.selection.main;
        if (!activeSelection.empty) return;
        const activeHead = activeSelection.head;
        const activeLine = cmView.state.doc.lineAt(activeHead);
        const activeChar = activeHead - activeLine.from;
        if (activeLine.number !== line.number || activeChar !== character) return;

        if (completion?.insertText) {
          const replaceStartCharacter = completion.replaceStartCharacter ?? (character - wordPrefix.length);
          const replaceEndCharacter = completion.replaceEndCharacter ?? character;
          const replaceFrom = Math.max(activeLine.from, Math.min(activeLine.to, activeLine.from + replaceStartCharacter));
          const replaceTo = Math.max(replaceFrom, Math.min(activeLine.to, activeLine.from + replaceEndCharacter));

          cmView.dispatch({
            changes: { from: replaceFrom, to: replaceTo, insert: completion.insertText },
            selection: { anchor: replaceFrom + completion.insertText.length },
          });
          return;
        }

        // Fallback to regular Tab indentation when no completion candidate exists.
        indentWithTab.run?.(cmView);
      } catch {
        indentWithTab.run?.(cmView);
      } finally {
        tabCompletionInFlight = false;
      }
    })();

    return true;
  };

  const onChangeExtension = EditorView.updateListener.of((update) => {
    if (update.docChanged || update.selectionSet) {
      options.onSelectionOrDocChange?.();
    }

    if (update.docChanged && !suppressChange) {
      const edits: import('@easyview/editor-sync').TextOffsetPatch[] = [];
      update.changes.iterChanges((from, to, _fromNew, _toNew, insert) => edits.push({ from, to, insert: insert.toString() }));
      options.onChange(update.state.doc.toString(), edits);
      options.onDocumentHistoryChange?.(update);
    }

    if (suppressChange) return;

    if (update.focusChanged && !update.view.hasFocus) {
      previewRequestToken++;
      clearGhostSuggestion(update.view);
      return;
    }

    if (update.docChanged || update.selectionSet || update.focusChanged) {
      scheduleGhostSuggestion(update.view);
    }
  });

  const view = new EditorView({
    state: EditorState.create({
      doc: '',
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        history(),
        bracketMatching(),
        closeBrackets(),
        markdown({ codeLanguages: languages }),
        syntaxHighlighting(highlightStyle),
        keymap.of([
          { key: 'Tab', run: (cmView) => indentWithTab.run?.(cmView) ?? false },
          ...(options.enableWordWrapToggle ? [{
            key: 'Alt-z',
            run: (cmView: EditorView) => {
              wrappingEnabled = !wrappingEnabled;
              cmView.dispatch({ effects: lineWrappingCompartment.reconfigure(wrappingEnabled ? EditorView.lineWrapping : []) });
              return true;
            },
          }] : []),
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
          // historyKeymap binds Mod-Shift-z only on macOS/Linux; WYSIWYG mode accepts it everywhere.
          { key: 'Mod-Shift-z', run: redo },
        ]),
        // Cross-mode undo/redo fallback — runs when native history stack is exhausted
        keymap.of([
          { key: 'Mod-z', run: () => options.onUndoExhausted?.() ?? false },
          { key: 'Mod-y', run: () => options.onRedoExhausted?.() ?? false },
          { key: 'Mod-Shift-z', run: () => options.onRedoExhausted?.() ?? false },
        ]),
        vscodeTheme,
        EditorView.theme({
          '.cm-inline-ghost-text': {
            color: 'var(--vscode-inlineSuggestion-foreground, var(--vscode-editorGhostText-foreground, rgba(128, 128, 128, 0.7)))',
            opacity: '0.9',
            pointerEvents: 'none',
            userSelect: 'none',
            whiteSpace: 'pre',
          },
        }),
        visualTheme,
        horizontalRuleTheme,
        markdownDecoPlugin,
        ghostSuggestionField,
        sourceSearchField,
        sourceSearchDecorations,
        lineWrappingCompartment.of(options.lineWrapping === false ? [] : EditorView.lineWrapping),
        onChangeExtension,
        ...(options.imagePaste ? [pendingImageRanges, EditorView.domEventHandlers({
          paste(event, cmView) {
            const image = clipboardImage(event.clipboardData);
            if (!image) return false;
            event.preventDefault();
            const id = {};
            const { from, to } = cmView.state.selection.main;
            cmView.dispatch({ effects: imagePasteRange.of({ id, from, to }) });
            const cancel = () => {
              if (!destroyed) cmView.dispatch({ effects: imagePasteRange.of({ id }) });
            };
            requestImagePaste(cmView.dom, {
              image, cancel,
              insert({ originalSrc }) {
                if (destroyed) return;
                const range = cmView.state.field(pendingImageRanges).get(id);
                if (!range) return;
                const insert = `![](${/[\s()]/.test(originalSrc) ? `<${originalSrc}>` : originalSrc})`;
                cmView.dispatch({
                  changes: { ...range, insert },
                  selection: { anchor: range.from + insert.length },
                  effects: imagePasteRange.of({ id }),
                  annotations: Transaction.userEvent.of('input.paste'),
                  scrollIntoView: true,
                });
              },
            });
            return true;
          },
        })] : []),
        ...(options.extraExtensions ?? []),
      ],
    }),
    parent: options.parent,
  });
  const unbindMacCtrlVPaste = bindMacCtrlVPaste(view.contentDOM);

  return {
    view,
    toggleLineWrapping: () => {
      wrappingEnabled = !wrappingEnabled;
      view.dispatch({ effects: lineWrappingCompartment.reconfigure(wrappingEnabled ? EditorView.lineWrapping : []) });
    },
    getContent: () => view.state.doc.toString(),
    setContent: (text: string, options?: { addToHistory?: boolean }) => {
      suppressChange = true;
      const cursor = view.state.selection.main.head;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
        selection: { anchor: Math.min(cursor, text.length) },
        annotations: Transaction.addToHistory.of(options?.addToHistory === true),
      });
      suppressChange = false;
    },
    replaceFirstLine: (newLine: string) => {
      suppressChange = true;
      const firstLine = view.state.doc.line(1);
      view.dispatch({
        changes: { from: firstLine.from, to: firstLine.to, insert: newLine },
        annotations: Transaction.addToHistory.of(false),
      });
      suppressChange = false;
    },
    scrollToLine: (line: number, behavior: ScrollBehavior = 'auto') => {
      const cmLine = view.state.doc.line(line);
      if (behavior === 'smooth') {
        // Keep selection aligned with the followed line, then animate the scroll container.
        view.dispatch({
          selection: { anchor: cmLine.from },
        });
        const block = view.lineBlockAt(cmLine.from);
        const targetTop = Math.max(0, block.top - 40);
        view.scrollDOM.scrollTo({ top: targetTop, behavior: 'smooth' });
        return;
      }

      view.dispatch({
        selection: { anchor: cmLine.from },
        effects: EditorView.scrollIntoView(cmLine.from, { y: 'start', yMargin: 40 }),
      });
    },
    getTopLineNumber: () => {
      const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop);
      return view.state.doc.lineAt(block.from).number;
    },
    getLineTopOffset: (line: number) => {
      try {
        const cmLine = view.state.doc.line(line);
        const block = view.lineBlockAt(cmLine.from);
        return block.top - view.scrollDOM.scrollTop;
      } catch {
        return -1;
      }
    },
    focus: () => view.focus(),
    destroy: () => {
      destroyed = true;
      previewRequestToken++;
      if (previewTimeoutId) {
        clearTimeout(previewTimeoutId);
        previewTimeoutId = null;
      }
      unbindMacCtrlVPaste();
      view.destroy();
    },

    // ── Search API ──
    search(query: string, caseSensitive: boolean, regexEnabled: boolean) {
      const text = view.state.doc.toString();
      const results = searchSourceText(text, query, caseSensitive, regexEnabled);
      view.dispatch({ effects: setSourceSearchEffect.of({ results, currentIndex: results.length > 0 ? 0 : -1 }) });
      return { results, currentIndex: results.length > 0 ? 0 : -1 };
    },
    getSearchState(): SourceSearchState {
      return view.state.field(sourceSearchField);
    },
    goToMatch(index: number) {
      const state = view.state.field(sourceSearchField);
      if (index < 0 || index >= state.results.length) return;
      const r = state.results[index];
      view.dispatch({
        effects: setSourceSearchEffect.of({ ...state, currentIndex: index }),
        selection: { anchor: r.from, head: r.to },
        scrollIntoView: true,
      });
    },
    nextMatch() {
      const state = view.state.field(sourceSearchField);
      if (state.results.length === 0) return;
      const next = (state.currentIndex + 1) % state.results.length;
      this.goToMatch(next);
    },
    prevMatch() {
      const state = view.state.field(sourceSearchField);
      if (state.results.length === 0) return;
      const prev = state.currentIndex - 1 < 0 ? state.results.length - 1 : state.currentIndex - 1;
      this.goToMatch(prev);
    },
    replaceCurrent(replaceText: string) {
      const state = view.state.field(sourceSearchField);
      if (state.currentIndex < 0 || state.currentIndex >= state.results.length) return;
      const r = state.results[state.currentIndex];
      view.dispatch({ changes: { from: r.from, to: r.to, insert: replaceText } });
    },
    replaceAllMatches(replaceText: string) {
      const state = view.state.field(sourceSearchField);
      if (state.results.length === 0) return;
      const changes = [...state.results].reverse().map(r => ({ from: r.from, to: r.to, insert: replaceText }));
      view.dispatch({ changes });
    },
    clearSearch() {
      view.dispatch({ effects: setSourceSearchEffect.of({ results: [], currentIndex: -1 }) });
    },
  };
}
