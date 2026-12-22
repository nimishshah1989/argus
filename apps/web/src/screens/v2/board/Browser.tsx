/* eslint-disable i18next/no-literal-string -- icon names, tones and kinds only; every visible word comes in the model or t() */
import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { Icon } from '../../../ui/v2/icons.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { SyncStatus } from '../../../ui/v2/sync-status.js';
import { Takeaway } from '../../../ui/v2/takeaway.js';
import type { FromList } from '../desk/parts.js';
import { FleetSection } from './FleetSection.js';
import type { SummaryItem } from './attend.js';
import type { BoardColumn, BoardModel } from './model.js';
import { AGE_INK, MachineTile, STATUS } from './parts.js';

/** The answer first: the stops verdict, then how fresh the numbers are, the sync pill and the refresh promise. */
function Verdict({ model }: { model: BoardModel }) {
  const { t } = useTranslation();
  const stops = model.takeaways['board.stops'];
  return (
    <div className="v2-verdict">
      {stops ? <Takeaway data={stops} /> : null}
      <p className="v2-sub v2-row v2-gap-8">
        <span>{model.updated}</span>
        <SyncStatus />
        <span>{t('live.refresh')}</span>
      </p>
    </div>
  );
}

/** The Desk's tabs on the left; "Report a problem" (primary) and "Open TV view" (wide screens only) on the right. */
function Actions({ links, tabs }: { links: BoardModel['links']; tabs?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {tabs ?? <span />}
      <div className="flex flex-wrap items-center gap-2">
        {links.map((link) =>
          link.wideOnly ? (
            <span key={link.to} className="hidden sm:block">
              <Link to={link.to} className="v2-btn">
                <Icon name="tv" size={16} />
                {link.label}
              </Link>
            </span>
          ) : (
            <Link key={link.to} to={link.to} className="v2-btn v2-btn-primary">
              {link.label}
            </Link>
          ),
        )}
      </div>
    </div>
  );
}

/**
 * Row 88 (22 Dec): the summary strip at the top, Nobody started, In progress, Paused and Waiting, each a count with what
 * it means; under it how many machines run and how many are stopped (the TV's numbers).
 */
function SummaryStrip({ items, pulse }: { items: SummaryItem[]; pulse: BoardModel['pulse'] }) {
  const { t } = useTranslation();
  return (
    <section aria-label={pulse.aria} className="v2-stack v2-gap-8">
      <div className="v2-grid v2-grid-4">
        {items.map((item) => (
          <div key={item.key} role="group" aria-label={item.label} className="v2-card v2-kpi">
            <div className="v2-kpi-label">{item.label}</div>
            <div className="v2-kpi-row">
              <span
                data-testid={`summary-${item.key}`}
                className={`v2-kpi-value ${item.key === 'notStarted' && item.count > 0 ? 'v2-seg-loss' : ''}`}
              >
                {item.count}
              </span>
            </div>
            <p className="v2-kpi-meaning">{item.sub}</p>
          </div>
        ))}
      </div>
      <p className="v2-sub v2-row v2-gap-8">
        <span>
          {pulse.runningLabel}{' '}
          <b data-testid="count-running" className="v2-num">
            {pulse.running}
          </b>{' '}
          {pulse.share}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {pulse.stoppedLabel}{' '}
          <b data-testid="count-stopped" className="v2-num">
            {pulse.stopped}
          </b>
        </span>
        {pulse.longest ? (
          <span>
            {pulse.longest} <KeyPill text={t('live.longest')} tone="loss" icon="alert" />
          </span>
        ) : null}
      </p>
    </section>
  );
}

/** Where a row's ticket came from: Close in the side panel comes back to the board (as the Desk's lists do). */
const FROM: FromList = { from: '/desk/board' };

/** A stop row's machine: its icon, chip, sub-line and, row 88, who is on it. */
function StopMachine({ row }: { row: BoardColumn['rows'][number] }) {
  const { t } = useTranslation();
  return (
    <span className="flex min-w-0 items-center gap-3">
      <MachineTile segment={row.segment} tv={false} />
      <span className="min-w-0">
        <EntityChip kind="machine" id={row.id} label={row.code} />
        <small className="v2-sub block">{row.sub}</small>
        {row.people ? (
          <small className="v2-sub block">{t('live.attending', { people: row.people })}</small>
        ) : null}
      </span>
    </span>
  );
}

/**
 * One status column as a card: its chip, count and name, then every stop, oldest first. Empty: the head alone. A
 * row opens its ticket (S29) beside the board; the machine chip still opens the machine, and the age is the row's
 * keyboard link. The open ticket's row is marked.
 */
function ColumnCard({ column }: { column: BoardColumn }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id: openId } = useParams();
  const { tone, icon } = STATUS[column.status];
  return (
    <section aria-label={column.title} className="v2-card v2-pad board-stops">
      <div className="v2-card-head">
        <h2 className="v2-h2 v2-row v2-gap-8">
          <KeyPill text={column.chip} tone={tone} icon={icon} />{' '}
          <span>
            {column.count} · {column.title}
          </span>
        </h2>
      </div>
      {column.rows.length > 0 ? (
        <table className="v2-table">
          <tbody>
            {column.rows.map((row) => (
              <tr
                key={row.id}
                data-testid="tile"
                data-selected={row.ticketId === openId}
                onClick={() => navigate(`/desk/${row.ticketId}`, { state: FROM })}
              >
                <td>
                  <StopMachine row={row} />
                </td>
                <td
                  className={`v2-num-cell whitespace-nowrap ${row.ageTone ? AGE_INK[row.ageTone] : ''}`}
                >
                  <Link
                    to={`/desk/${row.ticketId}`}
                    state={FROM}
                    className="board-open"
                    aria-label={t('live.openTicket', { code: row.code, age: row.age })}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {row.age}
                  </Link>
                  {row.longest ? (
                    <span className="block">
                      <KeyPill text={t('live.longest')} tone="loss" icon="alert" />
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

/**
 * The browser board inside the Shell (S30), as Bhaven's review row 88 lays it out: the verdict and freshness, the Desk
 * tabs and actions, the summary strip, every machine as a tile with who is on it (row 80), then the three status
 * columns with every stop. Open breakdowns by age and Response / Repair today moved to Park for later; the wall TV
 * still shows them.
 */
export function BrowserBoard({ model, tabs }: { model: BoardModel; tabs?: ReactNode }): ReactNode {
  return (
    <>
      <Verdict model={model} />
      <Actions links={model.links} tabs={tabs} />
      {model.summary ? <SummaryStrip items={model.summary} pulse={model.pulse} /> : null}
      {model.fleet ? <FleetSection fleet={model.fleet} /> : null}
      <div className="v2-grid v2-grid-3">
        {model.columns.map((column) => (
          <ColumnCard key={column.column} column={column} />
        ))}
      </div>
    </>
  );
}
