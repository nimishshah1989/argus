/* eslint-disable i18next/no-literal-string -- column keys, entity kinds and tones only; every visible word goes through t() */
import { useNavigate } from 'react-router-dom';
import { doneElsewhere } from '@uptimo/domain/pm-day';
import type { PmDayItem, PmDayReply } from '@uptimo/shared/pm-day';
import { DataTable, type Column } from '../../../ui/v2/data-table.js';
import { EntityChip } from '../../../ui/v2/entity-chip.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import { bareCell } from '../cell-name.js';
import { StagePill, useDayWords } from '../pm-dates/Table.js';
import { pastAllowed } from '../pm-phase.js';
import { hoursText, type T } from './model.js';

/** The day's PMs: machine, type, who does it, how long it should take, and where it stands. */

function People({ item, t }: { item: PmDayItem; t: T }) {
  if (item.people.length === 0)
    return (
      <span className="v2-sub">
        {t(item.stage === 'done' ? 'pmday.nobody.done' : 'pmday.nobody')}
      </span>
    );
  return (
    <span className="v2-row v2-gap-6 v2-wrap">
      {item.people.map((one) => (
        <EntityChip key={one.personId} kind="person" id={one.personId} label={one.name} />
      ))}
    </span>
  );
}

/** A stored date by its stage; else an open job no date holds, or the plan's next due day that is no date yet. */
function Stage({ item, reply, t }: { item: PmDayItem; reply: PmDayReply; t: T }) {
  const dayText = useDayWords();
  if (item.stage !== null)
    return (
      <span className="v2-row v2-gap-6 v2-wrap">
        <StagePill
          stage={item.stage}
          job={item.jobStatus}
          late={pastAllowed(reply.day, item.toleranceDays, reply.today)}
        />
        {item.doneOn && doneElsewhere(item, reply.day) ? (
          <span className="v2-sub">{t('pmday.stage.doneOn', { day: dayText(item.doneOn) })}</span>
        ) : null}
      </span>
    );
  return (
    <KeyPill text={t(item.ticketId ? 'pmday.stage.job' : 'pmday.stage.next')} tone="neutral" />
  );
}

const typeOf = (item: PmDayItem, t: T): string => item.typeName ?? t('pmday.type.full');

function columnsOf(reply: PmDayReply, t: T): Column<PmDayItem>[] {
  return [
    {
      key: 'machine',
      label: t('pmday.col.machine'),
      cell: (item) => (
        <span className="v2-row v2-gap-6 v2-wrap">
          <EntityChip kind="machine" id={item.machineId} label={item.machineCode} />
          {item.cell ? (
            <span className="v2-sub">{t('pmday.cell', { cell: bareCell(item.cell) })}</span>
          ) : null}
        </span>
      ),
      sortBy: (item) => item.machineCode,
    },
    {
      key: 'type',
      label: t('pmday.col.type'),
      cell: (item) => typeOf(item, t),
      sortBy: (item) => typeOf(item, t),
    },
    {
      key: 'people',
      label: t('pmday.col.people'),
      cell: (item) => <People item={item} t={t} />,
      sortBy: (item) => item.people.length,
    },
    {
      key: 'time',
      label: t('pmday.col.time'),
      cell: (item) =>
        item.standardMinutes === null ? (
          <span className="v2-sub">{t('pmday.noTime')}</span>
        ) : (
          hoursText(item.standardMinutes)
        ),
      sortBy: (item) => item.standardMinutes ?? -1,
    },
    {
      key: 'stage',
      label: t('pmday.col.stage'),
      cell: (item) => <Stage item={item} reply={reply} t={t} />,
      sortBy: (item) => item.stage ?? '',
    },
  ];
}

export function DayTable({
  reply,
  known,
  onOpen,
  t,
}: {
  reply: PmDayReply;
  /** Whether the PM dates list holds this date, so its page can open here. */
  known: (occurrenceId: string) => boolean;
  onOpen: (occurrenceId: string) => void;
  t: T;
}) {
  const navigate = useNavigate();
  // A date opens its own page; a job without one opens the job; a next due day opens its machine.
  const open = (item: PmDayItem) => {
    if (item.occurrenceId && known(item.occurrenceId)) onOpen(item.occurrenceId);
    else if (item.ticketId) navigate(`/desk/${item.ticketId}`);
    else navigate(`/analytics/machines/${item.machineId}`);
  };
  return (
    <DataTable
      rows={reply.items}
      rowKey={(item) => item.key}
      rowLabel={(item) => item.machineCode}
      columns={columnsOf(reply, t)}
      filters={[]}
      text={(item) => [item.machineCode, ...item.people.map((one) => one.name)].join(' ')}
      onOpen={open}
      words={{
        title: t('pmday.list.title'),
        sub: t('pmday.list.sub'),
        search: t('pmday.list.search'),
        showing: t('pmday.list.showing'),
        noResults: t(reply.items.length === 0 ? 'pmday.list.empty' : 'pmday.list.noResults'),
        open: t('pmday.list.open'),
      }}
    />
  );
}
