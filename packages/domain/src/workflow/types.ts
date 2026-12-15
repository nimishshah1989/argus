/**
 * The work-flow layer's inputs (ADR 0110): what the Work Flow page and a person's day view read. Everything here is
 * already recorded by the live app: a ticket's stored time split, its pause and transfer lines, and each person's
 * work stretches (`work_segment`). Nothing is typed in for this page and nothing is estimated.
 *
 * It follows the Work Flow page of the plant's earlier tool (ADR 0083): the same panels, the same words for what is
 * known and what is not. A stretch of time with no work logged is "nothing logged"; it is never called idle.
 */

export type FlowStretchEnd = 'pause' | 'transfer' | 'leave' | 'close' | 'cancel';

/** One stretch of one person's work on one ticket (`work_segment`). Open while `endedAt` is null. */
export interface FlowStretch {
  personId: string;
  ticketId: string;
  role: 'lead' | 'primary' | 'support';
  /** ISO instants. */
  startedAt: string;
  endedAt: string | null;
  endReason: FlowStretchEnd | null;
}

export interface FlowTicket {
  id: string;
  ref: string;
  kind: 'stopped' | 'support' | 'general';
  status: 'open' | 'working' | 'waiting' | 'closed' | 'cancelled';
  /** False for a row loaded from the old log: it has no clock times, so no live figure counts it. */
  live: boolean;
  /** A planned job (`pm`, `inspection`): it shows on a person's day, and is never counted as a breakdown. */
  planned: boolean;
  machineId: string | null;
  /** The machine's code, else the typed place, else ''. */
  place: string;
  category: string | null;
  reportedAt: string;
  closedAt: string | null;
  responseMin: number | null;
  activeMin: number | null;
  waitMin: number | null;
  vendorMin: number | null;
  handoverWaitMin: number | null;
  downtimeMin: number | null;
  transfers: number;
  /** While waiting: the reason code, since when, and who it is assigned to resume. */
  waitReason: string | null;
  waitSince: string | null;
  assignedToPersonId: string | null;
  /** A closed breakdown still waiting for production to say it is fixed, and since when. */
  handbackSince: string | null;
}

/** A line of a ticket's history, only the kinds this layer reads. */
export interface FlowEvent {
  ticketId: string;
  type: 'pause' | 'resume' | 'transfer' | 'close' | 'cancel' | 'restore';
  at: string;
  /** A pause's wait reason code. */
  reason: string | null;
}

export interface FlowPerson {
  id: string;
  name: string;
  active: boolean;
}

export interface FlowInput {
  timeZone: string;
  /** The instant the page is read: an open stretch runs to it, and nothing after it has happened yet. */
  now: string;
  people: readonly FlowPerson[];
  tickets: readonly FlowTicket[];
  events: readonly FlowEvent[];
  stretches: readonly FlowStretch[];
  waitReasons: readonly { code: string; label: string }[];
}

/**
 * How much of what a figure needs was actually recorded: `rows` of `of`. A figure prints both, so a median over
 * four timed breakdowns out of forty never reads like one over forty.
 */
export interface FlowCoverage {
  rows: number;
  of: number;
}

/** A stretch longer than this may not have been stopped; the part beyond it is shown apart, never as plain work. */
export const LONG_STRETCH_MIN = 240;
