import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { apiError, floorExportQuerySchema } from '@uptimo/shared';
import { workbookBytes, type Sheet } from '@uptimo/shared/xlsx';
import {
  plantTime,
  shiftSummary,
  type LogLine,
  type ShiftSummary,
  type ShiftWindow,
} from '@uptimo/domain/floor';
import type { PoolClient as Tx } from 'pg';
import { contract, withTenant, type AppConfig, type AuthContext } from '../../kernel/index.js';
import { floorPeople, type FloorPerson } from '../identity/index.js';
import { toLogLine } from './live.js';
import { linesBetween, type LineRow } from './repo.js';
import { loadRules, shiftsOf, timeZoneOf } from './service.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const DAY_MS = 24 * 3600_000;
/** The longest period one download covers. */
export const FLOOR_EXPORT_MAX_DAYS = 92;
const EXPORT_LINES_MAX = 400_000;

/** What each log line reads as in the Excel, in plain words. */
const WORDS: Record<string, string> = {
  shift_started: 'Shift started',
  phone_check: 'Phone check',
  break_started: 'Break started',
  break_ended: 'Break ended',
  phone_area_entered: 'Went into the phone area',
  phone_area_left: 'Left the phone area',
  checked_out: 'Checked out with the exit code',
  exited_without_code: 'Ended the shift without the exit code',
  not_at_work_today: 'Not at work today',
  protection_off: 'Protection switched off',
  protection_on: 'Protection back on',
  dnd_switched_off: 'Do Not Disturb switched off (turned back on)',
  app_was_off: 'Floor Mode was off',
  phone_restarted: 'Phone restarted',
  switching_off: 'Phone switching off',
  camera_lock_screen: 'Camera opened on the lock screen',
  camera_in_allowed_app: 'Camera opened in an allowed app',
  settings_attempt: 'Opened phone settings',
  media_saved: 'Saved a screenshot, photo or video',
  phone_linked: 'Phone linked',
  phone_unlinked: 'Phone unlinked',
  alert_sent: 'Alert sent',
  alert_cleared: 'Phone reporting again',
  note: 'Note',
};

function localText(at: Date | null, tz: string, withDay = false): string {
  if (!at) return '';
  const text = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hourCycle: 'h23',
    ...(withDay ? { year: 'numeric', month: '2-digit', day: '2-digit' } : {}),
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
  return text.replace(',', '');
}

const detailText = (data: Record<string, unknown>) =>
  Object.entries(data)
    .filter(([k]) => k !== 'byPersonId')
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(' ') : String(v)}`)
    .join(', ');

function daysOf(from: string, to: string): string[] {
  const out: string[] = [];
  const at = new Date(`${from}T00:00:00Z`);
  while (out.length < FLOOR_EXPORT_MAX_DAYS) {
    const day = at.toISOString().slice(0, 10);
    if (day > to) break;
    out.push(day);
    at.setUTCDate(at.getUTCDate() + 1);
  }
  return out;
}

type Row = (string | number)[];

interface Gathered {
  tz: string;
  quietMinutes: number;
  start: Date;
  end: Date;
  lines: LineRow[];
  people: FloorPerson[];
}

async function gather(
  tx: Tx,
  tenantId: string,
  period: { days: string[]; personId?: string },
): Promise<Gathered> {
  const { days } = period;
  const tz = await timeZoneOf(tx, tenantId);
  const rules = await loadRules(tx, tenantId);
  const start = plantTime(days[0]!, '00:00', tz);
  const end = new Date(plantTime(days.at(-1)!, '00:00', tz).getTime() + DAY_MS);
  const lines = await linesBetween(tx, tenantId, {
    personIds: period.personId ? [period.personId] : null,
    from: new Date(start.getTime() - 12 * 3600_000),
    to: new Date(end.getTime() + 12 * 3600_000),
    heartbeats: true,
    limit: EXPORT_LINES_MAX,
  });
  const people = await floorPeople(tx, tenantId, [...new Set(lines.map((l) => l.personId))]);
  return { tz, quietMinutes: rules.quietMinutes, start, end, lines, people };
}

const LOG_HEAD: Row = [
  'When',
  'Person',
  'Cell',
  'What happened',
  'Details',
  'Arrived late',
  'Note by',
  'Note',
];

/** The Log sheet, and how many notes each person has on each plant day. */
function logSheet(g: Gathered): { rows: Row[]; notes: Map<string, number> } {
  const name = new Map(g.people.map((p) => [p.id, p.name]));
  const cell = new Map(g.people.map((p) => [p.id, p.cell ?? '']));
  const who = (id: string | null) => (id ? (name.get(id) ?? 'Former staff') : '');
  const notes = new Map<string, number>();
  const rows: Row[] = [LOG_HEAD];
  for (const l of g.lines) {
    if (l.type === 'heartbeat' || l.at < g.start || l.at >= g.end) continue;
    const when = localText(l.at, g.tz, true);
    if (l.type === 'note') {
      const key = `${l.personId}:${when.slice(0, 10)}`;
      notes.set(key, (notes.get(key) ?? 0) + 1);
    }
    rows.push([
      when,
      who(l.personId),
      cell.get(l.personId) ?? '',
      WORDS[l.type] ?? l.type,
      detailText(l.data),
      l.delayed ? 'yes' : '',
      who(l.authorPersonId),
      l.note ?? '',
    ]);
  }
  return { rows, notes };
}

const DAY_HEAD: Row = [
  'Date',
  'Person',
  'Cell',
  'Shift',
  'Started',
  'Started by',
  'Ended',
  'Ended by',
  'Breaks',
  'Break minutes',
  'Phone area visits',
  'Phone area minutes',
  'Minutes not reporting',
  'Times not reporting',
  'Minutes with protection off',
  'Left without code',
  'Not at work',
  'Notes',
];

function dayRow(head: Row, s: ShiftSummary, tz: string, notes: number): Row {
  return [
    ...head,
    localText(s.startedAt, tz),
    s.startedHow ?? '',
    localText(s.endedAt, tz),
    s.endedHow === 'without_code' ? 'without the exit code' : (s.endedHow ?? ''),
    s.breaks,
    s.breakMinutes,
    s.phoneAreaVisits,
    s.phoneAreaMinutes,
    s.quietMinutes,
    s.quietGaps,
    s.protectionOffMinutes,
    s.leftWithoutCode ? 'yes' : '',
    s.notAtWork ? 'yes' : '',
    notes,
  ];
}

/** One person's row for a plant day, or null when they had no shift or their phone said nothing in it. */
function personDay(
  person: FloorPerson,
  shift: ShiftWindow | null | undefined,
  mine: LogLine[],
  ctx: DayCtx,
): Row | null {
  if (!shift) return null;
  const s = shiftSummary(shift, mine, ctx.now, ctx.g.quietMinutes);
  const any = mine.some((l) => l.source === 'phone' && l.at >= shift.start && l.at < shift.end);
  if (!any && !s.notAtWork) return null;
  const head = [ctx.day, person.name, person.cell ?? '', shift.code ?? ''];
  return dayRow(head, s, ctx.g.tz, ctx.notes.get(`${person.id}:${ctx.day}`) ?? 0);
}

interface DayCtx {
  g: Gathered;
  day: string;
  now: Date;
  notes: Map<string, number>;
}

/** The By day sheet: one row per person per plant day they had a shift and their phone said something. */
async function daySheet(
  tx: Tx,
  tenantId: string,
  g: Gathered,
  input: { days: string[]; notes: Map<string, number>; now: Date },
): Promise<Row[]> {
  const byPerson = new Map<string, LogLine[]>();
  for (const l of g.lines) {
    const list = byPerson.get(l.personId) ?? [];
    list.push(toLogLine(l));
    byPerson.set(l.personId, list);
  }
  const rows: Row[] = [DAY_HEAD];
  for (const day of input.days) {
    const noon = plantTime(day, '12:00', g.tz);
    const shifts = await shiftsOf(tx, tenantId, g.people, noon > input.now ? input.now : noon);
    const ctx: DayCtx = { g, day, now: input.now, notes: input.notes };
    for (const person of g.people) {
      const row = personDay(
        person,
        shifts.get(person.id)?.current,
        byPerson.get(person.id) ?? [],
        ctx,
      );
      if (row) rows.push(row);
    }
  }
  return rows;
}

/** Checks the period; null when it is not a valid one (the reply is already sent). */
function periodOf(
  request: FastifyRequest,
  reply: FastifyReply,
): { from: string; to: string; personId?: string; days: string[] } | null {
  const parsed = floorExportQuerySchema.safeParse(request.query);
  if (!parsed.success || parsed.data.from > parsed.data.to) {
    void reply.code(422).send(apiError('validation', 'Invalid request', 'from'));
    return null;
  }
  const days = daysOf(parsed.data.from, parsed.data.to);
  if (days.at(-1) !== parsed.data.to) {
    void reply
      .code(422)
      .send(apiError('validation', `At most ${FLOOR_EXPORT_MAX_DAYS} days`, 'to'));
    return null;
  }
  return { ...parsed.data, days };
}

/** `GET /api/v1/floor/export?from&to`: one row per person per day, and every log line with its notes. */
export function registerExport(
  app: FastifyInstance,
  config: AppConfig,
  caller: (request: FastifyRequest, reply: FastifyReply) => Promise<AuthContext | null>,
): void {
  app.get(
    '/api/v1/floor/export',
    contract({ query: floorExportQuerySchema }),
    async (request, reply) => {
      const ctx = await caller(request, reply);
      if (!ctx) return;
      const period = periodOf(request, reply);
      if (!period) return;
      const now = new Date();
      const sheets = await withTenant(config.pool, ctx.tenantId, async (tx): Promise<Sheet[]> => {
        const g = await gather(tx, ctx.tenantId, period);
        const log = logSheet(g);
        const byDay = await daySheet(tx, ctx.tenantId, g, {
          days: period.days,
          notes: log.notes,
          now,
        });
        return [
          { name: 'By day', rows: byDay },
          { name: 'Log', rows: log.rows },
        ];
      });
      const file = `floor-phones-${period.from}-to-${period.to}.xlsx`;
      return reply
        .header('content-type', XLSX_MIME)
        .header('content-disposition', `attachment; filename="${file}"`)
        .header('cache-control', 'no-store')
        .send(Buffer.from(workbookBytes(sheets)));
    },
  );
}
