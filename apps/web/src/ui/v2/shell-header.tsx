/* eslint-disable i18next/no-literal-string -- icon names, a "?" mark and typed unions only; every visible word comes in as a prop or t() */
import type { MouseEvent, ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { FreshStamp } from './sync-status.js';
import { Icon } from './icons.js';
import './header-search.css';

/**
 * A page the header links to beside the search (ADR 0072 decision 5, wireframe S01): the Data checklist as its
 * "N records to fix" pill, the Guide as a round "?". A `help` link shows only the "?" and names itself to a screen
 * reader with its label; a `pill` shows its label in a pill of its tone.
 */
export type HeaderLink = {
  id: string;
  label: string;
  href: string;
  kind: 'pill' | 'help';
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

/** One header link; a plain click goes through `onGo` (the app's router), any other click keeps the browser's own. */
function LinkOut({ link, onGo }: { link: HeaderLink; onGo: (href: string) => void }) {
  const go = (e: MouseEvent) => {
    if (!isPlain(e)) return;
    e.preventDefault();
    onGo(link.href);
  };
  const current = link.current ? 'page' : undefined;
  return link.kind === 'help' ? (
    <a
      className="v2-icon-btn v2-header-link v2-header-help"
      href={link.href}
      aria-label={link.label}
      title={link.label}
      aria-current={current}
      onClick={go}
    >
      <span aria-hidden="true">?</span>
    </a>
  ) : (
    <a className="v2-header-link" href={link.href} aria-current={current} onClick={go}>
      <span className={`v2-pill v2-pill-${link.tone ?? 'neutral'}`}>{link.label}</span>
    </a>
  );
}

/** The alerts bell, with its count; drawn only when something opens on its press. */
function AlertsBell({ alerts, onAlerts }: { alerts: number; onAlerts: () => void }) {
  const { t } = useTranslation();
  return (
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
  );
}

/** The plant's name, then how fresh the page's figures are. */
function PlantLine({ plant }: { plant?: string }) {
  return (
    <>
      {plant ? <p className="v2-plant">{plant}</p> : null}
      <FreshStamp />
    </>
  );
}

/**
 * The sticky glass header: on a phone the menu, then the page title, the plant, the search, the links, and at the right
 * the signed-in person's profile (`account`), which holds the Guide and Settings (Bhaven's review, row 21). The alerts
 * bell draws only when something opens on its press (row 22: the bell opened nothing, so it is parked).
 */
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
  onGo,
  account,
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
  onGo: (href: string) => void;
  account?: ReactNode;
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
      <PlantLine plant={plant} />
      {onSearch ? <SearchButton onOpen={onSearch} buttonRef={searchRef} /> : null}
      {links.map((link) => (
        <LinkOut key={link.id} link={link} onGo={onGo} />
      ))}
      {onAlerts ? <AlertsBell alerts={alerts} onAlerts={onAlerts} /> : null}
      {account}
    </header>
  );
}
