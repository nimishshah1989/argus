import type { Point, Seg } from '../../../ui/v2/points.js';
import type { Item } from '../insight.js';
import { machineChip } from '../printed-page/printed.js';
import { say, strong } from '../printed-page/segs.js';
import type { ComparedReply } from './adapter.js';

/** Compare's causes: each cause's hours on the pair, its name, and the rows of "What is different". */

type Year = ComparedReply['years'][0];
/** The page's words; `codes` names each cause code ("E" → "Electrical") where the plant's lists have the name. */
export type Words = ((key: string, values?: Record<string, unknown>) => string) & {
  codes?: Readonly<Record<string, string>>;
};

const h1 = (v: number) => `${v.toFixed(1)} h`;
const loss = (text: string): Seg => ({ text, tone: 'loss' });
const gain = (text: string): Seg => ({ text, tone: 'gain' });
const chip = (code: string): Seg => ({ text: code, entity: machineChip(code) });

export const causeOf = (y: Year, code: string) =>
  y.causes.find((c) => c.code === code) ?? { count: 0, hours: 0 };

/** The codes the pair differs most on, biggest gap in hours first. */
export function topCodes(worse: Year, better: Year, n = 3): string[] {
  const codes = [...new Set([...worse.causes, ...better.causes].map((c) => c.code))];
  const gap = (c: string) => Math.abs(causeOf(worse, c).hours - causeOf(better, c).hours);
  return codes.sort((x, y) => gap(y) - gap(x)).slice(0, n);
}

/** A cause as the platform writes it, "ATC (Automatic Tool Changer)"; the bare code when the plant's lists have no name. */
export const codeName = (code: string, t: Words) => {
  if (code === '—') return t('v2cmp.noCode');
  const name = t.codes?.[code]?.trim();
  return name && name !== code ? `${code} (${name})` : code;
};
export const causeText = (y: Year, code: string, t: Words) => {
  const c = causeOf(y, code);
  return t('v2cmp.causeText', { count: c.count, hours: c.hours.toFixed(1) });
};

/**
 * Every cause either machine has, the worse machine's hours first (then the gap between the two): the rows of "What is
 * different". The takeaway's "k of n" counts the worse machine's causes, which lead the rows in the same order.
 */
export function causeCodes(worse: Year, better: Year): string[] {
  const codes = [...new Set([...worse.causes, ...better.causes].map((c) => c.code))];
  const gap = (c: string) => Math.abs(causeOf(worse, c).hours - causeOf(better, c).hours);
  return codes.sort((x, y) => causeOf(worse, y).hours - causeOf(worse, x).hours || gap(y) - gap(x));
}

/** One year's causes as takeaway items: named as the rows print them, valued and shown in hours. */
export const causeItems = (y: Year, t: Words): Item[] =>
  y.causes.map((c) => ({ name: codeName(c.code, t), value: c.hours, shown: h1(c.hours) }));

/**
 * One cause's row: the machine with more hours on it is red, the other green, whichever is worse overall (TC-02's
 * 15.1 h of E against TC-04's 10.5 h makes TC-02 red on that row); the same hours on both are plain.
 */
export function differencePoint(worse: Year, better: Year, code: string, t: Words): Point {
  const [hi, lo] =
    causeOf(better, code).hours > causeOf(worse, code).hours ? [better, worse] : [worse, better];
  const same = causeOf(hi, code).hours === causeOf(lo, code).hours;
  return say(t('v2cmp.say.difference'), {
    cause: strong(codeName(code, t)),
    worseText: same ? strong(causeText(hi, code, t)) : loss(causeText(hi, code, t)),
    worse: chip(hi.code),
    betterText: same ? strong(causeText(lo, code, t)) : gain(causeText(lo, code, t)),
    better: chip(lo.code),
  });
}
