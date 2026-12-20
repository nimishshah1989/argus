import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { PageActions, tierClass } from '../../../ui/v2/button.js';
import { ADD_PATH } from './api.js';

/** "+ Add breakdown" at the top right of the Breakdown log (Bhaven's review row 58), for a login that may file one. */
export function AddBreakdownLink() {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  if (!holds(role, 'tickets.late_report')) return null;
  return (
    <Link className={tierClass('primary', true)} to={ADD_PATH}>
      {t('bdReview.add.open')}
    </Link>
  );
}

/** The same link in the page's action slot, right-aligned, for a log with no table to sit on (an empty log). */
export function AddBreakdownAction() {
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  if (!holds(role, 'tickets.late_report')) return null;
  return (
    <PageActions>
      <AddBreakdownLink />
    </PageActions>
  );
}
