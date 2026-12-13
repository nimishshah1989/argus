/**
 * The insight layer's inputs and outputs (docs/plan/insights.md). Thirteen capabilities read the data the live app
 * already records but no analytics figure reads: the ticket's time split, its wait events, the failure codes, PM
 * readings, sign-off disputes, work stretches, the AMC and warranty register and the intervention table.
 *
 * Plain data, no database ids beyond the rows' own uuids, no names except the person rows the server passes in.
 * Every result says how many rows it stands on and whether that is enough to say anything (`Basis`), so a screen
 * prints "not enough data yet" rather than a confident zero in the first weeks on the floor.
 */

export type TicketKind = 'stopped' | 'support' | 'general';

export interface InsightTicket {
  id: string;
  ref: string;
  kind: TicketKind;
  status: 'open' | 'working' | 'waiting' | 'closed' | 'cancelled';
  machineId: string | null;
  /** ISO instants. */
  reportedAt: string;
  closedAt: string | null;
  /** `history` for a row loaded from the old log (`import`, `backfill`), `live` for the rest. */
  source: 'live' | 'history';
  raisedChannel: string;
  /** The worked-out minutes the ticket stores (`packages/domain/src/figures.ts`); null when never computed. */
  responseMin: number | null;
  activeMin: number | null;
  /** Every paused minute, the vendor's included. */
  waitMin: number | null;
  vendorMin: number | null;
  handoverWaitMin: number | null;
  downtimeMin: number | null;
  repairMin: number | null;
  transfers: number;
  /** A PM or inspection job's scheduled plant date (`task_expected_on`). */
  scheduledOn: string | null;
}

/** One line of a ticket's history, only the kinds the insights read. */
export interface InsightEvent {
  ticketId: string;
  type: string;
  at: string;
  /** A pause's wait reason code, a dispute's reason. */
  reason: string | null;
  /** The pause's own vendor flag, as recorded then; null on a line written before pauses carried it. */
  isVendor: boolean | null;
}

export interface FailureCodes {
  component: string | null;
  mode: string | null;
  cause: string | null;
  action: string | null;
}

export interface InsightReport {
  id: string;
  ticketId: string | null;
  machineId: string;
  /** The report's plant date. */
  date: string;
  shift: string;
  problem: string;
  correctiveAction: string | null;
  downtimeMin: number;
  responseMin: number | null;
  maintCode: string | null;
  /** The maintenance code's label in the plant's list (`ATC (Automatic Tool Changer)`), or the code; null without one. */
  maintLabel: string | null;
  category: string | null;
  spareUsed: string | null;
  spareCost: number | null;
  /** Person ids of who did the work. */
  doneBy: readonly string[];
  failure: FailureCodes;
  /** A PM job's numeric readings by checklist item id; null on a breakdown report. */
  readings: Readonly<Record<string, number>> | null;
}

export interface InsightMachine {
  id: string;
  code: string;
  cell: string | null;
  segment: string | null;
  make: string | null;
  model: string | null;
  criticality: 'A' | 'B' | 'C' | null;
  status: 'active' | 'idle' | 'scrapped';
}

export interface InsightPerson {
  id: string;
  displayName: string;
  team: 'maintenance' | 'production' | 'vendor';
  active: boolean;
}

export interface InsightPmPlan {
  id: string;
  machineId: string | null;
  title: string;
  intervalDays: number | null;
  /** The plan's numeric checklist items: the readings a PM job records. */
  readings: readonly { id: string; label: string; unit: string }[];
  active: boolean;
}

export interface InsightIntervention {
  id: string;
  machineId: string | null;
  pmPlanId: string | null;
  changedOn: string;
  /** What was done, in the maintenance head's words (`after.what`). */
  what: string;
  /** The machines chosen as the comparison group; empty: the same segment and model are used. */
  control: readonly string[];
}

export interface InsightCover {
  id: string;
  kind: 'amc' | 'warranty';
  machineId: string;
  vendor: string | null;
  startsOn: string | null;
  endsOn: string | null;
}

export interface InsightWaitReason {
  code: string;
  label: string;
  isVendor: boolean;
}

export interface InsightInput {
  /** The plant date the insights are for. */
  asOf: string;
  timeZone: string;
  machines: readonly InsightMachine[];
  people: readonly InsightPerson[];
  tickets: readonly InsightTicket[];
  events: readonly InsightEvent[];
  reports: readonly InsightReport[];
  pmPlans: readonly InsightPmPlan[];
  interventions: readonly InsightIntervention[];
  cover: readonly InsightCover[];
  waitReasons: readonly InsightWaitReason[];
  /**
   * The first plant date the analyses read; null reads every row up to `asOf` (the default: history and live
   * together). Inbox alerts keep their own recent windows whatever this says.
   */
  from: string | null;
  /** Rupees per lost machine-hour (the profile's `mmThroughput`); null when the reader may not see money. */
  rupeesPerHour: number | null;
}

/** How many rows a result stands on, and the least it needs before it says anything. */
export interface Basis {
  rows: number;
  needed: number;
  enough: boolean;
  /** The window the result reads, inclusive plant dates. */
  from: string;
  to: string;
}

export type Tone = 'loss' | 'risk' | 'decide' | 'plan';

export type InboxKind =
  | 'bounce-back'
  | 'spares-wait'
  | 'vendor-wait'
  | 'single-technician'
  | 'warranty-claim'
  | 'pm-drift'
  | 'data-gap';

export interface InboxEntity {
  /** Each entity is a chip that opens a page or drawer, so only kinds that have one (ADR 0072). */
  kind: 'machine' | 'ticket' | 'person';
  id: string;
  label: string;
}

/**
 * One action-inbox item, in the shape of ADR 0072's `InboxItem` contract (proposed on PR 885). `owner` and `status`
 * are the inbox's own saved state, so the insights always emit `open` with no owner; the inbox merges saved state.
 */
export interface InboxItem {
  id: string;
  kind: InboxKind;
  tone: Tone;
  entities: readonly InboxEntity[];
  title: string;
  why: string;
  size: { hoursMonth: number | null; rupeesYear: number | null };
  action: { label: string; destination: string };
  owner: null;
  status: 'open';
  /** The insight that raised it. */
  source: string;
}
