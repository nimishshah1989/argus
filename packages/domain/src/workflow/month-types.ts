import type { PersonDay } from './day.js';
import type { FlowCoverage } from './types.js';

/**
 * What the Work Flow page holds for one month (ADR 0110), panel for panel as the plant's earlier tool drew it:
 * response and repair, where the downtime goes, who was engaged (people by day), when complaints come, who fixes
 * what, workload, longest to start, why work was paused. On top of those it says what is happening now, and it can
 * open one day.
 */

export interface FlowStat {
  avgMin: number | null;
  medianMin: number | null;
  p90Min: number | null;
  coverage: FlowCoverage;
}

export interface FlowMetrics {
  raised: number;
  closed: number;
  cancelled: number;
  response: FlowStat;
  handsOn: FlowStat;
  pausedJobs: number;
  pauses: number;
  handedOver: number;
  sharedJobs: number;
  /** Minutes of work logged by everyone, every kind of work, a stretch over four hours counted as four. */
  loggedMin: number;
  peopleLogging: number;
}

/** Average minutes per closed breakdown with a downtime recorded, split by where the time went. */
export interface FlowAnatomy {
  coverage: FlowCoverage;
  downMin: number;
  waitingToStartMin: number;
  handsOnMin: number;
  waitingMin: number;
  handoverMin: number;
  /** What no part of the split recorded. */
  otherMin: number;
}

export interface FlowPersonDayCell {
  date: string;
  workedMin: number;
  longMin: number;
  /** Breakdowns raised inside this person's logged day while they had nothing logged. */
  raisedWhileNothing: number;
}

export interface FlowPersonMonth {
  personId: string;
  name: string;
  /** Only days with work logged. */
  days: FlowPersonDayCell[];
  workedMin: number;
  jobs: number;
  daysWithWork: number;
  longStretches: number;
}

/** A breakdown raised in the month, and what the people with logged work that day were doing at that moment. */
export interface FlowRaised {
  ticketId: string;
  ref: string;
  place: string;
  at: string;
  date: string;
  /** Minute of the plant day. */
  minute: number;
  startedByPersonId: string | null;
  responseMin: number | null;
  nothingLogged: number;
  busy: number;
  /** Inside the part of a stretch beyond four hours: nobody can say. */
  unclear: number;
  /** People with any work logged that day. */
  active: number;
}

export interface FlowRaisedGroup {
  breakdowns: number;
  medianResponseMin: number | null;
}

export interface FlowSlowStart {
  ticketId: string;
  ref: string;
  place: string;
  raisedAt: string;
  /** Minutes waited to start; for a job not started yet, minutes so far. */
  waitedMin: number;
  started: boolean;
  startedByPersonId: string | null;
}

export interface FlowPauseReason {
  code: string;
  label: string;
  pauses: number;
  jobs: number;
}

export interface FlowNow {
  working: { ticketId: string; ref: string; place: string; personIds: string[]; since: string }[];
  paused: {
    ticketId: string;
    ref: string;
    place: string;
    reason: string | null;
    since: string | null;
    assignedToPersonId: string | null;
  }[];
  handback: { ticketId: string; ref: string; place: string; since: string }[];
  notStarted: { ticketId: string; ref: string; place: string; since: string }[];
}

export interface FlowDayView {
  date: string;
  minutes: number;
  /** One row per person with work logged that day, by name. */
  people: (PersonDay & { name: string })[];
  raised: FlowRaised[];
}

export interface FlowMonth {
  month: string;
  /** Every plant date of the month. */
  dates: string[];
  /** Months with a live breakdown raised, plus this one, oldest first. */
  months: string[];
  metrics: FlowMetrics;
  anatomy: FlowAnatomy;
  people: FlowPersonMonth[];
  raised: FlowRaised[];
  raisedGroups: {
    nothingLogged: FlowRaisedGroup;
    allBusy: FlowRaisedGroup;
    nobody: FlowRaisedGroup;
  };
  /** `grid[weekday][hour]` breakdowns raised, Monday = 0; `peopleLogging[hour]` average people with work logged. */
  byHour: { grid: number[][]; peopleLogging: number[] };
  fixes: {
    categories: string[];
    rows: { personId: string; name: string; counts: number[]; total: number }[];
  };
  slowStarts: FlowSlowStart[];
  pauses: { waitMin: number; vendorMin: number; reasons: FlowPauseReason[] };
  now: FlowNow;
  day: FlowDayView | null;
}
