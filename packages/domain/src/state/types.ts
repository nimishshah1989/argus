import type {
  ActorContext,
  CrewMember,
  RestorableStatus,
  TicketEvent,
  WorkSegment,
} from '../types.js';
import type { Ticket } from '../ticket.js';
import type { EscalationLevel } from '../escalation.js';

export type Command =
  | {
      type: 'start';
      personId: string;
      at?: Date;
      pickup?: boolean;
      /** A follow-up task only: the machine is stopped while the task is worked (note D10). */
      machineStopped?: boolean;
    }
  | { type: 'pause'; personId: string; reason: string; note?: string; assignToPersonId?: string }
  | { type: 'resume'; personId: string; note?: string }
  | { type: 'transfer'; personId: string; toPersonId?: string; toShift?: string; note: string }
  | { type: 'update'; personId: string; text: string }
  | { type: 'acknowledge'; personId: string; onRoster: boolean }
  | { type: 'assign'; personId: string; toPersonId: string }
  | { type: 'acknowledgeEscalation'; personId: string; pendingLevels: EscalationLevel[] }
  | { type: 'machineRunning'; personId: string; at?: Date }
  | { type: 'machineStopped'; personId: string; at?: Date }
  | {
      type: 'close';
      personId: string;
      kind: 'report' | 'no_report' | 'done';
      at?: Date;
      note?: string;
      /** Closing a follow-up task: the minutes the machine stood still for it (0 to 1440), kept apart from the parent's downtime. */
      taskDownMin?: number;
      /** The ticket is a follow-up task: it may be closed straight from open (the start is recorded at the close, by the same person). */
      isTask?: boolean;
      /** A task maintenance kept internal (Bhaven's note D9): production is not asked for its OK. */
      keptInternal?: boolean;
    }
  | { type: 'cancel'; personId: string; reason: string }
  | { type: 'join'; personId: string; role: 'primary' | 'support' }
  | { type: 'leave'; personId: string; reason: string }
  | { type: 'upgradeKind'; personId: string }
  | { type: 'handbackConfirm'; personId: string; sameCell: boolean }
  | { type: 'handbackDispute'; personId: string; reason: string; sameCell: boolean }
  | { type: 'lateReport'; personId: string }
  | { type: 'restore'; personId: string; reason: string; toStatus?: RestorableStatus }
  | { type: 'correct'; personId: string; reason: string; changes: CorrectChanges }
  /** `steps`: the texts the person confirmed, kept on the history entry as they were worded then; `stepCodes`: the plant's active steps they cover. */
  | { type: 'confirmLockout'; personId: string; steps: string[]; stepCodes: string[] };

export interface CorrectChanges {
  reportedAt?: Date;
  startedAt?: Date;
  closedAt?: Date;
  problem?: string;
  machineId?: string | null;
  kind?: 'stopped' | 'support' | 'general';
  leadPersonId?: string | null;
  closedByPersonId?: string | null;
  /** A number sets the minutes by hand; null takes the setting off again. */
  handsOnOverrideMin?: number | null;
  waitingOverrideMin?: number | null;
}

export interface TransitionInput {
  ticket: Ticket;
  events: TicketEvent[];
  segments: WorkSegment[];
  crew: CrewMember[];
  command: Command;
  ctx: ActorContext & { now: Date };
}

export interface TransitionResult {
  ticket: Ticket;
  events: TicketEvent[];
  segments: WorkSegment[];
  crew: CrewMember[];
}
