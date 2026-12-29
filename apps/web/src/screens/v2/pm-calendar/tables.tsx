/* eslint-disable i18next/no-literal-string -- sort keys, entity kinds and typed unions only; every visible word comes from the model */
import './pm-calendar.css';
import { useContext, type ReactNode } from 'react';
import { Button } from '../../../ui/v2/button.js';
import { DataTable, type Column, type FilterChip } from '../../../ui/v2/data-table.js';
import { EntityChip, EntityOpenContext } from '../../../ui/v2/entity-chip.js';
import { KeyPill } from '../../../ui/v2/key-pill.js';
import type { PmCalendarModel, PmCalendarWords, PmCheckRow, PmJob } from './model.js';

/** A control inside a table row: pressing it must not also open the row's machine. */
function Own({ children }: { children: ReactNode }) {
  return <span onClick={(e) => e.stopPropagation()}>{children}</span>;
}

const machineColumn = (label: string): Column<PmJob> => ({
  key: 'machine',
  label,
  sortBy: (r) => r.machine.label,
  cell: (r) => <EntityChip {...r.machine} />,
});

/** The Move to another day button, named for its machine so a screen reader can tell the rows apart. */
function MoveDate({
  job,
  label,
  onChoose,
}: {
  job: PmJob;
  label: string;
  onChoose: (job: PmJob) => void;
}) {
  return (
    <Own>
      <span className="v2-pm-date" data-job-button={job.machine.label}>
        <Button onClick={() => onChoose(job)}>
          {label}
          <span className="v2-sr">{job.machine.label}</span>
        </Button>
      </span>
    </Own>
  );
}

function SpreadAction({
  job,
  words,
  canMove,
  busy,
  onMove,
}: {
  job: PmJob;
  words: PmCalendarWords['spread'];
  canMove: boolean;
  /** A move is on its way: the button waits, as v1's did, so two quick presses are never two moves. */
  busy: boolean;
  onMove: (job: PmJob, day: string) => void;
}) {
  const free = job.suggested;
  if (free === null) return <span className="v2-sub">{words.noFreeDay}</span>;
  if (!canMove || !job.movable) return <span className="v2-sub">{free.text}</span>;
  return (
    <Own>
      <Button disabled={busy} onClick={() => onMove(job, free.iso)}>
        {free.moveLabel}
      </Button>
    </Own>
  );
}

/**
 * The crowded days and each one's nearest free working day, with the Move button the server would accept (a head or
 * an admin); everyone else reads the day in words. Shown only when a day is crowded.
 */
export function SpreadTable({
  model,
  busy = false,
  onMove,
}: {
  model: PmCalendarModel;
  busy?: boolean;
  onMove: (job: PmJob, day: string) => void;
}) {
  const open = useContext(EntityOpenContext);
  const words = model.words.spread;
  if (model.spread.length === 0) return null;
  const columns: Column<PmJob>[] = [
    machineColumn(words.columns.machine),
    {
      key: 'planned',
      label: words.columns.planned,
      sortBy: (r) => r.planned.value,
      cell: (r) => <span className="v2-pm-date">{r.planned.shown}</span>,
    },
    {
      key: 'free',
      label: words.columns.free,
      sortBy: (r) => r.suggested?.value ?? 0,
      cell: (r) => (
        <SpreadAction job={r} words={words} canMove={model.canMove} busy={busy} onMove={onMove} />
      ),
    },
  ];
  // The line that says why these jobs are here sits inside their card, under its title, never loose above it.
  return (
    <div className="v2-pm-spread">
      <DataTable
        rows={model.spread}
        rowKey={(r) => r.machine.label}
        columns={columns}
        filters={[]}
        text={(r) => `${r.machine.label} ${r.planned.shown}`}
        words={{ ...words, sub: model.spreadSub }}
        initialSort={{ key: 'planned', dir: 'asc' }}
        onOpen={(r) => open(r.machine)}
      />
    </div>
  );
}

function statusCell(job: PmJob, words: PmCalendarWords['legend']) {
  return (
    <div className="v2-row v2-gap-6">
      <KeyPill
        text={job.look?.word ?? job.statusWord}
        tone={job.look?.tone ?? 'plan'}
        icon={job.look?.icon ?? 'wrench'}
      />
      {job.crowded ? <KeyPill text={words.crowded} tone="risk" icon="alert" /> : null}
    </div>
  );
}

/** Why a job cannot move, said in its row instead of a button (Bhaven PM10). */
function fixedWhy(job: PmJob, words: PmCalendarWords['jobs']['fixed']): string {
  if (job.stage === 'done') return words.done;
  if (job.stage === 'missed') return words.missed;
  if (job.stage === 'in_progress' || job.status === 'open') return words.started;
  return words.other;
}

function jobColumns(model: PmCalendarModel, onChoose: (job: PmJob) => void): Column<PmJob>[] {
  const c = model.words.jobs.columns;
  const columns: Column<PmJob>[] = [
    machineColumn(c.machine),
    { key: 'job', label: c.job, sortBy: (r) => r.title, cell: (r) => r.title },
    {
      key: 'planned',
      label: c.planned,
      sortBy: (r) => r.planned.value,
      cell: (r) => <span className="v2-pm-date">{r.planned.shown}</span>,
    },
    {
      key: 'due',
      label: c.due,
      sortBy: (r) => r.due.value,
      cell: (r) => <span className="v2-pm-date">{r.due.shown}</span>,
    },
    {
      key: 'tolerance',
      label: c.tolerance,
      numeric: true,
      sortBy: (r) => r.tolerance.value,
      cell: (r) => r.tolerance.shown,
    },
    {
      key: 'status',
      label: c.status,
      sortBy: (r) => `${r.status}${r.crowded ? '!' : ''}`,
      cell: (r) => statusCell(r, model.words.legend),
    },
  ];
  if (model.canMove)
    columns.push({
      key: 'move',
      label: c.action,
      // A done job's State already says Done, so its action cell stays empty instead of saying it twice (29 Dec polish).
      cell: (r) =>
        r.movable ? (
          <MoveDate job={r} label={model.words.jobs.moveDate} onChoose={onChoose} />
        ) : r.stage === 'done' ? null : (
          <span className="v2-sub">{fixedWhy(r, model.words.jobs.fixed)}</span>
        ),
    });
  return columns;
}

/**
 * A row's key: its machine, and a number from its second PM of the month on. Not the job's id: a move gives a planned
 * round a date of its own, and the row must stay the same one for the focus to come back to its button.
 */
function rowKeys(jobs: readonly PmJob[]): Map<PmJob, string> {
  const seen = new Map<string, number>();
  return new Map(
    jobs.map((job) => {
      const { label } = job.machine;
      const n = (seen.get(label) ?? 0) + 1;
      seen.set(label, n);
      return [job, n === 1 ? label : `${label}:${n}`];
    }),
  );
}

/**
 * Every PM job of the shown month, with its plan and tolerance. A head or an admin gets "Move to another day" on each job
 * that can still move: the keyboard way to do what a drag does, which has no keyboard.
 */
export function JobsTable({
  model,
  onChoose,
}: {
  model: PmCalendarModel;
  onChoose: (job: PmJob) => void;
}) {
  const open = useContext(EntityOpenContext);
  const words = model.words.jobs;
  const filters: FilterChip<PmJob>[] = [
    { key: 'all', label: words.filters.all },
    { key: 'crowded', label: words.filters.crowded, test: (r) => r.crowded },
    { key: 'open', label: words.filters.open, test: (r) => r.status === 'open' },
    { key: 'planned', label: words.filters.planned, test: (r) => r.status === 'planned' },
  ];
  // The table's own heading shows `words.sub` (demo check 22 Dec: a second copy above it read twice).
  const keys = rowKeys(model.monthJobs);
  return (
    <>
      <DataTable
        rows={model.monthJobs}
        rowKey={(r) => keys.get(r)!}
        rowLabel={(r) => r.machine.label}
        columns={jobColumns(model, onChoose)}
        filters={filters}
        text={(r) => `${r.machine.label} ${r.title} ${r.planned.shown} ${r.statusWord}`}
        words={words}
        initialSort={{ key: 'planned', dir: 'asc' }}
        onOpen={(r) => open(r.machine)}
      />
    </>
  );
}

/** The month's checks per day (ADR 0278); nothing at all on a plant with no such PM type. */
export function ChecksTable({ model }: { model: PmCalendarModel }) {
  const words = model.words.checks;
  const c = words.columns;
  if (!model.checks?.length) return null;
  const columns: Column<PmCheckRow>[] = [
    { key: 'day', label: c.day, sortBy: (r) => r.day.value, cell: (r) => r.day.shown },
    { key: 'name', label: c.name, sortBy: (r) => r.name, cell: (r) => r.name },
    ...(['machines', 'done', 'notOk'] as const).map((key): Column<PmCheckRow> => ({
      key,
      label: c[key],
      numeric: true,
      look: 'plain',
      sortBy: (r) => r[key] ?? -1,
      cell: (r) => r[key] ?? '—',
    })),
  ];
  return (
    <DataTable
      rows={model.checks}
      rowKey={(r) => r.id}
      columns={columns}
      filters={[]}
      text={(r) => `${r.day.shown} ${r.name}`}
      words={words}
      initialSort={{ key: 'day', dir: 'asc' }}
    />
  );
}
