# EasyView_Md - 跨平台可视化文档工作台与 Markdown 编辑器

<p align="center">
  <a href="https://easyview.wonderxy.art"><img src="./resources/brand/logo.png" alt="EasyView_Md" width="96"></a>
</p>

<h3 align="center">🌐 官方网站：<a href="https://easyview.wonderxy.art">easyview.wonderxy.art</a></h3>

<p align="center">
  <a href="https://easyview.wonderxy.art"><img src="https://img.shields.io/badge/Website-easyview.wonderxy.art-7c5cff?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Website"></a>
  <a href="https://github.com/tiantianmanmanzou/EasyView_Md/releases/latest"><img src="https://img.shields.io/github/v/release/tiantianmanmanzou/EasyView_Md?style=for-the-badge&label=%E4%B8%8B%E8%BD%BD&color=5b6cff" alt="Download"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=zhangxy.easyview-md"><img src="https://img.shields.io/badge/VS%20Code-Marketplace-007acc?style=for-the-badge&logo=visualstudiocode&logoColor=white" alt="VS Code Marketplace"></a>
  <a href="./LICENSE.txt"><img src="https://img.shields.io/badge/License-MIT-2ea44f?style=for-the-badge" alt="License: MIT"></a>
</p>

<p align="center">
  <a href="https://easyview.wonderxy.art"><b>官网</b></a> · <a href="https://easyview.wonderxy.art/#download">下载</a> · <a href="https://github.com/tiantianmanmanzou/EasyView_Md/releases">版本发布</a> · <a href="https://marketplace.visualstudio.com/items?itemName=zhangxy.easyview-md">VS Code 插件市场</a>
</p>

https://github.com/user-attachments/assets/de0d405a-6c37-411d-b25b-06c75951e787

[English](./README.md) | [简体中文](./README.zh-CN.md)

**EasyView_Md** 是一款面向知识工作者与开发者的**跨平台可视化文档工作台与 Markdown 编辑器**，同时提供 **Electron 桌面应用（macOS / Windows）** 与 **VS Code / Cursor 扩展** 两种产品形态。两端共用同一套可视化编辑器内核、Markdown 序列化引擎、多格式预览/编辑管线、AI Agent 能力与导出系统。

---

## 核心能力全景（产品与官网核心卖点）

### 1. 所见即所得 Markdown 编辑与双模切换

- **可视化与源码实时切换**：默认提供类 Notion/Typora 的所见即所得编辑体验，同时内置基于 CodeMirror 6 的源码模式（`Ctrl+/` 或 `Option+Q`），保持完整的 Markdown 规范化双向同步。
- **高效块级编辑**：空行输入 `/` 唤起 **30+ 种块类型斜杠菜单**；支持选中文本浮动工具栏、拖拽把手排序、快捷键上下移动块（`Ctrl+Alt+↑/↓`）、查找替换（区分大小写/整词/正则）与完整撤销重做。
- **丰富的 Markdown 与技术写作元素**：
  - **文本格式**：加粗、斜体、下划线、删除线、行内代码、高亮（`==text==`）、链接、行内差异 `{+ added +}` / `{- removed -}`、HTML 行内标签（`<kbd>`、`<sub>`、`<sup>`、`<ruby>` 等）及智能排版替换（`->`、`--`、`...`）。
  - **标题与结构**：H1–H6 标题支持折叠/全部展开收起、锚点链接复制、层级标签显示；支持无序/有序/任务/描述列表（`Tab` / `Shift+Tab` 缩进）、引用块、`<details>` 折叠块、分割线、YAML Frontmatter 表格化展示、脚注、`[[_TOC_]]` 自动目录及 Emoji 短代码。
  - **5 种提示块（Callout）**：Note、Tip、Important、Caution、Warning。
  - **70+ 语言代码块**：基于 Refractor 的语法高亮、语言自动识别与下拉切换、行号显示（`Plain text` 自动隐藏）与一键复制。
  - **专业级可视化表格**：支持插入/删除/移动行列、合并与拆分单元格、表头切换、左/中/右列对齐、按列升降序排序、表格自动换行、关键字徽章（`TRUE`、`FALSE`、`NULL`、`N/A`、`Yes`、`No` 等），并可直接导出为 **CSV** 或 **XLSX**。
  - **数学公式与专业图表**：支持 KaTeX/LaTeX 行内（`$E = mc^2$`）与块级公式；内置 **Mermaid** 图表渲染（适配深浅色与导出）；支持 **Graphviz DOT**、**D2**、**BPMN** 流程图渲染以及嵌入式 **Draw.io** 图表编辑。
  - **图片资源化工作流**：支持拖拽、剪贴板粘贴或文件选择插入 PNG/JPEG/GIF/SVG/WebP/BMP/ICO；在原生编辑器粘贴含 Base64 图片的 Markdown/HTML 时自动保存至 `.<文档名>.assets` 并替换为相对路径；复制选中图文时保留富文本格式与图片数据；支持图片宽度调整与大图查看。
- **创作辅助工具**：
  - **实时文档大纲**：自动生成标题目录，点击跳转，底部固定状态栏实时显示字符数、原始 Markdown 行号（`Ln`）和选中字符数（`Sel`），支持复制文件与大纲路径。
  - **悬浮便签（Sticky Note）**：随时在编辑器内唤起独立小窗草稿/便签进行摘录或速记。
  - **外部变更实时感知**：自动识别外部工具或 AI 助手对当前文档的修改，提供边缘改动竖线、右侧概览标点、变化区块渐变高亮与变更汇总一键跳转。

### 2. 全能多格式文件预览与原生编辑（16 类文件路由）

除了 Markdown，EasyView_Md 还可作为统一的文件工作台，直接打开、预览甚至就地编辑常见办公、设计、代码与多媒体文件：

| 类别 | 支持格式 | 核心能力 |
| --- | --- | --- |
| **Word 文档** | `.docx`、`.dotx`（**可编辑保存**）<br>`.doc`、`.docm`、`.dotm`（只读预览） | 分页排版可视化编辑、标题与智能推断大纲侧栏、批注与突出显示查看、双页视图、打印及导出 DOCX |
| **电子表格** | `.xlsx`、`.xlsm`（**可编辑保存**）<br>`.xlsb`、`.xls`、`.ods`、`.csv`、`.tsv`（只读预览） | 多工作表切换、公式与单元格样式保留、工作表内查找、筛选、自动换行、选区实时统计（计数/数值数/求和/均值等） |
| **演示文稿** | `.pptx`、`.pptm`、`.potx`、`.potm`、`.ppsx`、`.ppsm`、`.ppt` | 幻灯片缩略图侧栏导航、页面缩放；旧版 `.ppt` 采用内置 WASM 引擎渲染 |
| **PDF 与电子书** | `.pdf`、`.epub` | 文档大纲与缩略页面导航、双页阅读模式、缩放控制 |
| **图像与矢量图** | `.png`、`.jpg`、`.jpeg`、`.webp`（**可编辑保存**）<br>`.gif`、`.bmp`、`.ico`、`.icns`、`.tif`、`.tiff`、`.heic`、`.heif`、`.svg` | 支持 PNG/JPG/WebP 原地旋转与自由裁剪并保存回源文件；隔离解码 HEIC/HEIF 高效图像 |
| **设计与脑图** | `.drawio`、`.dio`、`.xmind`、`.psd` | 流程图、思维导图与 Photoshop 设计稿直接预览 |
| **代码与配置** | 70+ 编程语言与配置后缀（`.ts`/`.js`/`.py`/`.go`/`.rs`/`.java`/`.sql`/`.json`/`.yaml`/`.toml`/`.vue`/`.svelte` 等）及 `Dockerfile`、`Makefile` 等 | 基于 CodeMirror 的语法高亮预览与文本编辑写回 |
| **Web 与开发调试** | `.html`/`.htm`、`.http`/`.rest`、`.class`、`.ttf`/`.otf`/`.woff`/`.woff2` | HTML 预览/源码双视图；`.http`/`.rest` 发送测试请求；Java `.class` 字节码反编译（Fernflower）；字体样张预览 |
| **压缩包** | `.zip`、`.tar.gz`、`.tgz`、`.tar`、`.gz`、`.7z`、`.rar`、`.jar`、`.war`、`.ear`、`.vsix`、`.apk`、`.cbz`、`.cbr` | 无需解压即可浏览内部树形目录、预览单文件条目，支持一键解压到同名文件夹 |
| **音视频媒体** | `.mp4`、`.m4v`、`.mp3`、`.m4a`、`.wav`、`.ogg`、`.oga`、`.flac` | 视频流式范围加载播放；音频内嵌实时频谱展示与播放控制 |

### 3. 内置 AI 对话与 Agent 协同编辑

- **询问（Chat）与 Agent 双模式**：
  - **询问模式**：围绕当前文档、图片或工作区文件进行问答，不改动任何文件。
  - **Agent 模式**：具备工作区文件检索/读写工具，并可直接编辑当前打开的 **Markdown** 文档及 **Office 文档（`.docx` / `.xlsx` / `.pptx`）**。
- **安全可控的 Office AI 修改审阅**：
  - AI 针对 Excel 单元格、Word 段落/批注或 PowerPoint 幻灯片提出的修改不会静默落盘，而是以结构化 **Diff 预览卡片** 呈现修改前后对比；支持 Word 修改逐条接受/排除，确认「应用」前自动备份原文件并支持一键撤销。
- **Skills 与 MCP 扩展生态**：
  - 输入 `/` 调用自定义 Skills（兼容工作区 `.easyview/skills`、`.cursor/skills`、`.claude/skills`、`.agents/skills`、`.codex/skills` 及用户主目录对应路径）。
  - 输入 `@` 调用已配置的 MCP 服务器工具（兼容 `.easyview/mcp.json`、`~/.cursor/mcp.json`、`~/.claude.json`）。
  - 支持在对话中附加多张本地/URL 图片（最多 4 张）与工作区文件引用（最多 4 个），并支持配置 Web Search（Brave Search API）联网检索。
- **多会话与模型配置**：支持兼容 OpenAI 接口的自定义 Base URL 与多模型切换（内置 DeepSeek 默认配置）、推理过程折叠展示、流式输出、对话历史搜索与置顶。

### 4. 桌面工作台专属体验（Electron Desktop App）

脱离 VS Code 独立运行于 **macOS** 与 **Windows**，提供完整的多文档工作台体验：

- **启动欢迎页与会话恢复**：支持快速打开文件夹/文件/新建窗口、最近打开文件夹管理与失效记录一键清理；启动时若存在上次会话，可通过「继续上次的工作」（`Esc` 一键恢复）无缝回到上次的文件夹、标签页及多窗口布局。
- **多标签四向拆分与独立窗口**：标签页支持拖向编辑区上/下/左/右进行任意拆分，并支持将标签拖出或拆分为辅助窗口。
- **可自由停靠的工作台面板**：**文件目录树（IndexArea）**、**AI 对话**、**仓库版本管理**、**文档目录** 四大侧边面板支持拖拽停靠至窗口左侧或右侧，或互相交换停靠位置；支持自定义标题栏快捷键与命令面板。
- **IndexArea 文件目录树**：支持树形列表与图标网格双视图、实时文件搜索（`⌘F`）、文件夹聚焦模式、按类型新建文件（Markdown / Word / Excel / 纯文本）、目录体积与文件计数显示，以及丰富的文件夹自定义图标主题。
- **仓库版本管理（Version Guard）**：内置完整 Git 工作流，自动发现工作区下的多 Git 仓库并支持「单仓聚焦」模式；支持分支/标签切换与新建、提交历史图谱与统计、工作区/暂存区变更对比（含电子表格结构化单元格级 Diff）、暂存/提交/Amend/撤销提交/Stash/Fetch/Pull/Push 全套操作及 GitHub 仓库公私可见性提示。
- **时间线与本地历史（Timeline）**：聚合 **本地历史**、**VS Code 历史**、**Cursor 历史** 与 **Git 历史** 四大历史来源，通过后台 Worker 计算版本差异，支持大纲同步定位、电子表格「仅看变更行」对比与一键恢复历史版本。
- **内置桌面浏览器**：集成隔离会话的多标签网页浏览器，支持地址栏与搜索联想、页面内查找、导入 Chrome/Edge 书签与书签栏管理、加载本地未打包 Chromium 扩展程序、独立网页缩放与下载管理，便于对照查阅在线资料。
- **内置终端与自动更新**：内置原生终端面板；支持应用内检查更新、下载校验（SHA-256）与重启完成更新安装。

### 5. 文档转换、多格式导出与主题定制

- **双向格式转换与导出**：
  - **Markdown 导出**：支持导出独立 **HTML**（亮色/暗色，内嵌 CSS 与资源）、**PDF**（亮色/暗色，内置中文字体、符号/Emoji 兼容、Mermaid 与数学公式渲染、宽表自动横版、页码）、**DOCX**（保留标题样式、图片尺寸属性与紧凑正文换行），表格支持导出 **CSV / XLSX**。
  - **Word / PDF 转 Markdown**：支持从系统文件菜单或 VS Code 资源管理器将 `.docx` / `.doc` / `.pdf` 一键转换为可编辑 Markdown，自动将内嵌图片提取至 `.<文档名>.assets`（透明 PNG 自动合成白底；无文本扫描版 PDF 自动转为页面图像引用）。`.docx` 转换依赖 Pandoc，`.doc` 额外依赖 LibreOffice（`soffice`），`.pdf` 转换依赖 Poppler（`pdftotext`、`pdfimages`、`pdftoppm`）。
- **精细的外观与阅读定制**：
  - **3 种主题模式**：亮色、灰色、暗色（`Option+R` 切换），支持 0%–100% 连续背景层次调节。
  - **6 种文字强调色**：默认、蓝色、橙红色、绿色、紫色、樱桃红。
  - **5 种文档字体**：等距更纱黑体 SC（默认）、SF Mono、Menlo、苹方、系统无衬线。
  - **专注阅读控制**：全宽模式（`Option+A`）、50%–200% 缩放（`Ctrl/Cmd + 滚轮`）、中英文双语界面切换，以及单文件 HTML 注释级配置（`<!-- fullWidth: true tocVisible: true tableWrap: false -->`）。

---

## 两种产品形态对比

| 能力维度 | Electron 桌面端 (`apps/desktop`) | VS Code / Cursor 扩展 (`apps/vscode-extension`) |
| --- | --- | --- |
| 运行环境 | macOS / Windows 独立桌面应用 | VS Code / Cursor 编辑器内 |
| Markdown 可视化与源码双模 | ✅ | ✅（兼容 VS Code 原生编辑与轻量装饰） |
| 16 类多格式预览与 Office/图片编辑 | ✅ | ✅（`easyviewMd.filePreview` 自定义编辑器） |
| AI 对话 / Agent / Skills / MCP | ✅（独立可停靠面板） | ✅（集成编辑器侧栏） |
| 仓库版本管理 & 时间线本地历史 | ✅（内置独立面板） | ✅（Version Guard 视图 + 原生 Git 协同） |
| IndexArea 目录树 & 图标主题 | ✅ | ✅（Explorer / IndexArea 视图） |
| 多标签四向拆分 & 欢迎页恢复 | ✅ | 依托宿主编辑器标签系统 |
| 内置网页浏览器（含本地扩展/书签） | ✅ | — |
| 文档导出与 Word/PDF 转 Markdown | ✅ | ✅ |

---

## Monorepo 目录架构

```text
apps/vscode-extension   VS Code/Cursor 插件产品及 VSIX 清单
apps/desktop            macOS、Windows Electron 桌面产品
packages/editor-core    纯浏览器编辑器、扩展、控制器和 UI
packages/markdown-core  平台无关的 Markdown 解析、模型和转换
packages/contracts      跨端消息、能力接口、结果和运行校验契约
packages/node-runtime   Git、终端、导出、转换、AI 运行时和文件宿主能力
packages/editor-sync    平台无关的 Markdown 规范化同步
packages/preview-ui     共用多格式文件预览、编辑组件与文档工具栏
packages/ooxml-*        OOXML (.docx / .xlsx / .pptx) 核心解析与写回库
packages/docx-*         Word 可视化分页编辑器引擎与 React 集成层
tests/fixtures          两端共用测试文档与样本（单元测试与代码同目录，e2e 在 apps/*/e2e）
samples                 中英文真实样例文档，供测试与演示使用
resources               公共品牌、演示、字体和运行样式源文件
tooling                 架构、维护、品牌、发布与手工检查工具
```

仓库根目录只负责编排。插件与桌面端的产品清单、版本、构建产物和打包规则均位于各自的 `apps/*` 工作区；两端必须复用公共包，不复制编辑器和宿主能力。

### 开发与构建命令

```bash
npm install
npm run build                 # 构建 VS Code 插件
npm run build:desktop         # 构建 Electron 桌面端
npm run start:desktop         # 启动本地桌面端调试
npm run install:desktop       # 打包并安装桌面端到本机 /Applications/EasyView_Md.app
npm run package:vscode        # 在 apps/vscode-extension 生成 VSIX
npm run package:desktop       # 生成 Electron APP 包
npm run make:desktop          # 生成平台安装包（macOS ZIP 或 Windows ZIP）
npm run make:desktop:mac      # 生成 macOS ZIP 和 DMG
npm run verify:quick          # 类型检查、代码规范、架构边界、i18n 与单元测试
npm run verify:vscode         # 扩展宿主 E2E 和 VSIX 验证
npm run verify:desktop        # 桌面端类型检查、单元测试与构建验证
npm run test:e2e:desktop      # 桌面端 Playwright E2E 测试
```

---

## 演示预览

### 演示一

![](./resources/demo/demo_part1.gif)

### 演示二

![](./resources/demo/demo_part2.gif)

### 演示三

![](./resources/demo/demo_part3.gif)

---

## VS Code 集成与配置

- Markdown 默认可保留使用 VS Code 原生文本编辑器，需要可视化编辑时使用 **Open with EasyView_Md**。
- 支持的 Markdown 文件类型：`.md`、`.markdown`、`.mdx`、`.mdc`。

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `Open with EasyView_Md` | 使用 EasyView_Md 可视化编辑器打开当前 Markdown 文件 |
| `Convert to Markdown with EasyView_Md` | 在 Explorer 中将 `.docx`、`.doc` 或 `.pdf` 转换为 Markdown |
| `Export to HTML (Light)` / `(Dark)` | 导出浅色 / 深色 HTML |
| `Export to PDF (Light)` / `(Dark)` | 导出浅色 / 深色 PDF |

### 设置项

| 设置项 | 说明 | 默认值 |
| --- | --- | --- |
| `easyviewMd.csvDelimiter` | CSV 分隔符：`,`、`;` 或 `auto` | `auto` |
| `easyviewMd.nativeDecorations.enabled` | 启用原生编辑器中的轻量 Markdown 装饰 | `true` |
| `easyviewMd.nativeDecorations.mermaid.enabled` | 启用原生编辑器中的安全 Mermaid 预览 | `false` |
| `easyviewMd.nativeDecorations.tables.enabled` | 启用保守的 Markdown 表格样式 | `true` |
| `easyviewMd.nativeEditor.forceMonospaceFont` | 保持中文等宽语言默认字体，同时尊重用户和工作区显式字体设置 | `true` |

---

## 常用快捷键

| 操作 | 快捷键 |
| --- | --- |
| 加粗 / 斜体 / 下划线 | `Ctrl+B` / `Ctrl+I` / `Ctrl+U` |
| 删除线 / 行内代码 / 高亮 | `Ctrl+D` / `Ctrl+E` / `Ctrl+Shift+H` |
| 链接 | `Ctrl+K` |
| H1–H4 标题 | `Ctrl+Shift+1` 至 `Ctrl+Shift+4` |
| 查找与替换 | `Ctrl+F` |
| 源码模式切换 | `Ctrl+/` 或 `Option+Q` |
| 目录树切换 | `Ctrl+Shift+T` 或 `Option+W` |
| 全宽模式 | `Option+A` |
| 表格自动换行 | `Option+D` |
| 深浅色切换 | `Option+R` |
| 暂存当前文件 | `Option+S` |
| 滚动到顶部 / 底部 | `Option+↑` / `Option+↓` |
| 上移 / 下移块 | `Ctrl+Alt+↑` / `Ctrl+Alt+↓` |
| 强制换行 | `Shift+Enter` |
| 斜杠菜单 | `/` |
| 保存 | `Ctrl+S` |

---

## 致谢

EasyView_Md 基于 **Markdown Inline Editor (CodeSmith)** 继续开发，感谢原作者提供的基础编辑器架构与实现。

## 许可证

本项目采用 MIT License。完整内容请见 [LICENSE.txt](./LICENSE.txt)。
