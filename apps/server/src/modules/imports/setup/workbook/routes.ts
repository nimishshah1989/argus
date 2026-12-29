import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import {
  SETUP_MAX_BYTES,
  SETUP_TARGETS_SETTING,
  SETUP_WORKBOOK_FILE,
  apiError,
  setupTargetsSchema,
} from '@uptimo/shared';
import {
  contract,
  withTenant,
  type AppConfig,
  type AuthContext,
} from '../../../../kernel/index.js';
import { ErasureKeyMissing, tenantInfo } from '../../../identity/index.js';
import { setting } from '../../../plant/index.js';
import { plantLists } from '../template-file.js';
import { setupWorkbook } from './build.js';
import { loadWorkbook } from './load.js';
import { setupWorkbookProgress } from './progress.js';
import { readWorkbook } from './read.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const UPLOAD_MIME = 'application/octet-stream';

type AdminOnly = (
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<AuthContext | null>;

const fileNameOf = (request: FastifyRequest): string | null => {
  const raw = request.headers['x-file-name'];
  if (typeof raw !== 'string' || raw === '') return null;
  try {
    return decodeURIComponent(raw).slice(0, 200);
  } catch {
    return null;
  }
};

async function download(pool: Pool, ctx: AuthContext, reply: FastifyReply): Promise<void> {
  const bytes = await withTenant(pool, ctx.tenantId, async (tx) => {
    const { lists, machines } = await plantLists(tx);
    const stored = setupTargetsSchema.safeParse(
      await setting(tx, ctx.tenantId, SETUP_TARGETS_SETTING),
    );
    const company = (await tenantInfo(tx, ctx.tenantId)).name;
    return setupWorkbook({
      company,
      targets: stored.success ? stored.data : null,
      lists,
      machines,
    });
  });
  reply
    .header('content-type', XLSX_MIME)
    .header('content-disposition', `attachment; filename="${SETUP_WORKBOOK_FILE}"`)
    .send(Buffer.from(bytes));
}

async function load(
  pool: Pool,
  ctx: AuthContext,
  call: { request: FastifyRequest; reply: FastifyReply },
  apply: boolean,
): Promise<void> {
  const { request, reply } = call;
  const bytes = Buffer.isBuffer(request.body) ? request.body : null;
  if (!bytes || bytes.length === 0) {
    reply.code(422).send(apiError('validation', 'Choose the setup workbook.', 'file'));
    return;
  }
  const book = await readWorkbook(bytes);
  if ('problem' in book) {
    reply.code(422).send(apiError('validation', book.problem, 'file'));
    return;
  }
  try {
    reply.send(await loadWorkbook(pool, ctx, book, { apply, fileName: fileNameOf(request) }));
  } catch (error) {
    if (!(error instanceof ErasureKeyMissing)) throw error;
    reply
      .code(503)
      .send(apiError('not_configured', 'Loading people is paused until the server is set up'));
  }
}

/**
 * The whole company in one workbook (ADR 0360): download it, check it (nothing saved), load it. The same file can be
 * loaded any number of times; a row already in Uptimo is left as it is.
 */
export function registerWorkbookRoutes(
  app: FastifyInstance,
  config: AppConfig,
  adminOnly: AdminOnly,
): void {
  const { pool } = config;
  app.get('/api/v1/setup/workbook', async (request, reply) => {
    const ctx = await adminOnly(pool, request, reply);
    if (ctx) await download(pool, ctx, reply);
  });
  app.get('/api/v1/setup/progress', async (request, reply) => {
    const ctx = await adminOnly(pool, request, reply);
    if (ctx) reply.send(await setupWorkbookProgress(pool, ctx));
  });
  // The raw-bytes reader belongs to these routes alone (see the per-list upload in ../routes.ts).
  void app.register((scope, _options, done) => {
    scope.addContentTypeParser(
      UPLOAD_MIME,
      { parseAs: 'buffer', bodyLimit: SETUP_MAX_BYTES },
      (_request, body, parsed) => parsed(null, body),
    );
    const options = { bodyLimit: SETUP_MAX_BYTES, ...contract({ upload: [UPLOAD_MIME] }) };
    for (const [path, apply] of [
      ['/api/v1/setup/workbook/check', false],
      ['/api/v1/setup/workbook/load', true],
    ] as const) {
      scope.post(path, options, async (request, reply) => {
        const ctx = await adminOnly(pool, request, reply);
        if (ctx) await load(pool, ctx, { request, reply }, apply);
      });
    }
    done();
  });
}
