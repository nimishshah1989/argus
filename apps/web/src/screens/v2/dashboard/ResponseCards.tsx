import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import type { ResponseRepairReply } from '@uptimo/shared';
import { yearsFrom } from '../../../analytics-figures.js';
import { KpiCard, type KpiData } from '../../../ui/v2/kpi-card.js';
import { SectionHead } from '../../../ui/v2/section-head.js';
import { dayText } from '../figures/read.js';
import { grouped } from '../grouped.js';
import { timePath } from '../today-drill/time-read.js';

type Translate = (key: string, values?: Record<string, unknown>) => string;

const NONE = '—';

/** The two cards from the server's averages (Bhaven's review row 10), each opening its drill-down (row 19). Pure. */
export function responseKpis(
  reply: ResponseRepairReply,
  t: Translate,
  years: string | null = null,
): KpiData[] {
  const one = (id: string, value: number | null, n: number): KpiData => ({
    id: `today.${id}`,
    label: t(`review.today.${id}.avg`),
    icon: id === 'response' ? 'clock' : 'wrench',
    value: value === null ? NONE : value.toFixed(1),
    ...(value === null ? {} : { unit: t('review.today.min') }),
    delta: { text: '', up: false, good: false, flat: true },
    period: '',
    meaning: t(`review.today.${id}.meaning`),
    more: t(`review.today.${id}.more`),
    basis: t('review.today.response.basis', { n: grouped(n) }),
    link: {
      href: timePath(id === 'response' ? 'response' : 'repair', years),
      label: t('todayDrill.open'),
    },
  });
  return [
    one('response', reply.avgResponseMin, reply.responseTickets),
    one('repair', reply.avgRepairMin, reply.repairTickets),
  ];
}

/** The averages as the page read them: the reply, or that the read failed; neither while it loads. */
export type ResponseRead = { reply?: ResponseRepairReply | undefined; failed: boolean };

/** Average response and hands-on repair time for the machines the plant counts (CNC unless it says otherwise). */
export function ResponseCards({ read }: { read: ResponseRead }) {
  const { t } = useTranslation();
  const tr: Translate = (key, values) => t(key, { ...values }) as string;
  const { reply } = read;
  const years = yearsFrom(useLocation().search);
  const title = t('review.today.response');
  const sub = reply
    ? t('review.today.response.sub', {
        scope: reply.segments.join(', '),
        from: dayText(reply.from),
        to: dayText(reply.to),
      })
    : '';
  return (
    <section className="v2-stack v2-gap-12" aria-label={title}>
      <SectionHead title={title} sub={sub} />
      {read.failed ? <p role="status">{t('review.today.response.error')}</p> : null}
      {reply && reply.tickets === 0 ? <p role="status">{t('review.today.response.none')}</p> : null}
      {reply && reply.tickets > 0 ? (
        <div className="v2-tile-set">
          {responseKpis(reply, tr, years).map((kpi) => (
            <KpiCard key={kpi.id} kpi={kpi} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
