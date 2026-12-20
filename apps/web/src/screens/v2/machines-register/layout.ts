import { fill } from '../../../i18n/fill.js';
import type { IconName } from '../../../ui/v2/icons.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import { numberIn, type RegisterPage, type Translate } from '../figures/read.js';

/**
 * The Machines register as the plant's old tool laid it out (Bhaven's review rows 25, 29, 32, 37): the list's first
 * order, the three tiles and the words of a register's two views.
 */

/**
 * The list's first order (Bhaven's review row 32): the biggest category first, by how many machines it has, and by
 * machine ID inside it (VC-2 before VC-10). A list with no category column goes by machine ID. The reader can still
 * sort by any column.
 */
export function byCategorySize(rows: string[][], header: string[]): string[][] {
  const cat = header.indexOf('Category');
  const id = header.findIndex((h) => h === 'Machine ID' || h === 'DG ID');
  const of = (row: string[], at: number) => (at < 0 ? '' : (row[at] ?? ''));
  const size = new Map<string, number>();
  for (const row of rows) size.set(of(row, cat), (size.get(of(row, cat)) ?? 0) + 1);
  const count = (row: string[]) => size.get(of(row, cat)) ?? 0;
  return [...rows].sort(
    (a, b) =>
      count(b) - count(a) ||
      of(a, cat).localeCompare(of(b, cat)) ||
      of(a, id).localeCompare(of(b, id), 'en', { numeric: true }),
  );
}

const UTILITIES = 'util';
const DG = 'dg';

/** The count a register prints first ("163"), as a number; 0 when it printed none. */
const countOf = (page: RegisterPage) => numberIn(page.kpis[0]?.value ?? '') ?? 0;

/**
 * The old tool's three tiles (Bhaven's review row 37): total machines, utilities, DG sets. A tile opens its register
 * (total machines opens the first, CNC). A register the reply did not send counts 0.
 */
export function tilesOf(pages: RegisterPage[], t: Translate, source: string): KpiData[] {
  const sum = (some: RegisterPage[]) => some.reduce((total, page) => total + countOf(page), 0);
  const machines = pages.filter((page) => page.id !== UTILITIES && page.id !== DG);
  type Tile = { id: string; label: string; n: number; icon: IconName; open: string };
  const tile = ({ id, label, n, icon, open }: Tile): KpiData => ({
    id: `tile-${id}`,
    label,
    icon,
    value: n.toLocaleString('en-IN'),
    delta: { text: '', up: false, good: true, flat: true },
    period: '',
    meaning: '',
    more: source,
    yardstick: yardstick(n),
    link: { href: `?register=${open}`, label: t('review.reg.tile.open', { name: label }) },
  });
  const only = (id: string) => sum(pages.filter((page) => page.id === id));
  // Every tile is measured against every register's machines together (ticket 655: no card without its yardstick).
  const all = sum(pages);
  const yardstick = (n: number) =>
    all > 0
      ? fill(t('insight.yardstick.share'), { pct: Math.round((n / all) * 100), total: String(all) })
      : t('v2m.none');
  return [
    tile({
      id: 'machines',
      label: t('review.reg.tile.machines'),
      n: sum(machines),
      icon: 'machines',
      open: machines[0]?.id ?? 'machines',
    }),
    tile({
      id: UTILITIES,
      label: t('review.reg.tile.utilities'),
      n: only(UTILITIES),
      icon: 'utility',
      open: UTILITIES,
    }),
    tile({ id: DG, label: t('review.reg.tile.dg'), n: only(DG), icon: 'dg', open: DG }),
  ];
}

/** The words of the register's two views (Bhaven's review row 37), per register where they name it. */
export function viewWords(pages: RegisterPage[], labels: Record<string, string>, t: Translate) {
  const name = (page: RegisterPage) => labels[page.id] ?? page.id;
  return {
    views: t('review.reg.views'),
    docTitle: t('review.doc.machinesTitle'),
    list: t('review.reg.list'),
    analytics: Object.fromEntries(
      pages.map((page) => [page.id, t('review.reg.analytics', { name: name(page) })]),
    ),
    count: Object.fromEntries(
      pages.map((page) => [
        page.id,
        t('review.reg.count', { n: countOf(page).toLocaleString('en-IN'), name: name(page) }),
      ]),
    ),
  };
}
