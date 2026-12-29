import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import {
  apiError,
  SETUP_WORKBOOK_STEPS,
  setupSheetSaveSchema,
  type SetupTemplateStep,
} from '@uptimo/shared';
import { contract, type AppConfig, type AuthContext } from '../../../../kernel/index.js';
import { ErasureKeyMissing } from '../../../identity/index.js';
import { saveSetupSheet, setupSheet } from './save.js';

type AdminOnly = (
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<AuthContext | null>;

function stepOf(request: FastifyRequest, reply: FastifyReply): SetupTemplateStep | null {
  const { step } = request.params as { step: string };
  // Logins are left to their own upload, which hands out the one-time passwords (ADR 0362).
  const found = SETUP_WORKBOOK_STEPS.find((known) => known === step);
  if (found) return found;
  reply.code(404).send(apiError('not_found', 'Unknown setup list', 'step'));
  return null;
}

/**
 * The setup sheet (S90, ADR 0362): a tab's rows as kept, and saving rows as they are typed or pasted. The admin's alone,
 * like every other setup load, since a row of People makes a person.
 */
export function registerSheetRoutes(
  app: FastifyInstance,
  config: AppConfig,
  adminOnly: AdminOnly,
): void {
  const { pool } = config;
  const url = '/api/v1/setup/sheet/:step';
  app.get(url, async (request, reply) => {
    const ctx = await adminOnly(pool, request, reply);
    const step = ctx && stepOf(request, reply);
    if (ctx && step) reply.send(await setupSheet(pool, ctx, step));
  });
  app.put(`${url}/rows`, contract({ body: setupSheetSaveSchema }), async (request, reply) => {
    const ctx = await adminOnly(pool, request, reply);
    const step = ctx && stepOf(request, reply);
    if (!ctx || !step) return;
    try {
      const save = setupSheetSaveSchema.parse(request.body);
      reply.send({ rows: await saveSetupSheet(pool, ctx, step, save) });
    } catch (error) {
      if (!(error instanceof ErasureKeyMissing)) throw error;
      reply
        .code(503)
        .send(apiError('not_configured', 'Saving people is paused until the server is set up'));
    }
  });
}
