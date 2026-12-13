import type { TFunction } from 'i18next';
import type { FiguresReply } from '@uptimo/shared/analytics';
import { fill } from '../../../i18n/fill.js';
import { bannerOf } from '../../analytics/action-center.js';
import { contentOf } from '../../analytics/figure-content.js';
import { ACTION_CENTER_PATH } from '../../analytics/groups.js';
import { COMPARE_DAYS, priorDate } from '../../analytics/today-change.js';
import { sentence } from '../figures/point.js';
import { dayText, sourceLine, type Translate } from '../figures/read.js';
import { GROUPS, NO_VALUE, changeOfCard, dash, drillOf, kpiOf, valueOf } from './cards.js';
import { changeOf } from '../../analytics/today-change.js';
import type { ChartModel, DashboardFacts, DashboardModel, PlantMachine } from './model.js';
import { bubbleOf } from './bubble.js';
import { dashboardStrips } from './sweep.js';
import { teamFocusOf } from './banners.js';
import { bubblePoints, costliestOf, machinesTable, needsOf, warningOf } from './tables.js';
import { focusActions } from '../../analytics/team-focus-actions.js';
import { withNotes } from '../team-focus/adapter.js';
import { focusItems, inboxOf, nudgeItems } from './inbox.js';
import { downOf, teamLoadOf } from './side-cards.js';

type Figure = FiguresReply['figures'][number];

/**
 * The verdict (ADR 0072 decision 3, wireframe S01): how many of the inbox's items are open ("5 things need you."),
 * never the desk's tickets, which the inbox card lists on their own. Unread only when neither source of the inbox
 * (the Action Center board, the Team Focus figure) could be read.
 */
function verdictOf(
  figure: Figure | undefined,
  inbox: { items: DashboardModel['inbox']; read: boolean },
  ctx: { reply: FiguresReply; prior: FiguresReply | undefined; priorDay: string },
  t: Translate,
) {
  const items = inbox.read ? inbox.items.filter((item) => item.status === 'open').length : null;
  const first =
    items === null
      ? t('v2d.headline.unknown')
      : items === 0
        ? t('v2d.headline.none')
        : items === 1
          ? t('v2d.headline.one')
          : fill(t('v2d.headline.some'), { n: items });
  const available = figure === undefined ? null : valueOf(figure, 'fleet-availability', t);
  const fleet =
    available === null || available.value === NO_VALUE
      ? []
      : [{ text: ' ' }, ...sentence(t('v2d.headline.fleet'), { availability: available.value })];
  const excluded = ctx.reply.excludedMachines;
  const parts = [
    t('analytics.asOf', { date: dayText(ctx.reply.asOf) }),
    excluded > 0
      ? fill(t(excluded === 1 ? 'v2d.excluded.one' : 'v2d.excluded.many'), { n: excluded })
      : null,
    ctx.prior ? t('analytics.today.vs', { date: ctx.priorDay, days: COMPARE_DAYS }) : null,
  ].filter((part) => part !== null);
  return {
    headline: [{ text: first, ...(items ? { tone: 'risk' as const } : {}) }, ...fleet],
    context: parts.join(' · '),
    why: [[{ text: t('v2d.why.cover') }], [{ text: t('v2d.why.needs') }]],
  };
}

/** The 30-day change of the costliest problems' total hours, as v1 showed it under the table. */
function costliestChange(
  figure: Figure,
  before: Figure | undefined,
  ctx: { sameYear: boolean; priorDay: string },
  t: Translate,
) {
  const change = figure.status === 'ready' ? changeOf(figure, before, ctx.sameYear) : undefined;
  return changeOfCard(change, ctx.priorDay, t);
}

/** The Action Center's open high and medium counts with the way in; none when no nudge is open. */
export function actionCenterOf(
  board: DashboardFacts['board'],
  t: Translate,
): DashboardModel['actionCenter'] {
  const banner = board === null ? null : bannerOf(board);
  return banner
    ? {
        title: t('v2d.ac.title'),
        text: t('analytics.actionCenter.banner', { high: banner.high, medium: banner.medium }),
        open: t('analytics.actionCenter.banner.open'),
        href: ACTION_CENTER_PATH,
        // Bhavin's banner is red whenever it shows, v1's was the "watch" tone: urgent with any high nudge, a watch otherwise.
        tone: banner.high > 0 ? 'loss' : 'risk',
        tag: banner.high > 0 ? t('v2d.ac.urgent') : t('v2d.ac.watch'),
      }
    : null;
}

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

/** The inbox from the board and the Team Focus figure (with the month's notes laid over it). */
function inboxFrom(facts: DashboardFacts, t: Translate): DashboardModel['inbox'] {
  const figure = facts.reply.figures.find((f) => f.key === 'team-focus');
  // Notes null = the read failed: with no notes every action reads as open, so Team Focus items wait for them.
  const actions =
    figure?.status === 'ready' && facts.notes !== null ? focusActions(figure.value) : [];
  return inboxOf([
    ...nudgeItems(facts.board, facts.machines, t),
    ...focusItems(withNotes(actions, facts.notes ?? {}), t),
  ]);
}

/**
 * The Dashboard from the engine's reply (the same 20 figures v1 printed, each over the span v1 used and each with its
 * rows behind it), the desk's open tickets (what needs a person now) and the Action Center's counts. Pure: the reply
 * and the words go in, the model comes out. Nothing here recomputes a figure; it formats, orders and words.
 */
export function dashboardModel(facts: DashboardFacts, translate: Translate): DashboardModel {
  const t = translate;
  const { reply, prior, open, board, machines } = facts;
  const figureOf = (key: string) => reply.figures.find((f) => f.key === key);
  const earlier = (key: string) => prior?.figures.find((f) => f.key === key);
  const priorDay = priorDate(reply.asOf);
  const ctx = {
    sameYear: priorDay.slice(0, 4) === reply.asOf.slice(0, 4),
    priorDay: dayText(priorDay),
  };
  const needs = needsOf(open, machines, t);
  const sections = GROUPS.map((group) => ({
    id: group.id,
    title: t(group.title),
    sub: t(group.sub),
    hero: group.hero,
    kpis: group.keys.flatMap((name) => {
      const figure = figureOf(dash(name));
      return figure ? [kpiOf(figure, earlier(dash(name)), ctx, t)] : [];
    }),
  }));
  const costliest = figureOf(dash('costliest-problems'));
  const inbox = inboxFrom(facts, t);
  const read =
    board !== null || (figureOf('team-focus')?.status === 'ready' && facts.notes !== null);
  return {
    verdict: verdictOf(
      figureOf(dash('fleet-availability')),
      { items: inbox, read },
      { reply, prior, priorDay: ctx.priorDay },
      t,
    ),
    inbox,
    down: downOf(open, machines, t),
    teamLoad: teamLoadOf(reply, facts.notes === undefined ? {} : facts.notes, t),
    needs,
    actionCenter: actionCenterOf(board, t),
    teamFocus: teamFocusOf(reply, t),
    strips: dashboardStrips(facts.board, facts.reply, t),
    sections: sections.filter((s) => s.kpis.length > 0),
    costliest: costliest
      ? costliestOf(
          costliest,
          costliestChange(costliest, earlier(dash('costliest-problems')), ctx, t),
          t,
        )
      : null,
    warning: warningOf(reply, machines, t),
    charts: chartsOf(reply, machines, t),
    machines: machinesTable(bubblePoints(figureOf(dash('bubble-chart'))), machines, t),
    source: sourceLine(t('v2m.source'), reply.asOf),
    words: { why: t('v2m.why') },
  };
}
