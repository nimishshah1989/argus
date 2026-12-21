import type { PoolClient } from 'pg';
import type { YearsChoice } from '@uptimo/shared';
import { recordedYears, run, type EngineData, type EngineResult } from '@uptimo/domain';
import { engineDataNow } from './engine-data-cache.js';
import { readProfile } from './profile.js';

type Db = Pick<PoolClient, 'query'>;

/**
 * Where a run's figures are kept. Nothing is kept yet: `kpi_snapshot` arrives with migration 0014, and its writer
 * is the one implementation that replaces `notStored`.
 */
export interface FigureStore {
  save(tx: Db, tenantId: string, result: EngineResult): Promise<void>;
}

export const notStored: FigureStore = { save: async () => undefined };

/**
 * The engine's span for a `?years=` choice (ADR 0063): 1 January of the first year to 31 December of the last (the
 * engine stops it at the run date); `all` starts at the first recorded year. None is the default read.
 */
function spanOf(data: EngineData, asOf: string, years: YearsChoice | undefined) {
  if (years === undefined) return undefined;
  const first =
    years === 'all' ? (recordedYears(data, asOf)[0] ?? Number(asOf.slice(0, 4))) : years.from;
  const last = years === 'all' ? Number(asOf.slice(0, 4)) : years.to;
  return { from: `${first}-01-01`, to: `${last}-12-31` };
}

/**
 * Runs the engine for a plant as of a plant date: the plant's rows, its profile, the pure `run` (over the years asked,
 * when a reader picked some), then the store. Everything runs in the caller's tenant transaction.
 */
export async function runForTenant(
  tx: Db,
  input: { tenantId: string; asOf: string; store?: FigureStore; years?: YearsChoice },
): Promise<EngineResult> {
  const { tenantId, store = notStored } = input;
  const result = runEngine(await runInput(tx, input));
  await store.save(tx, tenantId, result);
  return result;
}

/** What one engine run reads: the plant's rows, its profile, the date and the span. */
export interface RunInput {
  data: EngineData;
  profile: Awaited<ReturnType<typeof readProfile>>;
  asOf: string;
  years?: YearsChoice | undefined;
}

/** The reads of a run, in the caller's tenant transaction; `runEngine` then needs no transaction at all. */
export async function runInput(
  tx: Db,
  input: { tenantId: string; asOf: string; years?: YearsChoice | undefined },
): Promise<RunInput> {
  const data = await engineDataNow(tx, input.tenantId);
  const profile = await readProfile(tx, input.tenantId);
  return { data, profile, asOf: input.asOf, years: input.years };
}

/** The pure engine over a run's reads (seconds of CPU on a big plant: keep it out of any open transaction). */
export const runEngine = (input: RunInput): EngineResult =>
  run(input.data, input.asOf, input.profile, spanOf(input.data, input.asOf, input.years));
