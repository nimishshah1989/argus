import type { FiguresReply } from '@uptimo/shared/analytics';
import { fill } from '../../../i18n/fill.js';
import { bannerOf } from '../../analytics/action-center.js';
import { ACTION_CENTER_PATH } from '../../analytics/groups.js';
import { COMPARE_DAYS, priorDate } from '../../analytics/today-change.js';
import { sentence } from '../figures/point.js';
import { dayText, sourceLine, type Translate } from '../figures/read.js';
import { NO_VALUE, cardSection, dash, valueOf } from './cards.js';
import type { DashboardFacts, DashboardModel } from './model.js';
import { dashboardStrips } from './sweep.js';
import { teamFocusOf } from './banners.js';
import { needsOf } from './tables.js';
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

const TODAY_GROUPS = ['running', 'averages', 'saved', 'free'] as const;

/** Whether this month's Team Focus actions, with their saved notes, could be read. */
const focusRead = (facts: DashboardFacts) =>
  facts.reply.figures.find((f) => f.key === 'team-focus')?.status === 'ready' &&
  facts.notes !== null;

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
  const priorDay = dayText(priorDate(reply.asOf));
  // ADR 0078 kept the headline group here; Bhaven's review rows 7 to 12 add the averages, the downtime saved and the
  // breakdown-free band, in that order. Where the time goes and Machine data stay on their question pages (`moved.ts`).
  const sections = TODAY_GROUPS.flatMap((id) => cardSection(id, { reply, prior }, t) ?? []);
  const inbox = inboxFrom(facts, t);
  const read =
    board !== null || (figureOf('team-focus')?.status === 'ready' && facts.notes !== null);
  return {
    verdict: verdictOf(
      figureOf(dash('fleet-availability')),
      { items: inbox, read },
      { reply, prior, priorDay },
      t,
    ),
    inbox,
    down: downOf(open, machines, t),
    teamLoad: teamLoadOf(reply, facts.notes === undefined ? {} : facts.notes, t),
    needs: needsOf(open, machines, t),
    actionCenter: actionCenterOf(board, t),
    teamFocus: teamFocusOf(reply, t),
    counts: {
      actionCenter: board === null ? null : board.counts.open,
      teamFocus: focusRead(facts)
        ? inbox.filter((item) => item.source === 'team-focus' && item.status === 'open').length
        : null,
    },
    strips: dashboardStrips(facts.board, facts.reply, t),
    sections,
    source: sourceLine(t('v2m.source'), reply.asOf),
    words: { why: t('v2m.why') },
  };
}
