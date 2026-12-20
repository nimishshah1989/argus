import type { TableModel } from '../../../ui/v2/domain/engine-table.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import type { Drill } from '../../../ui/v2/drill.js';
import type { Takeaways } from '../../../ui/v2/takeaway.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';
import type { PlantWideModel } from '../dashboard/model.js';
import type { FixSignal } from '../fix-signals.js';
import type { RegisterGlance } from './glance.js';

/** One register: the engine's own count, load and age cards, its splits and its lists, with the answer first. */
export type RegisterPageModel = {
  id: string;
  /** The tab: CNC, Conventional, Process, Utilities, DG, Robots. */
  label: string;
  verdict: VerdictData;
  kpis: KpiData[];
  /** "See the N machines": this register's own machines in the drawer; absent when the page lists none (the page-wide drill stands). */
  drill?: Drill;
  /** The register at a glance: bold numbers, machines worst first, breakdowns against hours, the age profile. */
  glance?: RegisterGlance;
  /** The controller and make splits, the by-category table and the machine list, in the platform's order. */
  tables: TableModel[];
  /** The register's list of machines, first on its page (Bhaven's review rows 29, 37). */
  list: TableModel[];
  /** Its analytics page: the controller, make and category splits, each on its own (row 37). */
  analytics: TableModel[];
  /**
   * ADR 0072 layers 2 and 3, when the reply measured this register's machines (the age figure's breakdown hours):
   * the Fix-first signals, a plain list a new figure extends (the page keeps the three heaviest), and the measured
   * machines worst first. Absent when nothing was measured, so the page claims nothing about it.
   */
  fix?: {
    signals: FixSignal[];
    worst: TableModel | null;
    /** How many of the worst machines show first (the S03 wireframe's five), and the words of the control for the rest. */
    top: number;
    showAll: string;
    showTop: string;
    title: string;
    sub: string;
    allNormal: string;
  };
};

export type RegistersWords = {
  tabs: string;
  /** The register's two views: its list of machines, and its analytics (Bhaven's review row 37). */
  views: string;
  list: string;
  /** "{register} analytics" for each page, by page id. */
  analytics: Record<string, string>;
  /** "{n} machines on this register", over the list. */
  count: Record<string, string>;
  /** The register's document title when the plant has set none (Bhaven's review row 24). */
  docTitle: string;
  why: string;
  /** The closed "All the numbers" that holds every card and table the register printed before. */
  allNumbers: string;
  /** The heading over the insight cards, which read the whole plant and not one register. */
  plantWide: string;
  plantWideSub: string;
};

/** Everything the Machines register prints. The registers that came back, in order; the URL picks one. */
export type RegistersModel = {
  pages: RegisterPageModel[];
  /**
   * The old tool's three tiles over the register (Bhaven's review row 37): total machines (every register but the
   * utilities and the DG sets), utilities and DG sets. Each opens its register.
   */
  tiles: KpiData[];
  /** "See the machines": every machine the registers list, whatever page is open (no count on a page equals it). */
  drill?: Drill;
  /**
   * The Dashboard's plant-wide figures (ADR 0078): Machine data, the machines failing faster, the bubble chart, the
   * expansion timeline and the machines table, drawn in every register's "All the numbers"; absent when not read.
   */
  plant?: PlantWideModel;
  /** Every table's computed line on every page, keyed `<page id>-<table id>` (ADR 0035, ticket 655). */
  takeaways?: Takeaways;
  source: string;
  words: RegistersWords;
};
