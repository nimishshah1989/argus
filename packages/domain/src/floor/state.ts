import type { LogLine } from './types.js';
import { MIN } from './types.js';

/** What the phone itself believed at a moment, walked from its lines. */
export interface PhoneState {
  shiftOn: boolean;
  shiftStartedAt: Date | null;
  mode: 'floor' | 'break' | 'phone_area';
  modeSince: Date | null;
  breakUntil: Date | null;
  checkedOutAt: Date | null;
  leftWithoutCodeAt: Date | null;
  protectionOff: Map<string, Date>;
  notAtWorkAt: Date | null;
  switchingOffAt: Date | null;
  lastCrashAt: Date | null;
}

const fresh = (): PhoneState => ({
  shiftOn: false,
  shiftStartedAt: null,
  mode: 'floor',
  modeSince: null,
  breakUntil: null,
  checkedOutAt: null,
  leftWithoutCodeAt: null,
  protectionOff: new Map(),
  notAtWorkAt: null,
  switchingOffAt: null,
  lastCrashAt: null,
});

function toFloor(s: PhoneState, at: Date): void {
  s.mode = 'floor';
  s.modeSince = at;
  s.breakUntil = null;
}

function endShift(s: PhoneState): void {
  s.shiftOn = false;
  s.mode = 'floor';
  s.breakUntil = null;
}

/** How each phone line moves the state. */
const STEPS: Record<string, (s: PhoneState, line: LogLine) => void> = {
  shift_started: (s, l) => {
    s.shiftOn = true;
    s.shiftStartedAt ??= l.at;
    toFloor(s, l.at);
    s.checkedOutAt = null;
    s.leftWithoutCodeAt = null;
    s.notAtWorkAt = null;
  },
  break_started: (s, l) => {
    const minutes = typeof l.data.minutes === 'number' ? l.data.minutes : 10;
    s.mode = 'break';
    s.modeSince = l.at;
    s.breakUntil = new Date(l.at.getTime() + minutes * MIN);
  },
  break_ended: (s, l) => toFloor(s, l.at),
  phone_area_left: (s, l) => toFloor(s, l.at),
  phone_area_entered: (s, l) => {
    s.mode = 'phone_area';
    s.modeSince = l.at;
  },
  checked_out: (s, l) => {
    endShift(s);
    s.checkedOutAt = l.at;
  },
  exited_without_code: (s, l) => {
    endShift(s);
    s.leftWithoutCodeAt = l.at;
  },
  not_at_work_today: (s, l) => {
    s.notAtWorkAt = l.at;
  },
  switching_off: (s, l) => {
    s.switchingOffAt = l.at;
  },
};

/** Failed phone-check keys that leave the phone unprotected: lost permissions, or an app that keeps crashing. */
const CHECK_OFF = new Set(['usage_access', 'overlay', 'crash_loop']);

/** A crash loop clears on its own once the phone has reported normally for this long with no new crash. */
const CRASH_QUIET_MS = 10 * MIN;

/** Follows crashes: the phone runs its full check only at shift start, so a recovered app must clear by itself. */
function crashLoop(s: PhoneState, line: LogLine): void {
  const crashed =
    (line.type === 'app_was_off' && line.data.reason === 'crash') ||
    (line.type === 'phone_check' &&
      ((line.data.failed as unknown[] | undefined) ?? []).includes('crash_loop'));
  if (crashed) s.lastCrashAt = line.at;
  else if (
    line.type === 'heartbeat' &&
    s.lastCrashAt &&
    line.at.getTime() - s.lastCrashAt.getTime() >= CRASH_QUIET_MS
  )
    s.protectionOff.delete('crash_loop');
}

/** Protection is a standing state of the phone, so it is followed from before the window too. */
function protection(s: PhoneState, line: LogLine): void {
  if (line.type === 'protection_off') s.protectionOff.set(String(line.data.what), line.at);
  else if (line.type === 'protection_on') s.protectionOff.delete(String(line.data.what));
  else if (line.type !== 'phone_check') return;
  else if (line.data.passed === true) s.protectionOff.clear();
  else
    for (const what of (line.data.failed as unknown[] | undefined) ?? [])
      if (typeof what === 'string' && CHECK_OFF.has(what)) s.protectionOff.set(what, line.at);
}

/** A break the phone never closed ends on its own clock. */
function breakRunsOut(s: PhoneState, until: Date): void {
  if (s.mode === 'break' && s.breakUntil && s.breakUntil <= until) toFloor(s, s.breakUntil);
}

/** The phone's state at `until`, from its lines since `from` (protection from all of them). */
export function walk(lines: readonly LogLine[], from: Date, until: Date): PhoneState {
  const s = fresh();
  for (const line of lines) {
    if (line.source !== 'phone' || line.at > until) continue;
    protection(s, line);
    crashLoop(s, line);
    if (line.at < from) continue;
    if (line.type !== 'break_started') breakRunsOut(s, line.at);
    if (line.type !== 'switching_off') s.switchingOffAt = null;
    STEPS[line.type]?.(s, line);
  }
  breakRunsOut(s, until);
  return s;
}
