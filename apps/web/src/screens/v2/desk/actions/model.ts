import type { BoardNudgeReply, DeskActionsReply, FocusNote } from '@uptimo/shared';
import type { EntityChipProps } from '../../../../ui/v2/entity-chip.js';
import {
  focusActions,
  type FocusAction,
  type FocusLane,
} from '../../../analytics/team-focus-actions.js';
import { plainTitle, type Names } from '../../action-center/text.js';
import { machineChip } from '../../figures/read.js';
import { withNotes } from '../../team-focus/adapter.js';

/**
 * The Desk's Actions board (ADR 0350, wireframe S88), pure: the board's nudges and the month's Team Focus actions in,
 * the columns of cards out. A card is one thing a person can act on: open (or in progress), never good news, never a
 * record to fix. A card given to the person signed in sits in "Given to you"; every other card sits in the column
 * its weight says (a nudge by priority, a Team Focus action by its lane).
 */
export const COLUMNS = ['waiting', 'given', 'fix', 'check', 'decide', 'plan'] as const;
export type ColumnId = (typeof COLUMNS)[number];
export type Tone = 'risk' | 'plan' | 'decide' | 'loss';

export const COLUMN_TONE: Record<ColumnId, Tone> = {
  waiting: 'decide',
  given: 'plan',
  fix: 'loss',
  check: 'risk',
  decide: 'decide',
  plan: 'plan',
};

/** What a card's one button writes: an Action Center nudge, or a Team Focus action of a month. */
export type CardWrite =
  | { kind: 'nudge'; key: string }
  | { kind: 'focus'; key: string; period: string; status: string; note: string }
  | { kind: 'approval'; id: string }
  /** Leave, travel or an expense waiting for the reader's signature: opens My requests (ADR 0430). */
  | { kind: 'request'; id: string; to: string };

export interface ActionCard {
  id: string;
  column: ColumnId;
  chips: EntityChipProps[];
  title: string;
  /** Hours a month at stake; null when the source does not size it (a nudge). */
  hours: number | null;
  /** Who has it; empty when nobody does. */
  owner: string;
  /** A second line under the title: a due date, who sent it. Empty when there is none. */
  line: string;
  /** Where Open goes: the first machine's page, or null when the card names none. */
  machine: string | null;
  write: CardWrite;
}

const NUDGE_COLUMN: Record<Exclude<BoardNudgeReply['sev'], 'info'>, ColumnId> = {
  high: 'fix',
  med: 'check',
  low: 'plan',
};

/** Team Focus lanes (team-focus/adapter.ts KIND_OF): A inspect, B fix, C decide, D and F plan. E is a record gap. */
const LANE_COLUMN: Partial<Record<FocusLane, ColumnId>> = {
  A: 'check',
  B: 'fix',
  C: 'decide',
  D: 'plan',
  F: 'plan',
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export interface BoardInput {
  reply: DeskActionsReply;
  /** The plant's machines: id to code. */
  codeOf: (id: string) => string | null;
  /** The signed-in person's name; empty for a login with no person. */
  me: string;
}

function namesOf(codeOf: (id: string) => string | null, dash: string): Names {
  return {
    codeOf,
    machine: (code) => machineChip(code),
    person: () => null,
    cell: (name) => ({ kind: 'cell', id: name, label: name }),
    dash,
  };
}

/** A nudge someone can still act on: open or taken, never good news. */
const actionable = (
  nudge: BoardNudgeReply,
): nudge is BoardNudgeReply & { sev: Exclude<BoardNudgeReply['sev'], 'info'> } =>
  nudge.sev !== 'info' && (nudge.status === 'open' || nudge.status === 'ack');

const isMe = (owner: string, me: string) => owner !== '' && me !== '' && same(owner, me);

function nudgeCards(input: BoardInput): ActionCard[] {
  const names = namesOf(input.codeOf, '');
  return input.reply.board.nudges.filter(actionable).map((nudge): ActionCard => {
    const owner = (nudge.ack?.owner ?? '').trim();
    const codes = nudge.machines.flatMap((id) => input.codeOf(id) ?? []);
    return {
      id: `nudge:${nudge.key}`,
      column: isMe(owner, input.me) ? 'given' : NUDGE_COLUMN[nudge.sev],
      chips: codes.map((code) => machineChip(code)),
      title: plainTitle(nudge.title, nudge.machines, names),
      hours: null,
      owner,
      line: nudge.ack?.due ?? '',
      machine: codes[0] ?? null,
      write: { kind: 'nudge', key: nudge.key },
    };
  });
}

function focusCards(input: BoardInput): ActionCard[] {
  const notes: Record<string, FocusNote> = input.reply.notes?.notes ?? {};
  const period = input.reply.notes?.period;
  // No notes read means no owners known: the actions wait rather than all reading as nobody's.
  if (input.reply.focus === null || period === undefined) return [];
  const actions: FocusAction[] = withNotes(focusActions(input.reply.focus), notes);
  return actions.flatMap((action): ActionCard[] => {
    const lane = LANE_COLUMN[action.lane];
    if (!lane || action.status === 'done' || action.status === 'skip') return [];
    const mine = isMe(action.owner, input.me);
    return [
      {
        id: `focus:${action.key}`,
        column: mine ? 'given' : lane,
        chips: action.machine === null ? [] : [machineChip(action.machine)],
        title: action.title,
        hours: action.stake,
        owner: action.owner,
        line: '',
        machine: action.machine,
        write: { kind: 'focus', key: action.key, period, status: action.status, note: action.note },
      },
    ];
  });
}

/** Biggest first: hours a month, then sized before unsized, then the title for a steady order. */
function byWeight(a: ActionCard, b: ActionCard): number {
  return (b.hours ?? -1) - (a.hours ?? -1) || a.title.localeCompare(b.title);
}

export interface Column {
  id: ColumnId;
  tone: Tone;
  cards: ActionCard[];
}

export interface ActionsBoard {
  columns: Column[];
  counts: { open: number; nobody: number; waiting: number; given: number };
}

/** The board: every column that holds a card, in the drawing's order, and the four counts above it. */
export function boardOf(input: BoardInput, approvals: readonly ActionCard[] = []): ActionsBoard {
  const cards = [...approvals, ...nudgeCards(input), ...focusCards(input)];
  const columns = COLUMNS.map((id) => ({
    id,
    tone: COLUMN_TONE[id],
    cards: cards.filter((card) => card.column === id).sort(byWeight),
  })).filter((column) => column.cards.length > 0);
  const work = cards.filter((card) => card.column !== 'waiting');
  return {
    columns,
    counts: {
      open: cards.length,
      nobody: work.filter((card) => card.owner === '').length,
      waiting: cards.filter((card) => card.column === 'waiting').length,
      given: cards.filter((card) => card.column === 'given').length,
    },
  };
}
