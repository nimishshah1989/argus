import { walk, type PhoneState } from './state.js';
import { MIN, NOT_AT_WORK_BEFORE_MS, type LogLine, type ShiftWindow } from './types.js';

export type SegmentKind = 'floor' | 'break' | 'phone_area' | 'quiet' | 'protection_off' | 'off';

export interface Segment {
  kind: SegmentKind;
  start: Date;
  end: Date;
}

export interface ShiftSummary {
  startedAt: Date | null;
  startedHow: string | null;
  endedAt: Date | null;
  /** exit_code, or `without_code` when the shift was ended without the exit code. */
  endedHow: string | null;
  breaks: number;
  breakMinutes: number;
  phoneAreaVisits: number;
  phoneAreaMinutes: number;
  /** Time inside the shift with no line from the phone for longer than `quietMinutes`. */
  quietMinutes: number;
  quietGaps: number;
  protectionOffMinutes: number;
  leftWithoutCode: boolean;
  notAtWork: boolean;
  segments: Segment[];
}

const minutesOf = (segments: Segment[], kind: SegmentKind) =>
  Math.round(
    segments
      .filter((s) => s.kind === kind)
      .reduce((n, s) => n + (s.end.getTime() - s.start.getTime()), 0) / MIN,
  );

function push(list: Segment[], seg: Segment): void {
  if (seg.end <= seg.start) return;
  const last = list.at(-1);
  if (last && last.kind === seg.kind && last.end.getTime() === seg.start.getTime())
    last.end = seg.end;
  else list.push({ ...seg });
}

function kindOf(s: PhoneState): SegmentKind {
  if (!s.shiftOn) return 'off';
  if (s.protectionOff.size > 0) return 'protection_off';
  if (s.mode === 'break') return 'break';
  return s.mode === 'phone_area' ? 'phone_area' : 'floor';
}

/** The bar from the phone's state between each pair of its lines. */
function baseBar(window: ShiftWindow, lines: readonly LogLine[], marks: Date[]): Segment[] {
  const base: Segment[] = [];
  for (let i = 0; i < marks.length - 1; i++) {
    const a = marks[i]!;
    const b = marks[i + 1]!;
    if (b <= a) continue;
    const s = walk(lines, window.start, a);
    const kind = kindOf(s);
    // A break that runs out between two lines ends at its own time.
    if (kind === 'break' && s.breakUntil && s.breakUntil < b) {
      push(base, { kind: 'break', start: a, end: s.breakUntil });
      push(base, { kind: 'floor', start: s.breakUntil, end: b });
    } else push(base, { kind, start: a, end: b });
  }
  return base;
}

/** Gaps between two phone lines (or since the last one) longer than `quietMinutes`, while the shift was on. */
function quietGaps(times: Date[], from: Date | null, stop: Date, quietMinutes: number): Segment[] {
  if (!from) return [];
  const points = [...times.filter((t) => t >= from && t <= stop), stop];
  const gaps: Segment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (b.getTime() - a.getTime() > quietMinutes * MIN)
      gaps.push({ kind: 'quiet', start: a, end: b });
  }
  return gaps;
}

/** Lays the quiet gaps over the base bar: inside a gap, quiet wins. */
function overlay(base: Segment[], gaps: Segment[]): Segment[] {
  if (gaps.length === 0) return base;
  const out: Segment[] = [];
  for (const seg of base) {
    let cursor = seg.start;
    for (const gap of gaps) {
      if (gap.end <= cursor || gap.start >= seg.end) continue;
      if (gap.start > cursor) push(out, { kind: seg.kind, start: cursor, end: gap.start });
      const gEnd = gap.end < seg.end ? gap.end : seg.end;
      push(out, { kind: 'quiet', start: gap.start > cursor ? gap.start : cursor, end: gEnd });
      cursor = gEnd;
    }
    if (cursor < seg.end) push(out, { kind: seg.kind, start: cursor, end: seg.end });
  }
  return out;
}

function heads(window: ShiftWindow, lines: readonly LogLine[], phone: LogLine[], until: Date) {
  const first = phone.find((l) => l.type === 'shift_started');
  const end = phone.find((l) => l.type === 'checked_out' || l.type === 'exited_without_code');
  const before = new Date(window.start.getTime() - NOT_AT_WORK_BEFORE_MS);
  return {
    startedAt: first?.at ?? null,
    startedHow: first ? String(first.data.how ?? 'tap') : null,
    endedAt: end?.at ?? null,
    endedHow: end ? (end.type === 'checked_out' ? 'exit_code' : 'without_code') : null,
    breaks: phone.filter((l) => l.type === 'break_started').length,
    phoneAreaVisits: phone.filter((l) => l.type === 'phone_area_entered').length,
    leftWithoutCode: phone.some((l) => l.type === 'exited_without_code'),
    notAtWork: lines.some(
      (l) =>
        l.source === 'phone' && l.type === 'not_at_work_today' && l.at >= before && l.at <= until,
    ),
  };
}

/**
 * A shift told from its lines: when it started and ended and how, breaks, the phone area, time not reporting and
 * time with protection off, and the coloured bar. Only the part up to `now` is told.
 */
export function shiftSummary(
  window: ShiftWindow,
  lines: readonly LogLine[],
  now: Date,
  quietMinutes: number,
): ShiftSummary {
  const until = new Date(Math.min(now.getTime(), window.end.getTime()));
  const phone = lines.filter((l) => l.source === 'phone' && l.at >= window.start && l.at <= until);
  const h = heads(window, lines, phone, until);
  if (until <= window.start)
    return {
      ...h,
      breakMinutes: 0,
      phoneAreaMinutes: 0,
      quietMinutes: 0,
      quietGaps: 0,
      protectionOffMinutes: 0,
      segments: [],
    };
  const base = baseBar(window, lines, [window.start, ...phone.map((l) => l.at), until]);
  const gaps = quietGaps(
    phone.map((l) => l.at),
    h.startedAt,
    h.endedAt ?? until,
    quietMinutes,
  );
  const segments = overlay(base, gaps);
  return {
    ...h,
    breakMinutes: minutesOf(segments, 'break'),
    phoneAreaMinutes: minutesOf(segments, 'phone_area'),
    quietMinutes: minutesOf(segments, 'quiet'),
    quietGaps: gaps.length,
    protectionOffMinutes: minutesOf(segments, 'protection_off'),
    segments,
  };
}
