import type { FiguresReply } from '@uptimo/shared/analytics';
import type { MixedSpec, ParetoSpec } from '../../../ui/chart/chart-spec.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import type { Point } from '../../../ui/v2/points.js';
import { fill } from '../../../i18n/fill.js';
import { bag } from '../../analytics/read-value.js';
import { bubbleOf, bandOf } from '../dashboard/bubble.js';
import type { AgeBand, BubbleModel, PlantMachine } from '../dashboard/model.js';
import type { BubblePoint } from '../dashboard/tables.js';
import { sentence } from '../figures/point.js';
import { numberIn, type RegisterPage, type Translate } from '../figures/read.js';

const NOT_IN_PRODUCTION = ' NOT IN PRODUCTION DATA';
/** The most machines the ranked chart names; the rest are in the worst-first table and the list. */
const RANKED = 15;
/** Under this many machines that broke down, a bubble plot says nothing a sentence cannot. */
const FEWEST_BUBBLES = 3;

/** One listed machine's breakdowns on record, as the registers figure sends them. */
export type Hurt = { breakdowns: number; hours: number };

/**
 * Every listed machine's breakdowns and downtime hours on record, by code, from the registers figure's `hurt` list
 * (the bubble chart's rule, for every register): a machine it leaves out had none. Null when the engine sent no list
 * (an older reply), so nothing is claimed about any machine.
 */
export function hurtByMachine(reply: Pick<FiguresReply, 'figures'>): Map<string, Hurt> | null {
  const figure = reply.figures.find((f) => f.key === 'registers' && f.status === 'ready');
  const list = bag(figure?.value)?.hurt;
  if (!Array.isArray(list)) return null;
  const out = new Map<string, Hurt>();
  for (const raw of list) {
    const entry = bag(raw);
    const [code, breakdowns, hours] = [entry?.code, entry?.breakdowns, entry?.hours];
    if (typeof code === 'string' && typeof breakdowns === 'number' && typeof hours === 'number')
      out.set(code, { breakdowns, hours });
  }
  return out;
}

/** One machine of the register's own list: its code and what the list prints about it. */
type Listed = {
  code: string;
  category: string | null;
  cell: string | null;
  age: string | null;
  model: string | null;
};

const printed = (cell: string | undefined): string | null =>
  cell === undefined || cell === '' || cell === '—' ? null : cell;

/** The machines the register page lists (its Machine ID or DG ID table); none when the page prints no list. */
export function listedOf(page: RegisterPage): Listed[] {
  const list = page.tables.find(
    (t) => t.header.includes('Machine ID') || t.header.includes('DG ID'),
  );
  if (!list) return [];
  const at = (label: string) => list.header.indexOf(label);
  const id = list.header.includes('Machine ID') ? at('Machine ID') : at('DG ID');
  const [category, cell, age, model] = ['Category', 'Cell', 'Age', 'Model'].map(at) as number[];
  const pick = (row: string[], i: number | undefined) =>
    i === undefined || i < 0 ? null : printed(row[i]);
  return list.rows.flatMap((row) => {
    const code = (row[id] ?? '').replace(NOT_IN_PRODUCTION, '').trim();
    return code === ''
      ? []
      : [
          {
            code,
            category: pick(row, category),
            cell: pick(row, cell),
            age: pick(row, age),
            model: pick(row, model),
          },
        ];
  });
}

/** What the top of a register page shows before any table: the numbers, the answer and the pictures. */
export type RegisterGlance = {
  /** Machines, how many broke down, breakdowns, hours lost and the average repair: number first, in bold. */
  tiles: KpiData[];
  /** The verdict's second sentence: how many broke down, the hours, and the worst machine's share. */
  verdict: Point;
  /** Hours lost by machine, worst first, with the running share (two or more machines broke down). */
  ranked: { spec: ParetoSpec; sub: string; aria: string } | null;
  /** Breakdowns against hours, sized by repair time (three or more machines broke down). */
  bubble: { model: BubbleModel; title: string; sub: string; aria: string } | null;
  /** Machines per age band as bars, with hours lost per machine as a line when anything broke down. */
  age: { spec: MixedSpec; sub: string; aria: string } | null;
  /** Said in place of the pictures when nothing on the register broke down. */
  quiet: string | null;
};

const oneDecimal = (n: number) =>
  n.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const whole = (n: number) => n.toLocaleString('en-IN');

type TileSpec = {
  id: string;
  icon: KpiData['icon'];
  label: string;
  value: string;
  meaning: string;
  yardstick: string;
  tone?: KpiData['tone'] | undefined;
};

/** A number-first tile: no change claimed (the register has no earlier figure), measured against the plant. */
function tile({ id, icon, label, value, meaning, yardstick, tone }: TileSpec): KpiData {
  return {
    id,
    label,
    icon,
    value,
    delta: { text: '', up: false, good: true, flat: true },
    period: '',
    meaning,
    more: meaning,
    yardstick,
    ...(tone ? { tone } : {}),
  };
}

type Hit = Listed & Hurt;

const BANDS: AgeBand[] = ['0', '1', '2', '3', '4'];

/** Machines per age band (bars) and, when anything broke down, the hours lost per machine of the band (line). */
function ageSpec(listed: Listed[], hurt: Map<string, Hurt>, t: Translate): RegisterGlance['age'] {
  const counts = new Map<AgeBand, { n: number; hours: number }>();
  for (const machine of listed) {
    const band = bandOf(machine.age);
    if (band === 'u') continue;
    const was = counts.get(band) ?? { n: 0, hours: 0 };
    counts.set(band, { n: was.n + 1, hours: was.hours + (hurt.get(machine.code)?.hours ?? 0) });
  }
  const bands = BANDS.filter((band) => counts.has(band));
  if (bands.length < 2) return null;
  const anyHours = bands.some((band) => (counts.get(band)?.hours ?? 0) > 0);
  const spec: MixedSpec = {
    kind: 'mixed',
    title: t('elevate.register.age.title'),
    categoryLabel: t('elevate.register.age.band'),
    categories: bands.map((band) => t(`v2d.bubble.age.${band}`)),
    bars: [
      {
        name: t('elevate.register.age.machines'),
        values: bands.map((band) => counts.get(band)?.n ?? 0),
      },
    ],
    ...(anyHours
      ? {
          line: {
            name: t('elevate.register.age.hours'),
            meaning: 'loss' as const,
            values: bands.map((band) => {
              const c = counts.get(band)!;
              return Math.round((c.hours / c.n) * 10) / 10;
            }),
          },
        }
      : {}),
    legend: true,
  };
  return {
    spec,
    sub: t(anyHours ? 'elevate.register.age.sub' : 'elevate.register.age.subQuiet'),
    aria: t('elevate.register.age.aria'),
  };
}

function rankedSpec(hits: Hit[], t: Translate): RegisterGlance['ranked'] {
  const shown = hits.filter((h) => h.hours > 0).slice(0, RANKED);
  if (shown.length < 2) return null;
  return {
    spec: {
      kind: 'pareto',
      title: t('elevate.register.ranked.title'),
      categoryLabel: t('elevate.register.ranked.machine'),
      categories: shown.map((h) => h.code),
      series: [
        {
          name: t('elevate.register.ranked.hours'),
          meaning: 'loss',
          values: shown.map((h) => h.hours),
        },
      ],
      cumulativeLabel: t('elevate.running'),
    },
    sub: fill(t('elevate.register.ranked.sub'), { n: String(shown.length) }),
    aria: t('elevate.register.ranked.aria'),
  };
}

function bubbleFor(hits: Hit[], t: Translate): RegisterGlance['bubble'] {
  if (hits.length < FEWEST_BUBBLES) return null;
  const maxMttr = Math.max(0.0001, ...hits.map((h) => h.hours / h.breakdowns));
  const points: BubblePoint[] = hits.map((h) => {
    const mttr = h.hours / h.breakdowns;
    return {
      id: h.code,
      x: h.hours,
      y: h.breakdowns,
      r: 4 + 18 * Math.sqrt(mttr / maxMttr),
      model: h.model,
      age: h.age,
      mttr,
    };
  });
  const plant: PlantMachine[] = hits.map((h) => ({
    id: h.code,
    code: h.code,
    category: h.category,
    cell: h.cell,
  }));
  return {
    model: bubbleOf(points, plant, t),
    title: t('elevate.register.bubble.title'),
    sub: t('elevate.register.bubble.sub'),
    aria: t('v2d.bubble.aria'),
  };
}

/** The whole plant's totals, every register together: what each tile of one register is measured against. */
export type PlantTotals = { machines: number; broke: number; breakdowns: number; hours: number };

/** The plant's totals over every machine the register pages list (a machine on two pages counts once). */
export function plantTotals(pages: RegisterPage[], hurt: Map<string, Hurt>): PlantTotals {
  const codes = new Set(pages.flatMap((page) => [...listedCodes(page)]));
  const hits = [...codes].flatMap((code) => {
    const h = hurt.get(code);
    return h && h.breakdowns > 0 ? [h] : [];
  });
  return {
    machines: codes.size,
    broke: hits.length,
    breakdowns: hits.reduce((s, h) => s + h.breakdowns, 0),
    hours: hits.reduce((s, h) => s + h.hours, 0),
  };
}

/** A tile's yardstick: its share of the plant's figure, or the kit's dash when the plant has none to share. */
const shareOf = (n: number, total: number, shown: string, t: Translate): string =>
  total > 0
    ? fill(t('insight.yardstick.share'), { pct: Math.round((n / total) * 100), total: shown })
    : t('v2m.none');

/** The register's own totals and the words its tiles and verdict fill in. */
function totalsOf(listed: Listed[], hits: Hit[]) {
  const n = listed.length;
  const breakdowns = hits.reduce((s, h) => s + h.breakdowns, 0);
  const hours = hits.reduce((s, h) => s + h.hours, 0);
  const worst = hits[0];
  return {
    breakdowns,
    hours,
    values: {
      n: whole(n),
      k: whole(hits.length),
      pct: String(n > 0 ? Math.round((hits.length / n) * 100) : 0),
      breakdowns: whole(breakdowns),
      hours: oneDecimal(hours),
      mttr: breakdowns > 0 ? oneDecimal(hours / breakdowns) : '—',
      worst: worst?.code ?? '',
      share: String(worst && hours > 0 ? Math.round((worst.hours / hours) * 100) : 0),
    },
  };
}

type Totals = ReturnType<typeof totalsOf>;

/** Each tile's yardstick: the register's share of the plant's figure, the plant's rate, or the plant's average. */
function yardsticksOf(n: number, totals: Totals, plant: PlantTotals, t: Translate) {
  const none = t('v2m.none');
  return {
    machines: shareOf(n, plant.machines, whole(plant.machines), t),
    broke:
      plant.machines > 0
        ? fill(t('elevate.register.yard.broke'), {
            pct: Math.round((plant.broke / plant.machines) * 100),
          })
        : none,
    breakdowns: shareOf(totals.breakdowns, plant.breakdowns, whole(plant.breakdowns), t),
    hours: shareOf(totals.hours, plant.hours, `${oneDecimal(plant.hours)} h`, t),
    mttr:
      plant.breakdowns > 0
        ? fill(t('insight.yardstick.average'), {
            value: `${oneDecimal(plant.hours / plant.breakdowns)} h`,
          })
        : none,
  };
}

function tilesOf(listed: Listed[], hits: Hit[], plant: PlantTotals, t: Translate): KpiData[] {
  const totals = totalsOf(listed, hits);
  const { values, breakdowns, hours } = totals;
  const say = (key: string) => fill(t(`elevate.register.${key}`), values);
  const yard = yardsticksOf(listed.length, totals, plant, t);
  const lost = (n: number) => (n > 0 ? ('loss' as const) : undefined);
  return [
    tile({
      id: 'glance-machines',
      icon: 'machines',
      label: say('tile.machines'),
      value: values.n,
      meaning: say('tile.machinesSub'),
      yardstick: yard.machines,
    }),
    tile({
      id: 'glance-broke',
      icon: 'alert',
      label: say('tile.broke'),
      value: values.k,
      meaning: say('tile.brokeSub'),
      yardstick: yard.broke,
      tone: hits.length > 0 ? 'risk' : undefined,
    }),
    tile({
      id: 'glance-breakdowns',
      icon: 'wrench',
      label: say('tile.breakdowns'),
      value: values.breakdowns,
      meaning: say('tile.breakdownsSub'),
      yardstick: yard.breakdowns,
      tone: lost(breakdowns),
    }),
    tile({
      id: 'glance-hours',
      icon: 'clock',
      label: say('tile.hours'),
      value: `${values.hours} h`,
      meaning: hits.length > 0 ? say('tile.hoursSub') : say('tile.hoursNone'),
      yardstick: yard.hours,
      tone: lost(hours),
    }),
    tile({
      id: 'glance-mttr',
      icon: 'gauge',
      label: say('tile.mttr'),
      value: breakdowns > 0 ? `${values.mttr} h` : '—',
      meaning: say('tile.mttrSub'),
      yardstick: yard.mttr,
    }),
  ];
}

/** The verdict's second sentence, its figures in strong type. */
function verdictLine(listed: Listed[], hits: Hit[], t: Translate): Point {
  const { values } = totalsOf(listed, hits);
  const key = hits.length === 0 ? 'verdictNone' : hits.length === 1 ? 'verdictOne' : 'verdict';
  return sentence(` ${t(`elevate.register.${key}`)}`, values);
}

/**
 * The register at a glance (Machines register, 15 Dec 2026): which of this register's own machines hurt, from the
 * breakdowns on record, before any table. Bold numbers first, then the machines worst first with their running share,
 * breakdowns against hours, and the age profile. A register with no breakdown on record says so in one line.
 */
export function registerGlance(
  page: RegisterPage,
  hurt: Map<string, Hurt>,
  plant: PlantTotals,
  t: Translate,
): RegisterGlance | null {
  const listed = listedOf(page);
  if (listed.length === 0) return null;
  const hits: Hit[] = listed
    .flatMap((m) => {
      const h = hurt.get(m.code);
      return h && h.breakdowns > 0 ? [{ ...m, ...h }] : [];
    })
    .sort((a, b) => b.hours - a.hours || a.code.localeCompare(b.code));
  return {
    tiles: tilesOf(listed, hits, plant, t),
    verdict: verdictLine(listed, hits, t),
    ranked: rankedSpec(hits, t),
    bubble: bubbleFor(hits, t),
    age: ageSpec(listed, hurt, t),
    quiet:
      hits.length === 0 ? fill(t('elevate.register.quiet'), { n: whole(listed.length) }) : null,
  };
}

/** The codes a register page lists, for narrowing the rows behind the registers figure to that page. */
export const listedCodes = (page: RegisterPage): Set<string> =>
  new Set(listedOf(page).map((m) => m.code));

/** A number a tile prints, for the tile set's all-zero check. */
export const tileNumber = (kpi: KpiData): number => numberIn(kpi.value) ?? Number.NaN;
