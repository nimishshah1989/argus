import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { canAnalytics, canSettingsLists } from '@uptimo/domain';
import { accuracyByMonth, draftRules } from '@uptimo/domain/fault-codes';
import { apiError, ruleDecisionBodySchema } from '@uptimo/shared';
import {
  contract,
  fieldProblem,
  refuse,
  withTenant,
  type AuthContext,
} from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { actorOf, plantGlossary } from '../plant/index.js';
import {
  approvedRules,
  codeChecks,
  insertDecision,
  ruleDecisions,
  type DecisionRow,
} from './repo/fault-learning.js';

/** The refusal for a decision from anyone but a named person who may change the plant's lists (ADR 0331 point 3). */
export const RULE_DECISION_REFUSAL =
  'Only a named person who may change the lists can approve or reject a word, not a shared phone';

const NOT_A_DRAFT = refuse(409, 'conflict', 'not-a-draft');

const decisionReply = (row: DecisionRow) => ({ ...row, decidedAt: row.decidedAt.toISOString() });

const mayDecide = (ctx: AuthContext): boolean => {
  const actor = actorOf(ctx);
  return canSettingsLists(actor) && !actor.shared && ctx.personId !== null;
};

async function learning(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return;
  if (!canAnalytics(actorOf(ctx))) {
    reply.code(403).send(apiError('forbidden', 'Not for this role'));
    return;
  }
  const body = await withTenant(pool, ctx.tenantId, async (client) => {
    const glossary = await plantGlossary(client, ctx.tenantId);
    const checks = await codeChecks(client, ctx.tenantId);
    const decisions = await ruleDecisions(client, ctx.tenantId);
    return {
      checks: new Set(checks.map((c) => `${c.problem}|${c.action}|${c.person}|${c.month}`)).size,
      canDecide: mayDecide(ctx),
      drafts: draftRules(checks, decisions, glossary),
      decisions: decisions.map(decisionReply),
      accuracy: accuracyByMonth(checks),
    };
  });
  reply.send(body);
}

async function decide(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return;
  if (!mayDecide(ctx)) {
    reply.code(403).send(apiError('forbidden', RULE_DECISION_REFUSAL));
    return;
  }
  const parsed = ruleDecisionBodySchema.safeParse(request.body);
  if (!parsed.success) {
    const { status, body } = fieldProblem(parsed.error);
    reply.code(status).send(body);
    return;
  }
  const asked = parsed.data;
  const stored = await withTenant(pool, ctx.tenantId, async (client) => {
    // Only a draft the checks support right now can be decided, with the figures worked out here, never the body's.
    const glossary = await plantGlossary(client, ctx.tenantId);
    const drafts = draftRules(
      await codeChecks(client, ctx.tenantId),
      await ruleDecisions(client, ctx.tenantId),
      glossary,
    );
    const draft = drafts.find(
      (d) => d.kind === asked.kind && d.word === asked.word && d.code === asked.code,
    );
    if (!draft) return null;
    return insertDecision(client, ctx.tenantId, {
      kind: draft.kind,
      word: draft.word,
      code: draft.code,
      decision: asked.decision,
      decidedBy: ctx.personId as string,
      corrections: draft.corrections,
      people: draft.people,
      replay: draft.replay,
    });
  });
  if (!stored) {
    reply.code(NOT_A_DRAFT.status).send(NOT_A_DRAFT.body);
    return;
  }
  reply.code(201).send(decisionReply(stored));
}

/**
 * The reader learning from people's checks (ADR 0331):
 * - `GET /api/v1/fault-codes/rules`: the plant's approved words, for the close form to suggest with. Any login.
 * - `GET /api/v1/fault-codes/learning`: drafts with their test, decisions, and accuracy per field and month.
 * - `POST /api/v1/fault-codes/rules`: a named person approves or rejects one draft the checks support now.
 */
export function registerFaultLearningRoutes(app: FastifyInstance, pool: Pool): void {
  app.get('/api/v1/fault-codes/rules', async (request, reply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    const rules = await withTenant(pool, ctx.tenantId, (client) =>
      approvedRules(client, ctx.tenantId),
    );
    reply.send({ rules });
  });
  app.get('/api/v1/fault-codes/learning', (request, reply) => learning(pool, request, reply));
  app.post(
    '/api/v1/fault-codes/rules',
    contract({ body: ruleDecisionBodySchema }),
    (request, reply) => decide(pool, request, reply),
  );
}
