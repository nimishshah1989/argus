import type { FastifyInstance, FastifyReply } from 'fastify';
import type { PoolClient } from 'pg';
import {
  FEEDBACK_SHOT_MAX_BYTES,
  feedbackCreateSchema,
  type FeedbackMineReply,
  type FeedbackRow,
} from '@uptimo/shared';
import { contract, fieldProblem, refuse, withTenant, type AppConfig } from '../../kernel/index.js';
import { refuseSupport, requireAuth, tenantInfo } from '../identity/index.js';
import { sniff } from '../files/index.js';
import { feedbackConfigFromEnv, isConfigured } from './config.js';
import {
  insertReport,
  oldestWaiting,
  reportsOfLogin,
  sentInLastHour,
  type ReportRow,
} from './repo.js';

const P = '/api/v1/feedback';
/** Three pictures of 1.5 MB as base64, plus the words. */
const BODY_MAX_BYTES = 6_500_000;
/** Reports one login may send in an hour: plenty for a person, a stop for a stuck phone. */
const PER_HOUR = 20;
const MINE_LIMIT = 50;

const viewOf = (row: ReportRow): FeedbackRow => ({
  id: row.id,
  kind: row.kind,
  description: row.description,
  page: row.page,
  shots: Number(row.shots),
  createdAt: row.createdAt.toISOString(),
  state: row.status === 'sent' ? 'sent' : 'waiting',
  sentAt: row.sentAt ? row.sentAt.toISOString() : null,
  number: row.issueNumber,
});

const send = (reply: FastifyReply, status: number, body: unknown) => reply.code(status).send(body);

/** The wall board has no keyboard and no person; support staff are not the plant. */
async function reporter(
  config: AppConfig,
  request: Parameters<typeof requireAuth>[1],
  reply: FastifyReply,
) {
  const ctx = await requireAuth(config.pool, request, reply);
  if (!ctx || refuseSupport(ctx, reply)) return null;
  if (ctx.role === 'board') {
    const no = refuse(403, 'forbidden', 'The wall board cannot send reports');
    send(reply, no.status, no.body);
    return null;
  }
  return ctx;
}

type Shot = { bytes: Buffer; mime: string };

/** Each picture by its first bytes: JPEG, PNG or WebP, at most 1.5 MB. */
function readShots(shots: readonly { data: string }[]): Shot[] | string {
  const out: Shot[] = [];
  for (const [i, shot] of shots.entries()) {
    const bytes = Buffer.from(shot.data, 'base64');
    if (bytes.length > FEEDBACK_SHOT_MAX_BYTES) return `Picture ${i + 1} is larger than 1.5 MB`;
    const kind = sniff(bytes);
    if (!kind.ok || kind.kind !== 'photo')
      return `Picture ${i + 1} is not a JPEG, PNG or WebP picture`;
    out.push({ bytes, mime: kind.mime });
  }
  return out;
}

function registerSend(app: FastifyInstance, config: AppConfig): void {
  app.post(
    P,
    { bodyLimit: BODY_MAX_BYTES, ...contract({ body: feedbackCreateSchema }) },
    async (request, reply) => {
      const ctx = await reporter(config, request, reply);
      if (!ctx) return;
      const parsed = feedbackCreateSchema.safeParse(request.body);
      if (!parsed.success) {
        const problem = fieldProblem(parsed.error);
        return send(reply, problem.status, problem.body);
      }
      const shots = readShots(parsed.data.shots);
      if (typeof shots === 'string') {
        const no = refuse(422, 'validation', shots, 'shots');
        return send(reply, no.status, no.body);
      }
      const row = await withTenant(config.pool, ctx.tenantId, async (tx) => {
        if ((await sentInLastHour(tx, ctx.tenantId, ctx.loginId)) >= PER_HOUR)
          return 'limited' as const;
        return insertReport(tx, {
          tenantId: ctx.tenantId,
          clientKey: parsed.data.clientKey,
          kind: parsed.data.kind,
          description: parsed.data.description,
          page: parsed.data.page,
          device: parsed.data.device,
          appVersion: config.release?.commit ?? null,
          role: ctx.role,
          loginId: ctx.loginId,
          personId: ctx.personId,
          shots,
        });
      });
      if (row === 'limited') {
        const no = refuse(429, 'rate_limited', 'Too many reports in an hour; try again later');
        return send(reply, no.status, no.body);
      }
      // A key another login already used never shows that login's report.
      if (!row) {
        const no = refuse(409, 'conflict', 'This report key is already used');
        return send(reply, no.status, no.body);
      }
      return send(reply, 201, viewOf(row));
    },
  );
}

/** Reports normally reach GitHub within one or two runs; one older than this means the server is holding them. */
const SENDING_WITHIN_MS = 10 * 60_000;

/** True only while reports are really going out: a key is set and nothing of this plant has waited long. */
async function sendingNow(
  tx: Pick<PoolClient, 'query'>,
  tenantId: string,
  keySet: boolean,
): Promise<boolean> {
  if (!keySet) return false;
  const oldest = await oldestWaiting(tx, tenantId);
  return oldest === null || Date.now() - oldest.getTime() < SENDING_WITHIN_MS;
}

function registerMine(app: FastifyInstance, config: AppConfig, keySet: boolean): void {
  app.get(`${P}/mine`, async (request, reply) => {
    const ctx = await reporter(config, request, reply);
    if (!ctx) return;
    const body = await withTenant(
      config.pool,
      ctx.tenantId,
      async (tx): Promise<FeedbackMineReply> => ({
        rows: (await reportsOfLogin(tx, ctx.tenantId, ctx.loginId, MINE_LIMIT)).map(viewOf),
        context: {
          name: ctx.personName,
          role: ctx.role,
          plant: (await tenantInfo(tx, ctx.tenantId)).name,
          appVersion: config.release?.commit ? config.release.commit.slice(0, 12) : null,
          sending: await sendingNow(tx, ctx.tenantId, keySet),
        },
      }),
    );
    reply.header('cache-control', 'no-store').send(body);
  });
}

export function registerFeedbackRoutes(app: FastifyInstance, config: AppConfig): void {
  registerSend(app, config);
  registerMine(app, config, isConfigured(feedbackConfigFromEnv(process.env)));
}
