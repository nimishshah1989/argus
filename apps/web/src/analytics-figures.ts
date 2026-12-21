import { useQuery } from '@tanstack/react-query';
import { yearsChoice, type FiguresReply } from '@uptimo/shared/analytics';
import { unpackIds, type HeavyFigure } from '@uptimo/shared/figures-parts';
import { defineResource } from './data/index.js';

const analyticsFigures = defineResource<FiguresReply>({
  key: 'analytics-figures',
  path: '/api/v1/analytics/figures',
});

/**
 * The years the page's address asks for (`?years=2024`, `2022-2026` or `all`, ADR 0063), or null for the default read.
 * A value the server would refuse is read as the default, so a mistyped link still opens the page.
 */
export function yearsFrom(search: string): string | null {
  const asked = new URLSearchParams(search).get('years');
  return asked !== null && yearsChoice(asked) !== null ? asked : null;
}

/** The address bar's years, read when a query is made: the one place every figures read learns the reader's choice. */
const yearsNow = (): string | null => yearsFrom(globalThis.location?.search ?? '');

type Ask = { years?: string; asOf?: string; part?: 'light' | 'meta' | HeavyFigure };

/** One read of the figures, its lists of ids put back in place: a part read sends each list once (ADR 0262). */
const figuresRead = async (ask: Ask): Promise<FiguresReply> =>
  unpackIds(
    (await analyticsFigures.list(ask)) as unknown as FiguresReply & { idSets?: string[][] },
  ) as FiguresReply;

const withYears = (years: string | null) => (years === null ? {} : { years });

/**
 * The figures for one year choice (null is the default read): the light part, every figure but the heavy page figures
 * only their own screen draws (ADR 0262). A screen that draws one adds it with `analyticsFigurePartQuery`.
 */
const figuresFor = (years: string | null) => ({
  queryKey: ['analytics-figures', 'one', years] as const,
  queryFn: () => figuresRead({ part: 'light', ...withYears(years) }),
});

/** Every figure for years a caller names itself (a dashboard card with its own years): a card may draw any figure. */
export const analyticsFiguresForQuery = (years: string | null) => ({
  queryKey: ['analytics-figures', 'whole', years] as const,
  queryFn: () => figuresRead(withYears(years)),
});

/**
 * `GET /analytics/figures`: every figure the menu shows, as of the plant's today (or an earlier date, for a change),
 * over the years the page's address asks for. The query is shared so code outside a component (the v2 screens' live
 * source) fills and reads the same cache; its key is read afresh each time, so each year choice has its own copy.
 */
export const analyticsFiguresQuery = {
  get queryKey() {
    return figuresFor(yearsNow()).queryKey;
  },
  queryFn: ({ queryKey }: { queryKey: readonly unknown[] }) =>
    figuresFor((queryKey[2] as string | null | undefined) ?? null).queryFn(),
};
/**
 * The figures' dates and the records-to-fix count, no figure (ADR 0262): what the shell around every screen shows (the
 * header's count, the year picker) and watches for a new run, for the years the page's address asks for.
 */
export const analyticsFiguresMetaQuery = {
  get queryKey() {
    return ['analytics-figures', 'meta', yearsNow()] as const;
  },
  queryFn: ({ queryKey }: { queryKey: readonly unknown[] }) =>
    figuresRead({ part: 'meta', ...withYears((queryKey[2] as string | null | undefined) ?? null) }),
};

/** One heavy page figure (ADR 0262), for the years the page's address asks for, read beside the light part. */
export const analyticsFigurePartQuery = (figure: HeavyFigure) => {
  const years = yearsNow();
  return {
    queryKey: ['analytics-figures', 'part', figure, years] as const,
    queryFn: () => figuresRead({ part: figure, ...withYears(years) }),
  };
};

/** The light reply with the heavy figures read beside it put in: the reply a screen always read, cut to what it draws. */
export function withParts(light: FiguresReply, parts: readonly FiguresReply[]): FiguresReply {
  if (parts.length === 0) return light;
  const added = parts.flatMap((part) => part.figures);
  const keys = new Set(added.map((figure) => figure.key));
  return { ...light, figures: [...light.figures.filter((f) => !keys.has(f.key)), ...added] };
}

export const useAnalyticsFigures = () =>
  useQuery({ queryKey: analyticsFiguresQuery.queryKey, queryFn: analyticsFiguresQuery.queryFn });
/** The same figures as they stood on an earlier plant day (a figure's change is against that day), over the same years. */
export const analyticsFiguresAtQuery = (asOf: string) => {
  const years = yearsNow();
  return {
    queryKey: ['analytics-figures', 'at', asOf, years],
    queryFn: () => figuresRead({ part: 'light', asOf, ...withYears(years) }),
  };
};
