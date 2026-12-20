import type { Drill } from '../../../ui/v2/drill.js';
import type { EntityChipProps } from '../../../ui/v2/entity-chip.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import type { Takeaways } from '../../../ui/v2/takeaway.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';
import type { TableModel } from '../figures/table.js';

/** A label over its value, with a quiet line under it for what is not the value (a basis, why it is missing). */
export type Fact = { id: string; label: string; value: string; note?: string };

/** What a block with rows to open says: its title, its facts or lines, and the way to the rows behind it. */
export type Block = { title: string; drill?: Drill };

/** The reliability fit as the page prints it: the basis, three figures, the sample, the quartiles, the trend word. */
export type FitModel = {
  heading: string | null;
  figures: Fact[];
  /** The basis, sample, quartile and shortfall sentences, in reading order. */
  lines: string[];
  trend: { word: string; slope: string } | null;
};

/** One open task or PM job: its reference (the way to the desk), the problem, its status and, for PM, its day. */
export type TaskRow = {
  id: string;
  ref: string;
  problem: string;
  scheduled: string | null;
  overdue: string | null;
  status: string;
  href: string;
};

/** How the machine is right now: a word, its tone and, when it is stopped, the way to the ticket. */
export type StatusModel = {
  text: string;
  tone: 'loss' | 'risk' | 'gain';
  ticket: { ref: string; href: string } | null;
};

/**
 * The work on one machine, from the plant's own tickets and lists: who it is, how it is right now, what is open on it,
 * every breakdown it has had and who worked on them. Anyone who works at the desk reads this much (ADR 0085).
 */
export type MachineWorkModel = {
  machine: {
    id: string;
    code: string;
    chip: EntityChipProps;
    type: string;
    cell: EntityChipProps | null;
  };
  /** Null when the open tickets could not be read. */
  status: StatusModel | null;
  /** The plant's time zone: "Record a change" defaults to the plant's today in it. */
  timeZone: string;
  tasks: Block & {
    asOf: string;
    /** Why the lists cannot be read, or null when they can. */
    unavailable: string | null;
    open: { title: string; empty: string; rows: TaskRow[] };
    pm: { title: string; empty: string; rows: TaskRow[] };
  };
  /** The machine's open breakdown, whose AI diagnosis the page shows (wireframe S29 note); null when none is open. */
  breakdown: { ticketId: string; ref: string } | null;
  history: Block & {
    none: string;
    /** Why the breakdowns cannot be read, or null when they can. */
    unavailable: string | null;
    table: TableModel | null;
    /** "The newest 200 tickets are read"; null when the plant holds no more than the page. */
    capped: string | null;
  };
  people: Block & { none: string; table: TableModel | null };
  /** `machine.tasks`, and for the full page `machine.spares` (ADR 0031 §5). */
  takeaways: Takeaways;
  /** Where the figures come from; null for the work alone, which carries no engine figure. */
  source: string | null;
  words: { why: string; seeRows: string };
};

/**
 * Everything the Machine page prints for one machine: its work, and on top of it the engine's `machine-page` and
 * `reliability` figures. A fact the plant never recorded is left out or says so; it is never a zero and never a guess.
 */
export type MachinePageModel = MachineWorkModel & {
  verdict: VerdictData;
  /** Age, floor area, the two loads, breakdowns, breakdown hours, MTTR and PM hours. */
  kpis: KpiData[];
  /** The row of key figures under the nameplate (Bhaven's review row 43). */
  keyFigures: KpiData[];
  breakdowns: Block & { facts: Fact[] };
  reliability: Block & { note: string | null; fit: FitModel | null };
  spares: Block & {
    note: string | null;
    ranked: string;
    table: TableModel | null;
    /** "15 parts, 5 shown"; null when every part is shown. */
    topLine: string | null;
  };
  moves: Block & { table: TableModel | null; none: string };
  nameplate: Block & { facts: Fact[]; none: string };
  pm: Block & { facts: Fact[] };
  completeness: Block & { fact: Fact };
};

/** What the page holds for a login: the full page, or the work alone for a login that does not read analytics. */
export type MachineModel = MachinePageModel | MachineWorkModel;

/** The full page carries the engine's figures; the work alone does not. */
export const hasFigures = (model: MachineModel): model is MachinePageModel => 'kpis' in model;
