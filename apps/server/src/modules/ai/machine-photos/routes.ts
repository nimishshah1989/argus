import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { canSettingsLists } from '@uptimo/domain';
import {
  apiError,
  type AiFeatureName,
  type AiSubjectType,
  type AiSuggestPayload,
} from '@uptimo/shared';
import {
  foundSpecSchema,
  plateReadBodySchema,
  plateValueSchema,
  type ModelLookupReply,
  type PhotoReadingReply,
  type PlateReadingReply,
} from '@uptimo/shared/machine-plate';
import { modelKey } from '@uptimo/shared/machine-specs';
import { z } from 'zod';
import {
  NO_BODY,
  contract,
  idOrNotFound,
  jobDb,
  withTenant,
  type AppConfig,
  type AuthContext,
} from '../../../kernel/index.js';
import { machinePhoto } from '../../files/index.js';
import { requireAuth } from '../../identity/index.js';
import { actorOf, forbidden, machineMakeModel, setting } from '../../plant/index.js';
import {
  aiConfigFromEnv,
  aiLookupConfigFromEnv,
  aiPlateConfigFromEnv,
  type AiConfig,
} from '../config.js';
import { gateRealCalls } from '../gates.js';
import { ensureAiQueue } from '../queue.js';
import { AI_SUGGEST_QUEUE } from '../jobs.js';
import { latestSuggestion, type StoredSuggestion } from '../repo.js';
import {
  LOOKUP_PROMPT_VERSION,
  PLATE_PROMPT_VERSION,
  PHOTO_TYPES,
  MAX_PHOTO_BYTES,
  modelSubjectId,
} from './features.js';

type Db = Pick<PoolClient, 'query'>;
type Switch = { available: boolean; reason: string | null };

const PLATE_OFF = 'Reading plates is off';
const PLATE_WHY: Record<string, string> = {
  no_key: `${PLATE_OFF}: this server has no AI key.`,
  not_india: `${PLATE_OFF}: plate photos are read only on Amazon Bedrock in Mumbai, not set up here.`,
  no_consent: `${PLATE_OFF}: this company has not recorded its consent for AI.`,
  switched_off: `${PLATE_OFF}: this company has it switched off in Settings > Company.`,
  cap_reached: `${PLATE_OFF}: this company has no monthly AI limit set.`,
};
const LOOKUP_OFF = 'Looking models up online is off: this server has no Amazon Bedrock key.';
const LOOKUP_SWITCHED_OFF =
  'Looking models up online is off: this company has it switched off in Settings > Company.';

/** ADR 0382: a company admin may turn AI reading off (Settings > Company); it is on unless set to false. */
async function switchedOff(tx: Db, tenantId: string): Promise<boolean> {
  const features = await setting(tx, tenantId, 'features');
  return (
    typeof features === 'object' &&
    features !== null &&
    (features as Record<string, unknown>).plateReading === false
  );
}

/** A cross-region profile other than India's (`us.`, `apac.`, `global.`...) could take the photo out of India. */
const ABROAD = /^(us|us-gov|eu|apac|global|jp|au|ca)\./;

/** The plate reader on the same Bedrock key as `ai` (ADR 0383); none when `ai` is not Bedrock. */
function plateOf(ai: AiConfig, env: NodeJS.ProcessEnv): AiConfig | null {
  if (ai.provider !== 'bedrock' || ai.apiKey === null) return null;
  return aiPlateConfigFromEnv({
    ...env,
    APP_ENV: ai.production ? 'production' : '',
    AI_PROVIDER: 'bedrock',
    AWS_BEARER_TOKEN_BEDROCK: ai.apiKey,
    AI_BEDROCK_REGION: ai.bedrockRegion ?? 'ap-south-1',
  });
}

/**
 * Whether a plate photo can be read for this company now (ADR 0380, 0383): a real Bedrock key (the test provider reads
 * nothing, and an invented value must never reach the screen), a reader that runs in Mumbai, and the company's limit.
 */
export async function plateReading(
  tx: Db,
  tenantId: string,
  ai: AiConfig,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Switch> {
  const off = (why: string) => ({ available: false, reason: PLATE_WHY[why] ?? PLATE_OFF });
  if (ai.apiKey === null) return off('no_key');
  // ADR 0380: a photo never goes to Anthropic's own API (United States), only to Bedrock in Mumbai: a model served in
  // the region itself, or through the India profile (`in.`, Mumbai and Hyderabad); never a profile that could leave.
  const plate = plateOf(ai, env);
  if (!plate || plate.bedrockRegion !== 'ap-south-1' || ABROAD.test(plate.model))
    return off('not_india');
  // ADR 0382 is the residency record for plate reading: production needs no AI_RESIDENCY_RECORD for it.
  if (await switchedOff(tx, tenantId)) return off('switched_off');
  const gate = await gateRealCalls(tx, tenantId, plate, 'machine_plate');
  return gate ? off(gate) : { available: true, reason: null };
}

/** The lookup sends public words only (a make and a model), so it needs the Bedrock key and no company consent. */
export const modelLookupSwitch = (env: NodeJS.ProcessEnv = process.env): Switch =>
  aiLookupConfigFromEnv(env)
    ? { available: true, reason: null }
    : { available: false, reason: LOOKUP_OFF };

/** The lookup for this company: its key, and not switched off by the company (ADR 0382). */
export async function lookupReading(
  tx: Db,
  tenantId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Switch> {
  if (await switchedOff(tx, tenantId)) return { available: false, reason: LOOKUP_SWITCHED_OFF };
  return modelLookupSwitch(env);
}

/** A reading that has not answered after this long will not: its tries and their waits are long over. */
const GIVE_UP_MS = 10 * 60_000;

const FAILED: Partial<Record<string, string>> = {
  schema_invalid: 'The answer could not be read. Take the photo again, straight on and closer.',
  provider_rejected: 'The reader declined this photo. Type the values instead.',
};
const FAILED_OTHER = 'The reader is not answering. Try again in a few minutes.';
const whyFailed = (row: StoredSuggestion | null) => FAILED[row?.outcome ?? ''] ?? FAILED_OTHER;

type State =
  | { status: 'none' | 'reading' | 'failed'; problem: string | null }
  | { status: 'ready'; output: unknown };

/** Where a reading stands; `since` is when it was asked for, so one never claimed still gives up in the end. */
function stateOf(row: StoredSuggestion | null, since: Date | null): State {
  if (row?.status === 'ready') return { status: 'ready', output: row.output };
  const started = row?.createdAt ?? since;
  if (!started) return { status: 'none', problem: null };
  if (row?.status !== 'failed' && Date.now() - started.getTime() <= GIVE_UP_MS)
    return { status: 'reading', problem: null };
  return { status: 'failed', problem: whyFailed(row) };
}

const plateOutput = z.object({ values: z.array(plateValueSchema) });
const lookupOutput = z.object({ searched: z.string(), found: z.array(foundSpecSchema) });

const subject = (feature: AiFeatureName, type: AiSubjectType, id: string) => ({
  feature,
  type,
  id,
});

function plateReply(state: State): PlateReadingReply {
  if (state.status !== 'ready')
    return {
      status: state.status === 'none' ? 'reading' : state.status,
      problem: state.problem,
      values: [],
    };
  const output = plateOutput.safeParse(state.output);
  return output.success
    ? { status: 'ready', problem: null, values: output.data.values }
    : { status: 'failed', problem: FAILED.schema_invalid!, values: [] };
}

function lookupReply(state: State, searched: string): ModelLookupReply {
  if (state.status !== 'ready')
    return { status: state.status, problem: state.problem, searched, found: [] };
  const output = lookupOutput.safeParse(state.output);
  return output.success
    ? { status: 'ready', problem: null, searched: output.data.searched, found: output.data.found }
    : { status: 'failed', problem: FAILED.schema_invalid!, searched, found: [] };
}

const payloadOf = (
  ctx: AuthContext,
  feature: AiFeatureName,
  subject: { type: AiSubjectType; id: string; promptVersion: string },
): AiSuggestPayload => ({
  v: 1,
  tenantId: ctx.tenantId,
  feature,
  subjectType: subject.type,
  subjectId: subject.id,
  promptVersion: subject.promptVersion,
});

/** Keeps the people who set machines up (head, admin), as every Settings list does. */
async function setter(pool: Pool, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  if (!canSettingsLists(actorOf(ctx))) {
    forbidden(reply);
    return null;
  }
  return ctx;
}

const conflict = (reply: FastifyReply, message: string, field?: string) =>
  reply.code(409).send(apiError('conflict', message, field));

const searchWords = (made: { make: string | null; model: string | null }) =>
  [made.make?.trim(), made.model?.trim()].filter(Boolean).join(' ');

type Deps = { config: AppConfig; ai: AiConfig };

/** `POST /machines/:id/plate-reading`: asks for a plate photo of this machine to be read. */
async function askPlate(
  deps: Deps,
  ctx: AuthContext,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const { id } = request.params as { id: string };
  if (!idOrNotFound(reply, id, 'machine')) return;
  const body = plateReadBodySchema.safeParse(request.body);
  if (!body.success)
    return reply.code(400).send(apiError('validation', 'Send the plate photo id', 'fileId'));
  const boss = deps.config.jobBoss;
  const problem = await withTenant(deps.config.pool, ctx.tenantId, async (tx) => {
    const reading = await plateReading(tx, ctx.tenantId, deps.ai);
    if (!reading.available || !boss) return reading.reason ?? PLATE_OFF;
    const photo = await machinePhoto(tx, body.data.fileId);
    if (!photo || photo.machineId !== id) return 'This photo is not on this machine.';
    if (!PHOTO_TYPES.some((type) => type === photo.mime) || photo.content.length > MAX_PHOTO_BYTES)
      return 'This photo is too large or not a picture. Take it again.';
    await ensureAiQueue(boss);
    const at = {
      type: 'machine_photo',
      id: body.data.fileId,
      promptVersion: PLATE_PROMPT_VERSION,
    } as const;
    // Sent inside the transaction: the job exists only if the checks above held.
    await boss.send(AI_SUGGEST_QUEUE, payloadOf(ctx, 'machine_plate', at), { db: jobDb(tx) });
    return null;
  });
  if (problem) return conflict(reply, problem, 'fileId');
  return reply.send({ status: 'reading', problem: null, values: [] } satisfies PlateReadingReply);
}

/** `GET /machines/:id/plate-reading/:fileId`: where that reading stands, and its values once ready. */
async function plateState(
  deps: Deps,
  ctx: AuthContext,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const { id, fileId } = request.params as { id: string; fileId: string };
  if (!idOrNotFound(reply, id, 'machine') || !idOrNotFound(reply, fileId, 'photo')) return;
  const found = await withTenant(deps.config.pool, ctx.tenantId, async (tx) => {
    const photo = await machinePhoto(tx, fileId);
    if (!photo || photo.machineId !== id) return null;
    const row = await latestSuggestion(
      tx,
      ctx.tenantId,
      subject('machine_plate', 'machine_photo', fileId),
    );
    return plateReply(stateOf(row, photo.createdAt));
  });
  if (!found)
    return reply
      .code(404)
      .send(apiError('not_found', 'This photo is not on this machine', 'fileId'));
  return reply.send(found);
}

/** `POST /machines/:id/model-lookup`: looks this machine's model up online, once for every machine of it. */
async function askLookup(
  deps: Deps,
  ctx: AuthContext,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const { id } = request.params as { id: string };
  if (!idOrNotFound(reply, id, 'machine')) return;
  const boss = deps.config.jobBoss;
  const lookup = await withTenant(deps.config.pool, ctx.tenantId, (tx) =>
    lookupReading(tx, ctx.tenantId),
  );
  if (!lookup.available || !boss) return conflict(reply, lookup.reason ?? LOOKUP_OFF);
  const sent = await withTenant(deps.config.pool, ctx.tenantId, async (tx) => {
    const made = await machineMakeModel(tx, ctx.tenantId, id);
    if (!made) return 'missing' as const;
    if (!made.model?.trim()) return 'no_model' as const;
    await ensureAiQueue(boss);
    const at = {
      type: 'machine_model_key',
      id: modelSubjectId(modelKey(made.model)),
      promptVersion: LOOKUP_PROMPT_VERSION,
    } as const;
    await boss.send(AI_SUGGEST_QUEUE, payloadOf(ctx, 'model_lookup', at), { db: jobDb(tx) });
    return lookupReply({ status: 'reading', problem: null }, searchWords(made));
  });
  if (sent === 'missing')
    return reply.code(404).send(apiError('not_found', 'Unknown machine', 'id'));
  if (sent === 'no_model') return conflict(reply, 'Type or read the model first.', 'model');
  return reply.send(sent);
}

/** `GET /machines/:id/model-lookup`: the lookup of this machine's model as it stands; `none` when never asked. */
async function lookupState(
  deps: Deps,
  ctx: AuthContext,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const { id } = request.params as { id: string };
  if (!idOrNotFound(reply, id, 'machine')) return;
  const found = await withTenant(deps.config.pool, ctx.tenantId, async (tx) => {
    const made = await machineMakeModel(tx, ctx.tenantId, id);
    if (!made) return null;
    if (!made.model?.trim()) return lookupReply({ status: 'none', problem: null }, '');
    const key = modelSubjectId(modelKey(made.model));
    const row = await latestSuggestion(
      tx,
      ctx.tenantId,
      subject('model_lookup', 'machine_model_key', key),
    );
    return lookupReply(stateOf(row, null), searchWords(made));
  });
  if (!found) return reply.code(404).send(apiError('not_found', 'Unknown machine', 'id'));
  return reply.send(found);
}

type Handler = (
  deps: Deps,
  ctx: AuthContext,
  request: FastifyRequest,
  reply: FastifyReply,
) => unknown;

export function registerMachinePhotoRoutes(app: FastifyInstance, config: AppConfig): void {
  const deps: Deps = { config, ai: aiConfigFromEnv(process.env) };
  const run = (handler: Handler) => async (request: FastifyRequest, reply: FastifyReply) => {
    const ctx = await setter(config.pool, request, reply);
    if (ctx) await handler(deps, ctx, request, reply);
  };
  app.get(
    '/api/v1/machine-photos/reading',
    run(async (_deps, ctx, _request, reply) => {
      const [plate, lookup] = await withTenant(config.pool, ctx.tenantId, async (tx) => [
        await plateReading(tx, ctx.tenantId, deps.ai),
        await lookupReading(tx, ctx.tenantId),
      ]);
      return reply.send({ plate, lookup } satisfies PhotoReadingReply);
    }),
  );
  app.post(
    '/api/v1/machines/:id/plate-reading',
    contract({ body: plateReadBodySchema }),
    run(askPlate),
  );
  app.get('/api/v1/machines/:id/plate-reading/:fileId', run(plateState));
  app.post('/api/v1/machines/:id/model-lookup', NO_BODY, run(askLookup));
  app.get('/api/v1/machines/:id/model-lookup', run(lookupState));
}
