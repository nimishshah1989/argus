import i18n from 'i18next';
import type { QueryClient } from '@tanstack/react-query';
import type { DrillReply, DrillType, FiguresReply } from '@uptimo/shared/analytics';
import type { Config } from '@uptimo/shared/replies';
import type { HeavyFigure } from '@uptimo/shared/figures-parts';
import {
  analyticsFigurePartQuery,
  analyticsFiguresMetaQuery,
  withParts,
} from '../../../analytics-figures.js';
import {
  analyticsFiguresQuery,
  getConfig,
  getDrill,
  getMe,
  getState,
  listTickets,
} from '../../../api.js';
import { isOwnCopy } from '../../../data/index.js';
import { isLostConnection, LiveOffline } from './live-error.js';
import type { Translate } from './read.js';

/** The catalogue as the adapters ask for it: one language, the reader's. */
export const catalogue: Translate = (key, values) => i18n.t(key, { ...values }) as string;

/**
 * The one live source for v2 screens. Each read is the v1 screens' own query (same key, same fetch, same cache), so a
 * page that was just open costs no request and a figure the two agree on is fetched once. The client's own default
 * retries a lost connection twice. When the connection is lost and an older copy is cached for the person acting now,
 * that copy is served (as v1 does); with none, the read fails as `LiveOffline`. A copy fetched for anyone else is
 * dropped before the read and never served. A refusal stays the server's `ApiError`, and a reply that cannot be read
 * is an error, never a reason to show an old copy.
 */
export async function read<T>(
  client: QueryClient | undefined,
  query: { queryKey: readonly unknown[]; queryFn: () => Promise<T> },
): Promise<T> {
  if (!client) throw new Error('no query client');
  const key = [...query.queryKey];
  // Only a copy that holds an answer can belong to someone else; a read still in flight is another screen's, and shared.
  if (client.getQueryData(key) !== undefined && !isOwnCopy(client, key))
    client.removeQueries({ queryKey: key, exact: true });
  try {
    return await client.fetchQuery({ queryKey: key, queryFn: query.queryFn, staleTime: 30_000 });
  } catch (error) {
    if (!isLostConnection(error)) throw error;
    const cached = client.getQueryData<T>(key);
    if (cached !== undefined) return cached;
    throw new LiveOffline();
  }
}

/** Whether the figures on screen are the saved copy: the last try to refresh them failed and the older answer stands. */
export function savedFigures(client: QueryClient | undefined): boolean {
  // The light part, or the small part the shell reads on a screen that does not read the light one (ADR 0262).
  return [analyticsFiguresQuery.queryKey, analyticsFiguresMetaQuery.queryKey].some((key) => {
    const state = client?.getQueryState(key);
    return state?.status === 'error' && state.data !== undefined;
  });
}

type Client = QueryClient | undefined;

/**
 * What the engine says today, as the v1 screens read it: the light part, with the heavy page figures the screen draws
 * read beside it and put in (ADR 0262). A screen that names none never downloads them.
 */
export async function liveReply(
  client: Client,
  heavy: readonly HeavyFigure[] = [],
  /** `light: false`: a screen that draws only its heavy figures (each part carries the reply's dates). */
  { light = true }: { light?: boolean } = {},
): Promise<FiguresReply> {
  const parts = heavy.map((figure) => read(client, analyticsFigurePartQuery(figure)));
  if (!light && parts.length > 0) {
    const [first, ...rest] = await Promise.all(parts);
    return withParts(first!, rest);
  }
  const [base, ...more] = await Promise.all([
    read(client, analyticsFiguresQuery as unknown as Parameters<typeof read<FiguresReply>>[1]),
    ...parts,
  ]);
  return withParts(base, more);
}

/** The signed-in role, which gates money and the correction of a move. */
export const liveRole = async (client: Client): Promise<string | undefined> =>
  (await read(client, { queryKey: ['me'], queryFn: getMe })).user.role;

/** The plant's own lists: its machines, cells and people. */
export const liveConfig = (client: Client): Promise<Config> =>
  read(client, { queryKey: ['config'], queryFn: getConfig });

/** The open tickets right now (which machines are stopped). */
export const liveOpen = async (client: Client) =>
  (await read(client, { queryKey: ['state'], queryFn: getState })).open;

/** A machine's code from its id, by the plant's own list. */
export async function liveCodes(client: Client): Promise<(machineId: string) => string | null> {
  const { machines } = await liveConfig(client);
  return (machineId) => machines.find((machine) => machine.id === machineId)?.code ?? null;
}

/** The rows a figure counted (`GET /analytics/drill`), under the key v1's drill table reads them with. */
export const liveDrill = (
  client: Client,
  type: DrillType,
  ids: readonly string[],
): Promise<DrillReply> =>
  read(client, { queryKey: ['analytics-drill', type, ids], queryFn: () => getDrill(type, ids) });

/** One machine's open tickets (open, working, waiting), the first page of 200 as v1's Tasks block reads them. */
export const liveMachineTickets = async (client: Client, machineId: string) =>
  (
    await read(client, {
      queryKey: ['v2-machine-tickets', machineId],
      queryFn: () => listTickets({ machineId, status: ['open', 'working', 'waiting'], limit: 200 }),
    })
  ).items;

/**
 * One machine's tickets of every status, the most recently touched first: the first page of 200, and whether the plant holds more. The
 * Machine page reads its breakdown history and the people who worked on it from this one page.
 */
export const liveMachineLog = async (client: Client, machineId: string) => {
  const page = await read(client, {
    queryKey: ['v2-machine-log', machineId],
    queryFn: () => listTickets({ machineId, limit: 200 }),
  });
  return { items: page.items, more: page.nextCursor !== null };
};

/** The plant's own day right now, as `YYYY-MM-DD` in its time zone. */
export const plantToday = (timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
