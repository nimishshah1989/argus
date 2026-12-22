import type {
  Spare,
  SpareLine,
  SpareListReply,
  SparesAnalysisReply,
  StockMappingBody,
  StockPreviewReply,
  StockRowState,
} from '@uptimo/shared';
import { ApiError } from '../../../data/index.js';
import { formatMinutes } from '../../../ui/v2/format.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import type { TakeawayData } from '../../../ui/v2/takeaway.js';

/** The words the model needs, as the screen's `t` gives them. */
export type Words = (key: string, values?: Record<string, unknown>) => string;

export const TABS = ['stock', 'names', 'used', 'critical', 'files'] as const;
export type Tab = (typeof TABS)[number];

/** The tab in the address (`?tab=used`); anything else is the first. */
export const tabOf = (search: string): Tab => {
  const asked = new URLSearchParams(search).get('tab');
  return (TABS as readonly string[]).includes(asked ?? '') ? (asked as Tab) : 'stock';
};

export type StockState = 'below' | 'low' | 'pending' | 'unknown' | 'ok';

/** What a spare's row says: below zero, at or below its minimum, a typed name, no figure yet, or nothing to say. */
export function stockState(spare: Spare): StockState {
  if (spare.pending) return 'pending';
  if (spare.stockNow === null) return 'unknown';
  if (spare.stockNow < 0) return 'below';
  if (spare.low) return 'low';
  return 'ok';
}

/** How bad a state is, worst first, so the list opens on what is short. */
const RANK: Record<StockState, number> = { below: 0, low: 1, pending: 2, unknown: 3, ok: 4 };
export const worstFirst = (spares: readonly Spare[]): Spare[] =>
  [...spares].sort(
    (a, b) => RANK[stockState(a)] - RANK[stockState(b)] || a.code.localeCompare(b.code),
  );

/** "12 nos": a quantity with its unit, at most three decimals, as the column holds. */
export const qty = (value: number | null, unit: string): string =>
  value === null ? '—' : `${Number(value.toFixed(3)).toLocaleString('en-IN')} ${unit}`;

/** "14 Dec, 19:34" in the reader's zone. */
export const when = (iso: string | null): string =>
  iso === null
    ? '—'
    : new Date(iso).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });

/** The Stock tab's one line: how many are short, by which file; null with no spare at all (the empty state speaks). */
export function stockTakeaway(reply: SpareListReply, t: Words): TakeawayData | null {
  const listed = reply.spares.filter((s) => !s.pending);
  if (listed.length === 0) return null;
  const short = listed.filter((s) => s.low || (s.stockNow !== null && s.stockNow < 0));
  const asOf = reply.stockAsOf ? when(reply.stockAsOf) : null;
  const basis = asOf ? t('spares.stock.basis', { asOf }) : t('spares.stock.noFile');
  if (short.length === 0)
    return {
      tone: 'gain',
      tag: t('spares.tag.ok'),
      text: `${t('spares.stock.allAbove', { n: listed.length })} ${basis}`,
    };
  const worst = worstFirst(short)[0] as Spare;
  return {
    tone: short.some((s) => (s.stockNow ?? 0) < 0) ? 'loss' : 'risk',
    tag: t('spares.tag.low'),
    text: `${t('spares.stock.short', { n: short.length, total: listed.length })} ${basis}`,
    outlier: worst.id,
  };
}

/** The report's spare text, written from the job's lines: "Bearing 6205 ZZ × 2, V belt B-52 × 1", cut to `max`. */
export function reportText(lines: readonly SpareLine[], max = 200): string {
  const text = lines
    .filter((l) => l.voidedAt === null)
    .map((l) => `${l.name} × ${Number(l.qty.toFixed(3))}`)
    .join(', ');
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** The Used tab's default period: the last 90 days to today, as the critical rule counts. */
export function lastNinetyDays(today: string): { from: string; to: string } {
  const end = new Date(`${today}T00:00:00.000Z`);
  const start = new Date(end.getTime() - 89 * 86_400_000);
  return { from: start.toISOString().slice(0, 10), to: today };
}

/** The Used tab's one line: the spare on most jobs, or that nothing was used. */
export function usedTakeaway(a: SparesAnalysisReply, t: Words): TakeawayData {
  const top = [...a.bySpare].sort((x, y) => y.jobs - x.jobs || y.lines - x.lines)[0];
  if (!top || a.totals.lines === 0)
    return { tone: 'neutral', tag: t('spares.tag.used'), text: t('spares.used.none') };
  if (a.waiting.jobs > 0)
    return {
      tone: 'loss',
      tag: t('spares.tag.waited'),
      text: t('spares.used.waited', {
        count: a.waiting.jobs,
        min: formatMinutes(a.waiting.minutes),
      }),
    };
  return {
    tone: 'neutral',
    tag: t('spares.tag.used'),
    text: t('spares.used.top', { name: top.label, n: top.jobs, total: a.totals.jobs }),
    outlier: top.key,
  };
}

/** The mapping a person has chosen is enough to read the file: code, name and stock. */
export const mappingReady = (m: Partial<StockMappingBody>): m is StockMappingBody =>
  Boolean(m.code && m.name && m.stock);

/** The mapping without the optional columns left blank, as the server takes it. */
export function cleanMapping(m: StockMappingBody): StockMappingBody {
  const out: StockMappingBody = { code: m.code, name: m.name, stock: m.stock };
  if (m.unit) out.unit = m.unit;
  if (m.minQty) out.minQty = m.minQty;
  if (m.unitCost) out.unitCost = m.unitCost;
  return out;
}

/**
 * The rows that will load: every row the check did not refuse. A code on two rows makes the server refuse the whole
 * file (one spare is one row), so then nothing will load and the button must not promise any (bug sweep, 22 Dec).
 */
export const loadable = (p: StockPreviewReply): number =>
  repeatsACode(p) ? 0 : p.counts.new + p.counts.changed + p.counts.same;

function repeatsACode(p: StockPreviewReply): boolean {
  const codes = p.rows.map((row) => row.code.trim().toUpperCase()).filter((code) => code !== '');
  return new Set(codes).size < codes.length;
}

/** The pill tone of a stock-file row's state. */
export const ROW_TONE: Record<StockRowState, 'loss' | 'plan' | 'gain' | 'neutral'> = {
  error: 'loss',
  changed: 'plan',
  new: 'gain',
  same: 'neutral',
};

/** A `datetime-local` value ("2026-12-14T19:34") as the ISO time the server takes; blank or wrong: left out. */
export function asOfIso(local: string): string | undefined {
  if (!local) return undefined;
  const at = new Date(local);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
}

/** What the tiles above the tabs count, from the list, the queue and the stores file. */
export type TileCounts = { list: SpareListReply; names: number; waiting: number | null };

/**
 * The four tiles that open the page (number first): spares in the list, how many are short, names that wait for the
 * stores, lines not yet sent to SAP. Each goes to the tab that explains it. With no file and no spare, no tiles: the
 * empty state says where stock comes from.
 */
export function sparesTiles(
  { list, names, waiting }: TileCounts,
  t: Words,
): { kpi: KpiData; n: number }[] {
  const listed = list.spares.filter((s) => !s.pending);
  const below = listed.filter((s) => (s.stockNow ?? 0) < 0).length;
  const asOf = list.stockAsOf ? when(list.stockAsOf) : null;
  type Tile = { id: string; icon: KpiData['icon']; n: number; tab: Tab; extra?: Partial<KpiData> };
  const tile = ({ id, icon, n, tab, extra = {} }: Tile): { kpi: KpiData; n: number } => ({
    n,
    kpi: {
      id,
      icon,
      label: t(`spares.tile.${id}`),
      value: n.toLocaleString('en-IN'),
      delta: { text: '', up: false, good: false },
      period: '',
      meaning: t(`spares.tile.${id}.meaning`),
      more: t(`spares.tile.${id}.more`),
      link: { href: `/spares?tab=${tab}`, label: t(`spares.tab.${tab}`) },
      ...extra,
    },
  });
  const tiles = [
    tile({
      id: 'listed',
      icon: 'list',
      n: listed.length,
      tab: 'stock',
      extra: { basis: asOf ? t('spares.stock.basis', { asOf }) : t('spares.stock.noFile') },
    }),
    tile({
      id: 'short',
      icon: 'alert',
      n: list.counts.low,
      tab: 'stock',
      extra: {
        tone: list.counts.low > 0 ? 'loss' : undefined,
        status: list.counts.low > 0 ? 'bad' : 'neutral',
        basis: t('spares.tile.short.below', { n: below }),
      },
    }),
    tile({
      id: 'names',
      icon: 'inbox',
      n: names,
      tab: 'names',
      extra: { tone: names > 0 ? 'risk' : undefined },
    }),
  ];
  if (waiting !== null)
    tiles.push(tile({ id: 'waiting', icon: 'clock', n: waiting, tab: 'files' }));
  return tiles;
}

/** Today on the reader's own clock (the reader is at the plant), as YYYY-MM-DD. */
export const readerDay = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA').format(now);

/** What a failed upload, check or save tells the person: the server's own words, never the class or status code. */
export function refusalOf(error: unknown, t: Words): string {
  return error instanceof ApiError && error.message ? error.message : t('spares.failed');
}
