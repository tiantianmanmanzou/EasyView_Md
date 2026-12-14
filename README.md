# EasyView_Md — Cross-Platform Visual Document Workspace & Markdown Editor

<p align="center">
  <a href="https://easyview.wonderxy.art"><img src="./resources/brand/logo.png" alt="EasyView_Md" width="96"></a>
</p>

<h3 align="center">🌐 Official Website: <a href="https://easyview.wonderxy.art">easyview.wonderxy.art</a></h3>

<p align="center">
  <a href="https://easyview.wonderxy.art"><img src="https://img.shields.io/badge/Website-easyview.wonderxy.art-7c5cff?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website"></a>
  <a href="https://github.com/tiantianmanmanzou/EasyView_Md/releases/latest"><img src="https://img.shields.io/github/v/release/tiantianmanmanzou/EasyView_Md?style=for-the-badge&label=Download&color=5b6cff" alt="Download"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=zhangxy.easyview-md"><img src="https://img.shields.io/badge/VS%20Code-Marketplace-007acc?style=for-the-badge&logo=visualstudiocode&logoColor=white" alt="VS Code Marketplace"></a>
  <a href="./LICENSE.txt"><img src="https://img.shields.io/badge/License-MIT-2ea44f?style=for-the-badge" alt="License: MIT"></a>
</p>

<p align="center">
  <a href="https://easyview.wonderxy.art"><b>Website</b></a> · <a href="https://easyview.wonderxy.art/#download">Download</a> · <a href="https://github.com/tiantianmanmanzou/EasyView_Md/releases">Releases</a> · <a href="https://marketplace.visualstudio.com/items?itemName=zhangxy.easyview-md">VS Code Marketplace</a>
</p>

https://github.com/user-attachments/assets/4b9e8d70-ff5c-41b4-ad85-2509f1e0be82

[English](./README.md) | [简体中文](./README.zh-CN.md)

**EasyView_Md** is a **cross-platform visual document workspace and Markdown editor** available as both a standalone **Electron Desktop App (macOS & Windows)** and a **VS Code / Cursor Extension**. Both products share one visual editor core, Markdown serializer, multi-format preview/editing pipeline, AI Agent runtime, and export engine.

---

## Core Capabilities

### 1. WYSIWYG Markdown Editing & Dual-Mode Sync

- **Visual + Source Dual Mode**: Rich Notion/Typora-style WYSIWYG editing paired with a built-in CodeMirror 6 raw Markdown source mode (`Ctrl+/` or `Option+Q`) with full canonical synchronization.
- **Fluid Block Authoring**: Type `/` on an empty line to insert **30+ block types**; includes selection floating toolbar, drag-handle reordering, keyboard block movement (`Ctrl+Alt+↑/↓`), regex-capable Find & Replace, and full Undo/Redo.
- **Rich Markdown & Technical Writing Elements**:
  - **Inline Formatting**: Bold, italic, underline, strikethrough, inline code, highlight (`==text==`), links, inline diffs (`{+ added +}` / `{- removed -}`), HTML inline tags (`<kbd>`, `<sub>`, `<sup>`, `<ruby>`, etc.), and smart typography (`->`, `--`, `...`).
  - **Structure & Headings**: Collapsible H1–H6 headings with fold-all toggle, anchor links, and level badges; bullet, ordered, checkbox task, and description lists (`Tab` / `Shift+Tab` indenting); blockquotes, `<details>` toggles, horizontal rules, YAML frontmatter table view, footnotes, `[[_TOC_]]`, and `:emoji:` shortcodes.
  - **5 Callout Types**: Note, Tip, Important, Caution, and Warning.
  - **70+ Language Code Blocks**: Refractor syntax highlighting, auto-detection & language selector, line numbers (auto-hidden for `Plain text`), and one-click copy.
  - **Visual Tables**: Add/delete/move rows and columns, merge/split cells, header toggles, column alignment, column sorting, cell word-wrap toggle, keyword badges (`TRUE`, `FALSE`, `NULL`, `N/A`, `Yes`, `No`), and direct export to **CSV** or **XLSX**.
  - **Math & Diagrams**: Live KaTeX/LaTeX inline (`$E = mc^2$`) and block math; **Mermaid** diagrams (theme-aware & exported); **Graphviz DOT**, **D2**, and **BPMN** diagram rendering; embedded **Draw.io** editing.
  - **Asset-Friendly Image Workflow**: Drag & drop, paste, or pick PNG/JPEG/GIF/SVG/WebP/BMP/ICO images; pasting Base64 Markdown/HTML images in the native editor automatically saves assets into `.<document>.assets` with relative links; rich-copy preserves formatted HTML and image data; includes width/height toolbar controls.
- **Authoring Assistants**:
  - **Live Outline Sidebar**: Auto-generated heading tree with click-to-jump and a fixed status row (`Chars`, source `Ln`, `Sel`) plus outline path copying.
  - **Floating Sticky Note**: Pop-up scratchpad editor for quick notes alongside the active document.
  - **External & AI Change Awareness**: Detects external edits to the active document with gutter bars, scroll-overview markers, animated change highlights, and jump-to-change summary toasts.

### 2. Multi-Format File Preview & Native Editing (16 File Routes)

Beyond Markdown, EasyView_Md acts as a unified document workbench for opening, inspecting, and editing office documents, designs, source code, archives, and media:

| Category | Supported Formats | Capabilities |
| --- | --- | --- |
| **Word Documents** | `.docx`, `.dotx` (**editable**)<br>`.doc`, `.docm`, `.dotm` (read-only) | Paged WYSIWYG editing, heading & inferred outline sidebar, comments & highlight visibility, two-page view, print, and DOCX export |
| **Spreadsheets** | `.xlsx`, `.xlsm` (**editable**)<br>`.xlsb`, `.xls`, `.ods`, `.csv`, `.tsv` (read-only) | Multi-sheet tabs, formula & style preservation, in-sheet find, filtering, text wrap, and live selection stats (count, sum, average, etc.) |
| **Presentations** | `.pptx`, `.pptm`, `.potx`, `.potm`, `.ppsx`, `.ppsm`, `.ppt` | Slide thumbnail sidebar navigation and zoom; legacy binary `.ppt` rendered via built-in WASM viewer |
| **PDF & eBooks** | `.pdf`, `.epub` | Outline & page navigation, two-page reading mode, and zoom controls |
| **Images & Vector** | `.png`, `.jpg`, `.jpeg`, `.webp` (**editable**)<br>`.gif`, `.bmp`, `.ico`, `.icns`, `.tif`, `.tiff`, `.heic`, `.heif`, `.svg` | In-place rotate and crop saved back to PNG/JPG/WebP; isolated decoding for HEIC/HEIF |
| **Design & Mindmaps** | `.drawio`, `.dio`, `.xmind`, `.psd` | Direct preview for diagrams, XMind mindmaps, and Photoshop files |
| **Code & Config** | 70+ code/config extensions (`.ts`, `.js`, `.py`, `.go`, `.rs`, `.java`, `.sql`, `.json`, `.yaml`, `.toml`, `.vue`, `.svelte`, etc.) + `Dockerfile`, `Makefile`, etc. | CodeMirror syntax-highlighted preview and editable text write-back |
| **Web & Dev Tools** | `.html`/`.htm`, `.http`/`.rest`, `.class`, `.ttf`/`.otf`/`.woff`/`.woff2` | HTML preview/source tabs; `.http`/`.rest` request runner; Java `.class` decompilation (Fernflower); font specimen preview |
| **Archives** | `.zip`, `.tar.gz`, `.tgz`, `.tar`, `.gz`, `.7z`, `.rar`, `.jar`, `.war`, `.ear`, `.vsix`, `.apk`, `.cbz`, `.cbr` | Tree browsing, single-entry inspection, and one-click extraction to a sibling folder |
| **Video & Audio** | `.mp4`, `.m4v`, `.mp3`, `.m4a`, `.wav`, `.ogg`, `.oga`, `.flac` | Byte-range streamed video playback; audio playback with live frequency spectrum |

### 3. Built-In AI Chat & Agent Workflow

- **Chat & Agent Dual Mode**:
  - **Chat Mode**: Q&A over documents, images, and workspace context without modifying files.
  - **Agent Mode**: Equipped with workspace file tools and direct editing support for active **Markdown** files as well as **Office documents (`.docx` / `.xlsx` / `.pptx`)**.
- **Safe Office Edit Review**:
  - Proposed changes to Excel cells, Word paragraphs/comments, or PowerPoint slides are presented as structured **Diff Review Cards** before touching disk. Word proposals support per-item accept/exclude, automatic pre-write backups, and one-click undo.
- **Skills & MCP Ecosystem**:
  - Invoke `/` Skills discovered from `.easyview/skills`, `.cursor/skills`, `.claude/skills`, `.agents/skills`, `.codex/skills` (workspace and home directories).
  - Connect `@` MCP servers configured in `.easyview/mcp.json`, `~/.cursor/mcp.json`, or `~/.claude.json`.
  - Attach up to 4 images, up to 4 workspace files, and optional Brave Web Search (`web_search` tool).
- **Multi-Session & Model Controls**: OpenAI-compatible Base URL and multi-model list (with DeepSeek defaults), collapsible reasoning trace, streaming output, conversation search, and pinned chats.

### 4. Standalone Desktop Workbench (Electron App)

Runs independently of VS Code on **macOS** and **Windows**:

- **Welcome Screen & Session Resume**: Quick actions for folders, files, and new windows; recent folder grid with stale-entry cleanup; and one-key session resume (`Esc`) restoring the last workspace, open tabs, and tear-off windows.
- **4-Way Tab Splits & Multi-Window**: Drag tabs to split panes up/down/left/right or tear out auxiliary windows.
- **Dockable Workbench Panels**: Drag **IndexArea (Folder Tree)**, **AI Chat**, **Version Guard**, and **Outline** panels between left and right window docks or swap positions; includes customizable toolbar shortcuts and a Command Palette.
- **IndexArea Explorer**: Tree and icon-grid views, instant file search (`⌘F`), folder focus mode, new file creation (Markdown / Word / Excel / Plain Text), folder size/count indicators, and rich custom folder icon themes.
- **Version Guard (Git Management)**: Automatic multi-repo discovery with Focus-one repository mode; branch/tag switching & creation; commit history graph & stats; working/staged diffs (including structured spreadsheet cell diffs); Stage, Commit, Amend, Undo Commit, Stash, Fetch, Pull, Push, and GitHub repository visibility badges.
- **Timeline & Local History**: Aggregates **Local**, **VS Code**, **Cursor**, and **Git** history sources with background-worker diffing, outline sync, "Changed rows only" spreadsheet diffs, and one-click version restore.
- **Built-In Desktop Browser**: Multi-tab isolated Chromium view with omnibox autocomplete, find-in-page, Chrome/Edge bookmark import & bookmarks bar, local unpacked Chromium extension loading, independent page zoom, and download management.
- **Embedded Terminal & Auto-Update**: Integrated native terminal modal plus in-app update checking, SHA-256 verification, and restart-to-install updates.

### 5. Export, Conversion & Appearance Customization

- **Document Conversion & Export**:
  - **Markdown Export**: Standalone **HTML** (Light/Dark), **PDF** (Light/Dark with bundled CJK/symbol fonts, Mermaid/math rendering, auto-landscape wide tables, and page numbers), **DOCX**, and table export to **CSV / XLSX**.
  - **Word / PDF to Markdown**: Convert `.docx`, `.doc`, or `.pdf` files into editable Markdown with images extracted into `.<document>.assets` (transparent PNGs flattened to white; image-only PDFs converted to page image references). Requires Pandoc for `.docx`, LibreOffice (`soffice`) for `.doc`, and Poppler (`pdftotext`, `pdfimages`, `pdftoppm`) for `.pdf`.
- **Appearance & Reading Controls**:
  - **3 Theme Modes**: Light, Gray, and Dark (`Option+R`) with continuous 0%–100% background depth adjustment.
  - **6 Accent Themes**: Default, Blue, Orange Red, Green, Purple, and Cherry Red.
  - **5 Document Fonts**: Sarasa Mono SC (default), SF Mono, Menlo, PingFang SC, and System Sans Serif.
  - **Layout & Locale**: Full-width toggle (`Option+A`), 50%–200% zoom, Chinese/English UI switching, and per-file HTML comment overrides (`<!-- fullWidth: true tocVisible: true tableWrap: false -->`).

---

## Desktop App vs. VS Code Extension

| Capability | Electron Desktop App (`apps/desktop`) | VS Code / Cursor Extension (`apps/vscode-extension`) |
| --- | --- | --- |
| Runtime | Standalone macOS / Windows app | Inside VS Code / Cursor |
| Visual + Source Markdown Editor | ✅ | ✅ (plus native editor decorations) |
| 16-Route Preview & Office/Image Editing | ✅ | ✅ (`easyviewMd.filePreview` custom editor) |
| AI Chat / Agent / Skills / MCP | ✅ (dockable panel) | ✅ (integrated panel) |
| Version Guard & Timeline History | ✅ (dedicated panels) | ✅ (Version Guard view + host Git) |
| IndexArea Explorer & Custom Icons | ✅ | ✅ (Explorer / IndexArea view) |
| 4-Way Tab Splits & Session Resume | ✅ | Uses host editor tabs |
| Built-In Web Browser (Extensions & Bookmarks) | ✅ | — |
| Export & Word/PDF to Markdown | ✅ | ✅ |

---

## Monorepo Architecture

```text
apps/vscode-extension   VS Code/Cursor extension product and VSIX manifest
apps/desktop            Electron desktop product for macOS and Windows
packages/editor-core    Browser-only editor, extensions, controllers and UI
packages/markdown-core  Platform-neutral Markdown parsing, models and transforms
packages/contracts      Cross-platform messages, capabilities and result contracts
packages/node-runtime   Node runtime for Git, terminal, export, conversion, AI and files
packages/editor-sync    Platform-neutral canonical Markdown synchronization
packages/preview-ui     Shared multi-format file previewers, editors and document toolbars
packages/ooxml-*        OOXML (.docx / .xlsx / .pptx) reading and write-back libraries
packages/docx-*         Paged visual Word editor engine and React integration
tests/fixtures          Shared test documents and samples (unit tests sit next to code; e2e in apps/*/e2e)
samples                 Realistic sample documents (Chinese + English) used by tests and demos
resources               Shared brand, demo, font and runtime-style sources
tooling                 Architecture, maintenance, brand, release and manual harnesses
```

The repository root is orchestration-only. Product manifests, versions, build outputs and packaging rules live in their own `apps/*` workspace. The extension and desktop app must reuse the packages above instead of copying editor or host logic.

### Build & Verification Commands

```bash
npm install
npm run build                 # Build VS Code extension
npm run build:desktop         # Build Electron desktop app
npm run start:desktop         # Launch local Electron desktop app
npm run install:desktop       # Package and install to /Applications/EasyView_Md.app (macOS)
npm run package:vscode        # Package VSIX under apps/vscode-extension
npm run package:desktop       # Package Electron application bundle
npm run make:desktop          # Build platform ZIP installer
npm run make:desktop:mac      # Build macOS ZIP and DMG
npm run verify:quick          # Typecheck, lint, architecture boundaries, i18n, and unit tests
npm run verify:vscode         # Extension host E2E and VSIX verification
npm run verify:desktop        # Desktop typecheck, unit tests, and build verification
npm run test:e2e:desktop      # Desktop Playwright E2E suite
```

---

## Demos

### Demo Part 1

![](https://raw.githubusercontent.com/tiantianmanmanzou/EasyView_Md/main/resources/demo/demo_part1.gif)

### Demo Part 2

![](https://raw.githubusercontent.com/tiantianmanmanzou/EasyView_Md/main/resources/demo/demo_part2.gif)

### Demo Part 3

![](https://raw.githubusercontent.com/tiantianmanmanzou/EasyView_Md/main/resources/demo/demo_part3.gif)

---

## VS Code Integration

- Markdown files can stay on the native VS Code text editor path by default and open visually on demand via **Open with EasyView_Md**.
- Supported Markdown extensions: `.md`, `.markdown`, `.mdx`, `.mdc`.

### Commands

| Command | Description |
| --- | --- |
| `Open with EasyView_Md` | Open the current Markdown file in the visual editor |
| `Convert to Markdown with EasyView_Md` | Convert a `.docx`, `.doc`, or `.pdf` file from Explorer into Markdown |
| `Export to HTML (Light)` / `(Dark)` | Export as standalone Light / Dark HTML |
| `Export to PDF (Light)` / `(Dark)` | Export as Light / Dark PDF |

### Settings

| Setting | Description | Default |
| --- | --- | --- |
| `easyviewMd.csvDelimiter` | CSV delimiter: `,`, `;`, or `auto` | `auto` |
| `easyviewMd.nativeDecorations.enabled` | Enable lightweight inline markdown decorations in the native VS Code editor | `true` |
| `easyviewMd.nativeDecorations.mermaid.enabled` | Enable safe lightweight Mermaid flowchart previews in the native VS Code editor | `false` |
| `easyviewMd.nativeDecorations.tables.enabled` | Enable conservative Markdown table styling in the native VS Code editor | `true` |
| `easyviewMd.nativeEditor.forceMonospaceFont` | Keep CJK-aware language defaults while preserving explicit user/workspace font settings | `true` |

---

## Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Bold / Italic / Underline | `Ctrl+B` / `Ctrl+I` / `Ctrl+U` |
| Strikethrough / Inline Code / Highlight | `Ctrl+D` / `Ctrl+E` / `Ctrl+Shift+H` |
| Link | `Ctrl+K` |
| Heading 1–4 | `Ctrl+Shift+1` – `Ctrl+Shift+4` |
| Find & Replace | `Ctrl+F` |
| Source Mode | `Ctrl+/` or `Option+Q` |
| Table of Contents | `Ctrl+Shift+T` or `Option+W` |
| Full Width Toggle | `Option+A` |
| Table Word Wrap Toggle | `Option+D` |
| Theme Mode Toggle | `Option+R` |
| Stage Current File | `Option+S` |
| Scroll to Top / Bottom | `Option+↑` / `Option+↓` |
| Move Block Up / Down | `Ctrl+Alt+↑` / `Ctrl+Alt+↓` |
| Hard Break | `Shift+Enter` |
| Slash Menu | `/` |
| Save | `Ctrl+S` |

---

## Acknowledgements

EasyView_Md is maintained as a secondary-development continuation based on **Markdown Inline Editor (CodeSmith)**.

Thanks to the original author for the foundational editor architecture and implementation.

## License

This project is licensed under the MIT License. See [LICENSE.txt](./LICENSE.txt) for the full license text.
