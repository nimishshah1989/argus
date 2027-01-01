import type { PoolClient } from 'pg';
import { addDays, checklistProgress, occurrences } from '@uptimo/domain/plant-tasks';
import {
  apiError,
  type AnswerChecklistBody,
  type PlantTaskItem,
  type PlantTaskSeriesReply,
  type PlantTasksReply,
  type TaskDetail,
} from '@uptimo/shared';
import { peopleByIds } from '../identity/index.js';
import { plantClock } from '../plant/index.js';
import { ticketPhotoCount } from '../files/index.js';
import * as repo from './repo/task-series.js';

/** GET /api/v1/plant-tasks and the checklist save (ADR 0450). */

const OPEN = new Set(['open', 'working', 'waiting']);

/** The task's checklist, photo rule and due time, or none when it carries no detail. */
function detailParts(detail: repo.TaskTicketRow['detail']) {
  return {
    checklist: detail?.checklist ?? [],
    needsPhoto: detail?.needsPhoto ?? false,
    dueTime: detail?.dueTime ?? null,
  };
}

/** Still open, and past its day or its finish-by time today. */
function isLate(row: repo.TaskTicketRow, clock: { day: string; time: string }): boolean {
  if (!OPEN.has(row.status)) return false;
  const day = row.day ?? clock.day;
  const due = row.detail?.dueTime ?? null;
  return day < clock.day || (day === clock.day && due !== null && due.slice(0, 5) < clock.time);
}

function fromTicket(
  row: repo.TaskTicketRow,
  names: ReadonlyMap<string, string>,
  clock: { day: string; time: string },
): PlantTaskItem {
  const today = clock.day;
  const checks = checklistProgress(row.detail?.checklist ?? []);
  return {
    ticketId: row.id,
    ref: row.ref,
    seriesId: row.seriesId,
    day: row.day ?? today,
    title: row.problem,
    location: row.location,
    category: row.detail?.category ?? null,
    assigneeId: row.assigneeId,
    assigneeName: row.assigneeId ? (names.get(row.assigneeId) ?? null) : null,
    status: row.status as PlantTaskItem['status'],
    late: isLate(row, clock),
    checksDone: checks.done,
    checksTotal: checks.total,
    closedAt: row.closedAt,
    closedByName: row.closedById ? (names.get(row.closedById) ?? null) : null,
    repeats: row.seriesId != null,
    ...detailParts(row.detail),
  };
}

/** The days still to come of each running series in the range, skipping days already raised. */
function upcoming(
  series: repo.SeriesRow[],
  range: { from: string; to: string },
  raised: ReadonlySet<string>,
  names: ReadonlyMap<string, string>,
): PlantTaskItem[] {
  const items: PlantTaskItem[] = [];
  for (const s of series) {
    const lastRaised = s.raisedThrough ?? addDays(s.startsOn, -1);
    const from = range.from > lastRaised ? range.from : addDays(lastRaised, 1);
    const to =
      s.stoppedOn && addDays(s.stoppedOn, -1) < range.to ? addDays(s.stoppedOn, -1) : range.to;
    for (const day of occurrences(s.repeat, s.startsOn, { from, to })) {
      if (raised.has(`${s.id}:${day}`)) continue;
      items.push({
        ticketId: null,
        ref: null,
        seriesId: s.id,
        day,
        title: s.title,
        location: s.location,
        category: s.detail.category,
        assigneeId: s.assigneeId,
        assigneeName: s.assigneeId ? (names.get(s.assigneeId) ?? null) : null,
        status: 'upcoming',
        late: false,
        checksDone: 0,
        checksTotal: s.detail.checklist.length,
        closedAt: null,
        closedByName: null,
        repeats: true,
        checklist: s.detail.checklist.map(({ id, label }) => ({ id, label, ok: null })),
        needsPhoto: s.detail.needsPhoto,
        dueTime: s.detail.dueTime,
      });
    }
  }
  return items;
}

/** Every task of the range, raised or to come, with the late ones still open from before it, by day. */
export async function listPlantTasks(
  client: PoolClient,
  tenantId: string,
  range: { from: string; to: string; now: Date },
): Promise<PlantTasksReply> {
  const clock = await plantClock(client, tenantId, range.now);
  const tickets = await repo.taskTicketsBetween(client, tenantId, range);
  const series = await repo.runningSeries(client, tenantId, range.from);
  const ids = [
    ...tickets.flatMap((t) => [t.assigneeId, t.closedById]),
    ...series.map((s) => s.assigneeId),
  ].filter((x): x is string => x != null);
  const names = new Map(
    (await peopleByIds(client, tenantId, [...new Set(ids)])).map((p) => [p.id, p.name]),
  );
  const raised = new Set(tickets.map((t) => `${t.seriesId}:${t.day}`));
  const items = [
    ...tickets.map((t) => fromTicket(t, names, clock)),
    ...upcoming(series, range, raised, names),
  ].sort((a, b) => (a.day === b.day ? a.title.localeCompare(b.title) : a.day < b.day ? -1 : 1));
  return { from: range.from, to: range.to, items };
}

export async function seriesReply(
  client: PoolClient,
  tenantId: string,
  id: string,
): Promise<PlantTaskSeriesReply | null> {
  const s = await repo.loadSeries(client, tenantId, id);
  if (!s) return null;
  const { raisedThrough: _r, splitFromId: _s, ...rest } = s;
  return rest;
}

type Refusal = { status: number; body: unknown };

/** PUT /api/v1/plant-tasks/:ticketId/checklist: the answers given so far; each point keeps who answered it and when. */
export async function answerChecklist(
  client: PoolClient,
  q: { tenantId: string; ticketId: string; personId: string | null; now: Date },
  body: AnswerChecklistBody,
): Promise<TaskDetail | Refusal> {
  const row = await repo.loadTaskTicket(client, q.tenantId, q.ticketId);
  if (!row?.detail) return { status: 404, body: apiError('not_found', 'Unknown task') };
  if (!OPEN.has(row.status))
    return { status: 409, body: apiError('conflict', 'This task has ended') };
  const answers = new Map(body.checks.map((c) => [c.id, c]));
  const at = q.now.toISOString();
  const checklist = row.detail.checklist.map((point) => {
    const answer = answers.get(point.id);
    if (!answer || (answer.ok === (point.ok ?? null) && (answer.note ?? '') === (point.note ?? '')))
      return point;
    return { ...point, ok: answer.ok, note: answer.note?.trim() || undefined, by: q.personId, at };
  });
  const detail = { ...row.detail, checklist };
  await repo.saveTaskDetail(client, q.tenantId, q.ticketId, detail);
  return detail;
}

/**
 * What a task's close needs beyond a work request's (ADR 0450 point 6): every checklist point answered, and a photo
 * when the task asks for one. Null for any other ticket.
 */
export async function taskCloseRefusal(
  client: PoolClient,
  tenantId: string,
  row: Record<string, unknown>,
): Promise<Refusal | null> {
  if (row.raised_channel !== 'task') return null;
  const loaded = await repo.loadTaskTicket(client, tenantId, row.id as string);
  const detail = loaded?.detail;
  if (!detail) return null;
  if (!checklistProgress(detail.checklist).complete)
    return {
      status: 422,
      body: apiError('validation', 'Answer every checklist point before closing', 'checklist'),
    };
  if (detail.needsPhoto && (await ticketPhotoCount(client, row.id as string)) === 0)
    return {
      status: 422,
      body: apiError('validation', 'This task needs a photo before it is closed', 'photo'),
    };
  return null;
}
