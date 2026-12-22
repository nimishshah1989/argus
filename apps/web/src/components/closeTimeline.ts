import { clockMinutes } from '@uptimo/domain';
import type { TicketDetail } from '../api.js';
import { finishFigures, type FinishFigures } from './closeFinish.js';

/**
 * The close screen's timeline (Bhaven's 22 Dec note D6): each moment the ticket changed state, from the report to
 * the finish, with the minutes of the stretch after it. Each moment is read at its clock minute, so the stretches add
 * up to the whole time from the report to the finish and match the domain's `clock` figures shown everywhere else.
 */

/** What the ticket was doing in a stretch. */
export type StretchState = 'response' | 'working' | 'paused' | 'pickup';

export interface TimelineStep {
  /** The event that began the stretch (`down` for the report), or `finish` for the last moment. */
  type: string;
  at: Date;
  /** Minutes until the next step; null on the finish. */
  minutes: number | null;
  /** What the stretch after this step was; null on the finish. */
  state: StretchState | null;
  /** The machine was running again in this stretch, so it is not downtime. */
  running: boolean;
}

export interface CloseTimeline {
  steps: TimelineStep[];
  figures: FinishFigures;
  /** Repair split into its parts; they add up to `figures.repairMin` when `adds` is true. */
  parts: { workingMin: number; pausedMin: number; pickupMin: number };
  /** Downtime is response plus repair: a stopped machine that stayed down until the finish. */
  adds: boolean;
}

/** The events that change what the ticket is doing; join, leave, updates and the rest do not. */
const STATE_AFTER: Record<string, StretchState> = {
  start: 'working',
  pickup: 'working',
  resume: 'working',
  pause: 'paused',
  transfer: 'pickup',
};
const MARKS = new Set([...Object.keys(STATE_AFTER), 'running', 'stopped']);
/** With any of these the stretches can't be read off the log alone: the domain's own figures are shown instead. */
const IRREGULAR = new Set(['cancel', 'restore', 'handback_dispute', 'upgrade_kind', 'edit']);

interface Mark {
  type: string;
  at: Date;
}

function marksOf(detail: TicketDetail, finish: Date): Mark[] {
  const marks: Mark[] = [{ type: 'down', at: new Date(detail.ticket.reportedAt) }];
  for (const event of detail.events) {
    const at = new Date(event.at);
    if (MARKS.has(event.type) && at <= finish) marks.push({ type: event.type, at });
  }
  marks.sort((a, b) => a.at.getTime() - b.at.getTime());
  marks.push({ type: 'finish', at: finish });
  return marks;
}

function stepsOf(marks: Mark[]): TimelineStep[] {
  let state: StretchState = 'response';
  let running = false;
  const steps: TimelineStep[] = [];
  marks.forEach((mark, index) => {
    if (mark.type === 'finish') {
      steps.push({ type: 'finish', at: mark.at, minutes: null, state: null, running });
      return;
    }
    state = STATE_AFTER[mark.type] ?? state;
    if (mark.type === 'running') running = true;
    if (mark.type === 'stopped') running = false;
    const next = marks[index + 1] as Mark;
    steps.push({
      type: mark.type,
      at: mark.at,
      // read off the clock face, as the times beside it print (D6): stretches that meet add up exactly
      minutes: clockMinutes(mark.at, next.at),
      state,
      running,
    });
  });
  return steps;
}

const sum = (steps: TimelineStep[], keep: (step: TimelineStep) => boolean) =>
  steps.filter(keep).reduce((total, step) => total + (step.minutes ?? 0), 0);

/** Repair split into what the ticket was doing: stretches after the first start, while the machine was still down. */
function partsOf(steps: TimelineStep[]): CloseTimeline['parts'] {
  const repairing = (step: TimelineStep, state: StretchState) =>
    step.state === state && !step.running;
  return {
    workingMin: sum(steps, (step) => repairing(step, 'working')),
    pausedMin: sum(steps, (step) => repairing(step, 'paused')),
    pickupMin: sum(steps, (step) => repairing(step, 'pickup')),
  };
}

/** Whether the stretches alone tell the whole story; if not, the domain's own figures are shown. */
function readable(detail: TicketDetail, steps: TimelineStep[]): boolean {
  const started = steps.some((step) => step.state !== null && step.state !== 'response');
  const regular =
    !detail.events.some((event) => IRREGULAR.has(event.type)) &&
    !detail.ticket.figures?.overridden?.length;
  // A machine that ran again: repair ends there by the domain's rule (DOMAIN §5), and downtime leaves it out.
  return started && regular && !steps.some((step) => step.running);
}

/** The timeline and its figures if the ticket closed at `finish`. */
export function closeTimeline(detail: TicketDetail, finish: Date): CloseTimeline {
  const steps = stepsOf(marksOf(detail, finish));
  const domain = finishFigures(detail, finish);
  const parts = partsOf(steps);
  if (!readable(detail, steps)) return { steps, figures: domain, parts, adds: false };
  const { ticket } = detail;
  const responseMin = ticket.selfStarted ? null : sum(steps, (s) => s.state === 'response');
  const repairMin = parts.workingMin + parts.pausedMin + parts.pickupMin;
  const stopped = ticket.kind === 'stopped';
  return {
    steps,
    figures: {
      responseMin,
      repairMin,
      downtimeMin: stopped ? (responseMin ?? 0) + repairMin : domain.downtimeMin,
    },
    parts,
    adds: stopped && responseMin !== null,
  };
}

/**
 * When work first started, and who started it: the first start or pickup on the log. A pickup after a transfer moves
 * the ticket's own `startedAt` to the pickup, but Response counts from this first start (DOMAIN §5), so the screens
 * show this one.
 */
export function firstStart<E extends { type: string; at: string }>(events: readonly E[]): E | null {
  const starts = events
    .filter((event) => event.type === 'start' || event.type === 'pickup')
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return starts[0] ?? null;
}

export const firstStartAt = (events: readonly { type: string; at: string }[]): string | null =>
  firstStart(events)?.at ?? null;
