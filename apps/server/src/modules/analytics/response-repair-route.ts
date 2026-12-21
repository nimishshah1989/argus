import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { canAnalytics } from '@uptimo/domain';
import { dayBounds } from '@uptimo/domain/workflow';
import {
  DEFAULT_RESPONSE_SCOPE,
  PLANNED_CHANNELS,
  RESPONSE_SCOPE_KEY,
  yearsChoice,
  type ResponseRepairEntry,
  type ResponseRepairReply,
  type ResponseRepairRow,
} from '@uptimo/shared';
import { contract, fieldProblem, withTenant } from '../../kernel/index.js';
import { personCode, personNames, requireAuth, tenantInfo } from '../identity/index.js';
import { actorOf, forbidden, machineCodesInSegments, plantToday, setting } from '../plant/index.js';
import { responseRepairRows } from '../tickets/index.js';

type Row = Record<string, unknown>;

const minutes = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** The mean of the known values, one decimal; null when none is known. */
function mean(values: readonly (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  if (known.length === 0) return null;
  return Math.round((known.reduce((a, b) => a + b, 0) / known.length) * 10) / 10;
}

/** Hands-on minutes: a closed breakdown always takes some, so 0 means none was recorded (a row loaded from history). */
const handsOn = (value: unknown): number | null => {
  const n = minutes(value);
  return n !== null && n > 0 ? n : null;
};

function summarise(key: string, rows: readonly Row[]): ResponseRepairRow {
  return {
    key,
    tickets: rows.length,
    avgResponseMin: mean(rows.map((r) => minutes(r.response_min))),
    avgRepairMin: mean(rows.map((r) => handsOn(r.active_min))),
  };
}

function groupBy(rows: readonly Row[], field: string): ResponseRepairRow[] {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = String(row[field] ?? '');
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups].map(([key, list]) => summarise(key, list));
}

const text = (value: unknown): string =>
  value === null || value === undefined ? '' : String(value);

/** Most breakdowns first, then by name: the order of the machine, person and shift splits. */
const byCount = (a: ResponseRepairRow, b: ResponseRepairRow): number =>
  b.tickets - a.tickets || a.key.localeCompare(b.key);

/** Every timed breakdown, newest first, as the drill-down lists and exports it. */
function entriesOf(rows: readonly Row[]): ResponseRepairEntry[] {
  return rows
    .map((row) => ({
      ticketId: text(row.id),
      ref: text(row.ref),
      date: text(row.day),
      machine: text(row.code),
      shift: text(row.shift),
      person: text(row.person),
      responseMin: minutes(row.response_min),
      repairMin: handsOn(row.active_min),
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.ref.localeCompare(a.ref));
}

/**
 * The reply from the breakdown rows: the averages, then by machine, by who led the work and by shift (most breakdowns
 * first), by month, and every timed breakdown (Bhaven's review rows 10 and 19). Pure.
 */
export function responseRepairReply(
  rows: readonly Row[],
  window: { from: string; to: string; segments: string[] },
): ResponseRepairReply {
  const all = summarise('all', rows);
  return {
    ...window,
    tickets: all.tickets,
    responseTickets: rows.filter((r) => minutes(r.response_min) !== null).length,
    repairTickets: rows.filter((r) => handsOn(r.active_min) !== null).length,
    avgResponseMin: all.avgResponseMin,
    avgRepairMin: all.avgRepairMin,
    byMachine: groupBy(rows, 'code').sort(byCount),
    byMonth: groupBy(rows, 'month').sort((a, b) => a.key.localeCompare(b.key)),
    byPerson: groupBy(rows, 'person').sort(byCount),
    byShift: groupBy(rows, 'shift').sort((a, b) => a.key.localeCompare(b.key)),
    entries: entriesOf(rows),
  };
}

/** The segments the plant counts: its setting when it names some, else CNC. */
export function scopeOf(stored: unknown): string[] {
  const list = Array.isArray(stored)
    ? stored.filter((s): s is string => typeof s === 'string')
    : [];
  return list.length > 0 ? list : [...DEFAULT_RESPONSE_SCOPE];
}

const querySchema = z
  .object({
    years: z
      .string()
      .refine((v) => yearsChoice(v) !== null, 'Choose a year, a range of years or all')
      .optional(),
  })
  .strict();

/** The plant days a years choice covers, up to today: this year by default, `all` from 2000. */
export function daysOf(
  years: string | undefined,
  today: string,
): { from: string; to: string } | null {
  const year = Number(today.slice(0, 4));
  if (years === undefined) return { from: `${year}-01-01`, to: today };
  const choice = yearsChoice(years);
  if (choice === null) return null;
  if (choice === 'all') return { from: '2000-01-01', to: today };
  const end = choice.to >= year ? today : `${choice.to}-12-31`;
  return { from: `${choice.from}-01-01`, to: end };
}

/**
 * `GET /api/v1/analytics/response-repair?years=` (Bhaven's review rows 10 and 19). Auth as the Work Flow page: a login
 * that reads the figures (`canAnalytics`), else 403. The years read as the figures' `?years=` does.
 */
export function registerResponseRepairRoutes(app: FastifyInstance, pool: Pool): void {
  app.get(
    '/api/v1/analytics/response-repair',
    contract({ query: querySchema }),
    async (request, reply) => {
      const ctx = await requireAuth(pool, request, reply);
      if (!ctx) return;
      if (!canAnalytics(actorOf(ctx))) return forbidden(reply);
      const parsed = querySchema.safeParse(request.query);
      if (!parsed.success) {
        const { status, body } = fieldProblem(parsed.error);
        return reply.code(status).send(body);
      }
      const body = await withTenant(pool, ctx.tenantId, async (tx) => {
        const today = await plantToday(tx, ctx.tenantId);
        const days = daysOf(parsed.data.years, today);
        if (days === null) throw new Error('years were checked by the query schema');
        const { time_zone: timeZone } = await tenantInfo(tx, ctx.tenantId);
        const segments = scopeOf(await setting(tx, ctx.tenantId, RESPONSE_SCOPE_KEY));
        const codes = await machineCodesInSegments(tx, ctx.tenantId, segments);
        const rows = await responseRepairRows(
          tx,
          {
            from: new Date(dayBounds(days.from, timeZone).start),
            to: new Date(dayBounds(days.to, timeZone).end),
            timeZone,
          },
          [...codes.keys()],
          PLANNED_CHANNELS,
        );
        const names = await personNames(tx, ctx.tenantId);
        const coded = rows.map((row) => ({
          ...row,
          code: codes.get(String(row.machine_id)),
          person: row.lead_person_id ? names.get(personCode(String(row.lead_person_id))) : '',
        }));
        return responseRepairReply(coded, { ...days, segments });
      });
      reply.send(body);
    },
  );
}
