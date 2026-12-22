import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PageActions } from '../../../ui/v2/button.js';
import { DownloadExcel } from '../../../ui/v2/download-excel.js';
import type { DrillPage } from './shape.js';

/** A Today drill page's actions: back to Today (keeping `?years=`), and the page's Excel once it has one. */
export function DrillActions({ search, page }: { search: string; page: DrillPage | null }) {
  const { t } = useTranslation();
  const years = new URLSearchParams(search).get('years');
  const back = years ? `/analytics/today?years=${encodeURIComponent(years)}` : '/analytics/today';
  return (
    <PageActions>
      <Link to={back} className="v2-btn v2-btn-secondary v2-btn-small">
        {t('todayDrill.back')}
      </Link>
      {page ? <DownloadExcel file={page.file} sheets={[page.sheet]} /> : null}
    </PageActions>
  );
}
