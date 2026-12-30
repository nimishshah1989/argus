import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import {
  apiError,
  FLOOR_PAIR_MINUTES,
  floorNoteSchema,
  floorRulesSchema,
  floorScreenSchema,
  isUuid,
  type FloorRules,
} from '@uptimo/shared';
import {
  canManageFloorPhones,
  canSetFloorRules,
  canViewFloorPhones,
  type Role,
} from '@uptimo/domain';
import {
  contract,
  NO_BODY,
  withTenant,
  type AppConfig,
  type AuthContext,
} from '../../kernel/index.js';
import { requireAuth, tenantSlugFromHost } from '../identity/index.js';
import { upsertSetting } from '../plant/index.js';
import { audit } from '../ops/index.js';
import { newPairCode, newSecret, sha256Hex } from './codes.js';
import { personLog } from './person-log.js';
import { livePeople } from './live.js';
import { registerExport } from './export.js';
import {
  insertKey,
  insertLines,
  insertPending,
  lineById,
  linkedScreens,
  phoneById,
  unlink,
  type NewLine,
} from './repo.js';
import { keysOf, loadRules, personOf, RULES_KEY, timeZoneOf } from './service.js';

/** The HR side of Floor Mode (ADR 0340): the live page, a person's log, notes, linking phones, rules, code screens. */
const P = '/api/v1/floor';
const SLUG = /^[a-z0-9-]+$/;

type Check = (ctx: Pick<AuthContext, 'role' | 'grants'> & { role: Role }) => boolean;

/** The caller, when signed in with the right; 403 before any body or id is looked at. */
async function caller(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
  check: Check,
): Promise<AuthContext | null> {
  const ctx = await requireAuth(pool, request, reply);
  if (!ctx) return null;
  if (!check({ role: ctx.role as Role, grants: ctx.grants })) {
    reply.code(403).send(apiError('forbidden', 'Not allowed'));
    return null;
  }
  return ctx;
}

function invalid(reply: FastifyReply, field?: string): void {
  reply.code(422).send(apiError('validation', 'Invalid request', field));
}

const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** A host a phone can reach over the internet: a dotted name, not an address, not a `.localhost` name. */
function publicHost(raw: string): string | null {
  const host = raw.replace(/:\d+$/, '').toLowerCase();
  if (!HOST.test(host) || /^\d+(\.\d+){3}$/.test(host)) return null;
  return host === 'localhost' || host.endsWith('.localhost') ? null : host;
}

/**
 * `UPTIMO-PAIR:<https base url>:<code>`. The base is the plant's own address as the HR person reached it: the
 * session only works on its own plant's host, so the phone that scans it lands on the same plant (the demo, a trial
 * under the demo, Cosmos, any company). Only a local host (tests, a laptop) falls back to `<slug>.<PUBLIC_BASE_DOMAIN>`.
 */
function pairText(config: AppConfig, request: FastifyRequest, code: string): string | null {
  const raw = request.headers.host ?? '';
  const host = publicHost(raw);
  if (host) return `UPTIMO-PAIR:https://${host}:${code}`;
  const slug = tenantSlugFromHost(raw);
  if (!config.publicBaseDomain || !slug || !SLUG.test(slug)) return null;
  return `UPTIMO-PAIR:https://${slug}.${config.publicBaseDomain}:${code}`;
}

async function makeLink(
  config: AppConfig,
  request: FastifyRequest,
  reply: FastifyReply,
  target: { ctx: AuthContext; personId: string | null; label: string | null },
): Promise<void> {
  const { ctx } = target;
  const code = newPairCode();
  const qr = pairText(config, request, code);
  if (!qr) {
    reply
      .code(503)
      .send(apiError('not_configured', 'The company address for QR codes is not set up yet'));
    return;
  }
  const expiresAt = new Date(Date.now() + FLOOR_PAIR_MINUTES * 60_000);
  await withTenant(config.pool, ctx.tenantId, (tx) =>
    insertPending(tx, {
      tenantId: ctx.tenantId,
      kind: target.personId ? 'phone' : 'screen',
      personId: target.personId,
      label: target.label,
      codeHash: sha256Hex(code),
      expiresAt,
      madeBy: ctx.personId,
    }),
  );
  reply.code(201).send({ code, qr, expiresAt: expiresAt.toISOString() });
}

async function rulesReply(tx: PoolClient, tenantId: string, rules?: FloorRules) {
  const [key] = await keysOf(tx, tenantId);
  const screens = await linkedScreens(tx, tenantId);
  return {
    rules: rules ?? (await loadRules(tx, tenantId)),
    key: { version: key!.version, madeAt: key!.madeAt.toISOString() },
    screens: screens.map((s) => ({
      id: s.id,
      label: s.label ?? '',
      linkedAt: s.linkedAt?.toISOString() ?? null,
      lastSeenAt: s.lastSeenAt?.toISOString() ?? null,
    })),
  };
}

/** A line the server or HR writes, at `now`. */
function hrLine(personId: string, type: string, now: Date, extra: Partial<NewLine>): NewLine {
  return {
    id: crypto.randomUUID(),
    personId,
    phoneId: null,
    source: 'server',
    type,
    at: now,
    receivedAt: now,
    delayed: false,
    elapsedMs: null,
    bootId: null,
    data: {},
    ...extra,
  };
}

/** Writes HR's note on a person's log; says why not when the person or the line is not theirs. */
async function writeNote(
  tx: PoolClient,
  ctx: AuthContext & { personId: string },
  personId: string,
  note: { aboutId: string | null; text: string },
): Promise<string | 'no_person' | 'no_line'> {
  if (!(await personOf(tx, ctx.tenantId, personId))) return 'no_person';
  if (note.aboutId && (await lineById(tx, ctx.tenantId, note.aboutId))?.personId !== personId)
    return 'no_line';
  const line = hrLine(personId, 'note', new Date(), {
    source: 'hr',
    aboutId: note.aboutId,
    authorPersonId: ctx.personId,
    note: note.text,
  });
  await insertLines(tx, ctx.tenantId, [line]);
  return line.id;
}

/** Unlinks a phone or code screen for HR, writes it in the person's log and the audit trail. */
async function unlinkPhone(tx: PoolClient, ctx: AuthContext, id: string): Promise<boolean> {
  const before = await phoneById(tx, ctx.tenantId, id);
  if (!before || before.status === 'unlinked') return false;
  const after = await unlink(tx, ctx.tenantId, id, { personId: ctx.personId, reason: 'hr' });
  if (after?.personId)
    await insertLines(tx, ctx.tenantId, [
      hrLine(after.personId, 'phone_unlinked', new Date(), {
        phoneId: after.id,
        data: { reason: 'hr', byPersonId: ctx.personId },
      }),
    ]);
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    action: 'floor.unlink',
    entity: 'floor_phone',
    entityId: id,
    before: { status: before.status, kind: before.kind },
    after: { status: 'unlinked' },
  });
  return true;
}

async function saveRules(tx: PoolClient, ctx: AuthContext, rules: FloorRules) {
  const before = await loadRules(tx, ctx.tenantId);
  await upsertSetting(tx, ctx.tenantId, RULES_KEY, rules);
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    action: 'floor.rules',
    entity: 'setting',
    entityId: null,
    before,
    after: rules,
  });
  return rulesReply(tx, ctx.tenantId, rules);
}

async function newKey(tx: PoolClient, ctx: AuthContext) {
  await keysOf(tx, ctx.tenantId);
  const key = await insertKey(tx, ctx.tenantId, newSecret(), ctx.personId);
  // The key itself is never written to the audit trail.
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    action: 'floor.key',
    entity: 'floor_key',
    entityId: null,
    before: null,
    after: { version: key.version },
  });
  return rulesReply(tx, ctx.tenantId);
}

async function liveReply(tx: PoolClient, tenantId: string, now: Date) {
  const rules = await loadRules(tx, tenantId);
  const { rows, noPhone, noPhonePeople } = await livePeople(tx, tenantId, now, rules);
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
  return {
    now: now.toISOString(),
    timeZone: await timeZoneOf(tx, tenantId),
    quietMinutes: rules.quietMinutes,
    people: rows,
    counts,
    noPhone,
    noPhonePeople,
  };
}

const unknownPerson = (reply: FastifyReply) =>
  reply.code(404).send(apiError('not_found', 'Unknown person', 'id'));

/** The live page and a person's page. */
function registerViews(app: FastifyInstance, pool: Pool): void {
  app.get(`${P}/live`, async (request, reply) => {
    const ctx = await caller(pool, request, reply, canViewFloorPhones);
    if (!ctx) return;
    const out = await withTenant(pool, ctx.tenantId, (tx) =>
      liveReply(tx, ctx.tenantId, new Date()),
    );
    reply.header('cache-control', 'no-store').send(out);
  });

  app.get(`${P}/people/:id`, async (request, reply) => {
    const ctx = await caller(pool, request, reply, canViewFloorPhones);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    const { day } = request.query as { day?: string };
    if (!isUuid(id)) return unknownPerson(reply);
    if (day !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return invalid(reply, 'day');
    const out = await withTenant(pool, ctx.tenantId, (tx) =>
      personLog(tx, ctx.tenantId, id, { day, now: new Date() }),
    );
    if (!out) return unknownPerson(reply);
    reply.header('cache-control', 'no-store').send(out);
  });
}

/** Notes, linking a phone and unlinking one. */
function registerPeople(app: FastifyInstance, config: AppConfig): void {
  const { pool } = config;
  app.post(`${P}/people/:id/notes`, contract({ body: floorNoteSchema }), async (request, reply) => {
    const ctx = await caller(pool, request, reply, canManageFloorPhones);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!isUuid(id)) return unknownPerson(reply);
    const parsed = floorNoteSchema.safeParse(request.body);
    if (!parsed.success) return invalid(reply, parsed.error.issues[0]?.path.join('.'));
    const personId = ctx.personId;
    if (!personId)
      return reply
        .code(403)
        .send(apiError('forbidden', 'A note needs a personal sign-in, so it carries a name'));
    const note = { aboutId: parsed.data.aboutId ?? null, text: parsed.data.text };
    const result = await withTenant(pool, ctx.tenantId, (tx) =>
      writeNote(tx, { ...ctx, personId }, id, note),
    );
    if (result === 'no_person') return unknownPerson(reply);
    if (result === 'no_line')
      return reply.code(404).send(apiError('not_found', 'Unknown log line', 'aboutId'));
    reply.code(201).send({ id: result });
  });

  app.post(`${P}/people/:id/link`, NO_BODY, async (request, reply) => {
    const ctx = await caller(pool, request, reply, canManageFloorPhones);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!isUuid(id)) return unknownPerson(reply);
    const person = await withTenant(pool, ctx.tenantId, (tx) => personOf(tx, ctx.tenantId, id));
    if (!person || !person.active) return unknownPerson(reply);
    return makeLink(config, request, reply, { ctx, personId: id, label: null });
  });

  app.delete(`${P}/phones/:id`, async (request, reply) => {
    const ctx = await caller(pool, request, reply, canManageFloorPhones);
    if (!ctx) return;
    const { id } = request.params as { id: string };
    if (!isUuid(id)) return reply.code(404).send(apiError('not_found', 'Unknown phone', 'id'));
    const done = await withTenant(pool, ctx.tenantId, (tx) => unlinkPhone(tx, ctx, id));
    if (!done) return reply.code(404).send(apiError('not_found', 'Unknown phone', 'id'));
    reply.send({ ok: true });
  });
}

/** The plant's rules, the code key and the code screens. */
function registerRules(app: FastifyInstance, config: AppConfig): void {
  const { pool } = config;
  app.get(`${P}/rules`, async (request, reply) => {
    const ctx = await caller(pool, request, reply, canSetFloorRules);
    if (!ctx) return;
    reply.send(await withTenant(pool, ctx.tenantId, (tx) => rulesReply(tx, ctx.tenantId)));
  });

  app.put(`${P}/rules`, contract({ body: floorRulesSchema }), async (request, reply) => {
    const ctx = await caller(pool, request, reply, canSetFloorRules);
    if (!ctx) return;
    const parsed = floorRulesSchema.safeParse(request.body);
    if (!parsed.success) return invalid(reply, parsed.error.issues[0]?.path.join('.'));
    reply.send(await withTenant(pool, ctx.tenantId, (tx) => saveRules(tx, ctx, parsed.data)));
  });

  app.post(`${P}/rules/key`, NO_BODY, async (request, reply) => {
    const ctx = await caller(pool, request, reply, canSetFloorRules);
    if (!ctx) return;
    reply.send(await withTenant(pool, ctx.tenantId, (tx) => newKey(tx, ctx)));
  });

  app.post(`${P}/screens`, contract({ body: floorScreenSchema }), async (request, reply) => {
    const ctx = await caller(pool, request, reply, canManageFloorPhones);
    if (!ctx) return;
    const parsed = floorScreenSchema.safeParse(request.body);
    if (!parsed.success) return invalid(reply, parsed.error.issues[0]?.path.join('.'));
    return makeLink(config, request, reply, { ctx, personId: null, label: parsed.data.label });
  });
}

export function registerFloorRoutes(app: FastifyInstance, config: AppConfig): void {
  registerViews(app, config.pool);
  registerPeople(app, config);
  registerRules(app, config);
  registerExport(app, config, (request, reply) =>
    caller(config.pool, request, reply, canViewFloorPhones),
  );
}
