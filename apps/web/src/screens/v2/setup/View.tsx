/* eslint-disable i18next/no-literal-string -- routes, query keys and prop values only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { isSetupTemplateStep } from '@uptimo/shared/setup';
import { SETUP_WORKBOOK_STEPS } from '@uptimo/shared/setup-workbook';
import { tierClass } from '../../../ui/v2/button.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { getMe } from '../../../api.js';
import { holds } from '../../../data/index.js';
import { getSetup } from './api.js';
import { pageOf } from './model.js';
import { OneList, ProgressHero, ProgressTable } from './Progress.js';
import { SetupOnlyCard } from './SetupOnly.js';
import { SheetView } from './Sheet.js';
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
 * Company setup (S89, ADR 0360, 0361), or the setup sheet with `?sheet=<list>` (S90, ADR 0364): how far the company is, list by list, against its own totals; the whole company
 * in one workbook; and each list's own template, upload and page, one click away (S70's actions, all kept).
 */
export function SetupView() {
  const [params, setParams] = useSearchParams();
  const sheet = params.get('sheet');
  if (sheet === null) return <ProgressView />;
  const step = isSetupTemplateStep(sheet) ? sheet : SETUP_WORKBOOK_STEPS[0]!;
  return <SheetView step={step} onStep={(next) => setParams({ sheet: next })} />;
}

/** The way into the setup sheet: the same lists, typed in Uptimo instead of a file. */
function SheetLink() {
  const { t } = useTranslation();
  return (
    <p className="v2-setup-actions">
      <Link to="?sheet=segments" className={tierClass('secondary')}>
        {t('setupSheet.open')}
      </Link>
      <span className="v2-crud-hint">{t('setupSheet.openSub')}</span>
    </p>
  );
}

function ProgressView() {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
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
      <SheetLink />
      {book.view}
      <h3 className="v2-h3">{t('setupBook.table')}</h3>
      <ProgressTable progress={progress.data} />
      <OneList setup={setup.data} />
      {/* The company page and the access map are the admin's; a "Setup only" login sees neither (ADR 0365). */}
      {holds(role, 'people.manage') ? <Links /> : null}
      <SetupOnlyCard role={role} />
      {setup.data.documents.available ? <Documents reading={setup.data.documents} /> : null}
    </div>
  );
}
