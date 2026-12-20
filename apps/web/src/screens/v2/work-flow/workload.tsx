import { useTranslation } from 'react-i18next';
import type { FlowMonth, FlowPersonMonth } from '@uptimo/domain/workflow';
import { Panel } from '../../../ui/v2/panel.js';
import { hours } from './model.js';
import { engaged } from './quiet.js';
import { PlainTable } from './panels.js';

/** Hours a day, one decimal, over the days with work; a dash for nobody. */
const perDay = (p: FlowPersonMonth): string =>
  p.daysWithWork > 0 ? (p.workedMin / 60 / p.daysWithWork).toFixed(1) : '—';

/** Workload (his old page): hours logged, jobs worked, days with work, hours a day and long stretches, per person. */
export function Workload({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  const { shown } = engaged(flow.people.map((person) => ({ person })));
  if (shown.length === 0) return null;
  return (
    <Panel title={t('teamReview.flow.workload')} sub={t('teamReview.flow.workload.sub')} flush>
      <PlainTable
        head={[
          t('wflow.people.person'),
          t('teamReview.flow.workload.hours'),
          t('teamReview.flow.workload.jobs'),
          t('teamReview.flow.workload.days'),
          t('teamReview.flow.workload.perDay'),
          t('wflow.people.long'),
        ]}
        rows={shown.map(({ person: p }) => [
          p.name,
          hours(p.workedMin),
          String(p.jobs),
          String(p.daysWithWork),
          perDay(p),
          p.longStretches ? String(p.longStretches) : '',
        ])}
      />
    </Panel>
  );
}
