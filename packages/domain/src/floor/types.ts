/** Floor Mode log types (ADR 0340). */

export interface LogLine {
  type: string;
  /** When it happened (the phone's clock for a phone line). */
  at: Date;
  data: Record<string, unknown>;
  source: 'phone' | 'hr' | 'server';
}

export interface ShiftWindow {
  code: string | null;
  start: Date;
  end: Date;
}

export interface PhoneNow {
  /** When the server last heard from the phone; null if never. */
  lastSeenAt: Date | null;
  lastBattery: number | null;
  lastCharging: boolean | null;
}

export const MIN = 60_000;
/** A shift that started on the phone with no roster entry counts this long. */
export const FLOOR_SHIFT_FALLBACK_HOURS = 12;
/** "Not started" waits this long after the shift's start. */
export const FLOOR_START_GRACE_MIN = 15;
/** A phone that has not reported this long is "Reports late" before it is "Stopped reporting". */
export const FLOOR_DELAYED_MIN = 10;
/** A battery at or below this when last heard reads as "switched off" (flat), not "stopped reporting". */
export const FLOOR_FLAT_BATTERY = 5;
/** Above this, a silent phone is "stopped reporting"; between the two it stays "reports late". */
export const FLOOR_LOW_BATTERY = 15;
/** A "not at work today" tapped up to this long before a shift counts for it. */
export const NOT_AT_WORK_BEFORE_MS = 6 * 3600_000;
