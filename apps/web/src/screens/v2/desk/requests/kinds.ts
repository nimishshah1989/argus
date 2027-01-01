import type { FormSheetProps } from '../../../../ui/v2/crud-model.js';

/**
 * "My requests" (Nimish 1 Jan: leave, travel and expenses are one thing): every kind a person can ask for shows as
 * the same row in one list, and starts from one "New request" button. Each kind brings a source in this shape; the
 * page knows nothing else about it.
 */

/** My requests on the Desk, and the same page on the Floor for someone with a login of their own. */
export const REQUESTS_PATH = '/desk/requests';
export const FLOOR_REQUESTS_PATH = '/floor/requests';
/** `?show=waiting`: only what waits for the reader's signature, opened from the Actions board. */
export const WAITING_VIEW = 'waiting';
export const WAITING_PATH = `${REQUESTS_PATH}?show=${WAITING_VIEW}`;

export type RequestKindKey = 'leave' | 'travel' | 'expense';
export type RequestStatus = 'draft' | 'waiting' | 'approved' | 'refused' | 'cancelled';

export interface RequestRow {
  kind: RequestKindKey;
  id: string;
  personName: string;
  /** What it is: "Casual leave", "Travel claim, Jan 2027". */
  title: string;
  /** The facts on one line: "Mon 04-May-2031 to Wed 06-May-2031 · 3 days". */
  detail: string;
  status: RequestStatus;
  /** Who it waits for, in words ("a supervisor"), while waiting; the page says "Waiting for …". */
  waitingOn: string | null;
  /** Who signed so far, one line. */
  trail: string | null;
  /** The person's private reason, only when the viewer may see it. */
  note: string | null;
  /** ISO time, for newest-first order across kinds. */
  sortAt: string;
  /** A full page for this request, when the kind has one. */
  openTo: string | null;
  canSign: boolean;
  canCancel: boolean;
}

export type RequestSheet = Omit<FormSheetProps, 'open' | 'onOpenChange' | 'pending' | 'error'> & {
  pending?: boolean;
  error?: string | null;
};

export interface RequestSource {
  kind: RequestKindKey;
  /** The kind's name in the "New request" picker. */
  label: string;
  /** One line under it in the picker, e.g. the leave left this year. */
  hint: string | null;
  /** One line under "Asked for" (leave left this year); only kinds with something to count give one. */
  summary?: string | null;
  mine: RequestRow[];
  toSign: RequestRow[];
  ready: boolean;
  failed: boolean;
  /** May this login start one (a shared phone cannot ask for leave). */
  canStart: boolean;
  /** Resolves to the line the signer reads next ("Approved. Now waiting for a head."), when the kind has one. */
  sign?: (id: string, decision: 'approved' | 'refused', reason?: string) => Promise<unknown>;
  cancel?: (id: string) => Promise<unknown>;
  /** How a new one starts: its own page, or a short form in the page's drawer. */
  start: { href: string } | { sheet: RequestSheet };
}

/** Rows of every kind, newest first. */
export const merged = (lists: readonly RequestRow[][]): RequestRow[] =>
  lists.flat().sort((a, b) => (a.sortAt < b.sortAt ? 1 : a.sortAt > b.sortAt ? -1 : 0));
