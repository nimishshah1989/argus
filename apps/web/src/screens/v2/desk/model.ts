import type { PlantTaskItem } from '@uptimo/shared';
import type { TaskState } from '@uptimo/shared/tasks';
import type { Config, Me, State, Ticket } from '../../../api.js';
import type { ActionSpec } from '../../../components/actionSpecs.js';
import { DESK_ROLES } from '../../../roles.js';
import type { Takeaways } from '../../../ui/v2/takeaway.js';
import type { ChipFilter } from '../../desk/openLists.js';
import { holdsAny } from '../../../data/index.js';
import { SETTINGS_RIGHTS } from '../settings/pages.js';

/** The three desk lists. */
export type DeskView = 'open' | 'mine' | 'pm' | 'team';

/** The Open screen's segments, Breakdowns first. */
export type Segment = 'breakdowns' | 'tasks' | 'work';
/** The Work card's chip row (ADR 0450): every row, plant tasks only, or work requests only. */
export type WorkKind = 'all' | 'tasks' | 'requests';

/** Section ids of the Open screen's takeaways (`model.takeaways` keys). */
export type OpenSection = 'desk.breakdowns' | 'desk.tasks';

/**
 * DOMAIN §3 (moved here from v1 `desk/Shell.tsx`): technician, supervisor, head and admin open all three lists;
 * the plant head opens Open and Team, not Mine; every other role (operator, board) opens none.
 */
export function mayOpen(view: DeskView, role: string): boolean {
  const desk: readonly string[] = DESK_ROLES;
  return desk.includes(role) && (view !== 'mine' || role !== 'plant_head');
}

/** Today where the plant is, `YYYY-MM-DD` (moved here from v1 `desk/TasksList.tsx`). */
export function plantToday(timeZone: string, now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
}

/** "Plant settings" and "Settings" links: admin and head only (not plant head). */
export function showsSettings(role: string | undefined): boolean {
  return holdsAny(role, SETTINGS_RIGHTS);
}

/** What the Open adapter reads: the `/state`, `/config` and `/auth/me` replies plus the screen's own choices. */
export type OpenInput = {
  state: State;
  config: Config | undefined;
  me: Me | undefined;
  filter: ChipFilter;
  segment: Segment;
  /** Today's plant tasks (`/api/v1/plant-tasks`), for the Work card's category pills and repeat marks. */
  tasks?: readonly PlantTaskItem[];
  workKind?: WorkKind;
};

/** One tile of the "Machine status" strip. `pressed` is the tile the lists are filtered by. */
export type CountTile = {
  id: Exclude<ChipFilter, ''>;
  label: string;
  value: number;
  tone: 'danger' | 'hold' | 'warning' | 'ok';
  pressed: boolean;
};

/** A ticket card drawn by `components/TicketCard.tsx`; `longest` puts the "Longest" tag on it. */
export type OpenCard = {
  ticket: Ticket;
  machine: string;
  quick: ActionSpec | null;
  longest: boolean;
  /** A plant task (ADR 0450): its category words and whether it comes from a repeat; null for any other ticket. */
  task?: {
    category: string;
    repeats: boolean;
    /** Past its day or its finish-by time and still open. */
    late: boolean;
    kind: string;
    who: string;
  } | null;
};

/** A follow-up task card: state pill, "reason · expected date" line, "Left by …" or "Follow-up task". */
export type TaskCard = {
  ticket: Ticket;
  machine: string;
  state: TaskState;
  overdue: boolean;
  line: string;
  meta: string;
};

/** A "Closed without a report" card: "Closed {at} by {who}" and its Fill report link. */
export type ReportCard = { ticket: Ticket; machine: string; meta: string };

/** A list under a hint line, or its empty sentence. */
export type CardBlock<C> = { hint: string; empty: string; cards: C[] };

/** Everything the Open screen draws (`/desk`), ready to print. */
export type OpenModel = {
  /** Breakdown count for the Open tab's badge. */
  badge: number;
  counts: CountTile[];
  /** The plant's machines: each count's bar is its share of them (ADR 0147). */
  fleet: number;
  /** "Showing machines down. Tap to show all." while a Down/Waiting/Support tile is pressed, else null. */
  showing: string | null;
  /** "Team now: nobody on a job" / "Team now: 1 on a job" / "Team now: n on jobs". */
  teamNow: string;
  segment: Segment;
  segments: { id: Segment; label: string; pressed: boolean }[];
  breakdowns: CardBlock<OpenCard> & { paused: { heading: string; cards: OpenCard[] } | null };
  tasks: CardBlock<TaskCard>;
  work: CardBlock<OpenCard> & {
    /** All / Plant tasks / Requests, with counts; null while the plant has no open plant task. */
    chips: { id: WorkKind; label: string; pressed: boolean }[] | null;
    /** "See all plant tasks" to `/desk/tasks`, shown with the chips. */
    seeAll: string | null;
  };
  /** "Closed without a report (n)"; null when there are none. */
  needsReport: { heading: string; hint: string; cards: ReportCard[] } | null;
  /** UX rule 60: one computed line per section; null when there is nothing worth saying. */
  takeaways: Takeaways;
  /** The words the View prints that are not list data. */
  words: {
    workKinds: string;
    longest: string;
    pickTicket: string;
    ticketPane: string;
    fillReport: string;
    chips: string;
    segments: string;
    waiting: string;
    needsReport: string;
  };
  /** What `components/TicketCard.tsx` needs to draw a card: the state's clock and who is who. */
  now: string;
  names: Record<string, string>;
};
