/* eslint-disable i18next/no-literal-string -- an icon name only; the word comes from t() */
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { tierClass } from './button.js';
import { Icon } from './icons.js';
import './back.css';

/** Whether the tab has a page of this app to go back to (react-router counts its own entries from 0). */
const hasPrevious = () => {
  const state = window.history.state as { idx?: unknown } | null;
  return typeof state?.idx === 'number' && state.idx > 0;
};

/**
 * Back, at the top of a detail page (Bhaven's review row 40): the same as the browser's Back, so the page the reader
 * came from comes back with its table, filters, sort and scroll (ADR 0206). A page opened from a link with nothing
 * behind it goes to `home`, the list it belongs to.
 */
export function BackButton({ home }: { home: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className="v2-back">
      <button
        type="button"
        className={tierClass('ghost', true)}
        onClick={() => (hasPrevious() ? navigate(-1) : navigate(home))}
      >
        <Icon name="chevronRight" size={16} />
        {t('common.back')}
      </button>
    </div>
  );
}
