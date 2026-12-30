import type { PoolClient } from 'pg';
import type { FloorPersonLog } from '@uptimo/shared';
import {
  plantDay,
  plantTime,
  shiftSummary,
  type ShiftSummary,
  type ShiftWindow,
} from '@uptimo/domain/floor';
import { floorPeople, type FloorPerson } from '../identity/index.js';
import { liveRow, phoneOut, shiftOut, toLogLine } from './live.js';
import {
  installCount,
  linesBetween,
  monthCounts,
  quietMinutes,
  phonesOfPerson,
  type LineRow,
  type PhoneRow,
} from './repo.js';
import { loadRules, shiftsOf, timeZoneOf, type PersonShifts } from './service.js';

const DAY_MS = 24 * 3600_000;
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

interface Day {
  day: string;
  today: boolean;
  start: Date;
  end: Date;
}

function dayOf(asked: string | undefined, now: Date, tz: string): Day {
  const today = plantDay(now, tz);
  const day = asked ?? today;
  const start = plantTime(day, '00:00', tz);
  return { day, today: day === today, start, end: new Date(start.getTime() + DAY_MS) };
}

/** The day's lines and the shift's, from 12 h before the earlier start to the later end. */
function linesOf(
  tx: PoolClient,
  tenantId: string,
  person: FloorPerson,
  span: { d: Day; shift: ShiftWindow | null },
) {
  const { d, shift } = span;
  const from = new Date(
    Math.min(d.start.getTime(), shift?.start.getTime() ?? Infinity) - 12 * 3600_000,
  );
  const to = new Date(Math.max(d.end.getTime(), shift?.end.getTime() ?? 0));
  return linesBetween(tx, tenantId, {
    personIds: [person.id],
    from,
    to,
    heartbeats: true,
    limit: 50_000,
  });
}

/** The day's lines, each with HR's notes about it, and the notes about the day itself. */
async function linesWithNotes(tx: PoolClient, tenantId: string, all: LineRow[], d: Day) {
  const notes = all.filter((l) => l.type === 'note');
  const ids = [...new Set(notes.map((n) => n.authorPersonId).filter((x): x is string => !!x))];
  const authorName = new Map((await floorPeople(tx, tenantId, ids)).map((a) => [a.id, a.name]));
  const noteOut = (n: LineRow) => ({
    id: n.id,
    by: authorName.get(n.authorPersonId ?? '') ?? 'Former staff',
    at: n.at.toISOString(),
    text: n.note ?? '',
  });
  const inDay = (l: LineRow) => l.at >= d.start && l.at < d.end;
  const lines = all
    .filter((l) => l.type !== 'heartbeat' && l.type !== 'note' && inDay(l))
    .map((l) => ({
      id: l.id,
      type: l.type,
      source: l.source,
      at: l.at.toISOString(),
      receivedAt: l.receivedAt.toISOString(),
      delayed: l.delayed,
      data: l.data,
      notes: notes.filter((n) => n.aboutId === l.id).map(noteOut),
    }));
  return { lines, dayNotes: notes.filter((n) => !n.aboutId && inDay(n)).map(noteOut) };
}

function summaryOut(summary: ShiftSummary | null): FloorPersonLog['summary'] {
  if (!summary) return null;
  return {
    ...summary,
    startedAt: iso(summary.startedAt),
    endedAt: iso(summary.endedAt),
    segments: summary.segments.map((s) => ({
      kind: s.kind,
      start: s.start.toISOString(),
      end: s.end.toISOString(),
    })),
  };
}

async function phonesPart(tx: PoolClient, tenantId: string, personId: string) {
  const phones = await phonesOfPerson(tx, tenantId, personId);
  return {
    linked: phones.find((p) => p.status === 'linked') ?? null,
    list: phones.map((p) => ({
      id: p.id,
      model: p.model,
      linkedAt: iso(p.linkedAt),
      unlinkedAt: iso(p.unlinkedAt),
      reason: p.unlinkReason,
    })),
  };
}

/** The linked phone, with the name of whoever made its pair code. */
async function linkedByName(tx: PoolClient, tenantId: string, phone: PhoneRow | null) {
  const out = phoneOut(phone);
  if (!out || !phone?.madeByPersonId) return out;
  const [by] = await floorPeople(tx, tenantId, [phone.madeByPersonId]);
  return { ...out, linkedBy: by?.name ?? null };
}

/**
 * One person's Floor Mode page for a plant-local day: what they are now, the shift as a bar and in figures, every line
 * of the day with HR's notes beside it, the phone and the phones before it, and the last 30 days counted.
 */
export async function personLog(
  tx: PoolClient,
  tenantId: string,
  personId: string,
  ask: { day: string | undefined; now: Date },
): Promise<FloorPersonLog | null> {
  const { now } = ask;
  const [person] = await floorPeople(tx, tenantId, [personId]);
  if (!person) return null;
  const tz = await timeZoneOf(tx, tenantId);
  const rules = await loadRules(tx, tenantId);
  const d = dayOf(ask.day, now, tz);
  // The shift judged for the day: for today the one running now, for a past day the one running at its noon.
  const at = d.today ? now : new Date(Math.min(now.getTime(), d.start.getTime() + DAY_MS / 2));
  const shifts = (await shiftsOf(tx, tenantId, [person], at)).get(person.id);
  const shift = shifts?.current ?? null;
  const all = await linesOf(tx, tenantId, person, { d, shift });
  const phones = await phonesPart(tx, tenantId, person.id);
  const nowShifts: PersonShifts | undefined = d.today
    ? shifts
    : (await shiftsOf(tx, tenantId, [person], now)).get(person.id);
  const past = all.filter((l) => l.at <= now);
  const lastBeat = past.filter((l) => l.type === 'heartbeat').at(-1);
  // only the newest heartbeat: it tells a crash loop is over (as on the live list)
  const nowLines = past.filter((l) => l.type !== 'heartbeat' || l === lastBeat).map(toLogLine);
  const told = await linesWithNotes(tx, tenantId, all, d);
  return {
    person: { id: person.id, name: person.name, cell: person.cell },
    day: d.day,
    timeZone: tz,
    now: liveRow(person, { phone: phones.linked, shifts: nowShifts, lines: nowLines, now, rules }),
    shift: shiftOut(shifts),
    summary: summaryOut(
      shift ? shiftSummary(shift, all.map(toLogLine), now, rules.quietMinutes) : null,
    ),
    ...told,
    phone: await linkedByName(tx, tenantId, phones.linked),
    phones: phones.list,
    installs: await installCount(tx, tenantId, person.id),
    month: await lastMonth(tx, tenantId, person.id, now),
  };
}

async function lastMonth(tx: PoolClient, tenantId: string, personId: string, now: Date) {
  const since = new Date(now.getTime() - 30 * DAY_MS);
  return {
    ...(await monthCounts(tx, tenantId, personId, since)),
    quietMinutes: await quietMinutes(tx, tenantId, personId, { since, now }),
  };
}
