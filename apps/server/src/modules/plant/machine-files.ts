import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { canAskManual, canManageManuals, canWork } from '@uptimo/domain';
import { apiError, MACHINE_FILES_MAX, UPLOAD_MAX_BYTES } from '@uptimo/shared';
import { contract, idOrNotFound, NO_BODY, withTenant } from '../../kernel/index.js';
import {
  cleanName,
  insertMachineFile,
  machineFileContent,
  machineFileCount,
  machineFiles,
  removeMachineFile,
  sha256,
  sniff,
  type MachineFileRow,
} from '../files/index.js';
import { personCode, personNames, requireAuth } from '../identity/index.js';
import { audit } from '../ops/index.js';
import { actorOf } from './actor.js';
import { selectOne } from './repo/plant-settings.js';

const M = '/api/v1/machines/:id/files';
const UPLOAD_MIME = 'application/octet-stream';
type Params = { id: string; fileId?: string };
type Auth = NonNullable<Awaited<ReturnType<typeof requireAuth>>>;
type Sent = { status: number; body: unknown };

const FORBIDDEN: Sent = {
  status: 403,
  body: apiError('forbidden', 'You do not have permission for this action'),
};
const NOT_FOUND: Sent = { status: 404, body: apiError('not_found', 'Unknown machine', 'id') };
const NO_FILE: Sent = { status: 404, body: apiError('not_found', 'Unknown file', 'fileId') };

const mayRead = (auth: Auth) => canAskManual(actorOf(auth));
const mayAdd = (auth: Auth) => canWork(actorOf(auth)) || canManageManuals(actorOf(auth));
const mayRemove = (auth: Auth) => canManageManuals(actorOf(auth));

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
 * Signs in, refuses a login that may not (asked before the machine is looked up, so a role that holds nothing is
 * refused on every machine), 404s a malformed id or another plant's machine, then runs the work in the plant's
 * transaction.
 */
function guarded(
  pool: Pool,
  may: (auth: Auth) => boolean,
  work: (
    tx: PoolClient,
    auth: Auth,
    request: FastifyRequest,
    reply: FastifyReply,
  ) => Promise<Sent | null>,
) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const auth = await requireAuth(pool, request, reply);
    if (!auth) return;
    if (!may(auth)) return reply.code(FORBIDDEN.status).send(FORBIDDEN.body);
    const at = request.params as Params;
    if (![at.id, at.fileId].every((v) => v === undefined || idOrNotFound(reply, v, 'id'))) return;
    const sent = await withTenant(pool, auth.tenantId, async (tx) => {
      if (!(await selectOne(tx, 'machine', at.id))) return NOT_FOUND;
      return work(tx, auth, request, reply);
    });
    if (sent) return reply.code(sent.status).send(sent.body);
    return reply;
  };
}

/** The uploader's name in place of their id; an unknown or erased person reads as no one. */
async function named(tx: PoolClient, tenantId: string, rows: MachineFileRow[]) {
  const names = await personNames(tx, tenantId);
  return rows.map((row) => ({
    ...row,
    uploadedBy: row.uploadedBy ? (names.get(personCode(row.uploadedBy)) ?? null) : null,
  }));
}

async function list(tx: PoolClient, auth: Auth, request: FastifyRequest): Promise<Sent> {
  const rows = await machineFiles(tx, (request.params as Params).id);
  return {
    status: 200,
    body: {
      files: await named(tx, auth.tenantId, rows),
      may: { add: mayAdd(auth), remove: mayRemove(auth) },
    },
  };
}

async function add(tx: PoolClient, auth: Auth, request: FastifyRequest): Promise<Sent> {
  const machineId = (request.params as Params).id;
  const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
  const kind = sniff(bytes);
  if (!kind.ok) return { status: 422, body: apiError('validation', kind.problem, 'file') };
  if ((await machineFileCount(tx, machineId)) >= MACHINE_FILES_MAX)
    return {
      status: 409,
      body: apiError('conflict', `A machine keeps at most ${MACHINE_FILES_MAX} documents`),
    };
  const { row, added } = await insertMachineFile(tx, {
    tenantId: auth.tenantId,
    machineId,
    kind: kind.kind,
    mime: kind.mime,
    name: cleanName(nameOf(request), kind.ext),
    bytes,
    uploadedBy: auth.personId ?? null,
  });
  if (added)
    await audit.record(tx, {
      tenantId: auth.tenantId,
      loginId: auth.loginId,
      action: 'machine.file_add',
      entity: 'machine',
      entityId: machineId,
      before: {},
      after: { fileId: row.id, name: row.name, size: row.size },
    });
  const [file] = await named(tx, auth.tenantId, [row]);
  return { status: 200, body: { file } };
}

async function remove(tx: PoolClient, auth: Auth, request: FastifyRequest): Promise<Sent> {
  const at = request.params as Params;
  const row = await removeMachineFile(tx, at.id, at.fileId as string);
  if (!row) return NO_FILE;
  await audit.record(tx, {
    tenantId: auth.tenantId,
    loginId: auth.loginId,
    action: 'machine.file_remove',
    entity: 'machine',
    entityId: at.id,
    before: { fileId: row.id, name: row.name, size: row.size },
    after: {},
  });
  const [file] = await named(tx, auth.tenantId, [row]);
  return { status: 200, body: { file } };
}

async function send(
  tx: PoolClient,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<Sent | null> {
  const at = request.params as Params;
  const file = await machineFileContent(tx, at.id, at.fileId as string);
  if (!file) return NO_FILE;
  if (sha256(file.content) !== file.sha256)
    return { status: 500, body: apiError('internal', 'Stored file does not match its record') };
  reply
    .header('content-type', file.mime)
    .header('x-content-type-options', 'nosniff')
    .header('content-security-policy', 'sandbox')
    .header('cache-control', 'private, max-age=3600')
    .header('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  return { status: 200, body: file.content };
}

/**
 * Documents on a machine (Bhaven's review row 84, ADR 0222): whoever may ask the machine's manual reads and opens
 * them; whoever works tickets or manages manuals adds one, as raw bytes the server checks from their first bytes
 * (photos, PDF, Word, Excel, PowerPoint); whoever manages manuals removes one, which keeps the row (0009).
 */
export function registerMachineFileRoutes(app: FastifyInstance, pool: Pool): void {
  void app.register((scope, _options, done) => {
    scope.addContentTypeParser(
      UPLOAD_MIME,
      { parseAs: 'buffer', bodyLimit: UPLOAD_MAX_BYTES },
      (_request, body, ready) => ready(null, body),
    );
    scope.post(
      M,
      { bodyLimit: UPLOAD_MAX_BYTES, ...contract({ upload: [UPLOAD_MIME] }) },
      guarded(pool, mayAdd, add),
    );
    done();
  });
  app.get(M, guarded(pool, mayRead, list));
  app.get(
    `${M}/:fileId`,
    guarded(pool, mayRead, (tx, _auth, request, reply) => send(tx, request, reply)),
  );
  app.post(`${M}/:fileId/remove`, NO_BODY, guarded(pool, mayRemove, remove));
}
