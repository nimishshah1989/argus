import type { Pool, PoolClient } from 'pg';
import {
  actionCenterBoard,
  COMPUTERS,
  type ActionCenterBoard,
  type ReliabilityValue,
} from '@uptimo/domain';
import { insights } from '@uptimo/domain/insights';
import { withTenant } from '../../kernel/index.js';
import { loadInsightInput } from './insights-load.js';
import { loadEngineData } from './load.js';
import type { NudgeBoardState } from './nudges.js';
import { readProfile } from './profile.js';
import {
  answerStamp,
  byDataStamp,
  keepAnswer,
  readKeptAnswer,
  type KeptAt,
} from './stamp-cache.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * The Action Center board and the insights, computed in one place so the read routes and the worker's warm compute
 * the same answer (17 Dec: the first read after a write or a release took up to 3.8 s in the request).
 */

/** Interventions are the one table the insights read that the data stamp does not cover. */
export const INSIGHT_EXTRA_TABLES = ['intervention'] as const;

/** Production hours per calendar day: the profile's hours a day × working days a year ÷ 365. */
export const hoursPerDayOf = (profile: {
  prodHrsPerDay: number;
  workDaysPerYear: number;
}): number => (profile.prodHrsPerDay * profile.workDaysPerYear) / 365;

/** The board with the rows and profile it was cut from (a nudge write needs all three). */
export async function computeBoardState(
  tx: Db,
  tenantId: string,
  asOf: string,
): Promise<NudgeBoardState> {
  const data = await loadEngineData(tx, tenantId);
  const profile = await readProfile(tx, tenantId);
  return { data, profile, board: actionCenterBoard({ data, asOf, profile }) };
}

export interface InsightAsk {
  asOf: string;
  from: string | null;
  money: boolean;
}

export async function computeInsights(tx: Db, tenantId: string, ask: InsightAsk) {
  const profile = await readProfile(tx, tenantId);
  const input = await loadInsightInput(tx, tenantId, {
    asOf: ask.asOf,
    from: ask.from,
    rupeesPerHour: ask.money ? profile.mmThroughput : null,
  });
  const data = await loadEngineData(tx, tenantId);
  const fit = COMPUTERS.reliability!({ data, asOf: ask.asOf, profile })
    .value as unknown as ReliabilityValue;
  return insights(input, { value: fit, hoursPerDay: hoursPerDayOf(profile) });
}

type Insights = Awaited<ReturnType<typeof computeInsights>>;

const BOARD_KEY = 'action-center';
const insightsKey = (money: boolean) => `insights:${money ? 'money' : 'plain'}`;

/** The worker keeps only the default insights (no `from`); a period someone picks is computed on demand. */
const keptInsights = (ask: InsightAsk): KeptAt | undefined =>
  ask.from === null
    ? { keptKey: insightsKey(ask.money), asOf: ask.asOf, serveStale: true }
    : undefined;

/** The insights for a read: this process's copy, the worker's (even a few seconds old), or computed now. */
export function insightsFor(tx: Db, tenantId: string, ask: InsightAsk): Promise<Insights> {
  const kept = keptInsights(ask);
  return byDataStamp(tx, tenantId, {
    kind: 'insights',
    key: `${ask.asOf}|${ask.from ?? ''}|${ask.money ? 'money' : 'plain'}`,
    extraTables: INSIGHT_EXTRA_TABLES,
    ...(kept && { kept }),
    compute: () => computeInsights(tx, tenantId, ask),
  });
}

/**
 * The board for a read. The worker's copy is served only when it matches the data exactly: right after a nudge is
 * acknowledged an older board would show it open again.
 */
export function boardFor(tx: Db, tenantId: string, asOf: string): Promise<ActionCenterBoard> {
  return byDataStamp(tx, tenantId, {
    kind: 'action-center-board',
    key: asOf,
    kept: { keptKey: BOARD_KEY, asOf },
    compute: async () => (await computeBoardState(tx, tenantId, asOf)).board,
  });
}

/** Computes and keeps one answer unless the kept copy already matches the data. */
async function warmOne(
  pool: Pool,
  tenantId: string,
  at: KeptAt & {
    extraTables: readonly string[];
    compute: (tx: PoolClient) => Promise<unknown>;
  },
): Promise<void> {
  const { extraTables, compute } = at;
  const kept: KeptAt = { keptKey: at.keptKey, asOf: at.asOf };
  await withTenant(pool, tenantId, async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `answer:${tenantId}:${at.keptKey}:${at.asOf}`,
    ]);
    const stamp = await answerStamp(tx, tenantId, extraTables);
    if ((await readKeptAnswer(tx, tenantId, kept))?.stamp === stamp) return;
    await keepAnswer(tx, tenantId, { ...kept, stamp, value: await compute(tx) });
  });
}

/** The worker's warm: the board and both default insights for a plant date, each in its own transaction. */
export async function warmAnswers(pool: Pool, tenantId: string, asOf: string): Promise<void> {
  await warmOne(pool, tenantId, {
    keptKey: BOARD_KEY,
    asOf,
    extraTables: [],
    compute: async (tx) => (await computeBoardState(tx, tenantId, asOf)).board,
  });
  for (const money of [false, true])
    await warmOne(pool, tenantId, {
      keptKey: insightsKey(money),
      asOf,
      extraTables: INSIGHT_EXTRA_TABLES,
      compute: (tx) => computeInsights(tx, tenantId, { asOf, from: null, money }),
    });
}
