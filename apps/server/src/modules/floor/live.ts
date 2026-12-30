import type { PoolClient } from 'pg';
import { FLOOR_STATUSES, type FloorLivePerson, type FloorRules } from '@uptimo/shared';
import { floorNow, type LogLine } from '@uptimo/domain/floor';
import { floorPeople, type FloorPerson } from '../identity/index.js';
import { linesBetween, linkedPhones, type LineRow, type PhoneRow } from './repo.js';
import { shiftsOf, type PersonShifts } from './service.js';

/** How far back the live page reads a phone's lines: a night shift that began yesterday, and its protection state. */
const LIVE_LOOKBACK_H = 36;
const LIVE_LINES_MAX = 100_000;

export const toLogLine = (l: LineRow): LogLine => ({
  type: l.type,
  at: l.at,
  data: l.data,
  source: l.source,
});

/** A production person with no linked phone: listed so HR can link one. */
export interface NoPhone {
  personId: string;
  name: string;
  cell: string | null;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export interface LiveInput {
  phone: PhoneRow | null;
  shifts: PersonShifts | undefined;
  lines: readonly LogLine[];
  now: Date;
  rules: FloorRules;
}

export function phoneOut(phone: PhoneRow | null): FloorLivePerson['phone'] {
  if (!phone) return null;
  return {
    id: phone.id,
    model: phone.model,
    android: phone.android,
    appVersion: phone.appVersion,
    linkedAt: iso(phone.linkedAt),
    clockOffsetS: phone.clockOffsetS,
  };
}

export function shiftOut(shifts: PersonShifts | undefined): FloorLivePerson['shift'] {
  const shift = shifts?.current;
  return shift
    ? { code: shift.code, start: shift.start.toISOString(), end: shift.end.toISOString() }
    : null;
}

export function liveRow(person: FloorPerson, input: LiveInput): FloorLivePerson {
  const { phone } = input;
  const state = floorNow({
    now: input.now,
    shift: input.shifts?.current ?? null,
    phone: phone
      ? {
          lastSeenAt: phone.lastSeenAt,
          lastBattery: phone.lastBattery,
          lastCharging: phone.lastCharging,
        }
      : null,
    lines: input.lines,
    quietMinutes: input.rules.quietMinutes,
  });
  return {
    personId: person.id,
    name: person.name,
    cell: person.cell,
    status: state.status,
    since: iso(state.since),
    lastHeard: iso(phone?.lastSeenAt),
    battery: phone?.lastBattery ?? null,
    charging: phone?.lastCharging ?? null,
    breakUntil: iso(state.detail.breakUntil),
    protection: state.detail.protection ?? [],
    shift: shiftOut(input.shifts),
    phone: phoneOut(phone),
  };
}

const ORDER = new Map(FLOOR_STATUSES.map((s, i) => [s, i]));

/** Problems first, then by cell and name. */
export function sortLive(rows: FloorLivePerson[]): FloorLivePerson[] {
  return rows.sort(
    (a, b) =>
      (ORDER.get(a.status) ?? 99) - (ORDER.get(b.status) ?? 99) ||
      (a.cell ?? '~').localeCompare(b.cell ?? '~', undefined, { numeric: true }) ||
      a.name.localeCompare(b.name),
  );
}

/** Everyone with a linked phone, as the live page and the alert job see them now. */
export async function livePeople(
  tx: PoolClient,
  tenantId: string,
  now: Date,
  rules: FloorRules,
): Promise<{ rows: FloorLivePerson[]; noPhone: number; noPhonePeople: NoPhone[] }> {
  const phones = await linkedPhones(tx, tenantId);
  const everyone = await floorPeople(tx, tenantId);
  const byPhone = new Map(phones.map((p) => [p.personId!, p]));
  const people = everyone.filter((p) => byPhone.has(p.id));
  const shifts = await shiftsOf(tx, tenantId, people, now);
  const lines = await linesBetween(tx, tenantId, {
    personIds: people.map((p) => p.id),
    from: new Date(now.getTime() - LIVE_LOOKBACK_H * 3600_000),
    to: new Date(now.getTime() + 60_000),
    heartbeats: 'newest',
    limit: LIVE_LINES_MAX,
  });
  const byPerson = new Map<string, LogLine[]>();
  for (const l of lines) {
    const list = byPerson.get(l.personId) ?? [];
    list.push(toLogLine(l));
    byPerson.set(l.personId, list);
  }
  const rows = people.map((p) =>
    liveRow(p, {
      phone: byPhone.get(p.id) ?? null,
      shifts: shifts.get(p.id),
      lines: byPerson.get(p.id) ?? [],
      now,
      rules,
    }),
  );
  // Workers without a phone are counted, not listed: production people the plant has not linked yet.
  const unlinked = everyone
    .filter((p) => p.team === 'production' && p.active && !byPhone.has(p.id))
    .map((p) => ({ personId: p.id, name: p.name, cell: p.cell }));
  return { rows: sortLive(rows), noPhone: unlinked.length, noPhonePeople: unlinked };
}
