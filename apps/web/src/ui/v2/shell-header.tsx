/* eslint-disable i18next/no-literal-string -- icon names and typed unions only; every visible word comes in as a prop or t() */
import { useContext, type MouseEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, type IconName } from './icons.js';
import { NavigateContext } from './shell.js';

/**
 * A page the header links to beside the search (ADR 0069 decision 5): the Data checklist as its records-to-fix badge, the
 * Guide as "?". With an icon the link is a round button that names itself to a screen reader; without one it is a pill.
 */
export type HeaderLink = {
  id: string;
  label: string;
  href: string;
  icon?: IconName;
  /** A pill's meaning: risk while something waits to be fixed, neutral when nothing does. */
  tone?: 'risk' | 'neutral';
  current?: boolean;
};

const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

/** A plain left click: the one a router should take over. Middle, Ctrl, Cmd, Shift and Alt clicks keep the browser's own. */
const isPlain = (e: MouseEvent) =>
  e.button === 0 && !e.defaultPrevented && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** The search control: a button that opens the palette; its shortcut is shown, and works from anywhere. */
function SearchButton({
  onOpen,
  buttonRef,
}: {
  onOpen: () => void;
  buttonRef: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useTranslation();
  return (
    <button
      ref={buttonRef}
      type="button"
      className="v2-search"
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      onClick={onOpen}
    >
      <Icon name="search" />
      <span className="v2-search-label">{t('ashell.search.open')}</span>
      <kbd>{t(isMac() ? 'ashell.search.shortcutApple' : 'ashell.search.shortcut')}</kbd>
    </button>
  );
}

/** One header link, through the app's router like the rail's links. */
function LinkOut({ link }: { link: HeaderLink }) {
  const navigate = useContext(NavigateContext);
  const go = (e: MouseEvent) => {
    if (!isPlain(e)) return;
    e.preventDefault();
    navigate(link.href);
  };
  const current = link.current ? 'page' : undefined;
  return link.icon ? (
    <a
      className="v2-icon-btn v2-header-link"
      href={link.href}
      aria-label={link.label}
      title={link.label}
      aria-current={current}
      onClick={go}
    >
      <Icon name={link.icon} size={18} />
    </a>
  ) : (
    <a className="v2-header-link" href={link.href} aria-current={current} onClick={go}>
      <span className={`v2-pill v2-pill-${link.tone ?? 'neutral'}`}>{link.label}</span>
    </a>
  );
}

/** The sticky glass header: on a phone the menu, then the page title, the plant, the search, the links and the alerts. */
export function Header({
  title,
  plant,
  alerts,
  links = [],
  menu,
  menuRef,
  searchRef,
  onMenu,
  onSearch,
  onAlerts,
}: {
  title: string;
  plant?: string;
  alerts: number;
  links?: readonly HeaderLink[];
  menu: boolean;
  menuRef: RefObject<HTMLButtonElement | null>;
  searchRef: RefObject<HTMLButtonElement | null>;
  onMenu: () => void;
  onSearch?: () => void;
  onAlerts?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <header className="v2-header">
      <button
        ref={menuRef}
        type="button"
        className="v2-icon-btn v2-menu"
        aria-expanded={menu}
        aria-label={t(menu ? 'ashell.menu.close' : 'ashell.menu.open')}
        onClick={onMenu}
      >
        <Icon name={menu ? 'close' : 'menu'} size={18} />
      </button>
      <h1 className="v2-title">{title}</h1>
      {plant ? <p className="v2-plant">{plant}</p> : null}
      {onSearch ? <SearchButton onOpen={onSearch} buttonRef={searchRef} /> : null}
      {links.map((link) => (
        <LinkOut key={link.id} link={link} />
      ))}
      <button
        type="button"
        className="v2-icon-btn v2-alerts"
        aria-label={alerts ? `${t('alerts.title')} (${alerts})` : t('alerts.title')}
        onClick={onAlerts}
      >
        <Icon name="bell" size={18} />
        {alerts ? (
          <span className="v2-badge" aria-hidden="true">
            {alerts}
          </span>
        ) : null}
      </button>
    </header>
  );
}
