import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import type { MessageKey } from '@uptimo/shared/i18n';
import type { ResourceSpec } from '../data/index.js';
import type { IconComponent } from '../ui/icon.js';

export type LabelKey = MessageKey | `gallery:${string}`;
export interface CrudRow {
  id: string;
  active: boolean;
}
/** The rows of each lookup resource (`CrudSpec.lookups`), by name; a spec casts what it reads. */
export type Lookups = Record<string, unknown[]>;
/** A reply schema's keys, as the D05 guard reads them without pulling its library into the app. */
export interface ReplySchema {
  shape: Record<string, unknown>;
}
/** What a spec's functions read: the lookup rows by name, the translator, and the plant's zone. */
export interface CrudCtx {
  lookups: Lookups;
  t: TFunction;
  /** The plant's time zone, so a rendered time lands on the same day the server's filters use. */
  timeZone?: string;
}
export interface CrudChoice {
  value: string;
  label: string;
}
export interface CrudField {
  /** A reply key, or a write-only field a form sends (a new temporary password). */
  name: string;
  labelKey: LabelKey;
  required?: boolean;
  /** Asked only when adding (a login's first temporary password). */
  requiredOnAdd?: boolean;
  /** `choice` picks one of `choices`; `time` is HH:MM; `date` is a day. */
  kind?: 'text' | 'time' | 'date' | 'choice' | 'number';
  choices?: (c: CrudCtx) => CrudChoice[];
  /** Asked when adding only: the row keeps it once made (its code, its segment). */
  addOnly?: boolean;
}
/** How a row reads on a phone and in the table's first column. */
export interface CrudLook {
  title: string;
  sub?: string;
  /**
   * The sub line only repeats the table's own columns (role, team, shift...). A wide table already shows them, so it
   * cuts the line to one line there and a row stays two lines high; the phone keeps it whole (23 Dec, People rows were
   * 190 px).
   */
  subRepeats?: true;
  lead?: ReactNode;
  chip?: ReactNode;
  /** A tag under the row's sub line (icon and word), shown on the phone row and in the table's first column. */
  tag?: ReactNode;
  /** A full-width line under the phone row (a row's own switch). */
  extra?: ReactNode;
}
export interface CrudColumn<Row> {
  labelKey: LabelKey;
  cell: (row: Row, c: CrudCtx) => ReactNode;
  sortKey?: (row: Row, c: CrudCtx) => string | number;
  /** The list opens sorted on this column, this way (People by team, 29 Dec); the reader's own sort then wins. */
  initialSort?: 'asc' | 'desc';
  /** Rows with the same value share a band while sorted together (a team's people), as the kit table's `group`. */
  group?: (row: Row, c: CrudCtx) => string;
}
export interface CrudToggle {
  /** The switch's own words, with `{{name}}`: "Hide Stabilizer". */
  labelKey: LabelKey;
  /** The switch reads "on" when the row is switched off (a hidden flag). */
  inverted?: boolean;
  /** The word shown beside the switch, so its state reads without the column header (29 Dec: "Hide"). */
  wordKey?: LabelKey;
}
/** Switching a row off asks why first; the reason is required and the switch is only then sent. */
export interface CrudSwitchOff {
  /** What switching this row off does, under the title. */
  hintKey?: LabelKey;
  /** The reason travels with the switch (a person's audit line keeps it). */
  sendReason?: boolean;
}
/** Switching a row on needs a value first (a login's new temporary password). */
export interface CrudSwitchOn {
  field: string;
  labelKey: LabelKey;
  hintKey?: LabelKey;
}
/** One action over the ticked rows, confirmed with a reason and the count it will touch. */
export interface CrudBulkAction<Row> {
  id: string;
  /** The button's words. */
  labelKey: LabelKey;
  /** The confirmation's title, with `{{count}}`. */
  titleKey: LabelKey;
  hintKey?: LabelKey;
  /** A value the action needs first (the new shift). */
  field?: { name: string; labelKey: LabelKey; choices?: (c: CrudCtx) => CrudChoice[] };
  /** Runs once per ticked row; a number is an extra count it reports (devices signed out). */
  run: (row: Row, values: Record<string, string>) => Promise<number | void>;
  /** The success line when the action has its own count to report, with `{{extra}}`. */
  doneKey?: LabelKey;
  /** Who the action reaches and where they stand now, listed in the confirmation before it runs. */
  preview?: (rows: Row[], c: CrudCtx) => string;
}
/** One dropdown filter: its name, and the row's value for it (an empty value is never an option). */
export interface CrudSelect<Row> {
  key: string;
  labelKey: LabelKey;
  /** The first option, "All teams". */
  allKey?: LabelKey;
  value: (row: Row, c: CrudCtx) => string;
}
export interface CrudBulk<Row> {
  actions: CrudBulkAction<Row>[];
  /** Rows that open already ticked (a whole area or type ticked one step up, Settings > Machines). */
  ticked?: (row: Row) => boolean;
}
export interface CrudSpec<Row extends CrudRow> extends ResourceSpec {
  titleKey: LabelKey;
  emptyKey: LabelKey;
  /** The Add button and the add sheet; default "Add". */
  addKey?: LabelKey;
  /** `false`: a one-row screen with nothing to add, so no Add button and no add sheet. */
  addable?: false;
  /** The reply the list returns (D05): every key is a form field or declared hidden. */
  schema?: ReplySchema;
  /** Reply keys the screen never shows, each with the reason; the D05 guard permits only these. */
  hidden?: Record<string, string>;
  /** Reply keys the screen shows but never edits, each with the reason (a last sign-in). */
  readOnly?: Record<string, string>;
  /** Form fields, and the table columns when the spec has no `look`. */
  fields: CrudField[];
  /** Resources the choices and the row look draw on (segments, machines), read once and cached. */
  lookups?: Record<string, ResourceSpec>;
  /** With it: a phone list of rows and a sortable desktop table (`columns` after the first). */
  look?: (row: Row, c: CrudCtx) => CrudLook;
  columns?: CrudColumn<Row>[];
  /** Filter chips above the list, with a count each. */
  filter?: {
    allKey: LabelKey;
    options: (c: CrudCtx) => { code: string; name: string }[];
    of: (row: Row, c: CrudCtx) => string | null;
  };
  /** One more chip after the filters: the rows `test` passes, with their count ("2 machines not counted"). */
  flag?: { labelKey: LabelKey; icon: IconComponent; test: (row: Row) => boolean };
  /** More chips after the filter's own (a second way to narrow the list, such as People by level). */
  chips?: (c: CrudCtx) => { code: string; name: string; test: (row: Row) => boolean }[];
  search?: { labelKey: LabelKey; text: (row: Row, c: CrudCtx) => string };
  /**
   * Dropdown filters beside the search (ADR 0036 R16), for a list with many kinds of row: one menu each instead of a
   * chip per kind, so a chip row never wraps over two lines with half its chips at 0 (People by team and level).
   */
  selects?: (c: CrudCtx) => CrudSelect<Row>[];
  /**
   * The row's own page (a person): its button sits in the action column beside Edit. A switched-off row shows its
   * Switch on there instead, switching off is the bulk bar's, and the list has no On/Off column (the row says it).
   */
  open?: {
    labelKey: (row: Row, c: CrudCtx) => LabelKey;
    href: (row: Row) => string;
    /** The row's page edits it too, so the row has this one button and no Edit (29 Dec). */
    only?: true;
  };
  /** One more button in a row's action cell, before its own page or switch (People: send the login on WhatsApp). */
  rowExtra?: (row: Row, c: CrudCtx) => ReactNode;
  /** Phone rows grouped under a heading (groups under their segment). */
  section?: (row: Row, c: CrudCtx) => { key: string; title: string; lead?: ReactNode };
  /** `false`: no switch on the list (a machine's status is a field). A switch config: a labelled switch. Default: Switch off/on button. */
  toggle?: false | CrudToggle;
  /** With it, switching off asks a reason first. */
  switchOff?: CrudSwitchOff;
  /** With it, switching on asks a value first (a new temporary password). */
  switchOn?: CrudSwitchOn;
  /** With it, rows carry a tick box and a bulk bar appears while any is ticked. */
  bulk?: CrudBulk<Row>;
  /** Only these rows are listed, counted and ticked: the machine tree's chosen area or type (S85). */
  scope?: (row: Row) => boolean;
  /** A line under the form, from what the fields hold now. */
  note?: (values: Record<string, string>, row: Row | null, c: CrudCtx) => string | null;
  /** Fields saved by their own route after the row (a machine's criticality refreshes its open tickets). */
  separate?: Record<string, (id: string, value: string) => Promise<unknown>>;
  /** Query keys a write must also refresh: a wait reason renames the desk's `config.lists.wait_reason`. */
  invalidates?: readonly string[];
  introKey?: LabelKey;
  footnoteKey?: LabelKey;
}
