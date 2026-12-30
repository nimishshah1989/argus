import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import type { z } from 'zod';
import {
  apiError,
  FLOOR_CLOCK_WARN_S,
  FLOOR_DELAYED_MS,
  FLOOR_EVENT_DATA,
  FLOOR_FUTURE_MS,
  FLOOR_PHONE_EVENTS,
  FLOOR_TOKEN,
  floorEventsSchema,
  floorPairSchema,
  type FloorPhoneEvent,
} from '@uptimo/shared';
import {
  bearerToken,
  bindLog,
  contract,
  publicRouteCap,
  withTenant,
  type AppConfig,
} from '../../kernel/index.js';
import { resolveTenant, tenantSlugFromHost } from '../identity/index.js';
import { gateCode, newDeviceToken, sha256Hex, windowAt, CODE_WINDOW_SECONDS } from './codes.js';
import { currentConfigVersion, phoneConfig } from './config.js';
import {
  insertLines,
  installCount,
  linkedByToken,
  linkPending,
  pendingByCode,
  touchPhone,
  unlinkOthers,
  type NewLine,
  type PhoneRow,
} from './repo.js';
import { keysOf, personOf } from './service.js';

/**
 * The routes a Floor Mode phone and a gate code screen call (ADR 0340, contract v1). They carry a device token, not a
 * sign-in, so they are public to the session guard and check the token here, against the company the host names.
 */
const P = '/api/v1/floor';
/** Phones of a whole factory often reach us through one address; a heartbeat every 5 min each is far below this. */
const PHONE_PER_MINUTE = 1200;
const PAIR_PER_MINUTE = 30;

type Device = { tenantId: string; phone: PhoneRow };

async function tenantOf(pool: Pool, request: FastifyRequest, reply: FastifyReply) {
  const slug = tenantSlugFromHost(request.headers.host ?? '');
  const tenant = slug ? await resolveTenant(pool, slug) : null;
  if (!tenant) reply.code(404).send(apiError('not_found', 'Unknown company'));
  return tenant;
}

/** The linked phone or screen the token names; answers 401 `device_unlinked` once HR unlinks it. */
async function deviceOf(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
  kind: 'phone' | 'screen',
): Promise<Device | null> {
  const token = bearerToken(request.headers.authorization);
  if (!token || !FLOOR_TOKEN.test(token)) {
    reply.code(401).send(apiError('unauthenticated', 'Missing device token'));
    return null;
  }
  const tenant = await tenantOf(pool, request, reply);
  if (!tenant) return null;
  const phone = await withTenant(pool, tenant.id, (tx) =>
    linkedByToken(tx, tenant.id, sha256Hex(token)),
  );
  if (!phone || phone.kind !== kind) {
    reply.code(401).send(apiError('device_unlinked', 'This device was unlinked by the factory'));
    return null;
  }
  bindLog(request, reply, { tenantId: tenant.id });
  return { tenantId: tenant.id, phone };
}

const serverLine = (
  personId: string,
  phoneId: string,
  type: string,
  at: { now: Date; data: Record<string, unknown> },
): NewLine => ({
  id: crypto.randomUUID(),
  personId,
  phoneId,
  source: 'server',
  type,
  at: at.now,
  receivedAt: at.now,
  delayed: false,
  elapsedMs: null,
  bootId: null,
  data: at.data,
});

type PairBody = z.infer<typeof floorPairSchema>;

/** Writes "phone linked" (and "unlinked" for each phone it replaced) in the person's log. */
async function logLink(
  tx: PoolClient,
  tenantId: string,
  linked: PhoneRow,
  why: { body: PairBody; replaced: string[]; now: Date },
) {
  const personId = linked.personId!;
  const { body, now } = why;
  const installs = await installCount(tx, tenantId, personId);
  await insertLines(tx, tenantId, [
    ...why.replaced.map((id) =>
      serverLine(personId, id, 'phone_unlinked', { now, data: { reason: 'replaced' } }),
    ),
    serverLine(personId, linked.id, 'phone_linked', {
      now,
      data: {
        model: body.model ?? null,
        android: body.android ?? null,
        appVersion: body.appVersion ?? null,
        installs,
        replaced: why.replaced.length,
      },
    }),
  ]);
}

/** Turns a pending pair code into a linked device. */
async function linkByCode(
  tx: PoolClient,
  tenantId: string,
  body: PairBody,
  issue: { token: string; now: Date },
) {
  const { now } = issue;
  const pending = await pendingByCode(tx, tenantId, sha256Hex(body.code));
  if (!pending) return { error: 'unknown' as const };
  if (pending.pairExpiresAt && pending.pairExpiresAt < now) return { error: 'expired' as const };
  // The person's old phone is unlinked first: a person has one linked phone at a time.
  const replaced = pending.personId
    ? await unlinkOthers(tx, tenantId, pending.personId, pending.id)
    : [];
  const linked = await linkPending(tx, tenantId, pending.id, {
    tokenHash: sha256Hex(issue.token),
    installId: body.installId,
    model: body.model ?? null,
    android: body.android ?? null,
    appVersion: body.appVersion ?? null,
    screens: body.screens ?? null,
    now,
  });
  if (linked.kind === 'screen') return { linked, person: null, config: null };
  await logLink(tx, tenantId, linked, { body, replaced, now });
  const person = await personOf(tx, tenantId, linked.personId!);
  const config = person ? await phoneConfig(tx, tenantId, person, now) : null;
  return { linked, person, config };
}

function invalidBody(reply: FastifyReply, issues: { path: PropertyKey[] }[]): void {
  void reply.code(422).send(apiError('validation', 'Invalid request', issues[0]?.path.join('.')));
}

async function pair(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const parsed = floorPairSchema.safeParse(request.body);
  if (!parsed.success) return invalidBody(reply, parsed.error.issues);
  const tenant = await tenantOf(pool, request, reply);
  if (!tenant) return;
  const token = newDeviceToken();
  const result = await withTenant(pool, tenant.id, (tx: PoolClient) =>
    linkByCode(tx, tenant.id, parsed.data, { token, now: new Date() }),
  );
  if ('error' in result) {
    if (result.error === 'expired')
      void reply
        .code(410)
        .send(apiError('pair_code_expired', 'This code has run out. Ask for a new one.'));
    else
      void reply
        .code(400)
        .send(apiError('pair_code_unknown', 'This code is wrong or was already used'));
    return;
  }
  void reply.code(201).send({
    deviceToken: token,
    deviceId: result.linked.id,
    kind: result.linked.kind,
    person: result.person ? { id: result.person.id, name: result.person.name } : null,
    config: result.config,
  });
}

async function config(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const device = await deviceOf(pool, request, reply, 'phone');
  if (!device) return;
  const now = new Date();
  const out = await withTenant(pool, device.tenantId, async (tx) => {
    const person = await personOf(tx, device.tenantId, device.phone.personId!);
    return person ? phoneConfig(tx, device.tenantId, person, now) : null;
  });
  if (!out) {
    reply.code(401).send(apiError('device_unlinked', 'This device was unlinked by the factory'));
    return;
  }
  reply.send(out);
}

const KNOWN = new Set<string>(FLOOR_PHONE_EVENTS);

type PhoneEventIn = z.infer<typeof floorEventsSchema>['events'][number];

/** One event from the phone as a log line, or why it was turned away. */
function judge(e: PhoneEventIn, phone: PhoneRow, now: Date): NewLine | string {
  if (!KNOWN.has(e.type)) return 'unknown_type';
  const at = new Date(e.atPhone);
  if (at.getTime() - now.getTime() > FLOOR_FUTURE_MS) return 'bad_time';
  const data = FLOOR_EVENT_DATA[e.type as FloorPhoneEvent].safeParse(e.data ?? {});
  if (!data.success) return 'bad_data';
  return {
    id: e.id,
    personId: phone.personId!,
    phoneId: phone.id,
    source: 'phone',
    type: e.type,
    at,
    receivedAt: now,
    delayed: now.getTime() - at.getTime() > FLOOR_DELAYED_MS,
    elapsedMs: e.elapsedMs ?? null,
    bootId: e.bootId ?? null,
    data: data.data,
  };
}

function sortBatch(events: PhoneEventIn[], phone: PhoneRow, now: Date) {
  const rejected: { id: string; reason: string }[] = [];
  const lines: NewLine[] = [];
  const seen = new Set<string>();
  for (const e of events) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    const out = judge(e, phone, now);
    if (typeof out === 'string') rejected.push({ id: e.id, reason: out });
    else lines.push(out);
  }
  return { lines, rejected };
}

const newest = (lines: NewLine[], type?: string) =>
  lines.filter((l) => !type || l.type === type).sort((a, b) => b.at.getTime() - a.at.getTime())[0];

/**
 * A phone sends a heartbeat just before each upload, so the newest line is "now" on its clock. A clock ahead can't
 * come from waiting in a queue; one behind is judged only on a batch with no backlog of heartbeats. Undefined keeps
 * what was known.
 */
function clockOffset(lines: NewLine[], now: Date): number | null | undefined {
  const last = newest(lines);
  if (!last) return undefined;
  const diff = Math.round((last.at.getTime() - now.getTime()) / 1000);
  const backlog = lines.filter((l) => l.type === 'heartbeat').length > 1;
  const latest = last.type === 'heartbeat' && !backlog;
  if (diff > FLOOR_CLOCK_WARN_S || (diff < -FLOOR_CLOCK_WARN_S && latest)) return diff;
  return Math.abs(diff) <= FLOOR_CLOCK_WARN_S ? null : undefined;
}

/** What the batch's newest heartbeat and phone check say about the phone. */
function phoneFacts(lines: NewLine[], now: Date) {
  const beat = newest(lines, 'heartbeat')?.data ?? {};
  const check = newest(lines, 'phone_check')?.data ?? {};
  return {
    seenAt: now,
    battery: beat.battery as number | undefined,
    charging: beat.charging as boolean | undefined,
    network: beat.network as string | undefined,
    mode: beat.mode as string | undefined,
    clockOffsetS: clockOffset(lines, now),
    android: check.android as string | undefined,
    model: check.model as string | undefined,
    screens: check.screens as number | undefined,
    appVersion: (check.appVersion ?? beat.appVersion) as string | undefined,
  };
}

async function events(pool: Pool, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const parsed = floorEventsSchema.safeParse(request.body);
  if (!parsed.success) return invalidBody(reply, parsed.error.issues);
  const device = await deviceOf(pool, request, reply, 'phone');
  if (!device) return;
  const { tenantId, phone } = device;
  const now = new Date();
  const { lines, rejected } = sortBatch(parsed.data.events, phone, now);
  const out = await withTenant(pool, tenantId, async (tx) => {
    const added = await insertLines(tx, tenantId, lines);
    await touchPhone(tx, tenantId, phone.id, phoneFacts(lines, now));
    return { added: added.size, version: await currentConfigVersion(tx, tenantId) };
  });
  void reply.send({
    accepted: out.added,
    duplicates: lines.length - out.added,
    rejected,
    configVersion: out.version,
    serverTime: now.toISOString(),
  });
}

async function screenCodes(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const device = await deviceOf(pool, request, reply, 'screen');
  if (!device) return;
  const now = new Date();
  const [key] = await withTenant(pool, device.tenantId, async (tx) => {
    await touchPhone(tx, device.tenantId, device.phone.id, {
      seenAt: now,
      clockOffsetS: undefined,
    });
    return keysOf(tx, device.tenantId);
  });
  const window = windowAt(now.getTime());
  const into = Math.floor(now.getTime() / 1000) % CODE_WINDOW_SECONDS;
  reply.header('cache-control', 'no-store').send({
    label: device.phone.label ?? '',
    entry: gateCode(key!.secret, 'entry', window),
    break: gateCode(key!.secret, 'break', window),
    exit: gateCode(key!.secret, 'exit', window),
    changesIn: CODE_WINDOW_SECONDS - into,
    serverTime: now.toISOString(),
  });
}

export function registerPhoneRoutes(app: FastifyInstance, config_: AppConfig): void {
  const { pool } = config_;
  const phoneCap = publicRouteCap(config_, PHONE_PER_MINUTE);
  app.post(
    `${P}/phone/pair`,
    {
      config: {
        ...publicRouteCap(config_, PAIR_PER_MINUTE),
        ...contract({ body: floorPairSchema }).config,
      },
    },
    (request, reply) => pair(pool, request, reply),
  );
  app.get(`${P}/phone/config`, { config: phoneCap }, (request, reply) =>
    config(pool, request, reply),
  );
  app.post(
    `${P}/phone/events`,
    {
      bodyLimit: 1_048_576,
      config: { ...phoneCap, ...contract({ body: floorEventsSchema }).config },
    },
    (request, reply) => events(pool, request, reply),
  );
  app.get(`${P}/screen/codes`, { config: phoneCap }, (request, reply) =>
    screenCodes(pool, request, reply),
  );
}
