import type { TFunction } from 'i18next';
import { fill } from '../../../i18n/fill.js';
import type { Drill } from '../../../ui/v2/drill.js';
import type { FixCardView } from '../../../ui/v2/fix-first.js';
import type { Point } from '../../../ui/v2/points.js';
import type { TakeawayData, Takeaways } from '../../../ui/v2/takeaway.js';
import type { VerdictData } from '../../../ui/v2/verdict.js';
import { bdPmModel } from '../bd-pm/adapter.js';
import type { CardSection } from '../dashboard/cards.js';
import type { MovedModel } from '../dashboard/model.js';
import type { BdPmModel } from '../bd-pm/model.js';
import { categoryCellModel } from '../category-cell/adapter.js';
import { tagOf } from '../insight.js';
import type { PageWords, PrintedPageModel } from '../printed-page/page-model.js';
import { shortDate, type FiguresPart } from '../printed-page/printed.js';
import { say, strong } from '../printed-page/segs.js';
import { verdictOf } from '../printed-page/verdict.js';
import { pageWords } from '../printed-page/words.js';
import { shiftKpisModel } from '../shift-kpis/adapter.js';
import type { ShiftModel } from '../shift-kpis/model.js';
import { mttrMtbfModel } from './adapter.js';
import { exploreOf } from './explore-data.js';
import { breachesIn, cardOf, type Found } from './fix.js';
import type { Explore } from './model.js';

/**
 * The Breakdown explorer (ADR 0072 decision 4, wireframe S09): MTTR and MTBF, BD % and PM split, Category and cell and
 * Shift-calendar KPIs as one page in four layers. The verdict, up to three Fix-first cards, one chart with switches,
 * and "All the numbers", which holds each merged page whole, as its own adapter prints it.
 */
export type ExplorerModel = {
  verdict: VerdictData;
  fixFirst: FixCardView[];
  /** The members the cards name, `group:name`, lit in the chart; the rest stay grey. */
  lit: string[];
  explore: Explore;
  /** The four merged pages, whole; null where the engine did not compute one. Their lines are facts, never alarms. */
  numbers: {
    mttr: PrintedPageModel | null;
    bd: BdPmModel | null;
    cc: PrintedPageModel | null;
    shift: ShiftModel | null;
  };
  /** Where the time goes: the Dashboard's six cards that moved here from Today (ADR 0078); absent when not read. */
  time?: CardSection;
  drill?: Drill;
  source: string;
  words: PageWords;
};

/** A takeaway as a fact (UX-RULES 8a: nothing outside Fix first is red; rule 60 as amended by ADR 0072). */
const quiet = (takeaways: Takeaways, t: TFunction): Takeaways =>
  Object.fromEntries(
    Object.entries(takeaways).map(([id, line]): [string, TakeawayData | null] => [
      id,
      line ? { ...line, tone: 'neutral', tag: tagOf('neutral', (key) => t(key) as string) } : null,
    ]),
  );

/** The line under the headline that names the worst breach, the same one the first card carries. */
function outlierLine(found: Found | undefined, t: TFunction): Point | null {
  if (!found) return null;
  const values = {
    name: { text: found.name, ...(found.item.chip ? { entity: found.item.chip } : {}) },
    measure: t(`v2r.ex.measure.${found.measure}`) as string,
    ratio: strong(`${Math.round(found.ratio * 10) / 10}×`),
    month: found.month ?? '',
  };
  return say(t(`v2r.ex.verdict.${found.reason}`), values);
}

/** Where the time goes, when it moved here with the rest of Today's fold (ADR 0078). */
const timeOf = (moved: Pick<MovedModel, 'time'> | undefined): { time?: CardSection } =>
  moved?.time ? { time: moved.time } : {};

/**
 * The explorer from the engine's reply; null when the engine computed none of the four pages. `moved` is what moved
 * here from Today (ADR 0078): its Where the time goes cards close "All the numbers".
 */
export function explorerModel(
  reply: FiguresPart,
  t: TFunction,
  moved?: Pick<MovedModel, 'time'>,
): ExplorerModel | null {
  const mttr = mttrMtbfModel(reply, t);
  const bd = bdPmModel(reply, t);
  const cc = categoryCellModel(reply, t);
  const shift = shiftKpisModel(reply, t);
  if (!mttr && !bd && !cc && !shift) return null;
  const words = pageWords(t, 'v2r.ex.source');
  const source = fill(words.source, { date: shortDate(reply.asOf) });
  const explore = exploreOf(reply, t, words.pair);
  const found = breachesIn(explore, reply.asOf);
  const headline = mttr?.verdict.headline ?? [{ text: t('v2r.noFigures') }];
  return {
    verdict: verdictOf(headline, [outlierLine(found[0], t)], source),
    fixFirst: found.map((f) => cardOf(f, t)),
    lit: found.map((f) => `${f.group}:${f.name}`),
    explore,
    numbers: {
      mttr,
      bd: bd ? { ...bd, ...(bd.takeaways ? { takeaways: quiet(bd.takeaways, t) } : {}) } : null,
      cc,
      shift: shift ? { ...shift, takeaways: quiet(shift.takeaways, t) } : null,
    },
    ...timeOf(moved),
    ...(mttr?.drill ? { drill: mttr.drill } : {}),
    source,
    words,
  };
}
