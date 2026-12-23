import type { RaiseTicketBody } from '../../api.js';
import { isMine, type Who } from '../../data/index.js';

/**
 * A floor report held on the phone while it is being sent. When the sign-in has ended, the send is answered 401 and
 * the page leaves for sign-in before anything is saved; this copy brings the report back afterwards, for the same
 * login and person only (floor phones are shared). It is never sent by itself: the person checks it and taps Send.
 */
const KEY = 'uptimo_kept_report';

/** A report older than this is not brought back: the breakdown has most likely been reported another way. */
export const KEPT_FOR_MS = 2 * 60 * 60 * 1000;

export interface KeptReport {
  who: Who;
  /** The raise body exactly as it was sent. */
  body: RaiseTicketBody;
  /** The Idempotency-Key of that send: sending the same body again can never make a second ticket. */
  key: string;
  /** When it was sent, epoch ms. */
  at: number;
}

export function keepReport(report: KeptReport): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(report));
  } catch {
    // Storage blocked: the report is lost on a 401 as before, nothing else changes.
  }
}

export function forgetKeptReport(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing kept.
  }
}

function readKept(): KeptReport | null {
  try {
    const raw = localStorage.getItem(KEY);
    const kept = raw ? (JSON.parse(raw) as Partial<KeptReport>) : null;
    const whole = kept?.who && kept.body?.machineId && kept.key && typeof kept.at === 'number';
    return whole ? (kept as KeptReport) : null;
  } catch {
    return null;
  }
}

/** The kept report, only for the same login and person who sent it, and only while it is fresh. */
export function keptReportFor(now: Who | null, nowMs: number): KeptReport | null {
  const kept = readKept();
  if (!kept) return null;
  const fresh = nowMs - kept.at >= 0 && nowMs - kept.at < KEPT_FOR_MS;
  return fresh && isMine(kept.who, now) ? kept : null;
}

/** Whether any fresh report is kept on this phone, whoever sent it: a reload must not land on top of it. */
export function anyKeptReport(nowMs: number): boolean {
  const kept = readKept();
  return kept !== null && nowMs - kept.at >= 0 && nowMs - kept.at < KEPT_FOR_MS;
}

/** The key for this send: the kept one when the body is the very same, else a new one (a changed body is a new request). */
export function keyFor(
  kept: KeptReport | null,
  body: RaiseTicketBody,
  fresh: () => string,
): string {
  return kept && sameBody(kept.body, body) ? kept.key : fresh();
}

function sameBody(a: RaiseTicketBody, b: RaiseTicketBody): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof RaiseTicketBody>;
  return [...keys].every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

/** A refusal other than "signed out" is final for this report, so the kept copy goes. */
export function refusalEndsKeeping(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status !== 401;
}
