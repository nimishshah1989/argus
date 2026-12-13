import type { QueryClient } from '@tanstack/react-query';
import { actionCenterBoardQuery, analyticsFiguresAtQuery, getState } from '../../../api.js';
import { focusNotesQuery } from '../../../api-team-focus.js';
import { priorDate } from '../../analytics/today-change.js';
import { liveConfig, liveReply, read } from '../figures/live.js';
import { focusPeriod } from '../team-focus/live.js';
import type { FiguresReply } from '@uptimo/shared/analytics';
import type { Config } from '@uptimo/shared/replies';
import type { DashboardFacts, PlantMachine } from './model.js';
import type { MovedFacts } from './moved.js';

/** A read the page can do without: when it fails, its own part of the screen says so and the rest still shows. */
const optional = <T>(pending: Promise<T>): Promise<T | null> =>
  pending.then(
    (value) => value,
    () => null,
  );

/**
 * What the Dashboard reads, each from the v1 screens' own query (same key, same cache): the engine's figures (the one
 * read the page cannot do without), the same figures 30 days earlier for each change, the desk's open tickets for what
 * needs a person, the Action Center board for its banner and the inbox, the month's Team Focus notes (owner and status
 * of each action, for the inbox), and the plant's machine list for codes.
 */
export async function dashboardFacts(client: QueryClient | undefined): Promise<DashboardFacts> {
  const reply = await liveReply(client);
  const period = focusPeriod(reply);
  const [prior, state, board, config, notes] = await Promise.all([
    optional(read(client, analyticsFiguresAtQuery(priorDate(reply.asOf)))),
    optional(read(client, { queryKey: ['state'], queryFn: getState })),
    optional(read(client, actionCenterBoardQuery)),
    optional(liveConfig(client)),
    period === null ? null : optional(read(client, focusNotesQuery(period))),
  ]);
  return {
    reply,
    ...(prior ? { prior } : {}),
    open: state ? { tickets: state.open, now: state.now } : null,
    board,
    // No month means no notes to read (absent); a failed read is null, which withholds Team Focus items.
    ...(period === null ? {} : { notes: notes?.notes ?? null }),
    machines: plantOf(config),
  };
}

/** The plant's machines as the Dashboard reads them: id, code, type and cell; none when the list could not be read. */
const plantOf = (config: Config | null): PlantMachine[] =>
  (config?.machines ?? []).map((m) => ({
    id: m.id,
    code: m.code,
    category: m.category ?? null,
    cell: m.cell ?? null,
  }));

/**
 * What a question page reads to draw the Dashboard figures that moved to it (ADR 0078), beside the reply it already
 * holds: the same figures 30 days earlier for each change, and the plant's machine list for codes. Each read is the
 * Dashboard's own query (same key, same cache); a failed read leaves its part out (no change, no codes), never the page.
 */
export async function movedFacts(
  client: QueryClient | undefined,
  reply: FiguresReply,
): Promise<MovedFacts> {
  // A read that cannot even start (no client, say) is a failed read too: its part waits, the page still draws.
  const attempt = <T>(start: () => Promise<T>) => optional(Promise.resolve().then(start));
  const [prior, config] = await Promise.all([
    attempt(() => read(client, analyticsFiguresAtQuery(priorDate(reply.asOf)))),
    attempt(() => liveConfig(client)),
  ]);
  return {
    reply,
    ...(prior ? { prior } : {}),
    machines: config ? plantOf(config) : null,
  };
}
