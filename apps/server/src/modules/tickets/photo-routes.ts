import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { canWork, has, type Role } from '@uptimo/domain';
import { isTaskOwner } from './repo/task-series.js';
import { apiError, TICKET_PHOTOS_MAX, UPLOAD_MAX_BYTES } from '@uptimo/shared';
import { contract, idOrNotFound, withTenant } from '../../kernel/index.js';
import {
  cleanName,
  insertTicketPhoto,
  sha256,
  sniff,
  ticketPhotoContent,
  ticketPhotoCount,
  ticketPhotos,
} from '../files/index.js';
import { requireAuth } from '../identity/index.js';
import { actorOf } from '../plant/index.js';
import { audit } from '../ops/index.js';
import { ticketRowById } from './repo/list.js';

const T = '/api/v1/tickets/:id/photos';
const UPLOAD_MIME = 'application/octet-stream';
type Params = { id: string; photoId?: string };
type Auth = NonNullable<Awaited<ReturnType<typeof requireAuth>>>;

const nameOf = (request: FastifyRequest): string | undefined => {
  const raw = request.headers['x-file-name'];
  if (typeof raw !== 'string') return undefined;
  try {
    return decodeURIComponent(raw);
  } catch {
    return undefined;
  }
};

const FORBIDDEN = {
  status: 403,
  body: apiError('forbidden', 'You do not have permission for this action'),
};
const NOT_FOUND = { status: 404, body: apiError('not_found', 'Unknown ticket', 'id') };
type Sent = { status: number; body: unknown };

/**
 * Signs in, refuses a login that may not (`may`, asked before the ticket is looked up, so a role that holds nothing is
 * refused on every ticket), 404s a malformed id or another plant's ticket, then runs the work in the plant's
 * transaction.
 */
function guarded(
  pool: Pool,
  work: (
    tx: PoolClient,
    auth: Auth,
    request: FastifyRequest,
    reply: FastifyReply,
  ) => Promise<Sent | null>,
  may: (auth: Auth) => boolean = () => true,
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const auth = await requireAuth(pool, request, reply);
    if (!auth) return;
    if (!may(auth)) return reply.code(FORBIDDEN.status).send(FORBIDDEN.body);
    const at = request.params as Params;
    if (![at.id, at.photoId].every((v) => v === undefined || idOrNotFound(reply, v, 'id'))) return;
    const sent = await withTenant(pool, auth.tenantId, async (tx) => {
      if (!(await ticketRowById(tx, auth.tenantId, at.id))) return NOT_FOUND;
      return work(tx, auth, request, reply);
    });
    if (sent) return reply.code(sent.status).send(sent.body);
    return reply;
  };
}

/** Whoever works tickets, or the person a plant task is assigned to on that task (ADR 0450 point 9). */
const mayAddAny = (auth: Auth): boolean => canWork(actorOf(auth));
const mayAddSome = (auth: Auth): boolean =>
  mayAddAny(auth) || has({ role: auth.role as Role, grants: auth.grants }, 'tickets.raise');

async function addPhoto(tx: PoolClient, auth: Auth, request: FastifyRequest): Promise<Sent> {
  const ticketId = (request.params as Params).id;
  if (!mayAddAny(auth) && !(await isTaskOwner(tx, auth.tenantId, ticketId, auth.personId ?? null)))
    return FORBIDDEN;
  const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
  const kind = sniff(bytes);
  if (!kind.ok) return { status: 422, body: apiError('validation', kind.problem, 'file') };
  if (kind.kind !== 'photo')
    return {
      status: 422,
      body: apiError(
        'validation',
        'Only a photo (JPEG, PNG or WebP) can go on a breakdown',
        'file',
      ),
    };
  if ((await ticketPhotoCount(tx, ticketId)) >= TICKET_PHOTOS_MAX)
    return {
      status: 409,
      body: apiError('conflict', `A breakdown keeps at most ${TICKET_PHOTOS_MAX} photos`),
    };
  const { row, added } = await insertTicketPhoto(tx, {
    tenantId: auth.tenantId,
    ticketId,
    mime: kind.mime,
    name: cleanName(nameOf(request), kind.ext),
    bytes,
    uploadedBy: auth.personId ?? null,
  });
  if (added) {
    await audit.record(tx, {
      tenantId: auth.tenantId,
      loginId: auth.loginId,
      action: 'ticket.photo_add',
      entity: 'ticket',
      entityId: ticketId,
      before: {},
      after: { photoId: row.id, name: row.name, size: row.size },
    });
  }
  return { status: 200, body: { photo: row } };
}

async function sendPhoto(
  tx: PoolClient,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<Sent | null> {
  const at = request.params as Params;
  const photo = await ticketPhotoContent(tx, at.id, at.photoId as string);
  if (!photo) return { status: 404, body: apiError('not_found', 'Unknown photo', 'id') };
  if (sha256(photo.content) !== photo.sha256)
    return { status: 500, body: apiError('internal', 'Stored file does not match its record') };
  reply
    .header('content-type', photo.mime)
    .header('x-content-type-options', 'nosniff')
    .header('content-security-policy', 'sandbox')
    .header('cache-control', 'private, max-age=3600')
    .header('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(photo.name)}`);
  return { status: 200, body: photo.content };
}

/**
 * Photos on a breakdown (Bhaven's review row 83, ADR 0215): anyone who can open the ticket sees them; whoever works
 * tickets adds them, as raw bytes the server checks from their first bytes (JPEG, PNG or WebP, at most 5 MB).
 */
export function registerPhotoRoutes(app: FastifyInstance, pool: Pool): void {
  void app.register((scope, _options, done) => {
    scope.addContentTypeParser(
      UPLOAD_MIME,
      { parseAs: 'buffer', bodyLimit: UPLOAD_MAX_BYTES },
      (_request, body, ready) => ready(null, body),
    );
    scope.post(
      T,
      { bodyLimit: UPLOAD_MAX_BYTES, ...contract({ upload: [UPLOAD_MIME] }) },
      guarded(pool, addPhoto, mayAddSome),
    );
    done();
  });
  app.get(
    T,
    guarded(pool, async (tx, _auth, request) => ({
      status: 200,
      body: { photos: await ticketPhotos(tx, (request.params as Params).id) },
    })),
  );
  app.get(
    `${T}/:photoId`,
    guarded(pool, (tx, _auth, request, reply) => sendPhoto(tx, request, reply)),
  );
}
