/**
 * The figures reply in parts (ADR 0262). The whole reply is megabytes on a plant with years of history (Cosmos, 21 Dec:
 * about 6.6 MB), and most of it is three page figures only their own screen draws, plus the same lists of counted ids
 * repeated under many figures. A screen now reads the light part (`?part=light`): every figure except the heavy ones,
 * each list of ids sent once, and the records-to-fix count the header shows. A screen that draws a heavy figure reads
 * it on its own as well (`?figure=<key>`), and the two are merged in the browser into the reply the screen always had.
 */

/** The page figures only their own screen draws: about three quarters of the whole reply on Cosmos. */
export const HEAVY_FIGURES = ['a10-problems', 'data-checklist', 'breakdown-log'] as const;
export type HeavyFigure = (typeof HEAVY_FIGURES)[number];

export const isHeavyFigure = (key: string): key is HeavyFigure =>
  (HEAVY_FIGURES as readonly string[]).includes(key);

/** A list shorter than this is sent where it is: the reference would save next to nothing. */
const PACK_FROM = 20;

interface PackedFigure {
  drill: { type: string; ids: readonly string[]; set?: number };
}

/**
 * Each list of counted ids sent once: a figure's own list moves to `idSets` and the figure keeps its index there.
 * On Cosmos the same list of every breakdown stood under a dozen figures, about a quarter of the reply.
 */
export function packIds<R extends { figures: readonly PackedFigure[] }>(
  reply: R,
): R & { idSets: string[][] } {
  const idSets: string[][] = [];
  const index = new Map<string, number>();
  const figures = reply.figures.map((figure) => {
    const { ids } = figure.drill;
    if (ids.length < PACK_FROM) return figure;
    const text = ids.join(',');
    let set = index.get(text);
    if (set === undefined) {
      set = idSets.length;
      idSets.push([...ids]);
      index.set(text, set);
    }
    return { ...figure, drill: { type: figure.drill.type, ids: [], set } };
  });
  return { ...reply, figures, idSets } as R & { idSets: string[][] };
}

/** The reply as the screens read it: every figure's ids back in place, and no `idSets`. A reply never packed is as it was. */
export function unpackIds<R extends { figures: readonly PackedFigure[]; idSets?: string[][] }>(
  reply: R,
): Omit<R, 'idSets'> {
  const { idSets, ...rest } = reply;
  if (!idSets) return reply;
  const figures = reply.figures.map((figure) => {
    const { set, ...drill } = figure.drill;
    return set === undefined ? figure : { ...figure, drill: { ...drill, ids: idSets[set] ?? [] } };
  });
  return { ...rest, figures } as Omit<R, 'idSets'>;
}

/** How many records the data checklist asks the plant to fix: what the header shows on every screen. */
export function checklistCount(value: unknown): number {
  const items =
    typeof value === 'object' && value !== null ? (value as { items?: unknown }).items : null;
  return Array.isArray(items) ? items.length : 0;
}
