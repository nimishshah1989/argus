/**
 * The types the web app reads from `api.ts`: the shared contracts under the names the screens use, and the bodies
 * the desk sends. Kept apart from the calls so `api.ts` stays under the size cap; import them from `./api.js`.
 */
import type { BoardToday } from '@uptimo/shared/board';
import type { User } from '@uptimo/shared/auth';
import type {
  Criticality,
  Group,
  ListItem,
  Machine,
  Person,
  Segment,
  Severity,
  SeverityMatrix,
  Shift,
} from '@uptimo/shared/config';
import type {
  CommandReply,
  Config,
  Crew,
  RecentCodes,
  State,
  Ticket,
  TicketDetail,
  TicketPage,
} from '@uptimo/shared/replies';
import type { SlaPoliciesUpdate, SlaPolicy, SlaProjection, SlaTimer } from '@uptimo/shared/sla';
import type {
  BreakdownReportBody,
  CommandAction,
  PmReport,
  RaiseTicketBody,
} from '@uptimo/shared/ticket';
import type { TaskInput } from '@uptimo/shared/tasks';
import type {
  BreakdownReport,
  CloseKind,
  Figures,
  TicketEvent,
  TicketInterval,
  TicketKind,
  TicketPerson,
  TicketStatus,
} from '@uptimo/shared/ticket-reply';

export type { BoardToday };
export type {
  BreakdownReport,
  BreakdownReportBody,
  CloseKind,
  CommandAction,
  Config,
  Crew,
  Criticality,
  Figures,
  Group,
  ListItem,
  Machine,
  Person,
  PmReport,
  RaiseTicketBody,
  RecentCodes,
  Segment,
  Severity,
  SeverityMatrix,
  Shift,
  SlaPoliciesUpdate,
  SlaPolicy,
  SlaProjection,
  SlaTimer,
  State,
  Ticket,
  TicketDetail,
  TicketEvent,
  TicketInterval,
  TicketPage,
  TicketPerson,
  TicketStatus,
};
export type RaiseKind = TicketKind;
export type Me = User;
export type BreakdownCategory = NonNullable<BreakdownReportBody['breakdownCategory']>;
export type CommandResult = CommandReply | { queued: true; id: string };

export type CorrectChanges = Partial<
  Pick<Ticket, 'reportedAt' | 'startedAt' | 'closedAt' | 'problem' | 'leadPersonId'>
> & { machineId?: string | null; kind?: RaiseKind; closedByPersonId?: string | null };

export type TicketListQuery = {
  status?: TicketStatus[];
  kind?: RaiseKind[];
  machineId?: string;
  personId?: string;
  raisedBy?: string;
  from?: string;
  to?: string;
  /** The channel a ticket was raised through; `['pm']` is the technician's PM job list (49c). */
  channel?: string[];
  cursor?: string;
  limit?: number;
};

/** The action bodies the desk sends; each command from DOMAIN.md §4. */
export type CommandBody =
  | { personId?: string }
  | { personId?: string; reasonCode: string; note?: string }
  | { personId?: string; text: string }
  | { personId?: string; note: string; toPersonId?: string }
  | {
      personId?: string;
      kind: CloseKind;
      at?: string;
      note?: string;
      report?: BreakdownReportBody;
      /** What a close leaves behind (ticket 19): the follow-up task. */
      task?: TaskInput;
      /** Asked only when a follow-up task is marked done: 0 to 1440. */
      taskDownMin?: number;
    }
  | { personId?: string; report: BreakdownReportBody }
  | { personId?: string; reason: string }
  | { personId?: string; role: 'primary' | 'support' }
  | { personId?: string; toPersonId: string }
  | { personId?: string; response: 'confirmed' | 'disputed'; reason?: string }
  | { reason: string; changes: CorrectChanges };
