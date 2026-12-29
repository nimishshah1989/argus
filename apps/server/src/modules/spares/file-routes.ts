import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import {
  SPARES_UPLOAD_MAX_BYTES,
  apiError,
  spareAcceptSchema,
  spareMergeSchema,
  stockCheckSchema,
} from '@uptimo/shared';
import { canManageSpares } from '@uptimo/domain';
import { readGrid } from '../imports/index.js';
import {
  consumption,
  consumptionFileAt,
  consumptionFileName,
  newConsumptionFile,
} from './consumption.js';
import { acceptName, collectReportNames, mergeName, queue } from './queue.js';
import { P, guarded, parsed, priced, send } from './route-kit.js';
import { checkStockFile, loadStockFile, uploadStockFile } from './stock-file.js';
import { NO_BODY, contract } from '../../kernel/index.js';
import { registerSparesApprovalGate } from './approval-gates.js';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const UPLOAD_MIME = 'application/octet-stream';

const fileNameOf = (request: FastifyRequest): string | null => {
  const raw = request.headers['x-file-name'];
  if (typeof raw !== 'string' || raw === '') return null;
  try {
    return decodeURIComponent(raw).slice(0, 200);
  } catch {
    return null;
  }
};

const sendFile = (reply: FastifyReply, file: { sentAt: Date; bytes: Uint8Array }): void => {
  reply
    .header('content-type', XLSX_MIME)
    .header('content-disposition', `attachment; filename="${consumptionFileName(file.sentAt)}"`)
    .send(Buffer.from(file.bytes));
};

/** The stock file in: upload (kept, nothing loaded), check with the chosen columns, load. */
function registerStock(app: FastifyInstance, pool: Pool): void {
  // The raw-bytes reader belongs to this route alone, as in company setup: on the whole app it would change what
  // every other route answers to a body of this type.
  void app.register((scope, _options, done) => {
    scope.addContentTypeParser(
      UPLOAD_MIME,
      { parseAs: 'buffer', bodyLimit: SPARES_UPLOAD_MAX_BYTES },
      (_request, body, ready) => ready(null, body),
    );
    scope.post(
      `${P}/spares/stock/upload`,
      { bodyLimit: SPARES_UPLOAD_MAX_BYTES, ...contract({ upload: [UPLOAD_MIME] }) },
      guarded(pool, canManageSpares, async ({ ctx, request, reply, tx }) => {
        const bytes = Buffer.isBuffer(request.body) ? request.body : null;
        const grid = bytes?.length ? await readGrid(bytes) : { problem: 'Choose a file.' };
        if ('problem' in grid) {
          reply.code(422).send(apiError('validation', grid.problem, 'file'));
          return;
        }
        const name = fileNameOf(request);
        send(reply, await tx((client) => uploadStockFile(client, ctx, grid, name)), (body) => body);
      }),
    );
    done();
  });
  for (const step of ['check', 'load'] as const)
    app.post(
      `${P}/spares/stock/batches/:id/${step}`,
      contract({ body: stockCheckSchema }),
      guarded(
        pool,
        canManageSpares,
        async ({ ctx, request, reply, id, tx }) => {
          const body = parsed(reply, stockCheckSchema, request.body);
          if (!body) return;
          const outcome = await tx((client) =>
            step === 'check'
              ? checkStockFile(client, id, body)
              : loadStockFile(client, ctx, id, body),
          );
          send(reply, outcome, (value) => value);
        },
        'upload',
      ),
    );
}

/** The consumption file out: what waits, a new file made of it, and any file's bytes by its time. */
function registerConsumption(app: FastifyInstance, pool: Pool): void {
  app.get(
    `${P}/spares/consumption`,
    guarded(pool, canManageSpares, async ({ reply, tx }) => {
      reply.send(await tx((client) => consumption(client)));
    }),
  );
  app.post(
    `${P}/spares/consumption/file`,
    NO_BODY,
    guarded(pool, canManageSpares, async ({ ctx, reply, tx }) => {
      const file = await tx((client) => newConsumptionFile(client, ctx));
      if (file) reply.send(file);
      else reply.code(409).send(apiError('conflict', 'Nothing new was used since the last file.'));
    }),
  );
  app.get(
    `${P}/spares/consumption/file`,
    guarded(pool, canManageSpares, async ({ ctx, request, reply, tx }) => {
      const sentAt = new Date(String((request.query as { sentAt?: string }).sentAt ?? ''));
      const known = !Number.isNaN(sentAt.getTime());
      const file = known
        ? await tx((client) => consumptionFileAt(client, ctx.tenantId, sentAt))
        : null;
      if (file) sendFile(reply, file);
      else
        reply
          .code(404)
          .send(apiError('not_found', 'No consumption file was made at that time', 'sentAt'));
    }),
  );
}

/** The storekeeper's queue: the names that wait, the old reports' spellings, "it is this one", "it is new". */
function registerQueue(app: FastifyInstance, pool: Pool): void {
  app.get(
    `${P}/spares/queue`,
    guarded(pool, canManageSpares, async ({ ctx, reply, tx }) => {
      const body = await tx((client) => queue(client));
      reply.send({ names: body.names.map((n) => ({ ...n, spare: priced(ctx, n.spare) })) });
    }),
  );
  app.post(
    `${P}/spares/queue/collect`,
    NO_BODY,
    guarded(pool, canManageSpares, async ({ ctx, reply, tx }) => {
      reply.send(await tx((client) => collectReportNames(client, ctx.tenantId, true, ctx)));
    }),
  );
  app.post(
    `${P}/spares/:id/merge`,
    contract({ body: spareMergeSchema }),
    guarded(
      pool,
      canManageSpares,
      async ({ ctx, request, reply, id, tx }) => {
        const body = parsed(reply, spareMergeSchema, request.body);
        if (!body) return;
        const outcome = await tx((client) => mergeName(client, ctx, id, body.intoSpareId));
        send(reply, outcome, (spare) => ({ spare: priced(ctx, spare) }));
      },
      'spare',
    ),
  );
  app.post(
    `${P}/spares/:id/accept`,
    contract({ body: spareAcceptSchema }),
    guarded(
      pool,
      canManageSpares,
      async ({ ctx, request, reply, id, tx }) => {
        const body = parsed(reply, spareAcceptSchema, request.body);
        if (!body) return;
        const outcome = await tx((client) => acceptName(client, ctx, id, body));
        send(reply, outcome, (spare) => ({ spare: priced(ctx, spare) }));
      },
      'spare',
    ),
  );
}

export function registerFileRoutes(app: FastifyInstance, pool: Pool): void {
  registerSparesApprovalGate(app);
  registerStock(app, pool);
  registerConsumption(app, pool);
  registerQueue(app, pool);
}
