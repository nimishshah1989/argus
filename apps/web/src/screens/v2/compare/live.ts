import type { TFunction } from 'i18next';
import {
  compareReplySchema,
  KINDS_OK_HEADER,
  STALE_OK_HEADER,
  type CompareReply,
} from '@uptimo/shared/compare-pair';
import { http } from '../../../data/index.js';
import { NotComputed } from '../figures/live-error.js';
import { pageOf } from '../printed-page/printed.js';
import { compareModel } from './adapter.js';
import type { CompareKind, CompareModel, CompareParams } from './model.js';

/**
 * Compare's live read (ticket 587, ADR 0021): `GET /api/v1/analytics/compare` for the asked pair, parsed with
 * `compareReplySchema` at this boundary. An empty `a` or `b` asks for the engine's own pair (no query string at all);
 * otherwise `?a=<code>&b=<code>`, each `encodeURIComponent`-ed. Query key: `['analytics-compare', a, b]`.
 */
export function compareQuery({ a, b }: CompareParams): {
  queryKey: readonly ['analytics-compare', string, string];
  queryFn: () => Promise<CompareReply>;
} {
  const path = '/api/v1/analytics/compare';
  const url = a && b ? `${path}?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}` : path;
  return {
    queryKey: ['analytics-compare', a, b],
    // This app redraws a stale answer (ADR 0271), so it may take one.
    queryFn: async () =>
      compareReplySchema.parse(await http<unknown>(url, { headers: { [STALE_OK_HEADER]: '1' } })),
  };
}

/**
 * Every machine type with its machines, for the type picker (Bhavin, 23 Dec): the engine's own pair asked for with
 * `KINDS_OK_HEADER`. Its own read, kept for the session, so the pair's read stays as it was. Query key:
 * `['analytics-compare-kinds']`.
 */
export function compareKindsQuery(): {
  queryKey: readonly ['analytics-compare-kinds'];
  queryFn: () => Promise<CompareKind[]>;
  staleTime: number;
} {
  return {
    queryKey: ['analytics-compare-kinds'],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const reply = compareReplySchema.parse(
        await http<unknown>('/api/v1/analytics/compare', {
          headers: { [STALE_OK_HEADER]: '1', [KINDS_OK_HEADER]: '1' },
        }),
      );
      return reply.kinds ?? [];
    },
  };
}

/**
 * The types the picker offers: every type once they have loaded, else the shown pair's own type and its machines.
 */
export function kindsFor(
  model: CompareModel,
  kinds: readonly CompareKind[] | undefined,
): CompareKind[] {
  if (kinds && kinds.some((kind) => kind.codes.includes(model.pick.a))) return [...kinds];
  return [{ name: '', codes: model.pick.options.map((option) => option.key) }];
}

/**
 * The Compare model from the reply: `NotComputed` when the plant has no comparison (`figure.value` null, `years` null
 * or the figure's page unreadable through `pageOf`), else `compareModel(reply, page, t)`.
 */
export function liveCompare(reply: CompareReply, t: TFunction): CompareModel {
  const page = pageOf(reply.figure, t);
  if (page === null || reply.pair === null || reply.years === null) throw new NotComputed();
  const model = compareModel({ ...reply, pair: reply.pair, years: reply.years }, page, t);
  return reply.stale ? { ...model, stale: true } : model;
}
