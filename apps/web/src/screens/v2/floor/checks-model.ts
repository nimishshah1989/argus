import type { PmCheckItem, PmCheckTick } from '@uptimo/shared';

/** The Floor's "Checks today" (ADR 0278): pure rules over `GET /pm/checks`; the words come from the catalogue. */

/** Each point's answer, by its id; a point nobody has answered is absent. */
export type Answers = Readonly<Record<string, boolean>>;

export const checkKey = (item: Pick<PmCheckItem, 'machineId' | 'typeId'>): string =>
  `${item.machineId}:${item.typeId}`;

/** How many points still wait for an answer. A check is saved only at none: an unanswered point is never taken as OK. */
export const unanswered = (item: Pick<PmCheckItem, 'points'>, answers: Answers): number =>
  item.points.filter((point) => answers[point.id] === undefined).length;

export const allOk = (item: Pick<PmCheckItem, 'points'>): Answers =>
  Object.fromEntries(item.points.map((point) => [point.id, true]));

export const tickOf = (item: PmCheckItem, answers: Answers): PmCheckTick => ({
  machineId: item.machineId,
  typeId: item.typeId,
  notOk: item.points.filter((point) => answers[point.id] === false).map((point) => point.id),
});

const byMachine = (a: PmCheckItem, b: PmCheckItem): number =>
  a.machineCode.localeCompare(b.machineCode, undefined, { numeric: true }) ||
  a.name.localeCompare(b.name);

/**
 * The checks to do, by machine, then the ones done. One ticked on this page just now (`kept`) stays where it was: whoever
 * saved it sees that it is done, and the way to report what is wrong.
 */
export function splitChecks(items: readonly PmCheckItem[], kept: ReadonlySet<string> = new Set()) {
  const here = (item: PmCheckItem) => item.done === null || kept.has(checkKey(item));
  return {
    todo: items.filter(here).sort(byMachine),
    done: items.filter((item) => !here(item)).sort(byMachine),
  };
}
