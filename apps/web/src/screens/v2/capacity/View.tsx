/* eslint-disable i18next/no-literal-string -- column keys, tones, ids and option values only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { CAPACITY_MONTHS, type CapacityReply } from '@uptimo/shared/machine-specs';
import { getBrand, getMe } from '../../../api.js';
import { PageActions } from '../../../ui/v2/button.js';
import { FigureTile } from '../../../ui/v2/figure-tile.js';
import { Row } from '../../../ui/v2/row.js';
import { ErrorState, Skeleton } from '../../../ui/v2/screen-states.js';
import { Segmented } from '../../../ui/v2/segmented.js';
import { ChromeContext, EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { QuestionTabs } from '../section-tabs.js';
import { CAPACITY_PATH, capacityKey, getCapacity } from './api.js';
import { FitFinder } from './FitFinder.js';
import { SECTION, capacityTiles } from './model.js';
import { FleetTable, ModelsTable, StoppedTable, useWords } from './Tables.js';

/**
 * Capacity by size (ADR 0280, Machines section): what each size of machine can take from the makers' specs, the hours
 * breakdowns and PM took from each size, the open breakdowns with no machine to cover them, finding a machine for a
 * part, and the specs each model still needs. It never says "spare capacity": Uptimo has no production load.
 */

type Months = `${(typeof CAPACITY_MONTHS)[number]}`;
const isMonths = (v: string | null): v is Months => v === '1' || v === '3' || v === '12';

function Tiles({ reply }: { reply: CapacityReply }) {
  const { t } = useWords();
  return (
    <Row cols={4}>
      {capacityTiles(reply, t).map((figure) => (
        <FigureTile key={figure.id} figure={figure} />
      ))}
    </Row>
  );
}

function CapacityBody() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const asked = params.get('months');
  const months: Months = isMonths(asked) ? asked : '3';
  const read = useQuery({
    queryKey: capacityKey(Number(months)),
    queryFn: () => getCapacity(Number(months)),
  });
  const choose = (next: Months) => {
    const kept = new URLSearchParams(params);
    kept.set('months', next);
    setParams(kept, { replace: true });
  };
  return (
    <>
      <PageActions context={<p className="v2-sub">{t('capacity.sub')}</p>}>
        <Segmented
          label={t('capacity.months')}
          value={months}
          options={CAPACITY_MONTHS.map((m) => ({
            key: `${m}` as Months,
            label: t(`capacity.months.${m}`),
          }))}
          onChange={choose}
        />
      </PageActions>
      {read.isError ? <ErrorState onRetry={() => void read.refetch()} /> : null}
      {read.isPending ? <Skeleton blocks={4} /> : null}
      {read.data ? (
        <>
          <Tiles reply={read.data} />
          <section id={SECTION.stopped}>
            <StoppedTable reply={read.data} />
          </section>
          <section id={SECTION.sizes}>
            <FleetTable reply={read.data} />
          </section>
          <FitFinder reply={read.data} />
          <section id={SECTION.models} className="v2-cap-full">
            <ModelsTable reply={read.data} />
          </section>
        </>
      ) : null}
    </>
  );
}

export function CapacityRoute() {
  const { t } = useTranslation();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('machines', role);
  return (
    <WhoContext.Provider
      value={{ role, company: brand || t('analytics.title'), section: 'machines' }}
    >
      <ChromeContext.Provider value={<QuestionTabs pathname={CAPACITY_PATH} />}>
        <EntityShell nav={nav} title={t('capacity.title')}>
          <CapacityBody />
        </EntityShell>
      </ChromeContext.Provider>
    </WhoContext.Provider>
  );
}
