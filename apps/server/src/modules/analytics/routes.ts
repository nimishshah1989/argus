import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import { z, type ZodError } from 'zod';
import {
  apiError,
  figuresDay,
  drillQuerySchema,
  MAX_DRILL_IDS,
  PROFILE_FIELDS,
  PROFILE_KEYS,
  type AnalyticsProfile,
  type DrillReply,
  type DrillReplyRow,
  type DrillType,
  type FiguresReply,
  yearsChoice,
} from '@uptimo/shared';
import {
  canAnalytics,
  canMoney,
  FIGURES,
  type ActorContext,
  type EngineData,
  type EngineResult,
} from '@uptimo/domain';
import { contract, withTenant } from '../../kernel/index.js';
import { nameCodes, personNames, requireAuth } from '../identity/index.js';
import { actorOf, forbidden, plantToday, registerResource } from '../plant/index.js';
import { registerCompareRoute } from './compare-route.js';
import { registerFixSearchRoute } from './fix-search-route.js';
import { registerFocusNoteRoutes } from './focus-notes.js';
import { registerInsightRoutes } from './insights-route.js';
import { registerMyActionRoutes } from './my-actions.js';
import { registerWorkFlowRoutes } from './work-flow-route.js';
import { registerResponseRepairRoutes } from './response-repair-route.js';
import { loadDrillData, type DrillData } from './load.js';
import { registerNudgeRoutes, type NudgeBoardOf } from './nudges.js';
import { profileResource } from './profile.js';
import { notStored, runEngine, runForTenant, runInput, type FigureStore } from './service.js';
import { ensureWarmQueue } from './jobs.js';
import { FIGURES_WARM_QUEUE, servedRun } from './served.js';
import { snapshotStore } from './snapshot.js';
import { servedFiguresBody, type FiguresBody } from './figures-body.js';
import { awaitKeptRun, ColdFigures, enginesRunInReads } from './figures-cold.js';
import { boardFor, computeBoardState } from './answers.js';
import { byDataStamp } from './stamp-cache.js';

const MONEY = new Set(FIGURES.filter((figure) => figure.money).map((figure) => figure.key));

/** The screen's board, cut from one load of the plant and the profile read in the same transaction. */
const boardOf: NudgeBoardOf = (tx, tenantId, asOf) =>
  // Kept in this process while the plant's data stamp holds: the profile and the nudge acks are setting rows, which it covers.
  byDataStamp(tx, tenantId, {
    kind: 'action-center',
    key: asOf,
    compute: () => computeBoardState(tx, tenantId, asOf),
  });

/** The money numbers of the profile are null for anyone but heads and admin. */
function shownProfile(profile: AnalyticsProfile, money: boolean): FiguresReply['profile'] {
  return Object.fromEntries(
    PROFILE_KEYS.map((key) => [key, !money && PROFILE_FIELDS[key].money ? null : profile[key]]),
  ) as FiguresReply['profile'];
}

/** Ticket 606: a stale read queues one warm job per plant and date (`short` policy: one queued at a time). A failed enqueue never fails the read. */
function warmLater(boss: PgBoss | undefined, log: FastifyBaseLogger) {
  return async (tenantId: string, asOf: string, years?: string): Promise<void> => {
    if (!boss) return;
    try {
      await ensureWarmQueue(boss);
      await boss.send(
        FIGURES_WARM_QUEUE,
        { v: 1, tenantId, asOf, ...(years && { years }) },
        { singletonKey: `${tenantId}:${asOf}${years ? `:${years}` : ''}` },
      );
    } catch (error) {
      // the kept run is still served; the daily warm catches up
      log.error({ err: error, tenantId, asOf }, 'figures.warm enqueue failed');
    }
  };
}

/** A run's reply: the figures the caller may see, the profile with its money fields hidden, and names for codes. */
function shownRun(
  run: EngineResult,
  money: boolean,
  names: ReadonlyMap<string, string>,
): FiguresReply {
  // The kept run stays name-free; the names go in on the way out (ADR 0059).
  return nameCodes(
    {
      ...run,
      profile: shownProfile(run.profile, money),
      figures: run.figures.filter((figure) => money || !MONEY.has(figure.key)),
    },
    names,
  );
}

interface FiguresAsk {
  pool: Pool;
  boss: PgBoss | undefined;
  log: FastifyBaseLogger;
  tenantId: string;
  money: boolean;
  asked: string | undefined;
  /** The `?years=` text as asked, already checked by `yearsChoice` (ADR 0063); absent for the default read. */
  years?: string;
}

/** The run date, or null when the `?years=` span starts after its year (no day of it can be read). */
async function runDate(tx: PoolClient, ask: FiguresAsk): Promise<string | null> {
  const choice = ask.years === undefined ? undefined : yearsChoice(ask.years);
  const asOf = ask.asked ?? (await plantToday(tx, ask.tenantId));
  return choice && choice !== 'all' && choice.from > Number(asOf.slice(0, 4)) ? null : asOf;
}

const yearsOf = (ask: FiguresAsk) =>
  ask.years === undefined ? undefined : (yearsChoice(ask.years) ?? undefined);

/**
 * A read's reply as it goes on the wire: the kept run (a warm job queued when the data moved, ticket 606), written
 * once per run and reader kind (`figures-body.ts`).
 */
async function servedFigures(ask: FiguresAsk): Promise<FiguresBody | null> {
  const { pool, tenantId, money } = ask;
  return withTenant(pool, tenantId, async (tx) => {
    const asOf = await runDate(tx, ask);
    if (asOf === null) return null;
    const key = { tenantId, asOf, ...(ask.years && { years: ask.years }) };
    const names = await personNames(tx, tenantId);
    const compute = enginesRunInReads()
      ? () => runForTenant(tx, { tenantId, asOf, store: notStored, years: yearsOf(ask) })
      : () => Promise.reject(new ColdFigures(key));
    const onStale = warmLater(ask.boss, ask.log);
    return servedFiguresBody(
      tx,
      { ...key, money, names },
      async () => shownRun(await servedRun(tx, { ...key, compute, onStale }), money, names),
      onStale,
    );
  });
}

/**
 * A read in the API process never computes: on a date nothing is kept for, the worker is asked for the run and the
 * read waits for it (other requests are answered meanwhile), then serves it. 'busy' when it did not come in time.
 */
async function figuresRead(ask: FiguresAsk): Promise<FiguresBody | null | 'busy'> {
  try {
    return await servedFigures(ask);
  } catch (error) {
    if (!(error instanceof ColdFigures)) throw error;
    const { tenantId, asOf, years } = error.key;
    await warmLater(ask.boss, ask.log)(tenantId, asOf, years);
    if (!(await awaitKeptRun(ask.pool, error.key))) return 'busy';
    return servedFigures(ask);
  }
}

const FIGURES_BUSY = apiError(
  'internal',
  'The figures are still being prepared. Try again in a minute.',
);

/** `POST /analytics/run`: always computes and stores the day's run, then replies it like a read. */
/** `POST /analytics/run` calls in progress, per plant and date: a second caller shares the first one's run. */
const runsUnderWay = new Map<string, Promise<FiguresReply | null>>();
let runsStarted = 0;

/** How many `POST /analytics/run` engine runs this process has started (tests). */
export const analyticsRunsStarted = (): number => runsStarted;

/**
 * A run asked for by `POST /analytics/run`. The plant is read in one short transaction, the engine runs outside any
 * transaction, and the result is saved in a second short one: a run that waited behind others' CPU no longer sat
 * idle in a transaction past the pool's 60 s limit (ADR 0074; API fuzz, 21 Dec: 40 at once ended in 500s). Calls
 * for the same plant and date while one is under way get that run's answer instead of starting another.
 */
async function storedFigures(ask: FiguresAsk, store: FigureStore): Promise<FiguresReply | null> {
  const key = `${ask.tenantId}|${ask.asked ?? ''}|${ask.years ?? ''}`;
  const under = runsUnderWay.get(key);
  if (under) return under;
  runsStarted += 1;
  const started = runAndStore(ask, store).finally(() => runsUnderWay.delete(key));
  runsUnderWay.set(key, started);
  return started;
}

async function runAndStore(ask: FiguresAsk, store: FigureStore): Promise<FiguresReply | null> {
  const { pool, tenantId, money } = ask;
  const input = await withTenant(pool, tenantId, async (tx) => {
    const asOf = await runDate(tx, ask);
    return asOf === null ? null : runInput(tx, { tenantId, asOf, years: yearsOf(ask) });
  });
  if (input === null) return null;
  const result = runEngine(input);
  return withTenant(pool, tenantId, async (tx) => {
    await store.save(tx, tenantId, result);
    return shownRun(result, money, await personNames(tx, tenantId));
  });
}

/**
 * The reply with its tag. A browser that already holds this exact reply asks with `If-None-Match` and gets a 304
 * with no body: the 30-second refresh of an open screen, and a page opened again, then cost a header, not megabytes.
 * `no-cache` makes the browser ask every time, so a changed run is never missed; `private` keeps shared caches out.
 */
function sendFigures(request: FastifyRequest, reply: FastifyReply, body: FiguresBody): void {
  reply.header('etag', body.etag).header('cache-control', 'private, no-cache');
  if (request.headers['if-none-match'] === body.etag) {
    reply.code(304).send();
    return;
  }
  reply.type('application/json; charset=utf-8').send(body.text);
}

/** 422 on an `asOf` that is not a real plant date; null when it was left empty. */
function dateProblem(asOf: unknown) {
  if (asOf === undefined) return null;
  if (typeof asOf === 'string' && figuresDay.safeParse(asOf).success) return null;
  return apiError('validation', 'Use a date like 2026-11-14', 'asOf');
}

/** 422 on a `?years=` that is not a year, a range of years or `all`, or starts after the run date's year. */
const YEARS_PROBLEM = apiError(
  'validation',
  'Use a year like 2024, a range like 2022-2026, or all, up to this year',
  'years',
);

/** A run stores money figures, so it is heads and admin only; the refusal says which permission is missing. */
function runRefused(reply: FastifyReply, actor: ActorContext): void {
  const message = canAnalytics(actor)
    ? 'Only a head, plant head or admin may store a run'
    : 'You do not have permission to run the analytics engine';
  reply.code(403).send(apiError('forbidden', message));
}

/** A task's ticket part: the extra task fields never reach a drill reply, which carries ticket rows only. */
function asTicket(task: EngineData['tasks'][number]): EngineData['tickets'][number] {
  const { parentId, reason, expectedOn, ...ticket } = task;
  return ticket;
}

/**
 * The ticket row a drill reply carries: the engine also reads the raised channel and the planned job's scheduled
 * date (ticket 50b), and the reply contract has never named either, so they stop at this boundary.
 */
function asDrillTicket(ticket: EngineData['tickets'][number]): EngineData['tickets'][number] {
  const { raisedChannel, scheduledOn, ...rest } = ticket;
  return rest;
}

/**
 * The rows of one drill type. Tasks are tickets too: they drill as the ticket row the reply carries. The loader's
 * optional nameplate fields become the null the reply contract names, so the strict schema still sees every key.
 */
function drillRows(data: DrillData, type: DrillType): DrillReplyRow[] {
  if (type === 'machine')
    return data.machines.map((machine) => ({
      ...machine,
      serial: machine.serial ?? null,
      controllerModel: machine.controllerModel ?? null,
      controllerSerial: machine.controllerSerial ?? null,
    }));
  if (type === 'move')
    return data.moves.map((move) => ({
      ...move,
      fromLocation: move.fromLocation ?? null,
      toLocation: move.toLocation ?? null,
    }));
  return [...data.tickets.map(asDrillTicket), ...data.tasks.map(asTicket).map(asDrillTicket)];
}

/**
 * The asked rows of a drill-down: the asked ids read by primary key, then put in the order asked. An id of another
 * plant, another type or no row at all is dropped: a figure's drill target that vanished is not an error.
 */
async function drillReply(
  pool: Pool,
  tenantId: string,
  type: DrillType,
  ids: readonly string[],
): Promise<DrillReply> {
  const rows = await withTenant(pool, tenantId, async (tx) => {
    const data = await loadDrillData(tx, type, ids);
    const byId = new Map(drillRows(data, type).map((row) => [row.id, row]));
    const asked = ids.flatMap((id) => {
      const row = byId.get(id);
      return row === undefined ? [] : [row];
    });
    return nameCodes(asked, await personNames(tx, tenantId));
  });
  return { type, rows };
}

/** 422 naming the query field to correct: the type, or the ids. */
function drillProblem(error: ZodError) {
  if (error.issues[0]?.path[0] === 'type') {
    return apiError('validation', 'Use a drill type: machine, ticket or move', 'type');
  }
  return apiError('validation', `Ask for 1 to ${MAX_DRILL_IDS} ids like ?ids=<id>,<id>`, 'ids');
}

/** The Action Center's routes and the owner's side of an assigned item (ADR 0111): both read the same board. */
function registerActionRoutes(app: FastifyInstance, pool: Pool): void {
  registerNudgeRoutes(app, pool, boardOf, boardFor);
  registerMyActionRoutes(app, pool, boardOf);
}

/** The reads over what only the live app records: the insights and the Work Flow page (ADR 0110). */
function registerLiveReads(app: FastifyInstance, pool: Pool): void {
  registerInsightRoutes(app, pool);
  registerWorkFlowRoutes(app, pool);
  registerResponseRepairRoutes(app, pool);
  registerFixSearchRoute(app, pool);
}

/**
 * `GET /analytics/figures?asOf=YYYY-MM-DD` (default: the plant's today): the registry's figures as of one date,
 * with the profile used. Supervisor, heads and admin read it (DOMAIN §3). Money is for heads and admin: for
 * anyone else the money numbers of the profile are null and the money figures are left out. A kiosk head login
 * counts as a head, like every other money check. The figures come from the plant's kept run for that date
 * (`served.ts`, ticket 75a): the engine runs only when nothing is kept or the plant's data changed since.
 *
 * `POST /analytics/run` runs the same engine and stores one `kpi_snapshot` for the day, replying the same shape.
 * Only heads and admin may store a run (a stored day carries money figures). It always computes.
 *
 * `GET /analytics/drill?type&ids` answers the rows behind one figure, in the order asked.
 */
/** What the figures read and the run take: a day, and for a read the `?years=` span (checked in the handlers). */
const FIGURES_READ = contract({
  query: z.object({ asOf: figuresDay.optional(), years: z.string().optional() }),
});
const RUN = contract({ body: z.object({ asOf: figuresDay.optional() }) });
const DRILL_READ = contract({ query: drillQuerySchema });

export function registerAnalyticsRoutes(app: FastifyInstance, pool: Pool, boss?: PgBoss): void {
  registerResource(app, pool, profileResource);
  registerActionRoutes(app, pool);
  registerFocusNoteRoutes(app, pool);
  registerCompareRoute(app, pool);
  registerLiveReads(app, pool);
  app.get('/api/v1/analytics/figures', FIGURES_READ, async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    const actor = actorOf(ctx);
    if (!canAnalytics(actor)) return forbidden(reply);
    const { asOf: asked, years } = request.query as { asOf?: string; years?: string };
    const problem = dateProblem(asked);
    if (problem) return reply.code(422).send(problem);
    if (years !== undefined && yearsChoice(years) === null)
      return reply.code(422).send(YEARS_PROBLEM);
    const figures = await figuresRead({
      pool,
      boss,
      log: request.log,
      tenantId: ctx.tenantId,
      money: canMoney(actor),
      asked,
      ...(years !== undefined && { years }),
    });
    if (figures === null) return reply.code(422).send(YEARS_PROBLEM);
    if (figures === 'busy') return reply.code(503).send(FIGURES_BUSY);
    sendFigures(request, reply, figures);
  });
  app.post('/api/v1/analytics/run', RUN, async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    const actor = actorOf(ctx);
    if (!canAnalytics(actor) || !canMoney(actor)) return runRefused(reply, actor);
    const asked = (request.body as { asOf?: unknown } | undefined)?.asOf;
    const problem = dateProblem(asked);
    if (problem) return reply.code(422).send(problem);
    reply.send(
      await storedFigures(
        {
          pool,
          boss: undefined,
          log: request.log,
          tenantId: ctx.tenantId,
          money: true,
          asked: asked as string | undefined,
        },
        snapshotStore,
      ),
    );
  });
  app.get('/api/v1/analytics/drill', DRILL_READ, async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    if (!canAnalytics(actorOf(ctx))) return forbidden(reply);
    const parsed = drillQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(422).send(drillProblem(parsed.error));
    reply.send(await drillReply(pool, ctx.tenantId, parsed.data.type, parsed.data.ids));
  });
}
