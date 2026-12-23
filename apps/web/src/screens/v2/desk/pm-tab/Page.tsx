/* eslint-disable i18next/no-literal-string -- routes and ids only; every visible word goes through t() */
import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { canPlanPm } from '@uptimo/domain/pm-lifecycle';
import type { ActorContext } from '@uptimo/domain';
import type { PmCalendarReply } from '@uptimo/shared';
import { addDays } from '@uptimo/shared';
import { getConfig, getMe } from '../../../../api.js';
import { http, useCommand } from '../../../../data/index.js';
import { Button } from '../../../../ui/v2/button.js';
import { EntityChip } from '../../../../ui/v2/entity-chip.js';
import { ErrorNotice } from '../../../../ui/v2/notice.js';
import { Skeleton } from '../../../../ui/v2/screen-states.js';
import { addPmDate, LIST_KEY, listPmDates, movePmDate } from '../../pm-dates/api.js';
import { actorOf } from '../../pm-dates/model.js';
import { StagePill, useDayWords } from '../../pm-dates/Table.js';
import { useDateDrawer } from '../../pm-dates/View.js';
import { DeskFrame } from '../Frame.js';
import { ListCard } from '../parts.js';
import {
  closedJobs,
  DONE_DAYS,
  isSunday,
  PM_SECTIONS,
  pmTabOf,
  type PmRow,
  type PmSection,
} from './model.js';

const FROM = { from: '/desk/pm' };
const message = (error: unknown): string => (error instanceof Error ? error.message : '');

/** A raised job nobody has started: one press starts the work and opens the job, which shows its checklist. */
function BeginStep({ jobId }: { jobId: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { run, error, pending } = useCommand();
  const begin = async () => {
    if (!(await run(jobId, 'start', {}))) return;
    void client.invalidateQueries({ queryKey: LIST_KEY });
    navigate(`/desk/${jobId}`, { state: FROM });
  };
  return (
    <span className="v2-stack v2-gap-4">
      <Button primary small disabled={pending} onClick={() => void begin()}>
        {t('deskPm.step.begin')}
      </Button>
      <ErrorNotice error={error ?? ''} />
    </span>
  );
}

/** The row's one button: fill the checklist, start, confirm, the report, or the date's own page. */
function Step({ row, onOpen }: { row: PmRow; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const run = useMutation({
    mutationFn: (command: 'start' | 'confirm') => movePmDate(row.item.id, command, {}),
    onSuccess: async (moved, command) => {
      await client.invalidateQueries({ queryKey: LIST_KEY });
      if (command === 'start' && moved.ticket)
        navigate(`/desk/${moved.ticket.id}`, { state: FROM });
    },
  });
  const job = row.item.ticket;
  if (row.step === 'begin' && job) return <BeginStep jobId={job.id} />;
  if ((row.step === 'fill' || row.step === 'report' || row.step === 'job') && job)
    return (
      <Link
        className={`v2-btn ${row.step === 'fill' ? 'v2-btn-primary' : ''}`}
        to={`/desk/${job.id}`}
        state={FROM}
      >
        {t(`deskPm.step.${row.step}`)}
      </Link>
    );
  if (row.step === 'start' || row.step === 'confirm')
    return (
      <span className="v2-stack v2-gap-4">
        <Button
          primary
          small
          disabled={run.isPending}
          onClick={() => run.mutate(row.step as 'start')}
        >
          {t(`deskPm.step.${row.step}`)}
        </Button>
        <ErrorNotice error={message(run.error)} />
      </span>
    );
  return (
    <Button small onClick={() => onOpen(row.item.id)}>
      {t('deskPm.step.open')}
    </Button>
  );
}

function Row({ row, onOpen }: { row: PmRow; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const day = useDayWords();
  const { item } = row;
  const when =
    row.item.stage === 'done' && item.doneOn
      ? t('deskPm.doneOn', { day: day(item.doneOn) })
      : t(row.inDays < 0 ? 'deskPm.ago' : row.inDays === 0 ? 'deskPm.today' : 'deskPm.inDays', {
          day: day(item.plannedOn),
          n: Math.abs(row.inDays),
        });
  return (
    <li className="v2-desk-pm-row">
      <span className="v2-stack v2-gap-4">
        <span className="v2-h3">
          <EntityChip kind="machine" id={item.machineId} label={item.machineCode} />
        </span>
        <span className="v2-sub">{[item.cell, item.planTitle].filter(Boolean).join(' · ')}</span>
        <span className="v2-sub">{when}</span>
        {row.startFrom ? (
          <span className="v2-sub">{t('deskPm.startFrom', { day: day(row.startFrom) })}</span>
        ) : null}
      </span>
      <StagePill
        stage={item.stage}
        late={row.late}
        down={item.machineDown}
        job={item.ticket?.status}
      />
      <Step row={row} onOpen={onOpen} />
    </li>
  );
}

function Section({
  id,
  rows,
  onOpen,
}: {
  id: PmSection;
  rows: PmRow[];
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ListCard
      title={t(`deskPm.section.${id}`, { n: rows.length })}
      sub={t(`deskPm.section.${id}.sub`)}
    >
      {rows.length === 0 ? (
        <p className="v2-sub">{t('deskPm.none')}</p>
      ) : (
        <ul className="v2-desk-rows">
          {rows.map((row) => (
            <Row key={row.item.id} row={row} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </ListCard>
  );
}

/** The machines to add a PM on, by code in number order (an `<option>` holds text only). */
function MachinePick({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  const machines = useQuery({ queryKey: ['config'], queryFn: getConfig }).data?.machines ?? [];
  return (
    <label className="v2-crud-field">
      {t('deskPm.add.machine')}
      <select value={value} onChange={(e) => onChange(e.target.value)} required>
        <option value="">{t('deskPm.add.pick')}</option>
        {[...machines]
          .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))
          .map((m) => (
            <option key={m.id} value={m.id}>
              {
                m.code // ui-allow: entity-code an option holds text only
              }
            </option>
          ))}
      </select>
    </label>
  );
}

/** "Add a PM": a machine with a PM plan and any working day from today on; the server checks it again. */
function AddPm({ today }: { today: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [machineId, setMachineId] = useState('');
  const [day, setDay] = useState(today);
  const add = useMutation({
    mutationFn: () => addPmDate(machineId, day),
    onSuccess: () => client.invalidateQueries({ queryKey: LIST_KEY }),
  });
  const sunday = isSunday(day);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (machineId && !sunday) add.mutate();
  };
  return (
    <ListCard title={t('deskPm.add.title')} sub={t('deskPm.add.sub')}>
      <form
        className="v2-row v2-gap-12 v2-wrap"
        onSubmit={submit}
        aria-label={t('deskPm.add.title')}
      >
        <MachinePick value={machineId} onChange={setMachineId} />
        <label className="v2-crud-field">
          {t('deskPm.add.day')}
          <input
            type="date"
            value={day}
            min={today}
            onChange={(e) => setDay(e.target.value)}
            required
          />
        </label>
        <button
          type="submit"
          className="v2-btn v2-btn-primary"
          disabled={add.isPending || !machineId || sunday}
        >
          {t('deskPm.add.submit')}
        </button>
      </form>
      {sunday ? <p className="v2-sub">{t('deskPm.add.sunday')}</p> : null}
      {add.isSuccess ? <p className="v2-sub">{t('deskPm.add.done')}</p> : null}
      <ErrorNotice error={message(add.error)} />
    </ListCard>
  );
}

function Body({ actor, onOpen }: { actor: ActorContext; onOpen: (id: string) => void }) {
  const reply = useQuery({ queryKey: LIST_KEY, queryFn: listPmDates });
  const today = reply.data?.today;
  // PM jobs closed with no planned date are done PMs too, as on the calendar. The key sits under the PM dates' own,
  // so every change that refreshes the dates refreshes these.
  const closed = useQuery({
    queryKey: [...LIST_KEY, 'closed-jobs', today],
    queryFn: () =>
      http<PmCalendarReply>(
        `/api/v1/pm/calendar?from=${addDays(today ?? '', -DONE_DAYS)}&to=${today}`,
      ),
    enabled: today !== undefined,
  });
  if (!reply.data) return reply.error ? <ErrorNotice error={message(reply.error)} /> : <Skeleton />;
  const jobs = closed.data ? closedJobs(closed.data) : [];
  const sections = pmTabOf(reply.data.items, actor, reply.data.today, jobs);
  return (
    <>
      {canPlanPm(actor) ? <AddPm today={reply.data.today} /> : null}
      <ErrorNotice error={message(closed.error)} />
      {PM_SECTIONS.map((id) => (
        <Section key={id} id={id} rows={sections[id]} onOpen={onOpen} />
      ))}
    </>
  );
}

/** `/desk/pm`: the Desk's PM tab, where PM work starts (Nimish, 23 Dec). A row's date opens as a full page. */
export function DeskPmPage(): ReactNode {
  const { t } = useTranslation();
  const me = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user;
  const reply = useQuery({ queryKey: LIST_KEY, queryFn: listPmDates });
  const actor = me ? actorOf(me) : null;
  const [openId, setOpenId] = useState<string | null>(null);
  const drawer = useDateDrawer(openId, () => setOpenId(null), reply.data, actor);
  return (
    <DeskFrame title={t('deskPm.title')} current="pm" drawer={drawer}>
      {actor ? <Body actor={actor} onOpen={setOpenId} /> : <Skeleton />}
    </DeskFrame>
  );
}
