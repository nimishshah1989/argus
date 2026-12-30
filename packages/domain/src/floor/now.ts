import type { FloorStatus } from '@uptimo/shared';
import { walk, type PhoneState } from './state.js';
import {
  FLOOR_DELAYED_MIN,
  FLOOR_FLAT_BATTERY,
  FLOOR_LOW_BATTERY,
  FLOOR_SHIFT_FALLBACK_HOURS,
  FLOOR_START_GRACE_MIN,
  MIN,
  NOT_AT_WORK_BEFORE_MS,
  type LogLine,
  type PhoneNow,
  type ShiftWindow,
} from './types.js';

export interface FloorNowInput {
  now: Date;
  /** The person's shift that is running or comes next today; null when none is known. */
  shift: ShiftWindow | null;
  /** Null when the person has no linked phone. */
  phone: PhoneNow | null;
  /** The person's phone lines from at least 12 h before the shift began, oldest first. */
  lines: readonly LogLine[];
  quietMinutes: number;
}

export interface FloorNow {
  status: FloorStatus;
  /** When this status began, when known. */
  since: Date | null;
  /** A break's planned end, a missing protection, the battery when last heard. */
  detail: {
    breakUntil?: Date;
    protection?: string[];
    battery?: number | null;
    charging?: boolean | null;
  };
}

const ends = (l: LogLine) => l.type === 'checked_out' || l.type === 'exited_without_code';

/** The shift a person is judged against now: the rostered one, or, with none, the one the phone started (for 12 h). */
export function workingWindow(
  input: Pick<FloorNowInput, 'now' | 'shift' | 'lines'>,
): ShiftWindow | null {
  const { now, shift, lines } = input;
  if (shift && now >= shift.start && now < shift.end) return shift;
  const phone = lines.filter((l) => l.source === 'phone' && l.at <= now);
  const lastStart = [...phone].reverse().find((l) => l.type === 'shift_started');
  if (!lastStart) return null;
  const end = new Date(lastStart.at.getTime() + FLOOR_SHIFT_FALLBACK_HOURS * 3600_000);
  if (now >= end || phone.some((l) => l.at > lastStart.at && ends(l))) return null;
  return { code: null, start: lastStart.at, end };
}

type Battery = FloorNow['detail'];

function offShift(input: FloorNowInput, battery: Battery): FloorNow {
  const { now, shift } = input;
  const s = walk(input.lines, new Date(now.getTime() - 18 * 3600_000), now);
  if (s.notAtWorkAt) return { status: 'not_at_work', since: s.notAtWorkAt, detail: {} };
  const out = s.checkedOutAt && shift && now >= shift.end && s.checkedOutAt >= shift.start;
  if (out) return { status: 'checked_out', since: s.checkedOutAt, detail: {} };
  return { status: 'off_shift', since: null, detail: battery };
}

function notYet(window: ShiftWindow, now: Date, battery: Battery): FloorNow {
  const late = (now.getTime() - window.start.getTime()) / MIN >= FLOOR_START_GRACE_MIN;
  return { status: late ? 'not_started' : 'waiting', since: window.start, detail: battery };
}

/** A phone that has gone silent: flat, reporting late, or stopped reporting. Null while it reports. */
function silence(input: FloorNowInput, s: PhoneState, battery: Battery): FloorNow | null {
  const { phone, now } = input;
  const lastSeen = phone!.lastSeenAt;
  const silentMin = lastSeen ? (now.getTime() - lastSeen.getTime()) / MIN : Infinity;
  if (silentMin < Math.min(FLOOR_DELAYED_MIN, input.quietMinutes)) return null;
  const level = phone!.lastBattery;
  const charging = phone!.lastCharging === true;
  const flat =
    s.switchingOffAt !== null || (level !== null && level <= FLOOR_FLAT_BATTERY && !charging);
  if (flat) return { status: 'switched_off', since: s.switchingOffAt ?? lastSeen, detail: battery };
  const low = level !== null && level <= FLOOR_LOW_BATTERY && !charging;
  const quiet = silentMin >= input.quietMinutes && !low;
  return { status: quiet ? 'quiet' : 'delayed', since: lastSeen, detail: battery };
}

function working(s: PhoneState, battery: Battery): FloorNow {
  if (s.mode === 'break')
    return {
      status: 'on_break',
      since: s.modeSince,
      detail: { breakUntil: s.breakUntil ?? undefined },
    };
  if (s.mode === 'phone_area') return { status: 'phone_area', since: s.modeSince, detail: {} };
  return { status: 'on_floor', since: s.modeSince ?? s.shiftStartedAt, detail: battery };
}

function protectionOff(s: PhoneState): FloorNow | null {
  if (s.protectionOff.size === 0) return null;
  const since = [...s.protectionOff.values()].sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
  return {
    status: 'protection_off',
    since,
    detail: { protection: [...s.protectionOff.keys()].sort() },
  };
}

/** A shift that ended for the day: not at work, left without the code, or checked out. */
function ended(s: PhoneState, window: ShiftWindow): FloorNow | null {
  if (s.notAtWorkAt && !s.shiftOn)
    return { status: 'not_at_work', since: s.notAtWorkAt, detail: {} };
  if (s.leftWithoutCodeAt && s.leftWithoutCodeAt >= window.start)
    return { status: 'left_without_code', since: s.leftWithoutCodeAt, detail: {} };
  if (s.checkedOutAt && s.checkedOutAt >= window.start)
    return { status: 'checked_out', since: s.checkedOutAt, detail: {} };
  return null;
}

/** What the HR screen shows for one person now. */
export function floorNow(input: FloorNowInput): FloorNow {
  const { now, phone } = input;
  if (!phone) return { status: 'no_phone', since: null, detail: {} };
  const battery = { battery: phone.lastBattery, charging: phone.lastCharging };
  const window = workingWindow(input);
  if (!window) return offShift(input, battery);
  const s = walk(input.lines, new Date(window.start.getTime() - NOT_AT_WORK_BEFORE_MS), now);
  const done = ended(s, window);
  if (done) return done;
  const heard = phone.lastSeenAt !== null && phone.lastSeenAt >= window.start;
  if (!s.shiftOn && !heard) return notYet(window, now, battery);
  const flagged = silence(input, s, battery) ?? protectionOff(s);
  if (flagged) return flagged;
  return s.shiftOn ? working(s, battery) : notYet(window, now, battery);
}

/** Problems that send an alert, given the plant's switches. */
export function alertable(
  status: FloorStatus,
  rules: { alertLeftWithoutCode: boolean; alertProtectionOff: boolean; alertQuiet: boolean },
): boolean {
  if (status === 'left_without_code') return rules.alertLeftWithoutCode;
  if (status === 'protection_off') return rules.alertProtectionOff;
  if (status === 'quiet') return rules.alertQuiet;
  return false;
}
