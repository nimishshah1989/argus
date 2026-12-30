import {
  FLOOR_PROBLEMS,
  type FloorLine,
  type FloorLive,
  type FloorLivePerson,
  type FloorPersonLog,
  type FloorStatus,
} from '@uptimo/shared';

/** Floor phones (ADR 0340, S76-S80): what the pages say, worked out from the server's replies. Pure. */
export const FLOOR_PHONES_PATH = '/analytics/floor-phones';
export const personPath = (id: string, day?: string) =>
  `${FLOOR_PHONES_PATH}/people/${encodeURIComponent(id)}${day ? `?day=${day}` : ''}`;
export const linkPath = (id: string) =>
  `${FLOOR_PHONES_PATH}/people/${encodeURIComponent(id)}/link`;
export const RULES_PATH = `${FLOOR_PHONES_PATH}/rules`;
export const SCREENS_PATH = `${FLOOR_PHONES_PATH}/screens`;
/** The full-screen code page a code screen shows at the gate (not under /floor: no SOS button, no session there). */
export const CODES_PATH = '/gate-codes';

export type Words = (key: string, values?: Record<string, string | number>) => string;

/** `HH:MM` in the plant's time zone. */
export function clock(at: string | null, timeZone: string): string {
  if (!at) return '–';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(at));
}

/** `29 Dec` in the plant's time zone. */
export function dayMonth(at: string | null, timeZone: string): string {
  if (!at) return '–';
  return new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short' }).format(
    new Date(at),
  );
}

/** `Mon 29 Dec` for a plant day `YYYY-MM-DD`. */
export function dayName(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(new Date(`${day}T12:00:00Z`))
    .replace(',', '');
}

export function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

/** The pill tint each status wears: red only for a loss, amber to look at, blue break, purple phone area. */
export function statusTone(status: FloorStatus): string {
  if (status === 'left_without_code' || status === 'protection_off') return 'v2-pill-loss';
  if (status === 'quiet' || status === 'not_started') return 'v2-pill-risk';
  if (status === 'on_floor') return 'v2-pill-gain';
  if (status === 'on_break') return 'v2-pill-plan';
  if (status === 'phone_area') return 'v2-pill-decide';
  return 'v2-pill-neutral';
}

export function statusWord(
  p: Pick<FloorLivePerson, 'status' | 'breakUntil'>,
  now: string,
  t: Words,
): string {
  if (p.status === 'on_break' && p.breakUntil) {
    const minutes = Math.max(0, Math.ceil((Date.parse(p.breakUntil) - Date.parse(now)) / 60_000));
    return t('fphone.status.on_break_left', { minutes });
  }
  return t(`fphone.status.${p.status}`);
}

export const isProblem = (status: FloorStatus) => FLOOR_PROBLEMS.includes(status);

export interface Tile {
  id: string;
  value: number;
  look?: boolean;
}

/** The six counts across the top of S76. */
export function tiles(live: FloorLive): Tile[] {
  const n = (s: FloorStatus) => live.counts[s] ?? 0;
  return [
    { id: 'look', value: FLOOR_PROBLEMS.reduce((sum, s) => sum + n(s), 0), look: true },
    { id: 'floor', value: n('on_floor') },
    { id: 'break', value: n('on_break') },
    { id: 'area', value: n('phone_area') },
    { id: 'away', value: n('not_at_work') },
    { id: 'noPhone', value: live.noPhone },
  ];
}

const battery = (p: FloorLivePerson, t: Words) =>
  p.battery === null ? t('fphone.unknown') : `${p.battery}%`;

/** A phone left unprotected: by a lost permission, or by an app that keeps crashing. */
function protectionLines(p: FloorLivePerson, time: string, t: Words): [string, string] {
  const first = p.protection.includes('crash_loop')
    ? t('fphone.look.crash', { time })
    : t('fphone.look.off', { time, what: protectionWords(p, t) });
  return [first, t('fphone.look.off.why')];
}

function protectionWords(p: FloorLivePerson, t: Words): string {
  return p.protection.map((what) => t(`fphone.protect.${what}`)).join(', ') || t('fphone.unknown');
}

/** The two lines of a "Need a look" card: what happened, and the plain facts beside it. */
export function problemLines(
  p: FloorLivePerson,
  live: Pick<FloorLive, 'timeZone'>,
  t: Words,
): [string, string] {
  const tz = live.timeZone;
  const time = clock(p.since, tz);
  if (p.status === 'quiet') {
    const charging = p.charging ? t('fphone.charging') : t('fphone.notCharging');
    return [
      t('fphone.look.quiet', { time }),
      t('fphone.look.quiet.why', { battery: battery(p, t), charging }),
    ];
  }
  if (p.status === 'left_without_code')
    return [
      t('fphone.look.left', { time }),
      t('fphone.look.left.why', { time, end: clock(p.shift?.end ?? null, tz) }),
    ];
  if (p.status === 'protection_off') return protectionLines(p, time, t);
  const when = p.lastHeard ? `${dayMonth(p.lastHeard, tz)} ${clock(p.lastHeard, tz)}` : null;
  return [
    t('fphone.look.notStarted', { start: clock(p.shift?.start ?? null, tz) }),
    when ? t('fphone.look.notStarted.why', { when }) : t('fphone.look.neverHeard'),
  ];
}

export function shiftWord(shift: FloorLivePerson['shift'], tz: string, t: Words): string {
  if (!shift) return '';
  return t('fphone.shift', {
    code: shift.code ?? '',
    start: clock(shift.start, tz),
    end: clock(shift.end, tz),
  });
}

/** The shift most people on the page are on, for the line under the title. */
export function mainShift(people: readonly FloorLivePerson[]): FloorLivePerson['shift'] {
  const seen = new Map<string, { shift: FloorLivePerson['shift']; n: number }>();
  for (const p of people) {
    if (!p.shift) continue;
    const key = `${p.shift.code}:${p.shift.start}`;
    seen.set(key, { shift: p.shift, n: (seen.get(key)?.n ?? 0) + 1 });
  }
  return [...seen.values()].sort((a, b) => b.n - a.n)[0]?.shift ?? null;
}

export interface Filters {
  shift: string;
  cell: string;
}

export function filterPeople(people: readonly FloorLivePerson[], f: Filters): FloorLivePerson[] {
  return people.filter(
    (p) =>
      (!f.shift || (p.shift?.code ?? '') === f.shift) && (!f.cell || (p.cell ?? '') === f.cell),
  );
}

export const choices = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );

/** A reply's last heard is "no signal?" when the phone reports late but not yet quiet. */
export const maybeNoSignal = (p: FloorLivePerson) => p.status === 'delayed';

export interface BarPart {
  kind: string;
  /** Share of the shift, 0-100. */
  from: number;
  width: number;
}

/** The coloured bar of S77: each segment as a share of the whole shift; what is left after now is "not yet". */
export function barParts(log: Pick<FloorPersonLog, 'shift' | 'summary'>): BarPart[] {
  if (!log.shift || !log.summary) return [];
  const start = Date.parse(log.shift.start);
  const span = Date.parse(log.shift.end) - start;
  if (span <= 0) return [];
  const pct = (at: string) => Math.min(100, Math.max(0, ((Date.parse(at) - start) / span) * 100));
  return log.summary.segments
    .filter((s) => s.kind !== 'off')
    .map((s) => ({ kind: s.kind, from: pct(s.start), width: pct(s.end) - pct(s.start) }))
    .filter((p) => p.width > 0);
}

const num = (v: unknown) => (typeof v === 'number' ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : null);

function howWord(how: unknown, t: Words): string {
  return t(`fphone.how.${str(how) ?? 'tap'}`);
}

type LineWord = (d: Record<string, unknown>, t: Words) => string;

const LINE_WORDS: Record<string, LineWord> = {
  heartbeat: (d, t) =>
    t('fphone.line.heartbeat', { battery: num(d.battery) === null ? '–' : `${d.battery}%` }),
  shift_started: (d, t) => t('fphone.line.shift_started', { how: howWord(d.how, t) }),
  phone_check: (d, t) =>
    d.passed
      ? t('fphone.line.phone_check.ok', { android: str(d.android) ?? '–' })
      : t('fphone.line.phone_check.bad', {
          failed: (d.failed as string[] | undefined)?.join(', ') ?? '–',
        }),
  break_started: (d, t) => t('fphone.line.break_started', { minutes: num(d.minutes) ?? '–' }),
  break_ended: (d, t) =>
    d.how === 'timeout'
      ? t('fphone.line.break_ended.timeout')
      : t('fphone.line.break_ended', { how: howWord(d.how, t) }),
  protection_off: (d, t) =>
    t('fphone.line.protection_off', { what: t(`fphone.protect.${str(d.what) ?? 'overlay'}`) }),
  protection_on: (d, t) =>
    t('fphone.line.protection_on', { what: t(`fphone.protect.${str(d.what) ?? 'overlay'}`) }),
  app_was_off: (d, t) =>
    t('fphone.line.app_was_off', {
      minutes: Math.round((num(d.seconds) ?? 0) / 60),
      reason: t(`fphone.reason.${str(d.reason) ?? 'unknown'}`),
    }),
  media_saved: (d, t) =>
    t('fphone.line.media_saved', {
      kind: t(`fphone.media.${str(d.kind) ?? 'picture'}`),
      mode: t(`fphone.mode.${str(d.mode) ?? 'blocking'}`),
    }),
  phone_linked: (d, t) => t('fphone.line.phone_linked', { model: str(d.model) ?? '–' }),
  alert_sent: (d, t) => t('fphone.line.alert_sent', { count: num(d.told) ?? 0 }),
};

/** A log line in plain words. No line ever names an app: the phone sends none. */
export function lineWord(line: Pick<FloorLine, 'type' | 'data'>, t: Words): string {
  const word = LINE_WORDS[line.type];
  if (word) return word(line.data, t);
  const key = `fphone.line.${line.type}`;
  const text = t(key);
  return text === key ? t('fphone.line.other') : text;
}

/** Lines HR should notice on the person's day: a saved picture while blocked, protection off, leaving without code. */
export function flagged(line: Pick<FloorLine, 'type' | 'data'>): boolean {
  if (line.type === 'media_saved') return line.data.mode === 'blocking';
  return ['protection_off', 'exited_without_code', 'camera_lock_screen', 'app_was_off'].includes(
    line.type,
  );
}

/** The Excel file name and address for a period (and one person). */
export function exportPath(from: string, to: string, personId?: string): string {
  const q = new URLSearchParams({ from, to, ...(personId ? { personId } : {}) });
  return `/api/v1/floor/export?${q.toString()}`;
}

export function monthStart(day: string): string {
  return `${day.slice(0, 8)}01`;
}

/** Seconds as `9:41`. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A pair code typed in fours: `K7Q2 M9XA 4TRB`. */
export const spacedCode = (code: string) => code.replace(/(.{4})(?=.)/g, '$1 ');

/** Dotted version numbers, compared part by part ("0.4.10" is newer than "0.4.9"); -1, 0 or 1. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  return 0;
}

/** The newest app version among the linked phones, so older builds stand out. */
export function newestVersion(versions: (string | null)[]): string | null {
  let best: string | null = null;
  for (const v of versions) if (v && (best === null || compareVersions(v, best) > 0)) best = v;
  return best;
}

/** True when a phone runs an older app than the newest one seen in the plant. */
export function isOlder(version: string | null, newest: string | null): boolean {
  return !!version && !!newest && compareVersions(version, newest) < 0;
}
