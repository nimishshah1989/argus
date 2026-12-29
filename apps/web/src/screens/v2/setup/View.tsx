/* eslint-disable i18next/no-literal-string -- routes, query keys and prop values only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { getSetup } from './api.js';
import { pageOf } from './model.js';
import { OneList, ProgressHero, ProgressTable } from './Progress.js';
import { useWorkbook } from './Workbook.js';
import { getSetupProgress } from './workbook-api.js';
import './setup.css';

/** Whether a PDF can be read into a list here, and what is missing when it cannot (ADR 0136). */
function Documents({ reading }: { reading: { available: boolean; reason: string | null } }) {
  const { t } = useTranslation();
  const name = t('setup.read.title');
  return (
    <section className="v2-card v2-pad v2-setup-step" aria-label={name}>
      <div className="v2-card-head">
        <h3 className="v2-h3">{name}</h3>
        <KeyPill
          text={t(reading.available ? 'setup.read.on' : 'setup.read.off')}
          tone={reading.available ? 'gain' : 'neutral'}
        />
      </div>
      <p className="v2-crud-hint">{t('setup.read.sub')}</p>
      {reading.reason ? <p className="v2-crud-hint">{reading.reason}</p> : null}
    </section>
  );
}

/** The pages setup links to but loads no file into: the company's own profile and who sees what. */
function Links() {
  const { t } = useTranslation();
  return (
    <ul className="v2-setup-actions" aria-label={t('setup.title')}>
      {(['company', 'access'] as const).map((step) => (
        <li key={step}>
          <Link to={pageOf(step)} className="v2-link">
            {t(`setup.step.${step}`)}
          </Link>
          <span className="v2-crud-hint"> {t(`setup.step.${step}.sub`)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Company setup (S89, ADR 0360, 0361): how far the company is, list by list, against its own totals; the whole company
 * in one workbook; and each list's own template, upload and page, one click away (S70's actions, all kept).
 */
export function SetupView() {
  const { t } = useTranslation();
  const setup = useQuery({ queryKey: ['setup'], queryFn: getSetup });
  const progress = useQuery({ queryKey: ['setup', 'progress'], queryFn: getSetupProgress });
  const book = useWorkbook();
  if (setup.isError || progress.isError)
    return <ErrorState onRetry={() => void Promise.all([setup.refetch(), progress.refetch()])} />;
  if (!setup.data || !progress.data) return <Skeleton blocks={4} />;
  return (
    <div className="v2-crud">
      <h2 className="v2-h2">{t('setup.title')}</h2>
      <ProgressHero progress={progress.data} busy={book.busy} onPick={book.pick} />
      <p className="v2-crud-hint">{t('setupBook.how')}</p>
      {book.view}
      <h3 className="v2-h3">{t('setupBook.table')}</h3>
      <ProgressTable progress={progress.data} />
      <OneList progress={progress.data} documents={setup.data.documents.available} />
      <Links />
      <Documents reading={setup.data.documents} />
    </div>
  );
}
