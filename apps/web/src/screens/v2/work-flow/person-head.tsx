import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { tierClass } from '../../../ui/v2/button.js';

/** The head of one person's work flow: whose it is, and the way back to the whole team's month. */
export function PersonHead({ name, month }: { name: string | null; month: string }) {
  const { t } = useTranslation();
  return (
    <div className="v2-stack">
      <h2 className="v2-h2">
        {name ? t('teamReview.flow.of', { name }) : t('teamReview.flow.nobody')}
      </h2>
      <p className="v2-sub">{t('teamReview.flow.sub')}</p>
      <div>
        <Link
          className={tierClass('secondary')}
          to={`/analytics/work-flow?month=${encodeURIComponent(month)}`}
        >
          {t('teamReview.flow.everyone')}
        </Link>
      </div>
    </div>
  );
}
