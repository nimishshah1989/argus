import type { PoolClient } from 'pg';
import type { Repeat, TaskDetail } from '@uptimo/shared';

type Db = Pick<PoolClient, 'query'>;

/** A repeating plant task as stored (ADR 0450): the rule, the template and how far it has been raised. */
export interface SeriesRow {
  id: string;
  title: string;
  location: string | null;
  detail: TaskDetail;
  assigneeId: string | null;
  backupId: string | null;
  startsOn: string;
  repeat: Repeat;
  raisedThrough: string | null;
  stoppedOn: string | null;
  splitFromId: string | null;
}

const COLUMNS = `id, title, location, detail, assignee_person_id, backup_person_id, starts_on::text AS starts_on,
  repeat, raised_through::text AS raised_through, stopped_on::text AS stopped_on, split_from_id`;

function toSeries(row: Record<string, unknown>): SeriesRow {
  return {
    id: row.id as string,
    title: row.title as string,
    location: (row.location as string | null) ?? null,
    detail: row.detail as TaskDetail,
    assigneeId: (row.assignee_person_id as string | null) ?? null,
    backupId: (row.backup_person_id as string | null) ?? null,
    startsOn: row.starts_on as string,
    repeat: row.repeat as Repeat,
    raisedThrough: (row.raised_through as string | null) ?? null,
    stoppedOn: (row.stopped_on as string | null) ?? null,
    splitFromId: (row.split_from_id as string | null) ?? null,
  };
}

export interface NewSeries {
  title: string;
  location: string | null;
  detail: TaskDetail;
  assigneeId: string | null;
  backupId: string | null;
  startsOn: string;
  repeat: Repeat;
  splitFromId: string | null;
  loginId: string | null;
}

export async function insertSeries(tx: Db, tenantId: string, s: NewSeries): Promise<string> {
  const row = (
    await tx.query(
      `INSERT INTO task_series (tenant_id, title, location, detail, assignee_person_id, backup_person_id, starts_on,
         repeat, split_from_id, created_by_login_id)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8::jsonb, $9, $10) RETURNING id`,
      [
        tenantId,
        s.title,
        s.location,
        JSON.stringify(s.detail),
        s.assigneeId,
        s.backupId,
        s.startsOn,
        JSON.stringify(s.repeat),
        s.splitFromId,
        s.loginId,
      ],
    )
  ).rows[0] as { id: string };
  return row.id;
}

/** One series, locked for a change when `lock` is set. */
export async function loadSeries(
  tx: Db,
  tenantId: string,
  id: string,
  lock = false,
): Promise<SeriesRow | null> {
  const row = (
    await tx.query(
      `SELECT ${COLUMNS} FROM task_series WHERE tenant_id = $1 AND id = $2${lock ? ' FOR UPDATE' : ''}`,
      [tenantId, id],
    )
  ).rows[0] as Record<string, unknown> | undefined;
  return row ? toSeries(row) : null;
}

/** Every series not stopped before a day: the nightly job and the list of days to come read these. */
export async function runningSeries(
  tx: Db,
  tenantId: string,
  onOrAfter: string,
): Promise<SeriesRow[]> {
  const rows = (
    await tx.query(
      `SELECT ${COLUMNS} FROM task_series
        WHERE tenant_id = $1 AND (stopped_on IS NULL OR stopped_on > $2::date) ORDER BY starts_on, id`,
      [tenantId, onOrAfter],
    )
  ).rows as Record<string, unknown>[];
  return rows.map(toSeries);
}

/** The rule after "this one only" took a day out. */
export async function saveRepeat(
  tx: Db,
  tenantId: string,
  id: string,
  repeat: Repeat,
): Promise<void> {
  await tx.query(
    'UPDATE task_series SET repeat = $3::jsonb, updated_at = now() WHERE tenant_id = $1 AND id = $2',
    [tenantId, id, JSON.stringify(repeat)],
  );
}

/** "This and all future ones": the old series keeps its days before `day` and stops there. */
export async function stopSeriesOn(
  tx: Db,
  tenantId: string,
  id: string,
  change: { day: string; repeat: Repeat },
): Promise<void> {
  await tx.query(
    `UPDATE task_series SET stopped_on = $3::date, repeat = $4::jsonb, updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, change.day, JSON.stringify(change.repeat)],
  );
}

export async function markRaisedThrough(
  tx: Db,
  tenantId: string,
  id: string,
  day: string,
): Promise<void> {
  await tx.query(
    `UPDATE task_series SET raised_through = GREATEST(COALESCE(raised_through, $3::date), $3::date)
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, day],
  );
}

/** Puts the task link and detail on a freshly raised ticket. */
export async function setTaskColumns(
  tx: Db,
  tenantId: string,
  ticketId: string,
  cols: { seriesId: string | null; detail: TaskDetail; day: string; assigneeId: string | null },
): Promise<void> {
  await tx.query(
    `UPDATE ticket SET task_series_id = $3, task_detail = $4::jsonb, task_expected_on = $5::date,
            assigned_to_person_id = $6
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, ticketId, cols.seriesId, JSON.stringify(cols.detail), cols.day, cols.assigneeId],
  );
}

/** Whether a series already has its ticket for a day (the nightly job may run twice). */
export async function seriesDayRaised(
  tx: Db,
  tenantId: string,
  seriesId: string,
  day: string,
): Promise<string | null> {
  const row = (
    await tx.query(
      'SELECT id FROM ticket WHERE tenant_id = $1 AND task_series_id = $2 AND task_expected_on = $3::date',
      [tenantId, seriesId, day],
    )
  ).rows[0] as { id: string } | undefined;
  return row?.id ?? null;
}

/** Days of a series raised on or after a day and not started: "this and all future ones" replaces them. */
export async function unstartedTasksFrom(
  tx: Db,
  tenantId: string,
  seriesId: string,
  day: string,
): Promise<string[]> {
  return (
    (
      await tx.query(
        `SELECT id FROM ticket WHERE tenant_id = $1 AND task_series_id = $2 AND task_expected_on >= $3::date
          AND status = 'open' AND started_at IS NULL`,
        [tenantId, seriesId, day],
      )
    ).rows as { id: string }[]
  ).map((row) => row.id);
}

/** A plant task's ticket as the list and the checklist read it. */
export interface TaskTicketRow {
  id: string;
  ref: string;
  status: string;
  problem: string;
  location: string | null;
  seriesId: string | null;
  day: string | null;
  detail: TaskDetail | null;
  assigneeId: string | null;
  closedAt: string | null;
  closedById: string | null;
  startedAt: string | null;
}

function toTaskTicket(row: Record<string, unknown>): TaskTicketRow {
  return {
    id: row.id as string,
    ref: row.ref as string,
    status: row.status as string,
    problem: row.problem as string,
    location: (row.location as string | null) ?? null,
    seriesId: (row.task_series_id as string | null) ?? null,
    day: (row.task_expected_on as string | null) ?? null,
    detail: (row.task_detail as TaskDetail | null) ?? null,
    assigneeId: (row.assigned_to_person_id as string | null) ?? null,
    closedAt: (row.closed_at as string | null) ?? null,
    closedById: (row.closed_by_person_id as string | null) ?? null,
    startedAt: (row.started_at as string | null) ?? null,
  };
}

const TASK_COLUMNS = `id, ref, status, problem, location, task_series_id, task_expected_on::text AS task_expected_on,
  task_detail, assigned_to_person_id, closed_at, closed_by_person_id, started_at`;

/** The plant tasks whose day falls in a range, and every one still open from before it (late ones). */
export async function taskTicketsBetween(
  tx: Db,
  tenantId: string,
  range: { from: string; to: string },
): Promise<TaskTicketRow[]> {
  const rows = (
    await tx.query(
      `SELECT ${TASK_COLUMNS} FROM ticket
        WHERE tenant_id = $1 AND raised_channel = 'task'
          AND ((task_expected_on BETWEEN $2::date AND $3::date)
            OR (task_expected_on < $2::date AND status IN ('open', 'working', 'waiting')))
        ORDER BY task_expected_on, ref`,
      [tenantId, range.from, range.to],
    )
  ).rows as Record<string, unknown>[];
  return rows.map((row) => ({
    ...toTaskTicket(row),
    closedAt: row.closed_at ? new Date(row.closed_at as string).toISOString() : null,
    startedAt: row.started_at ? new Date(row.started_at as string).toISOString() : null,
  }));
}

/** One plant task's ticket, locked for the checklist save. */
export async function loadTaskTicket(
  tx: Db,
  tenantId: string,
  ticketId: string,
): Promise<TaskTicketRow | null> {
  const row = (
    await tx.query(
      `SELECT ${TASK_COLUMNS} FROM ticket WHERE tenant_id = $1 AND id = $2 AND raised_channel = 'task' FOR UPDATE`,
      [tenantId, ticketId],
    )
  ).rows[0] as Record<string, unknown> | undefined;
  return row ? toTaskTicket(row) : null;
}

export async function saveTaskDetail(
  tx: Db,
  tenantId: string,
  ticketId: string,
  detail: TaskDetail,
): Promise<void> {
  await tx.query('UPDATE ticket SET task_detail = $3::jsonb WHERE tenant_id = $1 AND id = $2', [
    tenantId,
    ticketId,
    JSON.stringify(detail),
  ]);
}

/** A change to the whole series ("this and all future ones" from its first day). */
export async function updateSeries(
  tx: Db,
  tenantId: string,
  id: string,
  s: Omit<NewSeries, 'splitFromId' | 'loginId' | 'startsOn'>,
): Promise<void> {
  await tx.query(
    `UPDATE task_series SET title = $3, location = $4, detail = $5::jsonb, assignee_person_id = $6,
            backup_person_id = $7, repeat = $8::jsonb, updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [
      tenantId,
      id,
      s.title,
      s.location,
      JSON.stringify(s.detail),
      s.assigneeId,
      s.backupId,
      JSON.stringify(s.repeat),
    ],
  );
}

/** Whether a person is the one a plant task is assigned to: they may start, record and close that task (ADR 0450). */
export async function isTaskOwner(
  tx: Db,
  tenantId: string,
  ticketId: string,
  personId: string | null,
): Promise<boolean> {
  if (!personId) return false;
  const row = (
    await tx.query(
      `SELECT 1 FROM ticket WHERE tenant_id = $1 AND id = $2 AND raised_channel = 'task'
          AND assigned_to_person_id = $3`,
      [tenantId, ticketId, personId],
    )
  ).rows[0];
  return row !== undefined;
}

/** Whether the ticket is a plant task (ADR 0450). */
export async function isTaskTicket(tx: Db, tenantId: string, ticketId: string): Promise<boolean> {
  const row = (
    await tx.query(
      `SELECT 1 FROM ticket WHERE tenant_id = $1 AND id = $2 AND raised_channel = 'task'`,
      [tenantId, ticketId],
    )
  ).rows[0];
  return row !== undefined;
}
