/* eslint-disable i18next/no-literal-string -- class names, keys and command names only; every visible word goes through t() */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { ActorContext } from '@uptimo/domain';
import { canPlanPm } from '@uptimo/domain/pm-lifecycle';
import type { PmOccurrenceCommand, PmOccurrenceListReply } from '@uptimo/shared';
import { Button, tierClass } from '../../../ui/v2/button.js';
import { getConfig } from '../../../api.js';
import { FactList } from '../../../ui/v2/domain/fact-list.js';
import { ErrorNotice } from '../../../ui/v2/notice.js';
import { Panel } from '../../../ui/v2/panel.js';
import { detailKey, getPmDate, LIST_KEY, movePmDate } from './api.js';
import { Checklist, History, PeoplePicker } from './detail-parts.js';
import { DayPicker } from './DayPicker.js';
import { movesFor, type Move, type PmDate } from './model.js';
import { StagePill, useDayWords } from './Table.js';
import { pastAllowed, pmStageKey } from '../pm-phase.js';
import { isUnnumberedPm, shownRef } from '../ticket-ref.js';
import { TicketLink } from './TicketLink.js';
import { PmRequestsCard } from '../ticket/parts/PmRequests.js';
import { PmPdfButton } from '../ticket/parts/PmSignoff.js';

/** The moves that need no more than a press (and an optional reason). */
const PLAIN: readonly PmOccurrenceCommand[] = ['confirm', 'lock', 'unlock', 'start'];

/** The sentence under the facts: what happens next to this date, and whose turn it is. */
function NextStep({ item }: { item: PmDate }) {
  const { t } = useTranslation();
  return <p className="v2-pmd-next">{t(`pmdates.next.${item.stage}`)}</p>;
}

function Facts({ item }: { item: PmDate }) {
  const { t } = useTranslation();
  const day = useDayWords();
  const facts = [
    { id: 'day', label: t('pmdates.col.day'), value: day(item.plannedOn) },
    {
      id: 'target',
      label: t('pmdates.target'),
      value: item.targetOn ? day(item.targetOn) : t('pmdates.target.none'),
    },
    {
      id: 'shift',
      label: t('pmdates.machineShift'),
      value: item.machineShift ? t('pmdates.yes') : t('pmdates.no'),
    },
    {
      id: 'routine',
      label: t('pmdates.routine'),
      value: item.routine ? t('pmdates.yes') : t('pmdates.no'),
    },
    { id: 'plan', label: t('pmdates.col.plan'), value: item.planTitle },
    { id: 'cell', label: t('pmdates.cell'), value: item.cell ?? t('pmdates.noCell') },
    {
      id: 'window',
      label: t('pmdates.window'),
      value: t('pmdates.windowDays', { n: item.toleranceDays }),
    },
    {
      id: 'people',
      label: t('pmdates.col.people'),
      value: item.assignments.length
        ? item.assignments
            .map((a) => {
              const who = `${a.name} (${t(`pmdates.role.${a.role}`)})`;
              return a.notFree ? t('pmdates.notFree', { name: who }) : who;
            })
            .join(', ')
        : t('pmdates.nobody'),
    },
    ...(item.ticket
      ? [
          {
            id: 'job',
            label: t('pmdates.col.job'),
            value: `${shownRef(item.ticket.ref)} · ${t(pmStageKey(item.stage, item.ticket.status))}`,
          },
        ]
      : []),
    ...(item.doneOn ? [{ id: 'done', label: t('pmdates.doneOn'), value: day(item.doneOn) }] : []),
  ];
  return <FactList facts={facts} />;
}

/** The job itself, one press away (the 23 Dec demo check found it as plain text). */
function JobLink({ item }: { item: PmDate }) {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  if (!item.ticket) return null;
  // A job under way is where the checklist is ticked (Nimish, 23 Dec): one clear button to it.
  if (item.stage === 'in_progress')
    return (
      <div className="v2-row v2-gap-6">
        <Link
          className="v2-btn v2-btn-primary"
          to={`/desk/${item.ticket.id}`}
          state={{ from: `${pathname}${search}` }}
        >
          {t('pmdates.fillChecklist')}
        </Link>
      </div>
    );
  return (
    <div className="v2-row v2-gap-6">
      <TicketLink id={item.ticket.id} className={tierClass('secondary', true)}>
        {isUnnumberedPm(item.ticket.ref)
          ? t('deskPm.step.job')
          : t('pmdates.openJob', { ref: item.ticket.ref })}
      </TicketLink>
      {/* a done date's report, on its own page as in the list (23 Dec check) */}
      {item.stage === 'done' ? <PmPdfButton ticket={item.ticket} /> : null}
    </div>
  );
}

type Open = 'propose-date' | 'move' | 'people' | 'cancel' | null;
type Run = (m: { command: PmOccurrenceCommand; plannedOn?: string; reason?: string }) => void;

/** The form a move opens under the buttons: another day, a reason to cancel, or the people. */
function MoveForm({
  open,
  item,
  busy,
  run,
  close,
}: {
  open: Open;
  item: PmDate;
  busy: boolean;
  run: Run;
  close: () => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  if (open === 'propose-date' || open === 'move')
    return (
      <DayPicker
        item={item}
        command={open}
        busy={busy}
        onSubmit={(plannedOn, why) => run({ command: open, plannedOn, reason: why })}
      />
    );
  if (open === 'people') return <PeoplePicker item={item} onDone={close} />;
  if (open !== 'cancel') return null;
  return (
    <Panel title={t('pmdates.cancel.title')}>
      <label className="v2-crud-field">
        {t('pmdates.reason')}
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
      </label>
      <div className="v2-crud-actions">
        <Button
          primary
          disabled={busy || reason.trim() === ''}
          onClick={() => run({ command: 'cancel', reason })}
        >
          {t('pmdates.move.cancel')}
        </Button>
      </div>
    </Panel>
  );
}

function Moves({ moves, busy, press }: { moves: Move[]; busy: boolean; press: (m: Move) => void }) {
  const { t } = useTranslation();
  if (moves.length === 0) return null;
  return (
    <div className="v2-crud-actions" role="group" aria-label={t('pmdates.moves')}>
      {moves.map((move) => (
        <Button
          key={move}
          primary={move === 'confirm' || move === 'lock' || move === 'start'}
          disabled={busy}
          onClick={() => press(move)}
        >
          {t(`pmdates.move.${move}`)}
        </Button>
      ))}
    </div>
  );
}

/** Production's requests on this date, with their times on the plant's clock. */
function DateRequests({ id }: { id: string }) {
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  return <PmRequestsCard of={{ occurrenceId: id }} timeZone={config.data?.timeZone} asks />;
}

/** One planned PM date in the drawer: where it stands, the moves this login may make, its checklist and history. */
export function PmDateDetail({
  item,
  reply,
  actor,
}: {
  item: PmDate;
  reply: PmOccurrenceListReply;
  actor: ActorContext;
}) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState<Open>(null);
  const detail = useQuery({ queryKey: detailKey(item.id), queryFn: () => getPmDate(item.id) });
  const run = useMutation({
    mutationFn: (m: { command: PmOccurrenceCommand; plannedOn?: string; reason?: string }) =>
      movePmDate(item.id, m.command, {
        plannedOn: m.plannedOn,
        reason: m.reason?.trim() || undefined,
      }),
    onSuccess: async (moved, m) => {
      setOpen(null);
      await client.invalidateQueries({ queryKey: LIST_KEY });
      // A start goes straight to its job, which opens on the checklist (Nimish, 23 Dec).
      if (m.command === 'start' && moved.ticket)
        navigate(`/desk/${moved.ticket.id}`, { state: { from: `${pathname}${search}` } });
    },
  });
  const press = (move: Move) =>
    (PLAIN as readonly Move[]).includes(move)
      ? run.mutate({ command: move as PmOccurrenceCommand })
      : setOpen((now) => (now === move ? null : (move as Open)));
  return (
    <div className="v2-pmd-detail">
      <div className="v2-pmd-pills">
        <StagePill
          stage={item.stage}
          late={pastAllowed(item.plannedOn, item.toleranceDays, reply.today)}
          job={item.ticket?.status}
        />
      </div>
      <NextStep item={item} />
      <Facts item={item} />
      <JobLink item={item} />
      <Moves moves={movesFor(item, actor, reply.today)} busy={run.isPending} press={press} />
      <ErrorNotice error={run.error instanceof Error ? run.error.message : ''} />
      <MoveForm
        open={open}
        item={item}
        busy={run.isPending}
        run={run.mutate}
        close={() => setOpen(null)}
      />
      <DateRequests id={item.id} />
      {canPlanPm(actor) ? <Checklist planId={item.planId} folded={item.ticket !== null} /> : null}
      <History detail={detail.data} loading={detail.isLoading} />
    </div>
  );
}
