import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import {
  SETUP_MAX_BYTES,
  SETUP_OWN_UPLOAD_STEPS,
  SETUP_STEPS,
  SETUP_TEMPLATE_STEPS,
  apiError,
  readColumnsHeader,
  SETUP_COLUMNS_HEADER,
  isSetupTemplateStep,
  setupRowUntouched,
  setupTemplateFile,
  type SetupRow,
  type SetupTemplateStep,
} from '@uptimo/shared';
import { canSettingsPeople, canSetupFill } from '@uptimo/domain';
import {
  contract,
  idOrNotFound,
  NO_BODY,
  withTenant,
  type AppConfig,
  type AuthContext,
} from '../../../kernel/index.js';
import { ErasureKeyMissing, requireAuth } from '../../identity/index.js';
import { audit } from '../../ops/index.js';
import { actorOf, forbidden } from '../../plant/index.js';
import { finishSetupBatch, lastSetupLoads, pendingSetupBatch } from '../repo.js';
import { readGrid, readTable, type FileProblem, type Table, type TableRow } from './file.js';
import { countStates, runRows } from './run.js';
import { documentReading, registerDocumentRoutes } from './document-routes.js';
import { storePreview } from './preview.js';
import { isPlantTemplate, plantLists, templateWorkbook } from './template-file.js';
import { takeHandout } from './steps-logins.js';
import { useJobs } from './steps-rules.js';
import { STEP_RUNNERS } from './steps.js';
import { registerLoginsUploadGate, registerUploadApprovalGate } from './approval-gates.js';
import { registerWorkbookRoutes } from './workbook/routes.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const UPLOAD_MIME = 'application/octet-stream';

/**
 * Setting a company up: the admin, or a "Setup only" login made for the person who fills it (ADR 0365). Never on a
 * shared login, so every load names one person.
 */
export async function adminOnly(pool: Pool, request: FastifyRequest, reply: FastifyReply) {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  if (canSetupFill(actorOf(ctx))) return ctx;
  forbidden(reply);
  return null;
}

/**
 * Whether this login may load this list. Logins make logins and hand out first passwords, so they stay with whoever
 * manages people, even when setup is open to a "Setup only" login (ADR 0365).
 */
const mayLoad = (ctx: AuthContext, step: string): boolean =>
  !(SETUP_OWN_UPLOAD_STEPS as readonly string[]).includes(step) || canSettingsPeople(actorOf(ctx));

/** The step named in the path, or null after a 404 (or a 403 for a list this login may not load). */
function stepOr404(
  request: FastifyRequest,
  reply: FastifyReply,
  ctx: AuthContext,
): SetupTemplateStep | null {
  const { step } = request.params as { step: string };
  if (!isSetupTemplateStep(step)) {
    reply.code(404).send(apiError('not_found', 'Unknown setup step', 'step'));
    return null;
  }
  if (mayLoad(ctx, step)) return step;
  forbidden(reply);
  return null;
}

const REPLACED = 'This upload was already loaded or replaced. Upload the file again.';

const fileNameOf = (request: FastifyRequest): string | null => {
  const raw = request.headers['x-file-name'];
  if (typeof raw !== 'string' || raw === '') return null;
  try {
    return decodeURIComponent(raw).slice(0, 200);
  } catch {
    return null;
  }
};

/** The person's reading of a company's own file (ADR 0342); undefined when none was sent, null when unreadable. */
function chosenColumns(request: FastifyRequest, step: SetupTemplateStep) {
  const said = request.headers[SETUP_COLUMNS_HEADER];
  return typeof said === 'string' ? readColumnsHeader(step, said) : undefined;
}

async function preview(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const ctx = await adminOnly(pool, request, reply);
  const step = ctx && stepOr404(request, reply, ctx);
  if (!ctx || !step) return;
  const bytes = Buffer.isBuffer(request.body) ? request.body : null;
  const grid = bytes && bytes.length > 0 ? await readGrid(bytes) : { problem: 'Choose a file.' };
  const chosen = chosenColumns(request, step);
  if (chosen === null) {
    reply.code(422).send(apiError('validation', 'The column choice could not be read.', 'file'));
    return;
  }
  const read = 'problem' in grid ? grid : readTable(step, grid, chosen);
  const table = bytes && (await isPlantTemplate(bytes)) ? untouchedLeftOut(step, read) : read;
  if ('problem' in table) {
    reply.code(422).send(apiError('validation', table.problem, 'file'));
    return;
  }
  reply.send(await storePreview(pool, ctx, { step, table, fileName: fileNameOf(request) }));
}

const NO_ROWS = 'The file has headings but no rows under them.';

/** In a downloaded template, a machine row the person left as it came is not a row to load (S83). */
function untouchedLeftOut(
  step: SetupTemplateStep,
  table: Table | FileProblem,
): Table | FileProblem {
  if ('problem' in table) return table;
  const rows = table.rows.filter(
    (row) => row.problem !== null || !setupRowUntouched(step, row.values),
  );
  return rows.length > 0 ? { ...table, rows } : { problem: NO_ROWS };
}

/** The rows a preview stored, as the run reads them. A row the preview refused stays refused. */
const storedRows = (rows: { payload: unknown }[]): TableRow[] =>
  rows.map(({ payload }) => {
    const row = payload as SetupRow & { values?: Record<string, string> };
    return {
      row: row.row,
      cells: row.cells ?? {},
      values: row.values ?? {},
      problem: row.state === 'error' ? (row.problem ?? 'This row could not be loaded') : null,
      ...(row.page ? { page: row.page } : {}),
    };
  });

const PEOPLE_REASON = 'Left out. The reason was shown when the file was checked.';

async function applyBatch(tx: PoolClient, ctx: AuthContext, batchId: string) {
  const batch = await pendingSetupBatch(tx, batchId);
  if (!batch || !isSetupTemplateStep(batch.step)) return null;
  if (!mayLoad(ctx, batch.step)) return 'forbidden';
  takeHandout(tx); // what a preview on this pooled connection made was rolled back
  const rows = await runRows(tx, ctx, batch.step, storedRows(batch.rows));
  const counts = countStates(rows);
  await finishSetupBatch(tx, {
    batchId,
    stats: JSON.stringify({ applied: counts }),
    // A reason on a people row names the person, so the kept row says only that it was left out.
    rows: rows.map(({ row, state, problem }) => ({
      row,
      state,
      problem: problem && batch.step === 'people' ? PEOPLE_REASON : problem,
    })),
  });
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'setup.load',
    entity: 'import_batch',
    entityId: batchId,
    before: null,
    after: { step: batch.step, ...counts },
  });
  const handout = takeHandout(tx);
  return { batchId, step: batch.step, counts, ...(handout.length ? { handout } : {}) };
}

async function progress(pool: Pool, ctx: AuthContext) {
  return withTenant(pool, ctx.tenantId, async (tx) => {
    const loaded = await lastSetupLoads(tx);
    const steps = [];
    for (const step of SETUP_STEPS) {
      const count = isSetupTemplateStep(step) ? await STEP_RUNNERS[step].count(tx) : null;
      steps.push({ step, count, lastLoadedAt: loaded.get(step) ?? null });
    }
    return { steps, documents: await documentReading(tx, ctx.tenantId) };
  });
}

/** People cannot be created before the server holds its erasure key: say so instead of failing. */
async function whenReady(reply: FastifyReply, work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (!(error instanceof ErasureKeyMissing)) throw error;
    reply
      .code(503)
      .send(apiError('not_configured', 'Loading people is paused until the server is set up'));
  }
}

/** The setup steps that have a template; any other word in the path is a 404. */
const STEP = contract({ params: { step: SETUP_TEMPLATE_STEPS } });

export function registerSetupRoutes(app: FastifyInstance, config: AppConfig): void {
  const { pool } = config;
  useJobs(config.jobBoss);
  app.get('/api/v1/setup', async (request, reply) => {
    const ctx = await adminOnly(pool, request, reply);
    if (ctx) reply.send(await progress(pool, ctx));
  });
  app.get('/api/v1/setup/templates/:step', STEP, async (request, reply) => {
    const ctx = await adminOnly(pool, request, reply);
    const step = ctx && stepOr404(request, reply, ctx);
    if (!ctx || !step) return;
    const { lists, machines, filled } = await withTenant(pool, ctx.tenantId, async (tx) => ({
      ...(await plantLists(tx)),
      filled: (await STEP_RUNNERS[step].filled?.(tx, ctx)) ?? [],
    }));
    reply
      .header('content-type', XLSX_MIME)
      .header('content-disposition', `attachment; filename="${setupTemplateFile(step)}"`)
      .send(Buffer.from(templateWorkbook(step, lists, machines, filled)));
  });
  // The raw-bytes reader belongs to this route alone: registered on the whole app, it would change what every
  // other route answers to a body of this type (the company logo refuses it with 415).
  void app.register((scope, _options, done) => {
    scope.addContentTypeParser(
      UPLOAD_MIME,
      { parseAs: 'buffer', bodyLimit: SETUP_MAX_BYTES },
      (_request, body, parsed) => parsed(null, body),
    );
    scope.post(
      '/api/v1/setup/:step/preview',
      {
        bodyLimit: SETUP_MAX_BYTES,
        ...contract({ upload: [UPLOAD_MIME], params: { step: SETUP_TEMPLATE_STEPS } }),
      },
      (request, reply) => whenReady(reply, () => preview(pool, request, reply)),
    );
    done();
  });
  registerDocumentRoutes(app, config, adminOnly);
  registerUploadApprovalGate(app);
  registerLoginsUploadGate(app);
  registerWorkbookRoutes(app, config, adminOnly);
  app.post('/api/v1/setup/batches/:id/apply', NO_BODY, async (request, reply) => {
    const ctx = await adminOnly(pool, request, reply);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!idOrNotFound(reply, id, 'upload')) return;
    await whenReady(reply, async () => {
      const done = await withTenant(pool, ctx.tenantId, (tx) => applyBatch(tx, ctx, id));
      if (done === 'forbidden') forbidden(reply);
      else if (done) reply.send(done);
      else reply.code(409).send(apiError('conflict', REPLACED, 'id'));
    });
  });
}
