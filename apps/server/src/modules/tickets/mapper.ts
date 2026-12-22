import { apiError, type CommandAction } from '@uptimo/shared';
import {
  canAcknowledge,
  canAnswerHandbackAtAll,
  canCorrect,
  canLateReport,
  canRaise,
  canRestore,
  canWork,
  figures as computeFigures,
  has,
  mayAcknowledgeLevel,
  transition,
  TransitionError,
  type ActorContext,
  type Capability,
  type Command,
  type CrewMember,
  type EscalationLevel,
  type Figures,
  type Role,
  type Ticket,
  type TicketEvent,
  type WorkSegment,
} from '@uptimo/domain';
import { figureInput } from './figure-input.js';
import { overriddenFigures } from './repo/overrides.js';

export type Outcome = { status: number; body: unknown };

export type { CommandAction } from '@uptimo/shared';

/** The slice of the authenticated session the ticket flow needs. */
export interface ActorAuth {
  loginId: string;
  role: string;
  shared: boolean;
  personId: string | null;
  /** The cell of this login, null when it has none. */
  cell: string | null;
  /** The capabilities of this login's role at its plant (ADR 0130); null means the built-in ones apply. */
  grants: readonly string[] | null;
}

/** A ticket_event row rehydrated into a domain event plus the columns the API exposes. */
export interface LoadedEvent {
  type: TicketEvent['type'];
  at: Date;
  reason?: string;
  isVendor?: boolean;
  id?: string;
  seq: number;
  loginId: string | null;
  actingPersonId: string | null;
  text: string | null;
  payload: Record<string, unknown>;
}

/** DB-only ticket columns that the domain `Ticket` does not carry. */
export interface TicketExtras {
  machineSnapshot: unknown;
  location: string | null;
  workType: string | null;
  urgent: boolean;
  problemLang: string | null;
  reportedByRole: string | null;
  raisedChannel: string;
  parentId: string | null;
  expectedBackAt: Date | null;
  waitingSpare: string | null;
  severity: Ticket['severity'] | null;
  criticalitySnapshot: Ticket['criticalitySnapshot'];
}

/** Raise-only ticket columns the domain does not model. */
export interface RaiseExtras {
  machineSnapshot: unknown;
  location: string | null;
  workType: string | null;
  urgent: boolean;
  problemLang: string | null;
  reportedByRole: string | null;
  /** Where this ticket came from; the raise paths write a breakdown channel or a planned one. */
  raisedChannel: string;
  severity: Ticket['severity'] | null;
  criticalitySnapshot: Ticket['criticalitySnapshot'];
}

export interface PersistEventsOptions {
  events: TicketEvent[];
  startSeq: number;
  idempotencyKey: string;
  loginId: string | null;
  actingPersonId: string | null;
  textFor?: (event: TicketEvent, index: number) => string | null;
  payloadFor?: (event: TicketEvent, index: number) => Record<string, unknown>;
}

export interface Tx {
  tenantId: string;
  ticketId: string;
  key: string;
  action: CommandAction;
  body: Record<string, unknown>;
  auth: ActorAuth;
  actingPersonId: string | null;
  /** Set by a PM close (49c): the plan the close is allowed to move, and `null` when there is none. */
  pmPlanId?: string | null;
  /** Set by a PM close or late report that asked for a follow-up (ADR 0097): the problem text of that task. */
  pmFollowUp?: string;
}

export interface LoadedCtx {
  row: Record<string, unknown>;
  ticket: Ticket;
  extras: TicketExtras;
  events: LoadedEvent[];
  segments: WorkSegment[];
  crew: CrewMember[];
  /** Set only for an acknowledge: whether the acting person is on the roster for the shift running now. */
  onRoster: boolean;
  /** Set only for an acknowledge-escalation: the levels of the escalations still waiting for someone. */
  pendingLevels: EscalationLevel[];
  /** Set only for a handback: whether the signed-in login's cell is the cell the machine was in when reported. */
  sameCell: boolean;
  /** Closing a follow-up task maintenance kept internal (Bhaven's note D9). */
  keptInternal?: boolean;
}

function toDate(value: unknown): Date | null {
  return value == null ? null : new Date(value as string | number | Date);
}

function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

function num0(value: unknown): number {
  return typeof value === 'number' ? value : 0;
}

export function rowToTicket(row: Record<string, unknown>): Ticket {
  return {
    id: row.id as string,
    ref: row.ref as string,
    kind: row.kind as Ticket['kind'],
    status: row.status as Ticket['status'],
    machineId: str(row.machine_id),
    problem: row.problem as string,
    reportedAt: toDate(row.reported_at) as Date,
    raisedLoginId: row.raised_login_id as string,
    reportedByPersonId: str(row.reported_by_person_id),
    selfStarted: row.self_started as boolean,
    startedAt: toDate(row.started_at),
    leadPersonId: str(row.lead_person_id),
    segmentStartedAt: toDate(row.segment_started_at),
    handedOver: row.handed_over as boolean,
    handoverSince: toDate(row.handover_since),
    transferToPersonId: str(row.transfer_to_person_id),
    transferToShift: str(row.transfer_to_shift),
    transfers: row.transfers as number,
    waitReason: str(row.wait_reason),
    waitSince: toDate(row.wait_since),
    assignedToPersonId: str(row.assigned_to_person_id),
    machineRunningAt: toDate(row.machine_running_at),
    machineStoppedAt: toDate(row.machine_stopped_at),
    closedAt: toDate(row.closed_at),
    closedByPersonId: str(row.closed_by_person_id),
    closeKind: str(row.close_kind) as Ticket['closeKind'],
    closeNote: str(row.close_note),
    cancelledAt: toDate(row.cancelled_at) ?? undefined,
    taskReason: str(row.task_reason),
    taskExpectedOn: str(row.task_expected_on),
    taskDownMin: num(row.task_down_min),
    kindUpgradedAt: toDate(row.kind_upgraded_at),
    lastEventSeq: row.last_event_seq as number,
    severity: row.severity as Ticket['severity'],
    criticalitySnapshot: str(row.criticality_snapshot) as Ticket['criticalitySnapshot'],
    figures: null,
  };
}

export function rowExtras(row: Record<string, unknown>): TicketExtras {
  return {
    machineSnapshot: row.machine_snapshot,
    location: str(row.location),
    workType: str(row.work_type),
    urgent: row.urgent === true,
    problemLang: str(row.problem_lang),
    reportedByRole: str(row.reported_by_role),
    raisedChannel: str(row.raised_channel) ?? 'floor',
    parentId: str(row.parent_id),
    expectedBackAt: toDate(row.expected_back_at),
    waitingSpare: str(row.waiting_spare),
    severity: str(row.severity) as Ticket['severity'] | null,
    criticalitySnapshot: str(row.criticality_snapshot) as Ticket['criticalitySnapshot'],
  };
}

/** The figures as stored, marking the ones set by hand (the ticket's own overrides). */
export function figuresFromRow(row: Record<string, unknown>): Figures {
  const overridden = overriddenFigures(row.overrides);
  return {
    responseMin: num(row.response_min),
    activeMin: num0(row.active_min),
    waitMin: num0(row.wait_min),
    vendorMin: num0(row.vendor_min),
    handoverWaitMin: num0(row.handover_wait_min),
    downAccMin: num0(row.down_acc_min),
    downtimeMin: num(row.downtime_min),
    followMin: num(row.follow_min),
    repairMin: num0(row.repair_min),
    perPerson: {},
    ...(overridden.length ? { overridden } : {}),
  };
}

export function recomputeFigures(
  ticket: Ticket,
  events: TicketEvent[],
  segments: WorkSegment[],
  opts: { overrides: Record<string, unknown>; now: Date },
): Figures {
  return computeFigures(figureInput(ticket, events, segments, opts));
}

export function ticketProjection(ticket: Ticket, extras: TicketExtras): Record<string, unknown> {
  return { ...ticket, ...extras };
}

export function mapTransitionError(error: TransitionError): Outcome {
  if (error.message.startsWith('Invalid correction')) {
    return { status: 422, body: apiError('validation', error.message, 'changes') };
  }
  if (error.message.startsWith('Not allowed')) {
    return {
      status: 403,
      body: apiError('forbidden', 'You do not have permission for this action'),
    };
  }
  return { status: 409, body: apiError('conflict', error.message) };
}

const WORK_GATED = new Set<CommandAction>([
  'leave',
  'pause',
  'resume',
  'transfer',
  'update',
  'machine-running',
  'machine-stopped',
  'lockout-confirm',
]);

/**
 * Role-only checks that run before any ticket or machine is looked up. Whoever may raise may also say a support
 * ticket has become a stopped machine (DOMAIN §2). An acknowledge is gated here by role alone; the roster line
 * itself is checked in the command.
 */
const ROLE_GATES: Partial<Record<CommandAction, (actor: ActorContext) => boolean>> = {
  'upgrade-kind': canRaise,
  acknowledge: (actor) => canAcknowledge(actor, { onRoster: true, assignedToActor: false }),
  'acknowledge-escalation': (actor) =>
    actor.personId !== null &&
    has(actor, 'tickets.acknowledge_escalation') &&
    mayAcknowledgeLevel(actor.role, 'L1'),
  report: canLateReport,
  restore: canRestore,
  correct: canCorrect,
  handback: (actor) => canAnswerHandbackAtAll(actor),
};

/**
 * What a command could ever need (ADR 0130): a login that holds none of these is refused before its request is
 * read, so every command answers a login with nothing the same way. The finer rules (own ticket, lead, roster,
 * cell) are still judged with the ticket in hand.
 */
const COMMAND_NEEDS: Record<CommandAction, readonly Capability[]> = {
  start: ['tickets.work'],
  join: ['tickets.work'],
  leave: ['tickets.work'],
  pause: ['tickets.work'],
  resume: ['tickets.work'],
  transfer: ['tickets.work'],
  update: ['tickets.work'],
  'machine-running': ['tickets.work'],
  'machine-stopped': ['tickets.work'],
  'lockout-confirm': ['tickets.work'],
  // an open task is started by whoever closes it, so being allowed to work is enough there
  close: ['tickets.close_own', 'tickets.close_any', 'tickets.work'],
  report: ['tickets.late_report'],
  cancel: ['tickets.cancel_own', 'tickets.cancel_any'],
  restore: ['tickets.restore'],
  correct: ['tickets.correct'],
  'upgrade-kind': ['tickets.raise'],
  acknowledge: ['tickets.acknowledge'],
  assign: ['tickets.assign'],
  'acknowledge-escalation': ['tickets.acknowledge_escalation'],
  handback: ['tickets.handback_own', 'tickets.handback_any'],
};

export function mayEverRun(action: CommandAction, auth: ActorAuth): boolean {
  const who = { role: auth.role as Role, grants: auth.grants };
  return COMMAND_NEEDS[action].some((capability) => has(who, capability));
}

export function gatePermission(
  action: CommandAction,
  tx: Tx,
  personId: string | null,
): Outcome | null {
  const actor = {
    role: tx.auth.role as Role,
    loginId: tx.auth.loginId,
    personId,
    shared: tx.auth.shared,
    grants: tx.auth.grants,
  };
  const denied = {
    status: 403,
    body: apiError('forbidden', 'You do not have permission for this action'),
  };
  if (WORK_GATED.has(action) && !canWork(actor)) return denied;
  return ROLE_GATES[action]?.(actor) === false ? denied : null;
}

export function commandExtras(
  action: CommandAction,
  body: Record<string, unknown>,
): {
  expectedBackAt?: Date | null;
  waitingSpare?: string | null;
} {
  if (action === 'pause') {
    return { expectedBackAt: expectedBackAt(body.expectedBackOn as string | undefined) };
  }
  if (action === 'update') {
    return {
      expectedBackAt: expectedBackAt(body.expectedOn as string | undefined),
      waitingSpare: (body.spare as string | undefined) ?? null,
    };
  }
  return {};
}

function expectedBackAt(date: string | undefined): Date | null {
  // 18:00 local on the chosen day; precise tenant-timezone conversion is deferred.
  return date ? new Date(`${date}T18:00:00`) : null;
}

export function applyTransition(
  tx: Tx,
  personId: string | null,
  loaded: LoadedCtx,
  command: Command,
) {
  try {
    return transition({
      ticket: loaded.ticket,
      events: loaded.events,
      segments: loaded.segments,
      crew: loaded.crew,
      command,
      ctx: {
        role: tx.auth.role as Role,
        loginId: tx.auth.loginId,
        personId,
        shared: tx.auth.shared,
        grants: tx.auth.grants,
        now: new Date(),
      },
    });
  } catch (error) {
    if (error instanceof TransitionError) return mapTransitionError(error);
    throw error;
  }
}
