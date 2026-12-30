import type { AssetRegisterReply, PmOccurrenceReply, ServiceTypeReply } from '@uptimo/shared';
import type { Translate } from '../figures/read.js';
import type { Cell, TableModel } from '../figures/table.js';
import { tableWords, type CommonWords } from '../figures/words.js';
import { pmStageKey } from '../pm-phase.js';
import { isUnnumberedPm } from '../ticket-ref.js';
import { plantDay } from '../../../ui/v2/format.js';

/**
 * A machine's PM plan, AMC / extended warranty and legal compliance, as the old platform's sheets show them
 * (Bhaven's review rows 44 and 45; DOC. NO. CE-MTN-F-02 and CE-MTN-F-01). Pure: the live block hands in the replies.
 * The columns are the old export's own, less "Sr." and "Machine ID" (the page is one machine).
 */
type Ctx = { t: Translate; c: CommonWords };

const DASH = '—';
const NOT_RENEWING = ' · not renewing';
const SEPARATOR = '·';
const AMC_KINDS: ReadonlySet<string> = new Set(['amc', 'warranty']);
const LEGAL_KINDS: ReadonlySet<string> = new Set(['legal', 'calibration']);

const text = (value: string | null | undefined): Cell =>
  value ? { text: value, sort: value } : { text: DASH, sort: '' };
/** A plant day as every table prints it ("10-Feb-2026"), sorting by the day itself. */
const day = (value: string | null | undefined): Cell =>
  value ? { text: plantDay(value), sort: value } : { text: DASH, sort: '' };
const num = (n: number | null): Cell =>
  n === null ? { text: DASH, sort: -1 } : { text: String(n), sort: n };

/** A plant day plus some days, as a plant day. */
export function addDays(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Whole months from one plant day to another; a term that ends the day before an anniversary counts that month. */
export function monthsBetween(from: string | null, to: string | null): number | null {
  if (!from || !to || to < from) return null;
  const [fy, fm, fd] = from.split('-').map(Number) as [number, number, number];
  const [ny, nm, nd] = addDays(to, 1).split('-').map(Number) as [number, number, number];
  const whole = (ny - fy) * 12 + (nm - fm) - (nd < fd ? 1 : 0);
  return whole > 0 ? whole : null;
}

function table(id: string, cols: readonly string[], rows: Cell[][], ctx: Ctx): TableModel {
  const title = ctx.t(`review.upkeep.${id}.title`);
  return {
    id: `machine-${id}`,
    title,
    header: cols.map((col) => ({
      label: ctx.t(`review.upkeep.col.${col}`),
      numeric: col.endsWith('Months'),
    })),
    rows,
    chips: [],
    words: tableWords(ctx.c, title, rows.length),
  };
}

const PM_COLS = [
  'planDate',
  'source',
  'recordId',
  'doneDate',
  'targetDate',
  'shift',
  'routine',
  'stage',
  'report',
];

/** A done date's PM report: a button that downloads its PDF (Bhaven PM24); the action id names the job. */
export const PDF_ACTION = 'pdf:';

/** The PM plan: every planned date, oldest first, with the day it must be done by (plan day plus tolerance). */
export function pmPlanTable(
  items: readonly PmOccurrenceReply[],
  ctx: Ctx,
  opens = false,
): TableModel {
  const rows = [...items]
    .sort((a, b) => a.plannedOn.localeCompare(b.plannedOn))
    .map((item) => [
      // a planner's press on the day opens that date as a full page, with its moves (PM27)
      opens ? { ...day(item.plannedOn), action: item.id } : day(item.plannedOn),
      text(ctx.t(`review.upkeep.source.${item.source}`)),
      // a job under way has no number yet, so the column stays empty rather than print its stored one (ADR 0276)
      text(item.ticket && !isUnnumberedPm(item.ticket.ref) ? item.ticket.ref : null),
      day(item.doneOn),
      day(addDays(item.plannedOn, item.toleranceDays)),
      // the old sheet's "Machine shift": the date came from moving the machine to another cell
      text(item.source === 'move' ? ctx.t('review.upkeep.shifted') : null),
      text(item.planTitle),
      text(ctx.t(pmStageKey(item.stage, item.ticket?.status))),
      item.stage === 'done' && item.ticket
        ? { text: ctx.t('review.upkeep.pdf'), sort: 1, action: `${PDF_ACTION}${item.ticket.id}` }
        : text(null),
    ]);
  return table('pm', PM_COLS, rows, ctx);
}

const mine = (rows: readonly AssetRegisterReply[], machineId: string, kinds: ReadonlySet<string>) =>
  rows
    .filter((row) => row.active && row.machineId === machineId && kinds.has(row.kind))
    .sort((a, b) => (a.startsOn ?? '').localeCompare(b.startsOn ?? ''));

/**
 * What the Services card adds to the two register tables (ADR 0343): the company's types by id, so a line with a type
 * names it, and `opens`, which gives each line a Change button (the action id is `LINE_ACTION` + the line's id).
 */
export interface LineExtras {
  types?: ReadonlyMap<string, ServiceTypeReply>;
  opens?: boolean;
}
export const LINE_ACTION = 'line:';

const typeOf = (row: AssetRegisterReply, extras: LineExtras): ServiceTypeReply | undefined =>
  row.serviceTypeId ? extras.types?.get(row.serviceTypeId) : undefined;

/** A Change button cell for a line, when the card lets the reader change lines. */
const changeCell = (row: AssetRegisterReply, ctx: Ctx): Cell => ({
  text: ctx.t('review.upkeep.change'),
  sort: 0,
  action: `${LINE_ACTION}${row.id}`,
});

/** The AMC type a note carries (R4: `<type>` or `<type> · not renewing`), or the kind's own word. */
function amcType(
  row: AssetRegisterReply,
  t: Translate,
  extras: LineExtras = {},
): { type: string; noRenew: boolean } {
  const note = row.notes ?? '';
  const noteFlag = note.endsWith(NOT_RENEWING);
  const fromNote = (noteFlag ? note.slice(0, -NOT_RENEWING.length) : note).trim();
  const type = typeOf(row, extras)?.name ?? fromNote;
  return {
    type: type || t(`plant.registers.kind.${row.kind}`),
    noRenew: noteFlag || row.notRenewing === true,
  };
}

const AMC_COLS = ['type', 'start', 'tenureMonths', 'end', 'vendor', 'noRenew'];

/** AMC / extended warranty: one line per contract on this machine. */
export function amcTable(
  rows: readonly AssetRegisterReply[],
  machineId: string,
  ctx: Ctx,
  extras: LineExtras = {},
): TableModel {
  const lines = mine(rows, machineId, AMC_KINDS).map((row) => {
    const { type, noRenew } = amcType(row, ctx.t, extras);
    const vendor = [row.vendor, row.reference].filter(Boolean).join(' / ');
    return [
      text(type),
      text(row.startsOn),
      num(row.months ?? monthsBetween(row.startsOn, row.endsOn)),
      text(row.endsOn),
      text(vendor),
      text(noRenew ? ctx.t('review.upkeep.yes') : null),
      ...(extras.opens ? [changeCell(row, ctx)] : []),
    ];
  });
  return table('amc', extras.opens ? [...AMC_COLS, 'change'] : AMC_COLS, lines, ctx);
}

/** A legal note's first `·` part is the test, the rest its form (R4). */
function legalParts(note: string | null): { name: string; form: string } {
  const value = note ?? '';
  const at = value.indexOf(SEPARATOR);
  if (at < 0) return { name: value.trim(), form: '' };
  return { name: value.slice(0, at).trim(), form: value.slice(at + 1).trim() };
}

const LEGAL_COLS = ['test', 'form', 'lastTest', 'validMonths', 'nextDue', 'certificate'];

/** Legal compliance (tests and calibrations): one line per test on this machine. */
export function legalTable(
  rows: readonly AssetRegisterReply[],
  machineId: string,
  ctx: Ctx,
  extras: LineExtras = {},
): TableModel {
  const lines = mine(rows, machineId, LEGAL_KINDS).map((row) => {
    const type = typeOf(row, extras);
    const { name, form } = type
      ? { name: type.name, form: type.form ?? '' }
      : legalParts(row.notes);
    return [
      text(name || ctx.t(`plant.registers.kind.${row.kind}`)),
      text(form),
      text(row.startsOn),
      num(row.months ?? monthsBetween(row.startsOn, row.dueOn)),
      text(row.dueOn),
      text(row.reference),
      ...(extras.opens ? [changeCell(row, ctx)] : []),
    ];
  });
  return table('legal', extras.opens ? [...LEGAL_COLS, 'change'] : LEGAL_COLS, lines, ctx);
}
