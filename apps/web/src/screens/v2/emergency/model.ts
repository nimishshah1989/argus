import type { Emergency, EmergencyEvent } from '@uptimo/shared';
import type { Sheet } from '@uptimo/shared/xlsx';
import { plantZone } from '../../../offline/cache.js';

/** The words a screen needs; `t` from i18next, kept narrow so the rules are testable without React. */
export type Words = (key: string, values?: Record<string, unknown>) => string;

/** How long the button is held before the alert goes (ADR 0185): long enough that a pocket cannot raise it. */
export const HOLD_MS = 3000;

/** A new key for one press: a retry after a lost reply sends the same key, so the server makes one emergency. */
export function newPressKey(random: () => string = () => crypto.randomUUID()): string {
  return random().replace(/[^A-Za-z0-9_-]/g, '');
}

/** A clock time with seconds, e.g. "08:41:07": the order of seconds matters in an emergency. */
export function clock(iso: string, timeZone: string | undefined = plantZone()): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

/** A day and time for the log, e.g. "16 Dec 08:41". */
export function dayTime(
  iso: string,
  timeZone: string | undefined = plantZone(),
  seconds = false,
): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' as const } : {}),
    hour12: false,
    timeZone,
  }).format(new Date(iso));
}

/** Time since `iso`, short: "34 s", "2 min 10 s", "1 h 5 min". */
export function since(iso: string, now: number): string {
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${s % 60} s`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Seconds from the press to the first response, or null when nobody responded. */
export function responseSeconds(e: Emergency): number | null {
  if (!e.firstResponseAt) return null;
  return Math.round((Date.parse(e.firstResponseAt) - Date.parse(e.raisedAt)) / 1000);
}

/** Where it is: cell and machine as known, else a plain word. */
export function whereOf(e: Pick<Emergency, 'cell' | 'machine'>, t: Words): string {
  const parts = [e.cell, e.machine?.code].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(' · ') : t('emergency.where.unknown');
}

export const kindWord = (kind: Emergency['kind'], t: Words) => t(`emergency.kind.${kind}`);

export const raiserName = (e: Emergency, t: Words) =>
  e.raisedBy.name ?? t('emergency.alert.someone');

/** Who is on the way, by name, in the order they answered. */
export const responderNames = (e: Emergency) => e.responders.map((r) => r.name ?? '?').join(', ');

/**
 * What one open emergency does to this phone: the board turns red without sound; a person alerted and not yet
 * answering gets the full-screen alert and the alarm (until "I'm going" or "Seen"); everyone else signed in sees
 * the red strip, so nobody on the app misses it.
 */
export type Presence = 'none' | 'strip' | 'alert' | 'board';

export function presenceOf(
  e: Emergency,
  ctx: { role: string | undefined; seen: ReadonlySet<string>; raisingHere: boolean },
): Presence {
  if (e.status !== 'open') return 'none';
  if (ctx.role === 'board') return 'board';
  if (ctx.raisingHere) return 'none';
  if (e.me.alerted && !e.me.responded && !ctx.seen.has(e.id)) return 'alert';
  return 'strip';
}

/** The alarm rings while any open emergency still wants this person's answer. */
export const rings = (presences: readonly Presence[]) => presences.includes('alert');

/** The most urgent first: an alert over a strip, then the newest. */
export function byUrgency(
  rows: readonly { e: Emergency; presence: Presence }[],
): { e: Emergency; presence: Presence }[] {
  const rank: Record<Presence, number> = { board: 0, alert: 0, strip: 1, none: 2 };
  return [...rows]
    .filter((row) => row.presence !== 'none')
    .sort(
      (a, b) => rank[a.presence] - rank[b.presence] || b.e.raisedAt.localeCompare(a.e.raisedAt),
    );
}

/** One line of the timeline, in words. */
export function eventLine(event: EmergencyEvent, t: Words): string {
  const who = event.who ?? t('emergency.event.server');
  switch (event.type) {
    case 'alerted':
      return t('emergency.event.alerted', {
        round: event.round ?? 1,
        count: event.told?.length ?? 0,
        withPush: event.withPush ?? 0,
      });
    case 'kind':
      return t('emergency.event.kind', { who, kind: kindWord(event.kind ?? 'unknown', t) });
    case 'rounds_ended':
      return t('emergency.event.rounds_ended', { round: event.round ?? 0 });
    default:
      return t(`emergency.event.${event.type}`, { who });
  }
}

export function outcomeWord(e: Emergency, t: Words): string {
  if (e.status === 'open') return t('emergency.status.open');
  return e.outcome ? t(`emergency.outcome.${e.outcome}`) : '';
}

export function responseWord(e: Emergency, t: Words): string {
  const seconds = responseSeconds(e);
  if (seconds === null) return t('emergency.response.none');
  return t('emergency.response.after', { seconds, name: e.responders[0]?.name ?? '?' });
}

const injuredWord = (e: Emergency, t: Words) =>
  e.injured === null ? '' : t(e.injured ? 'emergency.yes' : 'emergency.no');

/** The log as one Excel sheet: exact times, every column of the table plus who was hurt and the note. */
export function logSheet(
  rows: readonly Emergency[],
  t: Words,
  timeZone: string | undefined = plantZone(),
): Sheet {
  const head = [
    'emergency.col.raised',
    'emergency.col.kind',
    'emergency.col.where',
    'emergency.col.by',
    'emergency.col.response',
    'emergency.col.closed',
    'emergency.col.outcome',
    'emergency.col.injured',
    'emergency.col.note',
  ].map((key) => t(key));
  return {
    name: t('emergency.sheet'),
    rows: [
      head,
      ...rows.map((e) => [
        dayTime(e.raisedAt, timeZone, true),
        kindWord(e.kind, t),
        whereOf(e, t),
        raiserName(e, t),
        responseWord(e, t),
        e.closedAt ? dayTime(e.closedAt, timeZone, true) : '',
        outcomeWord(e, t),
        injuredWord(e, t),
        e.note ?? '',
      ]),
    ],
  };
}
