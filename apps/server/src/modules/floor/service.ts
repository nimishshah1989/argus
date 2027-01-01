import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { FLOOR_RULES_DEFAULT, floorRulesSchema, type FloorRules } from '@uptimo/shared';
import { pickShift, plantDay, shiftOn, type ShiftWindow } from '@uptimo/domain/floor';
import { floorPeople, tenantInfo, type FloorPerson } from '../identity/index.js';
import { setting, shiftWindows } from '../plant/index.js';
import { fullLeaveDays, plannedShifts } from '../roster/index.js';
import { newSecret } from './codes.js';
import { insertKey, newestKeys, type KeyRow } from './repo.js';

type Tx = PoolClient;

export const RULES_KEY = 'floor.rules';
/** The key before a new one keeps working this long, while phones pull the new one. */
export const OLD_KEY_HOURS = 24;

/** The company's rules: its saved ones over the defaults; a saved value that no longer parses falls back. */
export async function loadRules(tx: Tx, tenantId: string): Promise<FloorRules> {
  const saved = (await setting(tx, tenantId, RULES_KEY)) as Record<string, unknown> | undefined;
  const parsed = floorRulesSchema.safeParse({ ...FLOOR_RULES_DEFAULT, ...(saved ?? {}) });
  return parsed.success ? parsed.data : FLOOR_RULES_DEFAULT;
}

/** The newest key and the one before; makes the first key when the company has none. */
export async function keysOf(tx: Tx, tenantId: string): Promise<KeyRow[]> {
  const keys = await newestKeys(tx, tenantId);
  if (keys.length > 0) return keys;
  return [await insertKey(tx, tenantId, newSecret(), null)];
}

/** Changes whenever the rules or the key change, so a phone knows to pull them again. */
export function configVersion(rules: FloorRules, keyVersion: number): number {
  const digest = createHash('sha256').update(JSON.stringify({ rules, keyVersion })).digest();
  return digest.readUInt32BE(0) & 0x7fffffff;
}

export async function timeZoneOf(tx: Tx, tenantId: string): Promise<string> {
  return (await tenantInfo(tx, tenantId))?.time_zone || 'Asia/Kolkata';
}

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export interface PersonShifts {
  current: ShiftWindow | null;
  next: ShiftWindow | null;
}

/**
 * Each person's shift now and the next one: from the manpower planner where it places them, else from the shift they
 * usually work (the person's default shift on the plant's shift list). Yesterday is read too, for a night shift.
 */
export async function shiftsOf(
  tx: Tx,
  tenantId: string,
  people: readonly FloorPerson[],
  now: Date,
): Promise<Map<string, PersonShifts>> {
  const tz = await timeZoneOf(tx, tenantId);
  const today = plantDay(now, tz);
  const days = [addDays(today, -1), today, addDays(today, 1)];
  const planned = await plannedShifts(tx, tenantId, {
    from: days[0]!,
    to: days[2]!,
    personIds: people.map((p) => p.id),
  });
  // A full day of approved leave is not an unplanned day: no usual shift falls back onto it (ADR 0431).
  const away = await fullLeaveDays(tx, tenantId, {
    from: days[0]!,
    to: days[2]!,
    personIds: people.map((p) => p.id),
  });
  const plant = (await shiftWindows(tx)) as { code: string; starts_at: string; ends_at: string }[];
  const plantByCode = new Map(plant.map((s) => [s.code.toLowerCase(), s]));
  const out = new Map<string, PersonShifts>();
  for (const person of people) {
    const mine = planned.filter((p) => p.personId === person.id);
    const plannedDays = new Set(mine.map((p) => p.day));
    const windows = mine.map((p) => shiftOn(p.day, p, tz));
    const usual = person.defaultShift
      ? plantByCode.get(person.defaultShift.toLowerCase())
      : undefined;
    if (usual)
      for (const day of days)
        if (!plannedDays.has(day) && !away.has(`${person.id}|${day}`))
          windows.push(
            shiftOn(
              day,
              {
                code: usual.code,
                startsAt: usual.starts_at.slice(0, 5),
                endsAt: usual.ends_at.slice(0, 5),
              },
              tz,
            ),
          );
    out.set(person.id, pickShift(windows, now));
  }
  return out;
}

export async function personOf(
  tx: Tx,
  tenantId: string,
  personId: string,
): Promise<FloorPerson | null> {
  return (await floorPeople(tx, tenantId, [personId]))[0] ?? null;
}
