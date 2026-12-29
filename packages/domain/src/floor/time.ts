import type { ShiftWindow } from './types.js';

/** Minutes the zone is ahead of UTC at a moment (Asia/Kolkata: 330). */
function offsetMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const local = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour') % 24, n('minute'));
  return Math.round((local - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** The UTC moment of a plant-local day and `HH:MM`. */
export function plantTime(day: string, hhmm: string, timeZone: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const guess = new Date(`${day}T00:00:00Z`).getTime() + ((h ?? 0) * 60 + (m ?? 0)) * 60_000;
  const first = guess - offsetMinutes(new Date(guess), timeZone) * 60_000;
  return new Date(guess - offsetMinutes(new Date(first), timeZone) * 60_000);
}

/** The plant-local calendar day of a moment. */
export function plantDay(at: Date, timeZone: string): string {
  return new Date(at.getTime() + offsetMinutes(at, timeZone) * 60_000).toISOString().slice(0, 10);
}

export interface ShiftTimes {
  code: string | null;
  /** `HH:MM`, plant-local; an end at or before the start is on the next day. */
  startsAt: string;
  endsAt: string;
}

/** A shift on a plant-local day. */
export function shiftOn(day: string, shift: ShiftTimes, timeZone: string): ShiftWindow {
  const start = plantTime(day, shift.startsAt, timeZone);
  let end = plantTime(day, shift.endsAt, timeZone);
  if (end <= start) end = new Date(end.getTime() + 24 * 3600_000);
  return { code: shift.code, start, end };
}

/**
 * Of a person's shifts on the days around now, the one running now, else the next to start within `aheadHours`, else
 * the last one that ended in the past 6 h (so a checked-out person still shows); `next` starts after `current`.
 */
export function pickShift(
  windows: readonly ShiftWindow[],
  now: Date,
  aheadHours = 2,
): { current: ShiftWindow | null; next: ShiftWindow | null } {
  const sorted = [...windows].sort((a, b) => a.start.getTime() - b.start.getTime());
  const running = sorted.find((w) => w.start <= now && now < w.end);
  const ahead = aheadHours * 3600_000;
  const soon = sorted.find((w) => w.start > now && w.start.getTime() - now.getTime() <= ahead);
  const ended = [...sorted]
    .reverse()
    .find((w) => w.end <= now && now.getTime() - w.end.getTime() < 6 * 3600_000);
  const current = running ?? soon ?? ended ?? null;
  const next = sorted.find((w) => w.start > (current?.start ?? now)) ?? null;
  return { current, next };
}
