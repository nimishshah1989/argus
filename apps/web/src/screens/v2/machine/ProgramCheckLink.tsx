/* eslint-disable i18next/no-literal-string -- routes and icon names only; every visible word goes through t() */
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { tierClass } from '../../../ui/v2/button.js';
import { Icon } from '../../../ui/v2/icons.js';
import { runsPrograms } from '../program-check/model.js';

/** "Check a CNC program" (ADR 0491): on machines whose type runs programs, opens the check for this machine. */
export function ProgramCheckLink({ id, type }: { id: string; type: string }) {
  const { t } = useTranslation();
  if (!runsPrograms(type)) return null;
  return (
    <Link
      className={tierClass('secondary', true)}
      to={`/analytics/machines/${encodeURIComponent(id)}/program`}
    >
      <Icon name="vmc" size={16} />
      {t('program.open')}
    </Link>
  );
}
