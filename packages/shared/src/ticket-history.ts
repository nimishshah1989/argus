/**
 * A ticket's work history as plain lines (Bhaven's demo notes D1 and D2, ADR 0297). The WhatsApp message and the
 * ticket PDF both read these lines, so the two always agree. Pure: no DOM, no i18n. The words are the English
 * catalogue's history words (a test holds them equal), and each line follows the other app's shape:
 * `22 Dec, 14:05 Paused - Asha Rao: Waiting for spares: bearing on order`.
 */

/** The catalogue key of each kind of event; the ticket page and the chat read the same map. */
export const HISTORY_LABEL_KEYS: Record<string, string> = {
  down: 'timeline.down',
  escalate: 'timeline.escalate',
  escalation_ack: 'timeline.escalationAck',
  start: 'timeline.start',
  pickup: 'timeline.pickup',
  update: 'timeline.update',
  pause: 'timeline.pause',
  resume: 'timeline.resume',
  transfer: 'timeline.transfer',
  assign: 'detail.timeline.assign',
  join: 'timeline.join',
  leave: 'timeline.leave',
  lead: 'timeline.lead',
  running: 'timeline.running',
  stopped: 'timeline.stopped',
  upgrade_kind: 'timeline.upgrade',
  close: 'timeline.close',
  report: 'timeline.report',
  cancel: 'timeline.cancel',
  restore: 'timeline.restore',
  edit: 'timeline.edit',
  task: 'timeline.task',
  handback_confirm: 'detail.timeline.handbackConfirm',
  handback_dispute: 'detail.timeline.handbackDispute',
  acknowledge: 'timeline.acknowledge',
  lockout_confirmed: 'timeline.lockoutConfirmed',
  tag_add: 'timeline.tagAdd',
  tag_remove: 'timeline.tagRemove',
  task_ok: 'detail.timeline.taskOk',
  task_not_done: 'detail.timeline.taskNotDone',
};

const TASK_DONE_KEY = 'detail.timeline.taskDone';
const FALLBACK_KEY = 'timeline.update';

/** The English of every key above, for messages and PDFs that are written without the catalogue. */
export const HISTORY_LABELS_EN: Record<string, string> = {
  'timeline.down': 'Reported',
  'timeline.escalate': 'Escalated',
  'timeline.escalationAck': 'Escalation acknowledged',
  'timeline.start': 'Started',
  'timeline.pickup': 'Picked up',
  'timeline.update': 'Update',
  'timeline.pause': 'Paused',
  'timeline.resume': 'Resumed',
  'timeline.transfer': 'Transferred',
  'detail.timeline.assign': 'Assigned',
  'timeline.join': 'Joined',
  'timeline.leave': 'Left',
  'timeline.lead': 'Lead changed',
  'timeline.running': 'Machine running',
  'timeline.stopped': 'Machine stopped',
  'timeline.upgrade': 'Upgraded to breakdown',
  'timeline.close': 'Closed',
  'timeline.report': 'Report filed',
  'timeline.cancel': 'Cancelled',
  'timeline.restore': 'Restored',
  'timeline.edit': 'Edited',
  'timeline.task': 'Task created',
  'detail.timeline.taskDone': 'Task done',
  'detail.timeline.handbackConfirm': 'Production confirmed the fix',
  'detail.timeline.handbackDispute': 'Production said it is not fixed',
  'timeline.acknowledge': 'Acknowledged',
  'timeline.lockoutConfirmed': 'Lockout confirmed',
  'timeline.tagAdd': 'Tag added',
  'timeline.tagRemove': 'Tag removed',
  'detail.timeline.taskOk': 'Production OK on the task',
  'detail.timeline.taskNotDone': 'Production said the task is not done',
};

/** What a history line needs from an event: the detail reply's event, or the server's loaded one. */
export interface HistoryEvent {
  type: string;
  at: string;
  text?: string | null;
  reason?: string | null;
  actingPersonId?: string | null;
  toPersonId?: string | null;
  task?: { ref?: string; stage?: string; expectedOn?: string | null } | null;
  /** On an update: the spare it named. */
  spare?: string | null;
  /** On an update or a pause: the day the machine is expected back. */
  expectedOn?: string | null;
}

export interface HistoryOptions {
  /** Person id to name. */
  names: Record<string, string>;
  /** Wait reason code to its words. */
  reasonLabels?: Record<string, string>;
  timeZone?: string;
}

export interface HistoryLine {
  at: string;
  when: string;
  label: string;
  who: string | null;
  detail: string | null;
}

/**
 * The words for one line. A `task` line is written both when a follow-up task is left and when it is done (its
 * stage says which), so a done task reads "Task done" (Bhaven's note D11). An unknown type never shows its raw name.
 */
export function historyLabelKey(event: Pick<HistoryEvent, 'type' | 'task'>): string {
  if (event.type === 'task' && event.task?.stage === 'done') return TASK_DONE_KEY;
  return HISTORY_LABEL_KEYS[event.type] ?? FALLBACK_KEY;
}

/** Durations read as `n min`, `h h mm min`, `d d h h` (DOMAIN.md §5). */
export function shareDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  if (hours < 24) return `${hours} h ${total % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

/** `22 Dec, 14:05` in the plant's time zone; null for a missing or broken time. */
export function shareTimestamp(iso: string | null | undefined, timeZone?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(date);
}

const join = (parts: (string | null | undefined)[], glue: string): string | null =>
  parts.filter((part) => part && part.trim()).join(glue) || null;

/** `to Bina Rao: please finish the alignment` (transfer, assign). */
function handedTo(event: HistoryEvent, options: HistoryOptions): string | null {
  const name = event.toPersonId ? options.names[event.toPersonId] : undefined;
  return join([name ? `to ${name}` : null, event.text], ': ');
}

/** `24 Dec` for a day in the line's own year, `20 Jan 2027` otherwise; a broken date is left as written. */
export function shareDay(day: string, lineAt: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(date.getTime())) return day;
  const sameYear = day.slice(0, 4) === lineAt.slice(0, 4);
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(date);
}

const expectedOn = (day: string | null | undefined, lineAt: string) =>
  day ? `expected ${shareDay(day, lineAt)}` : null;

const expected = (event: HistoryEvent) => expectedOn(event.expectedOn, event.at);

/** `Waiting for spares: bearing on order · expected 2026-12-24` (pause). */
function pausedFor(event: HistoryEvent, options: HistoryOptions): string | null {
  const reason = event.reason ? (options.reasonLabels?.[event.reason] ?? event.reason) : null;
  const said = join([reason, event.text === event.reason ? null : event.text], ': ');
  return join([said, expected(event)], ' · ');
}

/** `Bearing worn · spare: 6205 bearing · expected 2026-12-24` (update). */
function updated(event: HistoryEvent): string | null {
  return join([event.text, event.spare ? `spare: ${event.spare}` : null, expected(event)], ' · ');
}

/** `after 40 min waiting · bearing came` (resume), from the pause before it. */
function resumedAfter(event: HistoryEvent, pausedAt: string | null): string | null {
  const waited =
    pausedAt === null
      ? null
      : Math.max(0, Math.round((Date.parse(event.at) - Date.parse(pausedAt)) / 60000));
  return join(
    [
      waited === null || Number.isNaN(waited) ? null : `after ${shareDuration(waited)} waiting`,
      event.text,
    ],
    ' · ',
  );
}

/** `BD-0550-T1 · order a new conveyor · expected 20 Jan 2027` (task left); a done task does not repeat the date. */
function taskLine(event: HistoryEvent): string | null {
  const done = event.task?.stage === 'done';
  return join(
    [event.task?.ref, event.text, done ? null : expectedOn(event.task?.expectedOn, event.at)],
    ' · ',
  );
}

/** The text and, when it says something the text does not, the reason (`Reason: ...`). */
function plainDetail(event: HistoryEvent, options: HistoryOptions): string | null {
  // The report event's text is the problem, which the message and the PDF already show at the top.
  const text = event.type === 'down' ? null : event.text;
  const reason =
    event.reason && event.reason !== event.text && event.type !== 'lockout_confirmed'
      ? `Reason: ${options.reasonLabels?.[event.reason] ?? event.reason}`
      : null;
  const steps = event.type === 'lockout_confirmed' ? event.reason : null;
  return join([text, steps, reason], ' · ');
}

function detailOf(event: HistoryEvent, options: HistoryOptions, pausedAt: string | null) {
  if (event.type === 'transfer' || event.type === 'assign') return handedTo(event, options);
  if (event.type === 'pause') return pausedFor(event, options);
  if (event.type === 'update') return updated(event);
  if (event.type === 'resume') return resumedAfter(event, pausedAt);
  if (event.type === 'task') return taskLine(event);
  if (event.type === 'task_ok' || event.type === 'task_not_done') return event.task?.ref ?? null;
  return plainDetail(event, options);
}

/** Every event of the ticket as one line, oldest first. */
export function historyLines(events: HistoryEvent[], options: HistoryOptions): HistoryLine[] {
  let pausedAt: string | null = null;
  return events.map((event) => {
    const line: HistoryLine = {
      at: event.at,
      when: shareTimestamp(event.at, options.timeZone) ?? '',
      label: HISTORY_LABELS_EN[historyLabelKey(event)] ?? 'Update',
      who: (event.actingPersonId && options.names[event.actingPersonId]) || null,
      detail: detailOf(event, options, pausedAt),
    };
    if (event.type === 'pause') pausedAt = event.at;
    if (event.type === 'resume') pausedAt = null;
    return line;
  });
}

/** One line as text: `22 Dec, 14:05 Paused - Asha Rao: Waiting for spares`. */
export function historyLineText(line: HistoryLine): string {
  const who = line.who ? ` - ${line.who}` : '';
  const detail = line.detail ? `: ${line.detail}` : '';
  return `${line.when} ${line.label}${who}${detail}`;
}

/** A long history kept to `max` lines: the first, a count of those left out, then the latest (the other app's cut). */
export function cutHistory(lines: string[], max = 25): string[] {
  if (lines.length <= max) return lines;
  const kept = max - 2;
  const left = lines.length - 1 - kept;
  return [lines[0] as string, `… ${left} earlier steps …`, ...lines.slice(-kept)];
}

/** What a breakdown's history needs from each of its follow-up tasks: its reference and production's answer. */
export interface TaskAnswerSource {
  ref: string;
  production?: { state: string; byPersonId: string | null; at: string | null } | null;
}

/**
 * The breakdown's events with production's answer on each done task folded in at its time (Bhaven's note D11), so the
 * WhatsApp message and the PDF read "Production OK on the task" after "Task done", as the Desk card does.
 */
export function withTaskAnswers(events: HistoryEvent[], tasks: TaskAnswerSource[]): HistoryEvent[] {
  const answers: HistoryEvent[] = tasks.flatMap((task) => {
    const answer = task.production;
    if (!answer?.at || (answer.state !== 'confirmed' && answer.state !== 'disputed')) return [];
    return [
      {
        type: answer.state === 'confirmed' ? 'task_ok' : 'task_not_done',
        at: answer.at,
        actingPersonId: answer.byPersonId,
        task: { ref: task.ref },
      },
    ];
  });
  if (answers.length === 0) return events;
  return [...events, ...answers]
    .map((event, index) => ({ event, index }))
    .sort((a, b) => Date.parse(a.event.at) - Date.parse(b.event.at) || a.index - b.index)
    .map(({ event }) => event);
}
