import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { UPLOAD_MAX_BYTES } from '@uptimo/shared';
import { contract, idOrNotFound, withTenant } from '../../kernel/index.js';
import { requireAuth } from '../identity/index.js';
import { attach, download } from './attachments.js';
import { readerOf, refusalOf } from './routes.js';
import type { Outcome, Reader } from './service.js';

const T = '/api/v1/conversation/threads/:id';
const UPLOAD_MIME = 'application/octet-stream';

type Params = { id: string; fileId?: string };
type Sent<T> = (reply: FastifyReply, value: T) => unknown;

/** Signs the caller in, refuses who may not chat, 404s a malformed id, runs the work, and sends what it decided. */
function guarded<T>(
  pool: Pool,
  work: (tx: PoolClient, reader: Reader, request: FastifyRequest) => Promise<Outcome<T>>,
  sent: Sent<T>,
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const ctx = await requireAuth(pool, request, reply);
    if (!ctx) return;
    const refusal = refusalOf(ctx);
    if (refusal) return reply.code(refusal.status).send(refusal.body);
    const at = request.params as Params;
    if (![at.id, at.fileId].every((v) => v === undefined || idOrNotFound(reply, v, 'id'))) return;
    const reader = readerOf(ctx);
    const outcome = await withTenant(pool, ctx.tenantId, (tx) => work(tx, reader, request));
    if ('refusal' in outcome) return reply.code(outcome.refusal.status).send(outcome.refusal.body);
    reader.outbox.flush();
    return sent(reply, outcome.ok);
  };
}

const nameOf = (request: FastifyRequest): string | undefined => {
  const raw = request.headers['x-file-name'];
  if (typeof raw !== 'string') return undefined;
  try {
    return decodeURIComponent(raw);
  } catch {
    return undefined;
  }
};

/**
 * Photos and documents in a chat (ADR 0125 decision 2): upload as raw bytes, read back only by a member. The reply
 * to a download is never run by the browser: the type is the one the first bytes proved, sniffing is off, and the
 * page it opens in is sandboxed.
 */
export function registerFileRoutes(app: FastifyInstance, pool: Pool): void {
  void app.register((scope, _options, done) => {
    scope.addContentTypeParser(
      UPLOAD_MIME,
      { parseAs: 'buffer', bodyLimit: UPLOAD_MAX_BYTES },
      (_request, body, ready) => ready(null, body),
    );
    scope.post(
      `${T}/files`,
      { bodyLimit: UPLOAD_MAX_BYTES, ...contract({ upload: [UPLOAD_MIME] }) },
      guarded(
        pool,
        (tx, reader, request) =>
          attach(tx, reader, (request.params as Params).id, {
            bytes: Buffer.isBuffer(request.body) ? request.body : null,
            name: nameOf(request),
            clientKey: (request.query as { clientKey?: string }).clientKey,
          }),
        (reply, message) => reply.send(message),
      ),
    );
    done();
  });
  app.get(
    `${T}/files/:fileId`,
    guarded(
      pool,
      (tx, reader, request) => {
        const at = request.params as Params;
        return download(tx, reader, { thread: at.id, file: at.fileId as string });
      },
      (reply, file) =>
        reply
          .header('content-type', file.mime)
          .header('x-content-type-options', 'nosniff')
          .header('content-security-policy', 'sandbox')
          .header('cache-control', 'private, max-age=3600')
          .header(
            'content-disposition',
            `${file.kind === 'photo' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
          )
          .send(file.content),
    ),
  );
}
