import type { PoolClient } from 'pg';
import {
  addDays,
  assignFor,
  nextOccurrence,
  occurrences,
  splitAt,
  withoutDay,
} from '@uptimo/domain/plant-tasks';
import {
  apiError,
  type CreatePlantTaskBody,
  type EditSeriesBody,
  type Repeat,
  type StopSeriesBody,
  type TaskCheck,
} from '@uptimo/shared';
import { activePeople } from '../identity/index.js';
import { plantToday } from '../plant/index.js';
import { raisePlantTask } from './plant-task-raise.js';
import { awayOn } from './plant-task-ports.js';
import * as repo from './repo/task-series.js';

/**
 * Plant tasks (ADR 0450): making one, changing or stopping a repeating one the way a calendar does, and raising each
 * day's task. Every function runs in the caller's transaction, under the plant's row security.
 */

export type Outcome<T> = T | { status: number; body: unknown };
export interface Who {
  tenantId: string;
  loginId: string;
  personId: string | null;
}

const refuse = (status: number, code: string, message: string, field?: string) => ({
  status,
  body: apiError(code as Parameters<typeof apiError>[0], message, field),
});

/** The people a task may name must be active in this plant; refused before anything is written. */
async function peopleRefusal(
  client: PoolClient,
  tenantId: string,
  ids: { assigneeId?: string | null; backupId?: string | null },
): Promise<{ status: number; body: unknown } | null> {
  const active = new Set((await activePeople(client, tenantId)).map((p) => p.id));
  if (ids.assigneeId && !active.has(ids.assigneeId))
    return refuse(422, 'validation', 'Unknown person', 'assigneeId');
  if (ids.backupId && !active.has(ids.backupId))
    return refuse(422, 'validation', 'Unknown person', 'backupId');
  return null;
}

/**
 * Raises one day of a series unless it is already out: passes over a person on leave or gone, and moves the series'
 * raised mark on. Returns the ticket, or null when the day was already raised.
 */
export async function raiseSeriesDay(
  client: PoolClient,
  q: { tenantId: string; series: repo.SeriesRow; day: string; who?: Who; now: Date },
): Promise<{ id: string; ref: string } | null> {
  const { tenantId, series, day } = q;
  if (await repo.seriesDayRaised(client, tenantId, series.id, day)) return null;
  const named = [series.assigneeId, series.backupId].filter((x): x is string => x != null);
  const active = new Set((await activePeople(client, tenantId)).map((p) => p.id));
  const away = await awayOn(client, tenantId, named, day);
  const pick = assignFor({
    assigneeId: series.assigneeId,
    backupId: series.backupId,
    away,
    active,
  });
  const raised = await raisePlantTask(client, {
    tenantId,
    title: series.title,
    location: series.location,
    detail: series.detail,
    seriesId: series.id,
    day,
    assigneeId: pick.personId,
    assignedBecause: pick.reason,
    loginId: q.who?.loginId ?? null,
    personId: q.who?.personId ?? null,
    key: `task:${series.id}:${day}`,
    at: q.now,
  });
  await repo.markRaisedThrough(client, tenantId, series.id, day);
  return raised;
}

/** POST /api/v1/plant-tasks: a one-off task is raised at once; a repeating one raises today if today is one of its days. */
/** The checklist as asked: answers, notes, who and when are the worker's and the server's, never the planner's. */
function asked<D extends { checklist: TaskCheck[] }>(detail: D): D {
  return { ...detail, checklist: detail.checklist.map(({ id, label }) => ({ id, label })) };
}

export async function createPlantTask(
  client: PoolClient,
  who: Who,
  given: CreatePlantTaskBody,
  q: { key: string; now: Date },
): Promise<Outcome<{ seriesId: string | null; ticketId: string | null; ref: string | null }>> {
  const body = { ...given, detail: asked(given.detail) };
  const refused = await peopleRefusal(client, who.tenantId, body);
  if (refused) return refused;
  if (body.repeat.every === 'none') {
    const raised = await raisePlantTask(client, {
      ...body,
      tenantId: who.tenantId,
      seriesId: null,
      day: body.startsOn,
      assignedBecause: 'chosen',
      loginId: who.loginId,
      personId: who.personId,
      key: q.key,
      at: q.now,
    });
    return { seriesId: null, ticketId: raised.id, ref: raised.ref };
  }
  const seriesId = await repo.insertSeries(client, who.tenantId, {
    ...body,
    splitFromId: null,
    loginId: who.loginId,
  });
  const today = await plantToday(client, who.tenantId, q.now);
  const series = await repo.loadSeries(client, who.tenantId, seriesId);
  const raised =
    series && occurrences(body.repeat, body.startsOn, { from: today, to: today }).length === 1
      ? await raiseSeriesDay(client, {
          tenantId: who.tenantId,
          series,
          day: today,
          who,
          now: q.now,
        })
      : null;
  return { seriesId, ticketId: raised?.id ?? null, ref: raised?.ref ?? null };
}

/** The series as it will be after an edit: the body's fields over the stored ones. */
function merged(series: repo.SeriesRow, body: EditSeriesBody) {
  return {
    title: body.title ?? series.title,
    location: body.location === undefined ? series.location : body.location,
    detail: body.detail ? asked(body.detail) : series.detail,
    assigneeId: body.assigneeId === undefined ? series.assigneeId : body.assigneeId,
    backupId: body.backupId === undefined ? series.backupId : body.backupId,
    repeat: body.repeat ?? series.repeat,
  };
}

/** "This one only": the day leaves the series and is raised on its own with the change, still pointing at it. */
async function editOneDay(
  client: PoolClient,
  who: Who,
  series: repo.SeriesRow,
  change: { body: EditSeriesBody; now: Date },
): Promise<Outcome<{ seriesId: string; ticketId: string | null }>> {
  const { body, now } = change;
  if (await repo.seriesDayRaised(client, who.tenantId, series.id, body.day))
    return refuse(
      409,
      'conflict',
      "This day's task is already out; change it on the task itself",
      'day',
    );
  if (occurrences(series.repeat, series.startsOn, { from: body.day, to: body.day }).length !== 1)
    return refuse(422, 'validation', 'That day is not one of this task’s days', 'day');
  await repo.saveRepeat(client, who.tenantId, series.id, withoutDay(series.repeat, body.day));
  const next = merged(series, body);
  const raised = await raisePlantTask(client, {
    ...next,
    tenantId: who.tenantId,
    seriesId: series.id,
    day: body.day,
    assignedBecause: 'chosen',
    loginId: who.loginId,
    personId: who.personId,
    key: `task:${series.id}:${body.day}:one`,
    at: now,
  });
  return { seriesId: series.id, ticketId: raised.id };
}

/** The rule the new half of a split series starts with: the body's own, or the old one with its end shared out. */
function futureRepeat(
  series: repo.SeriesRow,
  body: EditSeriesBody,
): { before: Repeat; after: Repeat } {
  if (series.repeat.every === 'none')
    return { before: series.repeat, after: body.repeat ?? series.repeat };
  const { before, afterEnds } = splitAt(series.repeat, series.startsOn, body.day);
  const except = (series.repeat.except ?? []).filter((d) => d >= body.day);
  return { before, after: body.repeat ?? { ...series.repeat, ends: afterEnds, except } };
}

/** "This and all future ones": the whole series when the day is its first, else a split at the day. */
async function editFuture(
  client: PoolClient,
  who: Who,
  series: repo.SeriesRow,
  body: EditSeriesBody,
): Promise<Outcome<{ seriesId: string; ticketId: null }>> {
  const next = merged(series, body);
  // Past a counted or dated end there is nothing left to change, and a split would add days the series never had.
  if (
    body.day > series.startsOn &&
    nextOccurrence(series.repeat, series.startsOn, body.day) === null
  )
    return refuse(409, 'conflict', 'This task has no more days from then', 'day');
  if (body.day <= series.startsOn) {
    await repo.updateSeries(client, who.tenantId, series.id, next);
    return { seriesId: series.id, ticketId: null };
  }
  const { before, after } = futureRepeat(series, body);
  await repo.stopSeriesOn(client, who.tenantId, series.id, { day: body.day, repeat: before });
  const id = await repo.insertSeries(client, who.tenantId, {
    ...next,
    repeat: after,
    startsOn: body.day,
    splitFromId: series.id,
    loginId: who.loginId,
  });
  // A day the old series already raised is not raised a second time by the new one.
  if (series.raisedThrough && series.raisedThrough >= body.day)
    await repo.markRaisedThrough(client, who.tenantId, id, series.raisedThrough);
  return { seriesId: id, ticketId: null };
}

/** PUT /api/v1/plant-tasks/series/:id. */
export async function editSeries(
  client: PoolClient,
  who: Who,
  seriesId: string,
  change: { body: EditSeriesBody; now: Date },
): Promise<Outcome<{ seriesId: string; ticketId: string | null }>> {
  const { body } = change;
  const series = await repo.loadSeries(client, who.tenantId, seriesId, true);
  if (!series) return refuse(404, 'not_found', 'Unknown task');
  if (series.stoppedOn && body.day >= series.stoppedOn)
    return refuse(409, 'conflict', 'This task has stopped repeating', 'day');
  const refused = await peopleRefusal(client, who.tenantId, body);
  if (refused) return refused;
  return body.scope === 'one'
    ? editOneDay(client, who, series, change)
    : editFuture(client, who, series, body);
}

/** POST /api/v1/plant-tasks/series/:id/stop: take one day out, or end the series before a day. */
export async function stopSeries(
  client: PoolClient,
  tenantId: string,
  seriesId: string,
  body: StopSeriesBody,
): Promise<Outcome<{ seriesId: string }>> {
  const series = await repo.loadSeries(client, tenantId, seriesId, true);
  if (!series) return refuse(404, 'not_found', 'Unknown task');
  // A stopped series stays stopped: a later day would move its end out again.
  if (series.stoppedOn && body.day >= series.stoppedOn)
    return refuse(409, 'conflict', 'This task has stopped repeating', 'day');
  if (body.scope === 'one') {
    await repo.saveRepeat(client, tenantId, series.id, withoutDay(series.repeat, body.day));
    return { seriesId };
  }
  const day = body.day < series.startsOn ? series.startsOn : body.day;
  const repeat: Repeat =
    series.repeat.every === 'none'
      ? series.repeat
      : { ...series.repeat, ends: { until: addDays(day, -1) } };
  await repo.stopSeriesOn(client, tenantId, series.id, { day, repeat });
  return { seriesId };
}

/** The nightly job's work for one plant: each running series' days from its raised mark (at most a week back) to today. */
export async function raiseDueTasks(
  client: PoolClient,
  tenantId: string,
  now: Date,
): Promise<number> {
  const today = await plantToday(client, tenantId, now);
  const weekAgo = addDays(today, -7);
  let raised = 0;
  for (const series of await repo.runningSeries(client, tenantId, weekAgo)) {
    const after = series.raisedThrough ? addDays(series.raisedThrough, 1) : series.startsOn;
    const from = after > weekAgo ? after : weekAgo;
    const to =
      series.stoppedOn && addDays(series.stoppedOn, -1) < today
        ? addDays(series.stoppedOn, -1)
        : today;
    for (const day of occurrences(series.repeat, series.startsOn, { from, to })) {
      if (await raiseSeriesDay(client, { tenantId, series, day, now })) raised += 1;
    }
  }
  return raised;
}
