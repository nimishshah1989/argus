/* eslint-disable i18next/no-literal-string -- an icon name only; the words come from t() and the page trail */
import type { MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { tierClass } from './button.js';
import { Icon } from './icons.js';
import { historyIdx, wayBack } from './page-trail.js';
import './back.css';

type Props = {
  /** The list this page belongs to: where Back goes when nothing of this app is behind the page. */
  home: string;
  /** What that list is called on the button (default "Back"). */
  homeLabel?: string;
  /** Clearer names for pages Back may return to, by path (the Desk's "Open" is "Open tickets"). */
  names?: Readonly<Record<string, string>>;
};

/**
 * Back to the page this one was opened from, named (Bhaven's review row 40, his video of 30 Dec): "‹ Breakdown log",
 * not a fixed list. It is the browser's Back, so that page comes back with its table, filters, sort and scroll (ADR
 * 0206); it is still a link to that page's address, so it can be opened in a new tab. A page with nothing of this app
 * behind it (opened from a link or typed) goes to `home`.
 */
export function BackLink({ home, homeLabel, names }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const idx = historyIdx();
  const way = wayBack(
    idx,
    { to: home, label: homeLabel ?? t('common.back') },
    t('common.back'),
    names,
  );
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (way.kind !== 'history' || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigate(-1);
  };
  return (
    <Link to={way.to} className={`${tierClass('ghost', true)} v2-back-link`} onClick={onClick}>
      <Icon name="chevronRight" size={16} />
      {way.label}
    </Link>
  );
}

/** Back, at the top of a detail page, on a line of its own. */
export function BackButton(props: Props) {
  return (
    <div className="v2-back">
      <BackLink {...props} />
    </div>
  );
}
