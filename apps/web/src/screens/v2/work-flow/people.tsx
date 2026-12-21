import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { DayBlock, FlowDayView, FlowMonth } from '@uptimo/domain/workflow';
import { Button } from '../../../ui/v2/button.js';
import { formatMinutes } from '../../../ui/v2/format.js';
import { Panel } from '../../../ui/v2/panel.js';
import { clock, daySpans, hours, peopleGrid, raisedAt, type shiftBands } from './model.js';
import { engaged } from './quiet.js';
import type { PeopleSort } from './sort.js';

const at = (from: number, len: number): CSSProperties =>
  ({ '--from': from, '--len': len }) as CSSProperties;

const SORTS: readonly PeopleSort[] = ['name', 'hours'];

/** The old page's Sort: Name or Hours logged (Bhaven's review row 69). */
function SortChoice({ sort, onSort }: { sort: PeopleSort; onSort: (sort: PeopleSort) => void }) {
  const { t } = useTranslation();
  return (
    <label className="v2-select-field">
      {t('teamReview.flow.sort')}
      <select value={sort} onChange={(e) => onSort(e.target.value as PeopleSort)}>
        {SORTS.map((key) => (
          <option key={key} value={key}>
            {t(`teamReview.flow.sort.${key}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * People by day (his "who was engaged"): hours logged in each cell, a press opens that day. Rows in the order given;
 * with `onSort`, the old page's Sort choice sits on the panel.
 */
export function PeopleDays({
  flow,
  open,
  onDay,
  sort = 'name',
  onSort,
}: {
  flow: FlowMonth;
  open: string | null;
  onDay: (date: string | null) => void;
  sort?: PeopleSort;
  onSort?: (sort: PeopleSort) => void;
}) {
  const { t } = useTranslation();
  const { shown: grid, idle } = engaged(peopleGrid(flow));
  if (grid.length === 0)
    return (
      <Panel title={t('wflow.people')}>
        <p className="v2-sub">{t('wflow.people.none')}</p>
      </Panel>
    );
  return (
    <Panel
      title={t('wflow.people')}
      sub={t('wflow.people.sub')}
      aside={onSort ? <SortChoice sort={sort} onSort={onSort} /> : undefined}
    >
      <div className="v2-heat-scroll">
        <table className="v2-heat v2-wf-days">
          <thead>
            <tr>
              <th scope="col">{t('wflow.people.person')}</th>
              <th scope="col">{t('wflow.people.hours')}</th>
              <th scope="col">{t('wflow.people.jobs')}</th>
              <th scope="col">{t('wflow.people.long')}</th>
              {flow.dates.map((d) => (
                <th key={d} scope="col" aria-current={d === open ? 'date' : undefined}>
                  <button
                    type="button"
                    className="v2-wf-daybtn"
                    onClick={() => onDay(d === open ? null : d)}
                  >
                    {Number(d.slice(8))}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row) => (
              <PersonRow key={row.person.personId} row={row} open={open} onDay={onDay} />
            ))}
          </tbody>
        </table>
      </div>
      {idle > 0 ? <p className="v2-sub">{t('elevate.wf.idle', { n: idle })}</p> : null}
    </Panel>
  );
}

type GridRow = ReturnType<typeof peopleGrid>[number];

function PersonRow({
  row,
  open,
  onDay,
}: {
  row: GridRow;
  open: string | null;
  onDay: (date: string | null) => void;
}) {
  const { t } = useTranslation();
  const { person, cells } = row;
  return (
    <tr>
      <th scope="row">{person.name}</th>
      <td data-total="">{hours(person.workedMin)}</td>
      <td data-total="">{person.jobs}</td>
      <td data-total="">{person.longStretches}</td>
      {cells.map((c) => {
        const name = t('wflow.people.cell', {
          name: person.name,
          date: c.date,
          h: hours(c.workedMin),
        });
        const flag =
          c.raisedWhileNothing > 0
            ? `${name}. ${t('wflow.people.raisedWhileNothing', { n: c.raisedWhileNothing })}`
            : name;
        return (
          <td
            key={c.date}
            data-level={c.level ?? undefined}
            data-long={c.longMin > 0 ? '' : undefined}
            data-open={c.date === open ? '' : undefined}
            title={flag}
          >
            {c.level === null ? null : (
              <button
                type="button"
                className="v2-wf-daybtn"
                aria-label={flag}
                onClick={() => onDay(c.date)}
              >
                {hours(c.workedMin)}
                {c.raisedWhileNothing > 0 ? (
                  <span className="v2-wf-flag" aria-hidden="true">
                    *
                  </span>
                ) : null}
              </button>
            )}
          </td>
        );
      })}
    </tr>
  );
}

const KINDS: readonly DayBlock['kind'][] = ['work', 'long', 'paused', 'ahead'];
const TICKS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

/** The day hour by hour: one line per person from midnight to midnight, a red dashed line per breakdown raised. */
export type Band = ReturnType<typeof shiftBands>[number];

export function DayView({
  day,
  bands,
  onClose,
}: {
  day: FlowDayView;
  bands: Band[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Panel
      title={t('wflow.day', { date: day.date })}
      sub={t('wflow.day.sub')}
      aside={<Button onClick={onClose}>{t('wflow.day.close')}</Button>}
    >
      <ul className="v2-wf-key">
        {KINDS.map((k) => (
          <li key={k}>
            <span className="v2-wf-swatch" data-kind={k} />
            {t(`wflow.key.${k}`)}
          </li>
        ))}
        <li>
          <span className="v2-wf-swatch" data-kind="nothing" />
          {t('wflow.key.nothing')}
        </li>
      </ul>
      {day.people.length === 0 ? (
        <p className="v2-sub">{t('wflow.day.none')}</p>
      ) : (
        <DayLines day={day} bands={bands} />
      )}
    </Panel>
  );
}

function Bands({ bands }: { bands: Band[] }) {
  const { t } = useTranslation();
  if (bands.length === 0) return null;
  return (
    <div className="v2-wf-row">
      <span className="v2-sub">{t('wflow.day.shifts')}</span>
      <div className="v2-wf-bands">
        {bands.map((b) => (
          <span key={b.key} className="v2-wf-band" style={at(b.from, b.len)} title={b.name}>
            {b.name}
          </span>
        ))}
      </div>
    </div>
  );
}

function Ruler() {
  return (
    <div className="v2-wf-row v2-wf-ruler" aria-hidden="true">
      <span />
      <div className="v2-wf-track">
        {TICKS.map((h) => (
          <span key={h} className="v2-wf-tick" style={at((h / 24) * 100, 0)}>
            {String(h).padStart(2, '0')}
          </span>
        ))}
      </div>
    </div>
  );
}

function DayLines({ day, bands }: { day: FlowDayView; bands: Band[] }) {
  const { t } = useTranslation();
  const raised = day.raised.map((r) => ({
    key: r.ticketId,
    pos: raisedAt(day, r.minute),
    label: t('wflow.day.raised', { ref: r.ref, time: clock(r.minute) }),
  }));
  return (
    <div className="v2-wf-day" data-testid="day-view">
      <Bands bands={bands} />
      <Ruler />
      {day.people.map((p) => (
        <div key={p.personId} className="v2-wf-row">
          <div className="v2-wf-label">
            <strong>{p.name}</strong>
            <span className="v2-sub">
              {t('wflow.day.totals', {
                worked: formatMinutes(p.totals.workedMin),
                jobs: p.totals.tickets,
              })}
            </span>
          </div>
          <div className="v2-wf-track">
            {daySpans(day, p.blocks).map((s) => (
              <span
                key={`${s.block.from}-${s.kind}`}
                className="v2-wf-block"
                data-kind={s.kind}
                style={at(s.from, s.len)}
                title={t('wflow.block', {
                  kind: t(`wflow.key.${s.kind}`),
                  from: clock(s.block.from),
                  to: clock(s.block.to),
                })}
              />
            ))}
            {raised.map((r) => (
              <span key={r.key} className="v2-wf-raised" style={at(r.pos, 0)} title={r.label} />
            ))}
          </div>
        </div>
      ))}
      <ul className="v2-wf-list">
        {raised.map((r) => (
          <li key={r.key}>
            <span className="v2-wf-swatch" data-kind="raised" /> {r.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
