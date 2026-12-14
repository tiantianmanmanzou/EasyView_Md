import type { RecentFolder } from '../contracts';
import type { EasyViewDesktopApi } from '../preload/desktopApi';
import { tDesktop } from './desktopRenderer.i18n';

const COLLAPSED_RECENT_COUNT = 4;
const isMac = navigator.platform.toLowerCase().includes('mac');
const shortcut = (key: string, shift = false) => (isMac ? `${shift ? '⇧' : ''}⌘${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`);

const ICONS = {
  logo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.4 4.5C5.6 3.1 4.5 2.5 3.3 2.5C2.1 2.5 1.5 3.2 1.5 4.4V11.2C1.5 12.4 2.1 13 3.3 13H4.5C5.3 13 5.9 13.3 6.4 13.8C7 13.3 7.7 13 8.6 13H12.8C13.9 13 14.5 12.4 14.5 11.3V6L11.3 2.8H8.4C7.1 2.8 6.4 3.4 6.4 4.5V13.5"/><path d="M11.3 2.8V5C11.3 5.7 11.6 6 12.3 6H14.5M8.3 8.3H12.1M8.3 10.4H11.1"/></svg>',
  folder: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/></svg>',
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8Z"/><path d="M14 3.5V8h4.5M9 13h6M9 16.5h4"/></svg>',
  window: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 9h17M12 12v4M10 14h4"/></svg>',
  resume: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 1.5"/><path d="M5.2 8.2A8 8 0 0 1 12 4"/><path d="M4.5 5.5v3.2h3.2"/></svg>',
  chevron: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>',
  arrowRight: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9M9 4.5 12.5 8 9 11.5"/></svg>',
  trash: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 4.5h9M6 4.5V3h4v1.5M5 4.5l.5 8.5h5l.5-8.5"/></svg>',
  close: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
} as const;

export interface WelcomePageOptions {
  api: EasyViewDesktopApi;
  container: HTMLElement;
  onOpenFolder(): void;
  onOpenRecentFolder(folderPath: string): void;
  /** Continue last workspace — restores deferred tear-offs with the primary. */
  onResume(): void;
  /** Leave startup welcome without restoring tear-offs (opened another file). */
  onLeaveWithoutResume(): void;
  onShowWelcome(): void;
}

/** `empty` is the light hint shown when a folder is open but no file is. */
export type WelcomePageMode = 'welcome' | 'empty';

export interface WelcomeResumeInfo {
  folderPath: string | null;
  tabCount: number;
  activeFileName: string | null;
}

/** Start screen shown at launch (over restored tabs) and whenever no tab is open. */
export class WelcomePage {
  private visible = false;
  private expanded = false;
  private currentRootPath: string | null = null;
  private resume: WelcomeResumeInfo | null = null;
  private mode: WelcomePageMode = 'welcome';
  private folders: RecentFolder[] = [];
  private loadToken = 0;

  constructor(private readonly options: WelcomePageOptions) {
    options.container.classList.add('desktop-welcome');
    options.container.dataset.mode = this.mode;
    options.container.hidden = true;
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.options.container.hidden = !visible;
    if (visible) void this.refresh();
  }

  setCurrentRoot(rootPath: string | null): void {
    if (this.currentRootPath === rootPath) return;
    this.currentRootPath = rootPath;
    if (this.visible) void this.refresh();
  }

  isVisible(): boolean {
    return this.visible;
  }

  getMode(): WelcomePageMode {
    return this.mode;
  }

  setMode(mode: WelcomePageMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.options.container.dataset.mode = mode;
    if (this.visible) void this.refresh();
  }

  setResume(resume: WelcomeResumeInfo | null): void {
    const unchanged = this.resume?.tabCount === resume?.tabCount && this.resume?.activeFileName === resume?.activeFileName
      && this.resume?.folderPath === resume?.folderPath;
    this.resume = resume;
    if (this.visible && !unchanged) this.render();
  }

  async refresh(): Promise<void> {
    const token = ++this.loadToken;
    const result = await this.options.api.workspace.getRecentFolders();
    if (token !== this.loadToken) return;
    this.folders = result.ok ? result.value : [];
    this.render();
  }

  private render(): void {
    const { container } = this.options;
    container.replaceChildren();
    if (this.mode === 'empty') {
      container.appendChild(this.renderEmptyHint());
      return;
    }
    const inner = element('div', 'desktop-welcome-inner');

    const brand = element('div', 'desktop-welcome-brand');
    const logo = element('span', 'desktop-welcome-logo');
    logo.innerHTML = ICONS.logo;
    const title = element('h1', 'desktop-welcome-title', 'EasyView_Md');
    brand.append(logo, title);

    const actions = element('div', 'desktop-welcome-actions');
    actions.append(
      this.actionCard(ICONS.folder, tDesktop('welcome.openFolder'), shortcut('O', true), () => this.options.onOpenFolder(), 'open-folder'),
      this.actionCard(ICONS.file, tDesktop('welcome.openFile'), shortcut('O'), () => {
        void this.options.api.document.open().then((result) => {
          if (result.ok && result.value) this.options.onLeaveWithoutResume();
        });
      }, 'open-file'),
      this.actionCard(ICONS.window, tDesktop('welcome.newWindow'), '', () => { void this.options.api.app.newWindow(); }, 'new-window'),
    );

    inner.append(brand, actions);
    if (this.resume) inner.appendChild(this.renderResume(this.resume));
    inner.append(this.renderRecent());
    container.appendChild(inner);
  }

  private renderEmptyHint(): HTMLElement {
    const hint = element('div', 'desktop-welcome-hint');
    const logo = element('span', 'desktop-welcome-hint-logo');
    logo.innerHTML = ICONS.logo;
    hint.append(logo, element('p', 'desktop-welcome-hint-text', tDesktop('welcome.emptyHint')));

    const shortcuts = element('dl', 'desktop-welcome-hint-shortcuts');
    for (const [label, keys] of [[tDesktop('welcome.openFile'), shortcut('O')], [tDesktop('welcome.openFolder'), shortcut('O', true)]] as const) {
      shortcuts.append(element('dt', '', label), element('dd', '', keys));
    }
    hint.appendChild(shortcuts);

    const more = element('button', 'desktop-welcome-link', tDesktop('welcome.showWelcome')) as HTMLButtonElement;
    more.type = 'button';
    more.dataset.action = 'show-welcome';
    more.addEventListener('click', () => this.options.onShowWelcome());
    hint.appendChild(more);
    return hint;
  }

  private renderResume(resume: WelcomeResumeInfo): HTMLElement {
    const section = element('section', 'desktop-welcome-resume-section');

    const labelRow = element('div', 'desktop-welcome-section-label');
    labelRow.append(
      element('span', 'desktop-welcome-dot'),
      element('span', '', tDesktop('welcome.resume')),
    );
    section.appendChild(labelRow);

    const button = element('button', 'desktop-welcome-resume') as HTMLButtonElement;
    button.type = 'button';
    button.dataset.action = 'resume';

    const thumb = element('span', 'desktop-welcome-resume-thumb');
    thumb.setAttribute('aria-hidden', 'true');
    const lines = element('span', 'desktop-welcome-resume-thumb-lines');
    lines.append(
      element('span', 'is-heading'),
      element('span', 'is-short'),
      element('span', ''),
      element('span', 'is-med'),
    );
    const thumbBadge = element('span', 'desktop-welcome-resume-thumb-badge');
    thumbBadge.innerHTML = ICONS.file;
    thumb.append(lines, thumbBadge);

    const text = element('span', 'desktop-welcome-resume-text');
    const folderName = resume.folderPath?.split(/[\\/]/).filter(Boolean).at(-1);
    const tabCountText = resume.tabCount === 1 ? tDesktop('welcome.tabCountOne') : tDesktop('welcome.tabCount', { count: resume.tabCount });
    const titleLine = [folderName, tabCountText].filter(Boolean).join(' · ');
    text.appendChild(element('span', 'desktop-welcome-resume-title', titleLine));

    if (resume.activeFileName) {
      const detail = element('span', 'desktop-welcome-resume-detail');
      detail.appendChild(element('span', 'desktop-welcome-sr-sep', ' · '));
      const fileIcon = element('span', 'desktop-welcome-resume-detail-icon');
      fileIcon.innerHTML = ICONS.file;
      detail.append(fileIcon, element('span', 'desktop-welcome-resume-detail-name', resume.activeFileName));
      text.appendChild(detail);
    }

    const cta = element('span', 'desktop-welcome-resume-cta');
    const key = element('kbd', 'desktop-welcome-resume-key', 'Esc');
    const continueLabel = element('span', '', tDesktop('welcome.continue'));
    const arrow = element('span', 'desktop-welcome-resume-arrow');
    arrow.innerHTML = ICONS.arrowRight;
    cta.append(key, continueLabel, arrow);

    button.append(thumb, text, cta);
    button.addEventListener('click', () => this.options.onResume());
    section.appendChild(button);
    return section;
  }

  private actionCard(icon: string, label: string, hint: string, onClick: () => void, id: string): HTMLButtonElement {
    const button = element('button', 'desktop-welcome-action') as HTMLButtonElement;
    button.type = 'button';
    button.dataset.action = id;
    const iconElement = element('span', 'desktop-welcome-action-icon');
    iconElement.innerHTML = icon;
    button.append(iconElement, element('span', 'desktop-welcome-action-label', label));
    if (hint) button.appendChild(element('kbd', 'desktop-welcome-action-hint', hint));
    button.addEventListener('click', onClick);
    return button;
  }

  private renderRecent(): HTMLElement {
    const section = element('section', 'desktop-welcome-recent');
    const existing = this.folders.filter((folder) => folder.exists);
    const missing = this.folders.filter((folder) => !folder.exists);
    const header = element('div', 'desktop-welcome-recent-header');
    header.appendChild(element('span', 'desktop-welcome-recent-title', tDesktop('welcome.recentTitle')));
    if (existing.length > COLLAPSED_RECENT_COUNT) {
      const toggle = element('button', 'desktop-welcome-link', this.expanded
        ? tDesktop('welcome.collapse')
        : tDesktop('welcome.showAll', { count: this.folders.length })) as HTMLButtonElement;
      toggle.type = 'button';
      toggle.addEventListener('click', () => { this.expanded = !this.expanded; this.render(); });
      header.appendChild(toggle);
    }
    section.appendChild(header);

    if (this.folders.length === 0) {
      section.appendChild(element('p', 'desktop-welcome-empty', tDesktop('welcome.recentEmpty')));
      return section;
    }

    if (existing.length > 0) {
      const list = element('ul', 'desktop-welcome-recent-list');
      const shownExisting = this.expanded ? existing : existing.slice(0, COLLAPSED_RECENT_COUNT);
      for (const folder of shownExisting) list.appendChild(this.renderRecentItem(folder));
      section.appendChild(list);
    }

    if (missing.length > 0) {
      const staleWrap = element('div', 'desktop-welcome-stale');
      const staleHeader = element('div', 'desktop-welcome-stale-header');
      staleHeader.appendChild(element('span', 'desktop-welcome-stale-label', tDesktop('welcome.staleTitle')));
      const clearBtn = element('button', 'desktop-welcome-stale-clear') as HTMLButtonElement;
      clearBtn.type = 'button';
      const trashIcon = element('span', 'desktop-welcome-stale-clear-icon');
      trashIcon.innerHTML = ICONS.trash;
      clearBtn.append(trashIcon, element('span', '', tDesktop('welcome.clearStale')));
      clearBtn.addEventListener('click', async () => {
        for (const folder of missing) {
          await this.options.api.workspace.removeRecentFolder(folder.path);
        }
        await this.refresh();
      });
      staleHeader.appendChild(clearBtn);
      staleWrap.appendChild(staleHeader);

      const stale = element('ul', 'desktop-welcome-recent-list is-stale');
      for (const folder of missing) stale.appendChild(this.renderRecentItem(folder));
      staleWrap.appendChild(stale);
      section.appendChild(staleWrap);
    }

    return section;
  }

  private renderRecentItem(folder: RecentFolder): HTMLElement {
    const item = element('li', 'desktop-welcome-recent-item');
    item.classList.toggle('is-missing', !folder.exists);
    item.classList.toggle('is-current', folder.path === this.currentRootPath);

    const open = element('button', 'desktop-welcome-recent-open') as HTMLButtonElement;
    open.type = 'button';
    open.title = folder.exists ? folder.path : tDesktop('welcome.missingPath', { path: folder.path });
    open.disabled = !folder.exists;
    const icon = element('span', 'desktop-welcome-recent-icon');
    icon.innerHTML = ICONS.folder;

    const info = element('span', 'desktop-welcome-recent-info');
    const name = element('span', 'desktop-welcome-recent-name');
    name.appendChild(element('span', 'desktop-welcome-recent-label', folder.name));
    if (folder.path === this.currentRootPath) name.appendChild(element('span', 'desktop-welcome-badge', tDesktop('welcome.current')));
    if (!folder.exists) name.appendChild(element('span', 'desktop-welcome-badge is-warning', tDesktop('welcome.missing')));
    info.appendChild(name);
    if (folder.exists && folder.displayPath) {
      info.appendChild(element('span', 'desktop-welcome-recent-path', folder.displayPath));
    }

    open.append(icon, info);
    open.addEventListener('click', () => this.options.onOpenRecentFolder(folder.path));

    const remove = element('button', 'desktop-welcome-recent-remove') as HTMLButtonElement;
    remove.type = 'button';
    remove.title = tDesktop('welcome.removeRecent');
    remove.setAttribute('aria-label', tDesktop('welcome.removeRecentNamed', { name: folder.name }));
    remove.innerHTML = ICONS.close;
    remove.addEventListener('click', async (event) => {
      event.stopPropagation();
      const result = await this.options.api.workspace.removeRecentFolder(folder.path);
      if (result.ok) await this.refresh();
    });

    item.append(open, remove);
    return item;
  }
}

function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
