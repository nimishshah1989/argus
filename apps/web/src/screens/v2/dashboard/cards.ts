import type { FiguresReply } from '@uptimo/shared/analytics';
import { fill } from '../../../i18n/fill.js';
import type { Drill } from '../../../ui/v2/drill.js';
import type { KpiData } from '../../../ui/v2/kpi-card.js';
import {
  describeChange,
  figureMeasure,
  figurePlaces,
  formatFigure,
  roundMove,
  toneOfChange,
} from '../../../ui/meaning/index.js';
import { FIGURE_LABELS } from '../../analytics/groups.js';
import { COVER, HERO, ICON, MORE, REGISTER, TONE, WHAT } from './card-words.js';
import {
  COMPARE_DAYS,
  changeOf,
  priorDate,
  scalarOf,
  type Change,
} from '../../analytics/today-change.js';
import { dayText, type Translate } from '../figures/read.js';
import { DRILL_OF_TILE, DRILL_ROOT, drillPath } from '../today-drill/read.js';

type Figure = FiguresReply['figures'][number];

export const NO_VALUE = '—';
const ENGINE_DIGITS = 2;
export const dash = (key: string) => `dashboard.${key}`;

/**
 * The groups of cards, as Bhavin's page grouped them: the headline (breakdown overview, its lead figure first),
 * where the time goes, and the machine data. The picture and the table are drawn apart.
 */
export const GROUPS = [
  {
    id: 'running',
    title: 'v2d.section.running',
    sub: 'v2d.section.running.sub',
    hero: true,
    keys: ['fleet-availability', 'plant-bd-pct', 'total-downtime-hours', 'total-breakdowns'],
  },
  // Bhaven's review rows 8, 9 and 12: the averages, then the downtime already saved, then the breakdown-free band last.
  {
    id: 'averages',
    title: 'review.today.averages',
    sub: 'review.today.averages.sub',
    hero: false,
    keys: ['avg-complaints-per-day', 'avg-bd-hours-per-day', 'avg-bd-hours-per-machine'],
  },
  {
    id: 'saved',
    title: 'review.today.saved',
    sub: 'review.today.saved.sub',
    hero: false,
    keys: ['no-downtime-hours'],
  },
  {
    id: 'free',
    title: 'review.today.free',
    sub: 'review.today.free.sub',
    hero: true,
    keys: ['breakdown-free'],
  },
  {
    id: 'time',
    title: 'v2d.section.time',
    sub: 'v2d.section.time.sub',
    hero: false,
    // The averages and the no-downtime hours moved to Today (Bhaven's review rows 8 and 9); each figure shows once.
    keys: ['pm-hours', 'plant-events'],
  },
  {
    id: 'fleet',
    title: 'v2d.section.fleet',
    sub: 'v2d.section.fleet.sub',
    hero: false,
    keys: [
      'total-machines',
      'utilities',
      'dg-sets',
      'cnc-machines',
      'conventional-machines',
      'process-machines',
    ],
  },
] as const;

export const registerHref = (page: string) =>
  `/analytics/machines?screen=registers&register=${page}`;

export const label = (key: string, t: Translate): string =>
  t(FIGURE_LABELS[key] ?? 'analytics.figure.unknown');

/** The row's way to its rows: every v1 figure that named rows still opens them. */
export function drillOf(figure: Figure, t: Translate): Drill | undefined {
  return figure.drill.ids.length > 0
    ? { figure: figure.key, label: fill(t('v2m.rows.open'), { figure: label(figure.key, t) }) }
    : undefined;
}

function signed(value: number, text: string): string {
  return `${value > 0 ? '+' : value < 0 ? '-' : ''}${text}`;
}

/**
 * The change against the figure 30 days earlier: a verdict for a rate, a quiet amount for a running total (it only
 * rises, so it has no good direction), nothing when the engine holds no earlier figure.
 */
export function changeOfCard(
  change: Change | undefined,
  prior: string,
  t: Translate,
): Pick<KpiData, 'delta' | 'period'> {
  if (!change) return { delta: { text: '', up: false, good: true, flat: true }, period: '' };
  const delta = roundMove(change.delta, 2);
  const places = figurePlaces(change.measure, delta);
  if (change.added)
    return {
      delta: {
        text: signed(delta, formatFigure(change.measure, Math.abs(delta), 2, places)),
        up: delta > 0,
        good: true,
        flat: true,
      },
      period: fill(t('v2d.added'), { days: COMPARE_DAYS }),
    };
  const text =
    change.measure.unit === 'percent'
      ? signed(
          delta,
          `${formatFigure({ ...change.measure, unit: 'count' }, Math.abs(delta), 2, places)} ${t('analytics.unit.points')}`,
        )
      : describeChange(change.measure, delta).text;
  const tone = toneOfChange(change.measure.better, delta);
  return {
    delta: { text, up: delta > 0, good: tone !== 'bad', flat: tone === 'neutral' },
    period: fill(t('v2d.vs'), { date: prior }),
  };
}

export function valueOf(
  figure: Figure,
  name: string,
  t: Translate,
): { value: string; held: boolean } {
  const measure = figureMeasure(figure.key);
  const scalar = scalarOf(figure);
  if (figure.status !== 'ready' || scalar === null)
    return { value: NO_VALUE, held: figure.status !== 'ready' };
  if (name === 'breakdown-free') {
    const counts = figure.value as { runningClean: number; inService: number };
    return {
      value: fill(t('v2d.fig.breakdown-free.value'), {
        clean: counts.runningClean,
        total: counts.inService,
      }),
      held: false,
    };
  }
  return {
    value: formatFigure(measure, scalar, ENGINE_DIGITS, figurePlaces(measure, scalar)),
    held: false,
  };
}

const SPAN_COVERS: ReadonlySet<string> = new Set(['v2d.cover.ytd', 'v2d.cover.log']);

/** The line on what a card means: what it covers and counts, and for no-downtime hours how many entries that is. */
function meaningOf(figure: Figure, name: string, t: Translate, span?: string): string {
  const cover = COVER[name] ?? 'v2d.cover.log';
  const line = fill(t('v2d.line'), {
    // A picked year (Bhaven's review row 17): a year-to-date or to-date card covers that span; Last 30 days and the
    // register counts stay as they are.
    cover: span && SPAN_COVERS.has(cover) ? span : t(cover),
    what: t(WHAT[name] ?? ''),
  });
  return name === 'no-downtime-hours'
    ? `${line} · ${fill(t('v2d.fig.no-downtime-hours.entries'), { n: figure.drill.ids.length })}`
    : line;
}

/**
 * What a card says about itself beyond its figure: the kind of number it is (where the direction of good is known), the
 * lead figure's meter (the engine's percent, drawn), and the register a count of machines opens.
 */
function lookOf(figure: Figure, name: string, held: boolean, t: Translate): Partial<KpiData> {
  const tone = TONE[name];
  const register = REGISTER[name];
  const scalar = scalarOf(figure);
  const meter =
    name === HERO && !held && scalar !== null && figureMeasure(figure.key).unit === 'percent'
      ? scalar / 100
      : undefined;
  return {
    ...(tone ? { tone } : {}),
    ...(name === HERO ? { hero: true } : {}),
    ...(meter === undefined ? {} : { meter }),
    ...(register && !held
      ? { link: { href: registerHref(register), label: t('v2d.link.register') } }
      : {}),
  };
}

/** One figure as a card: its value as the engine printed it, what it covers, its change and the rows behind it. */
export function kpiOf(
  figure: Figure,
  prior: Figure | undefined,
  ctx: { sameYear: boolean; priorDay: string; span?: string; closed?: boolean },
  t: Translate,
): KpiData {
  const name = figure.key.replace(/^dashboard\./, '');
  const { value, held } = valueOf(figure, name, t);
  // A span that ended before today has no "30 days earlier": its figures do not move.
  const change = held || ctx.closed ? undefined : changeOf(figure, prior, ctx.sameYear);
  const drill = held ? undefined : drillOf(figure, t);
  const page = held ? undefined : DRILL_OF_TILE[figure.key];
  return {
    id: figure.key,
    label: label(figure.key, t),
    icon: ICON[name] ?? 'machines',
    value,
    ...changeOfCard(change, ctx.priorDay, t),
    meaning: held ? t('v2d.notComputed') : meaningOf(figure, name, t, ctx.span),
    more: held ? '' : t(MORE[name] ?? 'v2d.fig.count.more'),
    ...(drill ? { drill } : {}),
    ...(page ? { link: { href: drillPath(page), label: t('todayDrill.open') } } : {}),
    ...lookOf(figure, name, held, t),
  };
}

/** The cards' drill-down pages read the same years as Today (`?years=`), so a page's totals match its card. */
export function withYears(section: CardSection, years: string | null): CardSection {
  if (years === null) return section;
  const add = (kpi: KpiData): KpiData =>
    kpi.link?.href.startsWith(DRILL_ROOT)
      ? {
          ...kpi,
          link: { ...kpi.link, href: `${kpi.link.href}?years=${encodeURIComponent(years)}` },
        }
      : kpi;
  const kpis = section.kpis.map(add);
  if (!section.band) return { ...section, kpis };
  // The band's card is one of the section's cards: keep it the same object, or the page draws it twice.
  const lead = section.band.kpi;
  return {
    ...section,
    kpis,
    band: { ...section.band, kpi: kpis.find((k) => k.id === lead.id) ?? add(lead) },
  };
}

/** One group of cards as the page draws it: its heading, its line and its cards in the group's order. */
export type CardSection = {
  id: string;
  title: string;
  sub: string;
  hero: boolean;
  kpis: KpiData[];
  /** The breakdown-free hero band over the tiles (ADR 0147); absent when the engine sent no daily counts. */
  band?: HeroBand;
};

/** Today's breakdown-free hero: its card, the last 30 daily counts and the lines drawn across them. */
export type HeroBand = {
  kpi: KpiData;
  days: number[];
  /** The machines in service: the area's top. */
  total: number;
  average: number;
  record: number;
  words: { aria: string; average: string; record: string; gap: string; from: string; to: string };
};

const BAND = 'breakdown-free';

type Trend = { inService?: number; days?: number[]; record?: number; recordDay?: string };

/** The hero band for the breakdown-free card, from the figure's daily counts; null when it has fewer than two. */
export function heroBand(
  kpi: KpiData,
  figure: Figure,
  asOf: string,
  t: Translate,
): HeroBand | null {
  if (figure.status !== 'ready') return null;
  const trend = (figure.value ?? {}) as Trend;
  const days = (trend.days ?? []).filter((n) => Number.isFinite(n));
  if (days.length < 2) return null;
  const total = trend.inService ?? Math.max(...days);
  const average = Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10;
  const record = trend.record ?? Math.max(...days);
  const today = days.at(-1) ?? 0;
  const gap = record - today;
  const first = new Date(Date.parse(`${asOf}T00:00:00Z`) - (days.length - 1) * 86_400_000);
  const from = Number.isNaN(first.getTime()) ? '' : dayText(first.toISOString().slice(0, 10));
  return {
    kpi,
    days,
    total,
    average,
    record,
    words: {
      aria: t('elw.hero.aria', { total }),
      average: t('elw.hero.average', { n: average }),
      record: t('elw.hero.record', { n: record, date: dayText(trend.recordDay ?? '') }),
      gap: gap > 0 ? t('elw.hero.below', { n: gap }) : t('elw.hero.at'),
      from,
      to: dayText(asOf),
    },
  };
}

/** What a group of cards is built from: the engine's reply, and the same reply 30 days earlier for each change. */
export type CardFacts = { reply: FiguresReply; prior?: FiguresReply | undefined };

/** The day the change is measured against, in the plant's words, and whether it falls in the same year. */
export function changeContext(asOf: string): { sameYear: boolean; priorDay: string } {
  const prior = priorDate(asOf);
  return { sameYear: prior.slice(0, 4) === asOf.slice(0, 4), priorDay: dayText(prior) };
}

/**
 * The years picked on Today (`?years=`, ADR 0063), as the cards word them: the span, the running group's line, and
 * whether it closed before the run date. Nothing on the default read.
 */
function spanOf(
  reply: FiguresReply,
  t: Translate,
): { span?: string; closed?: boolean; words?: string } {
  const period = reply.period;
  if (!period) return {};
  const days = { from: dayText(period.from), to: dayText(period.to) };
  return {
    span: t('review.today.span', days),
    closed: period.to < reply.asOf,
    words: t('review.today.span.sub', days),
  };
}

/** One of the three groups as cards, each figure the engine sent; null when the engine sent none of them. */
export function cardSection(
  id: (typeof GROUPS)[number]['id'],
  facts: CardFacts,
  t: Translate,
): CardSection | null {
  const group = GROUPS.find((g) => g.id === id)!;
  const span = spanOf(facts.reply, t);
  const ctx = { ...changeContext(facts.reply.asOf), ...span };
  const kpis = group.keys.flatMap((name) => {
    const figure = facts.reply.figures.find((f) => f.key === dash(name));
    const before = facts.prior?.figures.find((f) => f.key === dash(name));
    return figure ? [kpiOf(figure, before, ctx, t)] : [];
  });
  if (kpis.length === 0) return null;
  const section = {
    id: group.id,
    title: t(group.title),
    sub: span.words && group.id === 'running' ? span.words : t(group.sub),
    hero: group.hero,
    kpis,
  };
  const free = group.hero ? facts.reply.figures.find((f) => f.key === dash(BAND)) : undefined;
  const lead = kpis.find((k) => k.id === dash(BAND));
  const band = free && lead ? heroBand(lead, free, facts.reply.asOf, t) : null;
  return band ? { ...section, band } : section;
}
