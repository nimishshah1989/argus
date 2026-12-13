import type { TFunction } from 'i18next';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { contentOf } from '../../analytics/figure-content.js';
import { changeOf } from '../../analytics/today-change.js';
import type { Translate } from '../figures/read.js';
import { bubbleOf } from './bubble.js';
import {
  NO_VALUE,
  cardSection,
  changeContext,
  changeOfCard,
  dash,
  drillOf,
  type CardFacts,
} from './cards.js';
import type { ChartModel, DashboardFacts, MovedModel, PlantMachine } from './model.js';

export type { MovedModel };
import { bubblePoints, costliestOf, machinesTable, warningOf } from './tables.js';

type Figure = FiguresReply['figures'][number];

/**
 * What the Dashboard's other figures are built from, now that each shows on its question page (ADR 0078): the engine's
 * reply, the same reply 30 days earlier for each change, and the plant's machine list for codes.
 */
export type MovedFacts = Pick<DashboardFacts, 'reply' | 'prior'> & {
  /** Null when the machine list could not be read: the parts that name machines are left out, not drawn with dashes. */
  machines: DashboardFacts['machines'] | null;
};

/** The pictures keep v1's chart titles, which the e2e and every reader know them by (the figures' own labels differ). */
const PICTURES = [
  ['bubble-chart', 'analytics.content.bubble.title', 'v2d.bubble.sub', 'v2d.bubble.aria'],
  [
    'expansion-timeline',
    'analytics.content.timeline.title',
    'v2d.timeline.sub',
    'v2d.timeline.aria',
  ],
] as const;

/** One picture's card: the explorable bubble plot, the chart, or the line that stands where it would be. */
function pictureOf(
  [name, titleKey, subKey, ariaKey]: (typeof PICTURES)[number],
  figure: Figure,
  plant: readonly PlantMachine[],
  t: Translate,
): ChartModel {
  const base = { id: figure.key, title: t(titleKey) };
  const drill = drillOf(figure, t);
  const words = { sub: t(subKey), aria: t(ariaKey), ...(drill ? { drill } : {}) };
  const points = name === 'bubble-chart' ? bubblePoints(figure) : [];
  if (points.length > 0) return { ...base, bubble: bubbleOf(points, plant, t), ...words };
  const content =
    figure.status === 'ready' && name === 'expansion-timeline'
      ? contentOf(figure, t as unknown as TFunction)
      : null;
  if (content?.kind === 'chart') return { ...base, spec: content.spec, ...words };
  return { ...base, note: figure.status === 'ready' ? NO_VALUE : t('v2d.notComputed') };
}

/**
 * The bubble chart and the expansion timeline as v1 drew them, each with its rows behind it. A figure the engine has not
 * computed, or computed as nothing (a plant with no history), keeps its card and says so, as v1's tile did.
 */
function chartsOf(reply: FiguresReply, plant: readonly PlantMachine[], t: Translate): ChartModel[] {
  return PICTURES.flatMap((picture): ChartModel[] => {
    const figure = reply.figures.find((f) => f.key === dash(picture[0]));
    return figure ? [pictureOf(picture, figure, plant, t)] : [];
  });
}

/** The problems that cost the most, with what their total hours gained in 30 days, as v1 showed it under the table. */
function costliestFrom(facts: CardFacts, t: Translate): MovedModel['costliest'] {
  const key = dash('costliest-problems');
  const figure = facts.reply.figures.find((f) => f.key === key);
  if (!figure) return null;
  const ctx = changeContext(facts.reply.asOf);
  const before = facts.prior?.figures.find((f) => f.key === key);
  const change = figure.status === 'ready' ? changeOf(figure, before, ctx.sameYear) : undefined;
  return costliestOf(figure, changeOfCard(change, ctx.priorDay, t), t);
}

/**
 * Everything that sat in Today's closed "All the numbers", built exactly as Today built it (ADR 0078): Where the time
 * goes (for the Breakdown explorer), Machine data, the machines failing faster, the two pictures and the machines table
 * (for the Machines register), and the costliest problems (for Problem Analysis). Pure: facts and words in, model out.
 */
export function movedModel(facts: MovedFacts, t: Translate): MovedModel {
  const { reply, machines } = facts;
  const cardFacts = { reply, prior: facts.prior };
  return {
    time: cardSection('time', cardFacts, t),
    fleet: cardSection('fleet', cardFacts, t),
    costliest: costliestFrom(cardFacts, t),
    warning: machines ? warningOf(reply, machines, t) : null,
    charts: machines ? chartsOf(reply, machines, t) : [],
    machines: machines
      ? machinesTable(
          bubblePoints(reply.figures.find((f) => f.key === dash('bubble-chart'))),
          machines,
          t,
        )
      : null,
  };
}
