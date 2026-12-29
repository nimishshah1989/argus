/* eslint-disable i18next/no-literal-string -- column keys, ids and option values only; every visible word goes through t() */
import './pm-analysis.css';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import {
  PM_ANALYSIS_MONTHS,
  PM_ANALYSIS_MONTHS_DEFAULT,
  type PmAnalysisMonths,
  type PmAnalysisReply,
} from '@uptimo/shared/pm-analysis';
import { getBrand, getMe } from '../../../api.js';
import { PageActions } from '../../../ui/v2/button.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { Notice } from '../../../ui/v2/notice.js';
import { Row } from '../../../ui/v2/row.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { getPmAnalysis, PM_ANALYSIS_PATH, pmAnalysisKey } from './api.js';
import { pmAnalysisTiles, SECTION } from './model.js';
import { CategoryTable, PmTable, useLongDay, useWords } from './Tables.js';

/**
 * PM analytics (ADR 0315, Bhaven's review row PM20): how many points are ticked on each PM, the average time a PM
 * takes, and that average by machine category. "Machines out of tolerance" waits for the plant's reading limits.
 */

type Months = `${PmAnalysisMonths}`;
const monthsOf = (asked: string | null): PmAnalysisMonths =>
  PM_ANALYSIS_MONTHS.find((m) => `${m}` === asked) ?? PM_ANALYSIS_MONTHS_DEFAULT;

function Results({ reply }: { reply: PmAnalysisReply }) {
  const { t } = useWords();
  if (reply.rows.length === 0)
    return (
      <Notice tone="neutral" title={t('pman.empty.title')}>
        {t('pman.empty.body')}
      </Notice>
    );
  return (
    <>
      <Row cols={4}>
        {pmAnalysisTiles(reply, t).map((figure) => (
          <FigureTile key={figure.id} figure={figure} />
        ))}
      </Row>
      <section id={SECTION.categories} className="v2-pman-full">
        <CategoryTable reply={reply} />
      </section>
      <section id={SECTION.list} className="v2-pman-full">
        <PmTable reply={reply} />
      </section>
    </>
  );
}

function PmAnalysisBody() {
  const { t } = useWords();
  const day = useLongDay();
  const [params, setParams] = useSearchParams();
  const months = monthsOf(params.get('months'));
  const read = useQuery({ queryKey: pmAnalysisKey(months), queryFn: () => getPmAnalysis(months) });
  const choose = (next: Months) => {
    const kept = new URLSearchParams(params);
    kept.set('months', next);
    setParams(kept, { replace: true });
  };
  const sub = read.data
    ? t('pman.sub', { from: day(read.data.from), to: day(read.data.to) })
    : null;
  return (
    <>
      <PageActions context={sub ? <p className="v2-sub">{sub}</p> : null}>
        <Segmented
          label={t('pman.months')}
          value={`${months}` as Months}
          options={PM_ANALYSIS_MONTHS.map((m) => ({
            key: `${m}` as Months,
            label: t(`pman.months.${m}`),
          }))}
          onChange={choose}
        />
      </PageActions>
      {read.isError ? <ErrorState onRetry={() => void read.refetch()} /> : null}
      {read.isPending ? <Skeleton blocks={4} /> : null}
      {read.data ? <Results reply={read.data} /> : null}
    </>
  );
}

export function PmAnalysisRoute() {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('pm', role);
  return (
    <WhoContext.Provider value={{ role, company: brand || t('analytics.title'), section: 'pm' }}>
      <ChromeContext.Provider value={<QuestionTabs pathname={PM_ANALYSIS_PATH} />}>
        <EntityShell nav={nav} title={t('pman.title')}>
          <PmAnalysisBody />
        </EntityShell>
      </ChromeContext.Provider>
    </WhoContext.Provider>
  );
}
