/* eslint-disable i18next/no-literal-string -- class names, icon names and keys only; every visible word goes through t() */
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { FlowMonth } from '@uptimo/domain/workflow';
import { formatDateTime } from '../../../components/format.js';
import { formatMinutes } from '../../../ui/v2/format.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { Panel } from '../../../ui/v2/panel.js';
import { anatomyShares, attention, hourLevels, hours, median, nameMap } from './model.js';
import { quietFacts } from './quiet.js';

type Fact = { id: string; label: string; value: string; basis: string };

/** One line naming the figures left out because nobody logged work yet. */
function QuietNote({ labels }: { labels: string[] }) {
  const { t } = useTranslation();
  if (labels.length === 0) return null;
  const names = labels.map((l) => l.toLowerCase()).join(', ');
  return <p className="v2-sub v2-wf-quiet">{t('elevate.wf.quiet', { names })}</p>;
}

const factsOf = (t: TFunction, m: FlowMonth['metrics']): Fact[] => {
  const cover = (c: { rows: number; of: number }) => t('wflow.k.coverage', c);
  return [
    {
      id: 'raised',
      label: t('wflow.k.raised'),
      value: String(m.raised),
      basis: t('wflow.k.raised.basis', { closed: m.closed, cancelled: m.cancelled }),
    },
    {
      id: 'response',
      label: t('wflow.k.response'),
      value: median(m.response),
      basis: cover(m.response.coverage),
    },
    {
      id: 'handsOn',
      label: t('wflow.k.handsOn'),
      value: median(m.handsOn),
      basis: cover(m.handsOn.coverage),
    },
    {
      id: 'paused',
      label: t('wflow.k.paused'),
      value: String(m.pausedJobs),
      basis: t('wflow.k.paused.basis', { pauses: m.pauses, handed: m.handedOver }),
    },
    {
      id: 'logged',
      label: t('wflow.k.logged'),
      value: hours(m.loggedMin),
      basis: t('wflow.k.logged.basis', { people: m.peopleLogging }),
    },
    {
      id: 'shared',
      label: t('wflow.k.shared'),
      value: String(m.sharedJobs),
      basis: t('wflow.k.shared.basis'),
    },
  ];
};

/** The month's figures, each saying how many rows it was read from. A list, not cards: nothing here opens rows. */
export function Figures({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  const m = flow.metrics;
  const facts = factsOf(t, m);
  const quiet = quietFacts(m) as Set<string>;
  return (
    <section className="v2-card v2-pad" aria-label={t('wflow.title')}>
      <dl className="v2-wf-facts">
        {facts
          .filter((f) => !quiet.has(f.id))
          .map((f) => (
            <div key={f.id} data-fact={f.id}>
              <dt className="v2-sub">{f.label}</dt>
              <dd>
                <strong className="v2-wf-value">{f.value}</strong>
                <span className="v2-sub">{f.basis}</span>
              </dd>
            </div>
          ))}
      </dl>
      <QuietNote labels={facts.filter((f) => quiet.has(f.id)).map((f) => f.label)} />
    </section>
  );
}

/** The issues first: one pill per kind of trouble open now, or one line saying there is none. */
export function Attention({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  const a = attention(flow);
  const pills = [
    a.notStarted > 0 && (
      <KeyPill
        key="ns"
        tone="loss"
        icon="alert"
        text={t('wflow.attention.notStarted', { n: a.notStarted })}
      />
    ),
    a.paused > 0 && (
      <KeyPill
        key="pa"
        tone="risk"
        icon="pause"
        text={t('wflow.attention.paused', { n: a.paused })}
      />
    ),
    a.handback > 0 && (
      <KeyPill key="hb" tone="plan" text={t('wflow.attention.handback', { n: a.handback })} />
    ),
    a.slow > 0 && (
      <KeyPill key="sl" tone="risk" icon="clock" text={t('wflow.attention.slow', { n: a.slow })} />
    ),
  ].filter(Boolean);
  return (
    <section className="v2-card v2-pad v2-wf-attention" aria-label={t('wflow.attention')}>
      <h2 className="v2-h3">{t('wflow.attention')}</h2>
      {pills.length > 0 ? (
        <div className="v2-wf-pills">{pills}</div>
      ) : (
        <p className="v2-sub">{t('wflow.attention.none')}</p>
      )}
      <NowLists flow={flow} />
    </section>
  );
}

type NowRow = { ticketId: string; ref: string; place: string; line: string };

function NowList({ title, rows }: { title: string; rows: NowRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="v2-wf-now-col">
      <h3 className="v2-h3">
        {title} <span className="v2-sub">({rows.length})</span>
      </h3>
      <ul className="v2-wf-list">
        {rows.map((r) => (
          <li key={r.ticketId}>
            <a href={`/desk/${r.ticketId}`}>{r.ref}</a> <span>{r.place}</span>
            <span className="v2-sub"> {r.line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const since = (t: TFunction, at: string | null): string =>
  at ? t('wflow.now.since', { time: formatDateTime(at) }) : '';

/** What is happening at the moment the page was read, under the pills: only the lists that hold a job. */
function NowLists({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  const names = nameMap(flow);
  const who = (id: string | null) => (id ? (names.get(id) ?? '') : '');
  const n = flow.now;
  const any = n.notStarted.length + n.paused.length + n.working.length + n.handback.length > 0;
  if (!any) return null;
  return (
    <div className="v2-wf-now-in">
      <div className="v2-wf-now">
        <NowList
          title={t('wflow.now.notStarted')}
          rows={n.notStarted.map((r) => ({ ...r, line: since(t, r.since) }))}
        />
        <NowList
          title={t('wflow.now.paused')}
          rows={n.paused.map((r) => ({
            ...r,
            line: [
              since(t, r.since),
              r.assignedToPersonId
                ? t('wflow.now.assigned', { name: who(r.assignedToPersonId) })
                : '',
            ]
              .filter(Boolean)
              .join(', '),
          }))}
        />
        <NowList
          title={t('wflow.now.working')}
          rows={n.working.map((r) => ({
            ...r,
            line: [r.personIds.map(who).filter(Boolean).join(', '), since(t, r.since)].join(' '),
          }))}
        />
        <NowList
          title={t('wflow.now.handback')}
          rows={n.handback.map((r) => ({ ...r, line: since(t, r.since) }))}
        />
      </div>
    </div>
  );
}

/** One stacked bar: an average breakdown's downtime, split by where it went. */
export function Anatomy({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  const parts = anatomyShares(flow);
  const a = flow.anatomy;
  if (parts.length === 0)
    return (
      <Panel title={t('wflow.anatomy')}>
        <p className="v2-sub">{t('wflow.anatomy.none')}</p>
      </Panel>
    );
  return (
    <Panel
      title={t('wflow.anatomy')}
      sub={t('wflow.anatomy.sub', { down: formatMinutes(a.downMin), ...a.coverage })}
    >
      <div className="v2-wf-stack" role="img" aria-label={t('wflow.anatomy')}>
        {parts.map((p) => (
          <span
            key={p.part}
            className="v2-wf-part"
            data-part={p.part}
            style={{ '--len': p.pct } as CSSProperties}
            title={`${t(`wflow.part.${p.part}`)}: ${formatMinutes(p.min)}`}
          />
        ))}
      </div>
      <ul className="v2-wf-key">
        {parts.map((p) => (
          <li key={p.part}>
            <span className="v2-wf-swatch" data-part={p.part} />
            {t(`wflow.part.${p.part}`)} <strong>{formatMinutes(p.min)}</strong>{' '}
            <span className="v2-sub">{Math.round(p.pct)}%</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** His three groups: what the people with work that day were doing when a breakdown came in. */
export function RaisedGroups({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  const groups = ['nothingLogged', 'allBusy', 'nobody'] as const;
  return (
    <Panel title={t('wflow.raisedGroups')} sub={t('wflow.raisedGroups.sub')}>
      <ul className="v2-wf-list">
        {groups.map((g) => {
          const group = flow.raisedGroups[g];
          return (
            <li key={g}>
              <strong>{t(`wflow.rg.${g}`)}</strong>{' '}
              <span className="v2-sub">
                {t('wflow.rg.line', {
                  n: group.breakdowns,
                  median: formatMinutes(group.medianResponseMin),
                })}
              </span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Breakdowns by weekday and hour, tinted in the kit's five heat steps. */
export function ByHour({ flow }: { flow: FlowMonth }) {
  const { t } = useTranslation();
  const levels = hourLevels(flow);
  return (
    <Panel title={t('wflow.hours')} sub={t('wflow.hours.sub')}>
      <div className="v2-heat-scroll">
        <table className="v2-heat v2-wf-hours">
          <thead>
            <tr>
              <th scope="col" />
              {HOURS.map((h) => (
                <th key={h} scope="col">
                  {String(h).padStart(2, '0')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {flow.byHour.grid.map((row, d) => (
              <tr key={d}>
                <th scope="row">{t(`wflow.wd.${d}`)}</th>
                {row.map((n, h) => (
                  <td
                    key={h}
                    data-level={levels[d]?.[h] ?? undefined}
                    title={t('wflow.hours.cell', { day: t(`wflow.wd.${d}`), hour: h, n })}
                  >
                    {n > 0 ? n : ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** A plain table in the kit's look. */
export function PlainTable({
  head,
  rows,
  cut = [],
}: {
  head: string[];
  rows: ReactNode[][];
  /** Rows that together make the first half of the table's loss: shaded (catalogue, top-50%). */
  cut?: boolean[];
}) {
  return (
    <div className="v2-table-scroll">
      <table className="v2-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, r) => (
            <tr key={r} data-cut={cut[r] ? '' : undefined}>
              {cells.map((c, i) => (
                <td key={i}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A number with a bar as long as its share of the largest, and its running share of the whole (catalogue recipe). */
export function NumBar({
  text,
  value,
  max,
  share,
}: {
  text: string;
  value: number;
  max: number;
  share?: number;
}) {
  return (
    <span className="v2-wf-num">
      <span>
        {text}
        {share === undefined ? null : <span className="v2-sub"> {Math.round(share * 100)}%</span>}
      </span>
      <span className="v2-cellbar-track" aria-hidden="true">
        <span style={{ width: `${max > 0 ? ((value / max) * 100).toFixed(1) : 0}%` }} />
      </span>
    </span>
  );
}
