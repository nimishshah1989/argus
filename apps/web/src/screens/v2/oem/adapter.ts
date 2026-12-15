import type { FiguresReply } from '@uptimo/shared/analytics';
import { OEM_CAUSES, OEM_CAUSE_LABELS, type OemCause } from '@uptimo/shared/oem-cause';
import { kpiCard, sentence, verdictOf } from '../figures/point.js';
import {
  machineChip,
  pagesOf,
  sourceLine,
  withoutMoney,
  type RegisterTable,
  type Translate,
} from '../figures/read.js';
import { NOT_A_FIGURE, engineTable, type Cell, type TableModel } from '../figures/table.js';
import { commonWords, tableWords, type CommonWords } from '../figures/words.js';
import type { OemDecideWords, OemModel } from './model.js';
import { causeFacts, type CauseBarWords } from './cause-bars.js';

/** The column of the breakdown table that holds each breakdown's decided cause (ADR 0051). */
const CAUSE = 'Cause';
/** The words a cause is shown in, by the engine's printed label. */
const CAUSE_KEY: Record<OemCause, string> = {
  oem: 'v2m.oem.cause.oem',
  install: 'v2m.oem.cause.install',
  ours: 'v2m.oem.cause.ours',
  undecided: 'v2m.oem.cause.none',
};
const causeOfLabel = (label: string): OemCause | undefined =>
  OEM_CAUSES.find((cause) => OEM_CAUSE_LABELS[cause] === label);

const machine = (cell: string): Cell => ({ text: cell, sort: cell, chip: machineChip(cell) });
const machines = (cell: string): Cell => {
  const codes = cell.split(/,\s*/).filter((code) => code !== '');
  return { text: cell, sort: cell, chips: codes.map((code) => machineChip(code)) };
};

/**
 * One row's Cause cell in "Every breakdown on a young machine: decide the cause" (ADR 0051): the cause's label as text,
 * sorted by it; a reader who may decide gets `action: 'cause:<ticketId>'` (EngineTable draws it as a button that opens
 * the picker). No ticket id for the row, or a reader who may not decide: plain text, no action.
 */
export function causeCell(label: string, ticketId: string | undefined, mayDecide: boolean): Cell {
  const cell: Cell = { text: label, sort: label };
  return mayDecide && ticketId ? { ...cell, action: `cause:${ticketId}` } : cell;
}

type Decide = { mayDecide: boolean; t: Translate; causes: Record<string, OemCause> };

/** The Cause column in the reader's words, a button per row with a ticket for a reader who may decide. */
function withCauses(table: RegisterTable, model: TableModel, d: Decide): TableModel {
  const raw = table.header.indexOf(CAUSE);
  const at = model.header.findIndex((h) => h.label === CAUSE);
  if (raw < 0 || at < 0) return model;
  const rows = model.rows.map((row, i) => {
    const printed = table.rows[i]?.[raw] ?? '';
    const cause = causeOfLabel(printed);
    const ticketId = table.rowTicketIds?.[i] || undefined;
    if (ticketId && cause) d.causes[ticketId] = cause;
    const label = cause ? d.t(CAUSE_KEY[cause]) : printed;
    return row.map((cell, c) => (c === at ? causeCell(label, ticketId, d.mayDecide) : cell));
  });
  const chips = model.chips.map((chip) => {
    const cause = causeOfLabel(chip.key);
    const label = cause ? d.t(CAUSE_KEY[cause]) : chip.key;
    return { ...chip, key: label, label };
  });
  return { ...model, rows, chips };
}

function tableOf(table: RegisterTable, c: CommonWords, d: Decide): TableModel {
  const title = table.title ?? '';
  const hasCause = table.header.includes(CAUSE);
  const model = engineTable(table, {
    id: title,
    title,
    words: tableWords(c, title, table.rows.length),
    skip: NOT_A_FIGURE,
    chip: { Machine: machine, 'Which machines': machines },
    ...(hasCause
      ? { chipColumn: CAUSE }
      : table.header.includes('Main cause')
        ? { chipColumn: 'Main cause' }
        : {}),
  });
  return hasCause ? withCauses(table, model, d) : model;
}

/** "71 of 72 breakdowns have no cause decided yet", counted from the Cause column; null when there is none. */
function undecidedLine(tables: readonly RegisterTable[], t: Translate): string | null {
  const table = tables.find((candidate) => candidate.header.includes(CAUSE));
  if (!table || table.rows.length === 0) return null;
  const at = table.header.indexOf(CAUSE);
  const n = table.rows.filter((row) => causeOfLabel(row[at] ?? '') === 'undecided').length;
  if (n === 0) return null;
  // The catalogue writes {{n}} so the Gujarati keeps its gaps: filled here, so a reader's `t` never has to.
  const values: Record<string, number> = { n, total: table.rows.length };
  return t('v2m.oem.cause.undecided').replace(/\{\{(\w+)\}\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );
}

type Kpi = { value: string };
function headlineOf(kpis: readonly Kpi[], t: Translate, none: string) {
  const [young, breakdowns, , oem] = kpis;
  return young && breakdowns && oem
    ? sentence(t('v2m.oem.headline'), {
        young: young.value,
        breakdowns: breakdowns.value,
        oem: oem.value,
      })
    : sentence(t('v2m.oem.headlineFew'), { young: young?.value ?? none });
}

function decideWords(t: Translate): OemDecideWords {
  return {
    title: t('v2m.oem.cause.title'),
    sub: t('v2m.oem.cause.sub'),
    field: t('v2m.oem.cause.field'),
    causes: OEM_CAUSES.map((cause) => ({ value: cause, label: t(CAUSE_KEY[cause]) })),
    save: t('v2m.oem.cause.save'),
    back: t('v2m.oem.cause.back'),
    saved: t('v2m.oem.cause.saved'),
    refused: t('v2m.oem.cause.refused'),
  };
}

function barWords(t: Translate): CauseBarWords {
  return {
    title: t('elevate.oemCause.title'),
    sub: t('elevate.oemCause.sub'),
    aria: t('elevate.oemCause.aria'),
    category: t('elevate.oemCause.category'),
    value: t('elevate.oemCause.value'),
    causes: {
      oem: t(CAUSE_KEY.oem),
      install: t(CAUSE_KEY.install),
      ours: t(CAUSE_KEY.ours),
      undecided: t(CAUSE_KEY.undecided),
    },
  };
}

/** The OEM screen from the engine's `oem-analytics` figure; null while the engine has not computed it. The figure carries no rupee (ADR 0051); a reader who `mayDecide` gets a button per breakdown that opens the cause picker. */
export function oemModel(
  reply: FiguresReply,
  t: Translate,
  reader: { mayDecide: boolean },
): OemModel | null {
  const page = pagesOf(reply, 'oem-analytics')?.[0];
  if (!page) return null;
  const c = commonWords(t);
  const source = sourceLine(c.source, reply.asOf);
  const kpis = page.kpis.map((kpi) => ({
    ...kpi,
    sub: kpi.sub === null ? kpi.sub : withoutMoney(kpi.sub),
  }));
  const [young, breakdowns] = kpis;
  const headline = headlineOf(kpis, t, c.none);
  const decide: Decide = { mayDecide: reader.mayDecide, t, causes: {} };
  const tables = page.tables.map((table) => tableOf(table, c, decide));
  const undecided = undecidedLine(page.tables, t);
  const facts = causeFacts(page.tables);
  return {
    verdict: verdictOf(headline, breakdowns?.sub ?? young?.sub ?? '', [
      t('v2m.oem.why'),
      ...(undecided ? [undecided] : []),
    ]),
    kpis: kpis.map((kpi, i) => kpiCard(`oem-${i}`, i === 0 ? 'machines' : 'wrench', kpi, source)),
    tables,
    source,
    words: { why: c.why },
    ...(facts.length > 0 ? { causeBars: { facts, words: barWords(t) } } : {}),
    ...(reader.mayDecide ? { decide: { causes: decide.causes, words: decideWords(t) } } : {}),
  };
}
