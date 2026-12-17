import { hash } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Message, MessagesReply, ThreadSummary, ThreadsReply } from '@uptimo/shared';
import { buildApp } from '../src/app.js';
import { withTenant } from '../src/kernel/index.js';
import { openStreams, Outbox } from '../src/modules/conversation/live.js';
import { pushNewMessage, PUSH_WINDOW_MS } from '../src/modules/conversation/push.js';
import { startTestDb, type TestDb } from './harness.js';

/**
 * Rooms and direct chats end to end (ADR 0125), against a real database: who can read what, send-once on retry,
 * read ticks, unread counts, edit and withdraw, mentions, members, mute, and the plant wall.
 */
type App = Awaited<ReturnType<typeof buildApp>>;

const PASSWORD = 'correct-horse-battery';
const uuid = (tenant: number, n: number) =>
  `${tenant}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const PLANT = uuid(1, 1);
const PLANT_B = uuid(2, 1);
const P = '/api/v1/conversation';
const WHO = {
  admin: uuid(1, 20),
  tech: uuid(1, 21),
  op: uuid(1, 22),
  sup: uuid(1, 23),
  head: uuid(1, 24),
  board: uuid(1, 25),
} as const;
type Who = keyof typeof WHO | 'bob';

let db: TestDb;
let app: App;
const tokens: Partial<Record<Who, string>> = {};

function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, who: Who, payload?: object) {
  return app.inject({
    method,
    url,
    headers: {
      host: `${who === 'bob' ? 'plant-two' : 'cosmos'}.localhost`,
      authorization: `Bearer ${tokens[who]}`,
      ...(payload ? { 'content-type': 'application/json' } : {}),
    },
    ...(payload ? { payload } : {}),
  });
}

async function seed(): Promise<void> {
  const passwordHash = await hash(PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
  await db.admin.query(
    "INSERT INTO tenant (id, slug, name, time_zone) VALUES ($1, 'cosmos', 'Cosmos', 'Asia/Kolkata'), ($2, 'plant-two', 'Plant Two', 'Asia/Kolkata')",
    [PLANT, PLANT_B],
  );
  const people: [string, string, string, string, string][] = [
    [WHO.admin, PLANT, 'Person Admin', 'admin', 'admin'],
    [WHO.tech, PLANT, 'Person Tech', 'tech', 'technician'],
    [WHO.op, PLANT, 'Person Operator', 'op', 'operator'],
    [WHO.sup, PLANT, 'Person Supervisor', 'sup', 'supervisor'],
    [WHO.head, PLANT, 'Person Head', 'head', 'head'],
    [WHO.board, PLANT, 'Board Screen', 'board', 'board'],
    [uuid(2, 20), PLANT_B, 'Bob', 'bob', 'admin'],
  ];
  for (const [id, tenantId, name, username, role] of people) {
    await db.admin.query(
      "INSERT INTO person (id, tenant_id, name, team) VALUES ($1, $2, $3, 'maintenance')",
      [id, tenantId, name],
    );
    await db.admin.query(
      'INSERT INTO login (tenant_id, person_id, username, password_hash, role, shared) VALUES ($1, $2, $3, $4, $5, false)',
      [tenantId, id, username, passwordHash, role],
    );
  }
  app = await buildApp({ pool: db.app, logger: false, rateLimitMax: 100000 });
  for (const [, , , username] of people) {
    const host = `${username === 'bob' ? 'plant-two' : 'cosmos'}.localhost`;
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { host, 'content-type': 'application/json' },
      payload: { username, password: PASSWORD },
    });
    expect(res.statusCode, res.body).toBe(200);
    tokens[username as Who] = res.json().token as string;
  }
}

beforeAll(async () => {
  db = await startTestDb();
  await seed();
}, 240_000);

afterAll(async () => {
  await app?.close();
  await db?.stop();
});

let room: ThreadSummary;
const say = async (
  who: Who,
  thread: string,
  body: string,
  more: { key: string; mentions?: string[] },
) =>
  call('POST', `${P}/threads/${thread}/messages`, who, {
    body,
    clientKey: more.key,
    ...(more.mentions ? { mentions: more.mentions } : {}),
  });
const read = async (who: Who, thread: string) => {
  const res = await call('GET', `${P}/threads/${thread}/messages`, who);
  expect(res.statusCode, res.body).toBe(200);
  return res.json() as MessagesReply;
};
const chats = async (who: Who) => (await call('GET', `${P}/threads`, who)).json() as ThreadsReply;

describe('rooms', () => {
  it('only an admin makes one; a technician cannot', async () => {
    const refused = await call('POST', `${P}/rooms`, 'tech', {
      title: 'Night shift',
      memberIds: [],
    });
    expect(refused.statusCode).toBe(403);
    const made = await call('POST', `${P}/rooms`, 'admin', {
      title: 'Press shop',
      memberIds: [WHO.tech, WHO.op],
    });
    expect(made.statusCode, made.body).toBe(200);
    room = made.json();
    expect(room).toMatchObject({ kind: 'room', title: 'Press shop', unread: 0 });
    expect((await chats('admin')).canCreateRoom).toBe(true);
    expect((await chats('tech')).canCreateRoom).toBe(false);
  });

  it('stores a retried message once, counts it unread for the others, and ticks when read', async () => {
    const first = await say('tech', room.id, 'Coolant pump noisy on line 2', { key: 'k-1' });
    expect(first.statusCode, first.body).toBe(200);
    const again = await say('tech', room.id, 'Coolant pump noisy on line 2', { key: 'k-1' });
    expect(again.json().id).toBe(first.json().id);
    expect((await read('tech', room.id)).messages).toHaveLength(1);
    expect(first.json()).toMatchObject({ readBy: 0, recipients: 2, authorName: 'Person Tech' });

    const opList = await chats('op');
    expect(opList.threads.find((t) => t.id === room.id)).toMatchObject({
      unread: 1,
      lastBody: 'Coolant pump noisy on line 2',
    });
    expect((await chats('tech')).threads.find((t) => t.id === room.id)?.unread).toBe(0);

    const seen = await call('PUT', `${P}/threads/${room.id}/read`, 'op', { seq: 1 });
    expect(seen.json().unread).toBe(0);
    expect((await read('tech', room.id)).messages[0]).toMatchObject({ readBy: 1, recipients: 2 });
  });

  it('is invisible to someone not in it, and to another plant', async () => {
    expect((await call('GET', `${P}/threads/${room.id}/messages`, 'sup')).statusCode).toBe(404);
    expect((await say('sup', room.id, 'hello', { key: 'k-sup' })).statusCode).toBe(404);
    expect((await call('GET', `${P}/threads/${room.id}/messages`, 'bob')).statusCode).toBe(404);
    expect((await chats('sup')).threads.map((t) => t.id)).not.toContain(room.id);
  });

  it('lets only an admin change who is in it, and a newcomer sees only what came after', async () => {
    expect(
      (await call('POST', `${P}/threads/${room.id}/members`, 'tech', { personId: WHO.sup }))
        .statusCode,
    ).toBe(403);
    const added = await call('POST', `${P}/threads/${room.id}/members`, 'admin', {
      personId: WHO.sup,
    });
    expect(added.statusCode, added.body).toBe(200);
    expect(added.json().members.map((m: { personId: string }) => m.personId)).toContain(WHO.sup);
    expect((await read('sup', room.id)).messages).toHaveLength(0);
    await say('op', room.id, 'Fitter on the way', { key: 'k-2' });
    expect((await read('sup', room.id)).messages.map((m) => m.body)).toEqual(['Fitter on the way']);

    const removed = await call('DELETE', `${P}/threads/${room.id}/members/${WHO.sup}`, 'admin');
    expect(removed.statusCode).toBe(200);
    expect((await call('GET', `${P}/threads/${room.id}/messages`, 'sup')).statusCode).toBe(404);
  });

  it('takes mentions only of people in the chat', async () => {
    expect(
      (await say('tech', room.id, '@Head see this', { key: 'k-3', mentions: [WHO.head] }))
        .statusCode,
    ).toBe(422);
    const ok = await say('tech', room.id, '@Operator see this', { key: 'k-4', mentions: [WHO.op] });
    expect(ok.json().mentions).toEqual([WHO.op]);
  });

  it('mutes per person', async () => {
    const muted = await call('PUT', `${P}/threads/${room.id}/mute`, 'op', { muted: true });
    expect(muted.json().muted).toBe(true);
    expect((await chats('tech')).threads.find((t) => t.id === room.id)?.muted).toBe(false);
  });
});

describe('edit and withdraw', () => {
  let message: Message;
  it('lets the author edit, marked edited; nobody else', async () => {
    message = (await say('tech', room.id, 'Pump 3', { key: 'k-5' })).json();
    expect(
      (await call('PUT', `${P}/threads/${room.id}/messages/${message.id}`, 'op', { body: 'x' }))
        .statusCode,
    ).toBe(403);
    const edited = await call('PUT', `${P}/threads/${room.id}/messages/${message.id}`, 'tech', {
      body: 'Pump 4',
    });
    expect(edited.json()).toMatchObject({ body: 'Pump 4', edited: true });
  });

  it('withdraws: the row stays, the text goes; an admin can withdraw anyone', async () => {
    expect(
      (await call('DELETE', `${P}/threads/${room.id}/messages/${message.id}`, 'op')).statusCode,
    ).toBe(403);
    const gone = await call('DELETE', `${P}/threads/${room.id}/messages/${message.id}`, 'tech');
    expect(gone.json()).toMatchObject({ body: null, deleted: true, mentions: [] });
    const other = (await say('op', room.id, 'oops', { key: 'k-6' })).json() as Message;
    const byAdmin = await call('DELETE', `${P}/threads/${room.id}/messages/${other.id}`, 'admin');
    expect(byAdmin.json().deleted).toBe(true);
    const audit = await db.admin.query(
      "SELECT after FROM audit_log WHERE action = 'conversation.withdraw' AND entity_id = $1",
      [room.id],
    );
    expect(audit.rows).toHaveLength(2);
    expect(JSON.stringify(audit.rows)).not.toContain('oops');
  });
});

describe('direct chats', () => {
  it('are one per pair, titled with the other person, private to the two', async () => {
    const a = await call('PUT', `${P}/direct/${WHO.sup}`, 'tech');
    expect(a.statusCode, a.body).toBe(200);
    expect(a.json()).toMatchObject({ kind: 'direct', title: 'Person Supervisor' });
    const b = await call('PUT', `${P}/direct/${WHO.tech}`, 'sup');
    expect(b.json()).toMatchObject({ id: a.json().id, title: 'Person Tech' });
    await say('tech', a.json().id, 'Can you sign off 4411?', { key: 'd-1' });
    expect((await chats('sup')).threads.find((t) => t.id === a.json().id)?.unread).toBe(1);
    expect((await call('GET', `${P}/threads/${a.json().id}/messages`, 'head')).statusCode).toBe(
      404,
    );
    // ADR 0156: a member sees who is in any chat (direct chats need it for "Online"); an outsider still gets 404.
    const two = await call('GET', `${P}/threads/${a.json().id}/members`, 'tech');
    expect(two.statusCode).toBe(200);
    expect(two.json().members).toHaveLength(2);
    expect((await call('GET', `${P}/threads/${a.json().id}/members`, 'head')).statusCode).toBe(404);
  });

  it('cannot be with yourself or with someone of another plant', async () => {
    expect((await call('PUT', `${P}/direct/${WHO.tech}`, 'tech')).statusCode).toBe(422);
    expect((await call('PUT', `${P}/direct/${uuid(2, 20)}`, 'tech')).statusCode).toBe(404);
  });
});

describe('who may chat at all', () => {
  it('refuses the TV board login and a bad id', async () => {
    expect((await call('GET', `${P}/threads`, 'board')).statusCode).toBe(403);
    expect((await call('GET', `${P}/threads/not-a-uuid/messages`, 'tech')).statusCode).toBe(404);
  });

  it('lists people to start a chat with, never yourself', async () => {
    const people = (await call('GET', `${P}/people`, 'tech')).json().people as { id: string }[];
    expect(people.map((p) => p.id)).toContain(WHO.sup);
    expect(people.map((p) => p.id)).not.toContain(WHO.tech);
  });
});

describe('photos and documents', () => {
  const PNG = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(64, 1),
  ]);
  const upload = (who: Who, thread: string, bytes: Buffer, file: { key: string; name?: string }) =>
    app.inject({
      method: 'POST',
      url: `${P}/threads/${thread}/files?clientKey=${file.key}`,
      headers: {
        host: 'cosmos.localhost',
        authorization: `Bearer ${tokens[who]}`,
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent(file.name ?? 'pump.png'),
      },
      payload: bytes,
    });
  const fetchFile = (who: Who, thread: string, fileId: string) =>
    call('GET', `${P}/threads/${thread}/files/${fileId}`, who);

  it('sends a photo once, shows it to members, and serves its bytes only to them', async () => {
    const sent = await upload('tech', room.id, PNG, { key: 'f-1' });
    expect(sent.statusCode, sent.body).toBe(200);
    const again = await upload('tech', room.id, PNG, { key: 'f-1' });
    expect(again.json().id).toBe(sent.json().id);
    const message = sent.json() as Message;
    expect(message).toMatchObject({
      body: null,
      files: [{ kind: 'photo', mime: 'image/png', name: 'pump.png', size: PNG.length }],
    });
    const fileId = message.files[0]?.id as string;
    const got = await fetchFile('op', room.id, fileId);
    expect(got.statusCode).toBe(200);
    expect(got.headers['content-type']).toBe('image/png');
    expect(got.headers['x-content-type-options']).toBe('nosniff');
    expect(got.rawPayload.equals(PNG)).toBe(true);
    expect((await fetchFile('sup', room.id, fileId)).statusCode).toBe(404);
    expect((await read('op', room.id)).messages.at(-1)?.files).toHaveLength(1);
  });

  it('judges a file by its bytes: refuses a renamed program, a macro file and an empty body', async () => {
    const exe = await upload('tech', room.id, Buffer.from('MZ\x90\x00 not a photo'), {
      key: 'f-2',
      name: 'photo.jpg',
    });
    expect(exe.statusCode).toBe(422);
    const macro = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('[Content_Types].xml word/ vbaProject.bin'),
    ]);
    expect(
      (await upload('tech', room.id, macro, { key: 'f-3', name: 'notes.docm' })).statusCode,
    ).toBe(422);
    expect((await upload('tech', room.id, Buffer.alloc(0), { key: 'f-4' })).statusCode).toBe(422);
    const pdf = await upload('tech', room.id, Buffer.from('%PDF-1.7 manual'), {
      key: 'f-5',
      name: 'manual.pdf',
    });
    expect(pdf.json().files[0]).toMatchObject({ kind: 'document', mime: 'application/pdf' });
    const doc = await fetchFile('op', room.id, pdf.json().files[0].id as string);
    expect(doc.headers['content-disposition']).toContain('attachment');
  });

  it('withdrawing takes the file with it', async () => {
    const sent = (await upload('tech', room.id, PNG, { key: 'f-6' })).json() as Message;
    await call('DELETE', `${P}/threads/${room.id}/messages/${sent.id}`, 'tech');
    expect((await fetchFile('op', room.id, sent.files[0]?.id as string)).statusCode).toBe(404);
    const row = await db.admin.query('SELECT content, name FROM file WHERE message_id = $1', [
      sent.id,
    ]);
    expect(row.rows[0]).toEqual({ content: null, name: null });
  });
});

describe('announcement rooms (ADR 0127)', () => {
  it('lets only the room admins post, and an admin switch it either way', async () => {
    const made = await call('POST', `${P}/rooms`, 'admin', {
      title: 'Notices',
      memberIds: [WHO.tech],
      announce: true,
    });
    expect(made.json()).toMatchObject({ announce: true });
    const notices = made.json() as ThreadSummary;
    expect((await say('admin', notices.id, 'Shutdown on Sunday', { key: 'a-1' })).statusCode).toBe(
      200,
    );
    expect((await say('tech', notices.id, 'Noted', { key: 'a-2' })).statusCode).toBe(403);
    expect((await read('tech', notices.id)).thread.canPost).toBe(false);
    expect((await read('admin', notices.id)).thread.canPost).toBe(true);
    const refused = await call('PUT', `${P}/threads/${notices.id}/announce`, 'tech', {
      announce: false,
    });
    expect(refused.statusCode).toBe(403);
    const opened = await call('PUT', `${P}/threads/${notices.id}/announce`, 'admin', {
      announce: false,
    });
    expect(opened.json()).toMatchObject({ announce: false });
    expect((await say('tech', notices.id, 'Noted', { key: 'a-3' })).statusCode).toBe(200);
  });

  it('cannot make a direct chat one', async () => {
    const direct = (await call('PUT', `${P}/direct/${WHO.op}`, 'admin')).json() as ThreadSummary;
    const res = await call('PUT', `${P}/threads/${direct.id}/announce`, 'admin', {
      announce: true,
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('live stream and delivered ticks (ADR 0128)', () => {
  it('tells an open stream which chat changed, never its text, and forgets it when closed', async () => {
    const url = await app.listen({ port: 0, host: '127.0.0.1' });
    const stop = new AbortController();
    const res = await fetch(`${url}${P}/stream`, {
      headers: { host: 'cosmos.localhost', authorization: `Bearer ${tokens.op}` },
      signal: stop.signal,
    });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let seen = '';
    await say('tech', room.id, 'Secret words stay off the stream', { key: 's-1' });
    while (!seen.includes('"kind":"message"')) seen += decoder.decode((await reader.read()).value);
    expect(seen).toContain(`"threadId":"${room.id}"`);
    expect(seen).not.toContain('Secret words');
    expect(openStreams()).toBeGreaterThan(0);
    stop.abort();
    await expect.poll(() => openStreams()).toBe(0);
  });

  it('moves a message to delivered when the other phones have received it', async () => {
    const sent = (await say('admin', room.id, 'Delivered check', { key: 'd-1' })).json() as Message;
    expect(sent.deliveredTo).toBe(0);
    const moved = await call('PUT', `${P}/delivered`, 'tech', {});
    expect(moved.json().chats).toBeGreaterThan(0);
    await call('PUT', `${P}/delivered`, 'op', {});
    const after = (await read('admin', room.id)).messages.find((m) => m.id === sent.id);
    expect(after).toMatchObject({ deliveredTo: 2, readBy: 0, recipients: 2 });
  });

  it('refuses the stream to the TV board', async () => {
    expect((await call('GET', `${P}/stream`, 'board')).statusCode).toBe(403);
  });
});

describe('typing and online (ADR 0129)', () => {
  /** The stream needs a real socket; the earlier stream test may have opened one already. */
  async function base(): Promise<string> {
    const at = app.server.address();
    if (at && typeof at === 'object') return `http://127.0.0.1:${at.port}`;
    return app.listen({ port: 0, host: '127.0.0.1' });
  }
  async function openStream(who: Who, stop: AbortController) {
    const res = await fetch(`${await base()}${P}/stream`, {
      headers: { host: 'cosmos.localhost', authorization: `Bearer ${tokens[who]}` },
      signal: stop.signal,
    });
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let seen = '';
    return async (until: string) => {
      while (!seen.includes(until)) seen += decoder.decode((await reader.read()).value);
      return seen;
    };
  }
  const online = async (who: Who) =>
    ((await call('GET', `${P}/online`, who)).json() as { people: string[] }).people;

  it('tells the other members who is typing, stores nothing, and refuses a stranger', async () => {
    const stop = new AbortController();
    const until = await openStream('op', stop);
    const typed = await call('PUT', `${P}/threads/${room.id}/typing`, 'tech', {});
    expect(typed.statusCode).toBe(200);
    expect(typed.json()).toEqual({ told: 2 });
    const seen = await until('"kind":"typing"');
    expect(seen).toContain(`"personId":"${WHO.tech}"`);
    expect(seen).toContain(`"threadId":"${room.id}"`);
    const stranger = await call('PUT', `${P}/threads/${room.id}/typing`, 'sup', {});
    expect(stranger.statusCode).toBe(404);
    stop.abort();
    await expect.poll(() => openStreams()).toBe(0);
  });

  it('shows a person online while their Chat is open, and not after', async () => {
    expect(await online('tech')).not.toContain(WHO.op);
    const stop = new AbortController();
    await openStream('op', stop);
    await expect.poll(() => online('tech')).toContain(WHO.op);
    stop.abort();
    await expect.poll(() => online('tech')).not.toContain(WHO.op);
  });

  it('refuses typing and the online list to the TV board', async () => {
    expect((await call('GET', `${P}/online`, 'board')).statusCode).toBe(403);
    expect((await call('PUT', `${P}/threads/${room.id}/typing`, 'board', {})).statusCode).toBe(403);
  });
});

describe('phone push for new messages (ADR 0155)', () => {
  let pushRoom: ThreadSummary;
  const pushedTo = async (threadId: string) =>
    (
      await db.admin.query<{ person_id: string }>(
        "SELECT person_id FROM notification WHERE kind = 'chat.message' AND dedupe_key LIKE $1 ORDER BY person_id",
        [`chat:${threadId}:%`],
      )
    ).rows.map((r) => r.person_id);
  const pushAt = (now: Date) =>
    withTenant(db.app, PLANT, (tx) =>
      pushNewMessage(
        tx,
        {
          tenantId: PLANT,
          loginId: WHO.admin,
          personId: WHO.admin,
          isAdmin: true,
          canManage: true,
          outbox: new Outbox(PLANT),
        },
        pushRoom.id,
        { now },
      ),
    );

  it('tells the other members, never the sender, and skips who muted the chat unless mentioned', async () => {
    const made = await call('POST', `${P}/rooms`, 'admin', {
      title: 'Push check',
      memberIds: [WHO.tech, WHO.op],
    });
    pushRoom = made.json();
    await call('PUT', `${P}/threads/${pushRoom.id}/mute`, 'op', { muted: true });
    await say('admin', pushRoom.id, 'First words', { key: 'p-1' });
    expect(await pushedTo(pushRoom.id)).toEqual([WHO.tech]);
    await say('admin', pushRoom.id, 'Second, for the operator', {
      key: 'p-2',
      mentions: [WHO.op],
    });
    expect(await pushedTo(pushRoom.id)).toContain(WHO.op);
    const words = await db.admin.query(
      "SELECT count(*)::int AS n FROM notification WHERE kind = 'chat.message' AND dedupe_key LIKE '%words%'",
    );
    expect(words.rows[0].n).toBe(0);
  });

  it('sends one push per chat per person in a window, however many messages arrive', async () => {
    const start = new Date(Math.ceil(Date.now() / PUSH_WINDOW_MS + 10) * PUSH_WINDOW_MS);
    expect(await pushAt(start)).toBe(1);
    expect(await pushAt(new Date(start.getTime() + 1_000))).toBe(0);
    expect(await pushAt(new Date(start.getTime() + PUSH_WINDOW_MS))).toBe(1);
  });

  it('does not push to someone whose Chat is open: the live stream tells them', async () => {
    const url = await (async () => {
      const at = app.server.address();
      if (at && typeof at === 'object') return `http://127.0.0.1:${at.port}`;
      return app.listen({ port: 0, host: '127.0.0.1' });
    })();
    const stop = new AbortController();
    const res = await fetch(`${url}${P}/stream`, {
      headers: { host: 'cosmos.localhost', authorization: `Bearer ${tokens.tech}` },
      signal: stop.signal,
    });
    expect(res.status).toBe(200);
    const later = new Date(Math.ceil(Date.now() / PUSH_WINDOW_MS + 100) * PUSH_WINDOW_MS);
    expect(await pushAt(later)).toBe(0);
    stop.abort();
    await expect.poll(() => openStreams()).toBe(0);
  });
});

describe('ticket and machine chats (ADR 0156)', () => {
  const MACHINE = uuid(1, 900);
  const TICKET = uuid(1, 901);
  beforeAll(async () => {
    await db.admin.query(
      "INSERT INTO machine (id, tenant_id, code, criticality) VALUES ($1, $2, 'CNC-77', 'A')",
      [MACHINE, PLANT],
    );
    await db.admin.query(
      `INSERT INTO ticket (id, tenant_id, ref, kind, status, problem, reported_at, severity)
       VALUES ($1, $2, 'WR-777', 'stopped', 'open', 'Spindle noise', now(), 'S1')`,
      [TICKET, PLANT],
    );
  });
  const work = (who: Who, kind: 'ticket' | 'machine', id: string) =>
    call('PUT', `${P}/work/${kind}/${id}`, who, {});

  it('is one chat per machine, titled with its code, that anyone who opens it joins', async () => {
    const a = await work('tech', 'machine', MACHINE);
    expect(a.statusCode, a.body).toBe(200);
    expect(a.json()).toMatchObject({ kind: 'machine', title: 'CNC-77', workId: MACHINE });
    await say('tech', a.json().id, 'Coolant low on CNC-77', { key: 'w-1' });
    const b = await work('op', 'machine', MACHINE);
    expect(b.json().id).toBe(a.json().id);
    const seen = await read('op', a.json().id);
    expect(seen.messages.map((m) => m.body)).toContain('Coolant low on CNC-77');
    expect((await chats('op')).threads.map((t) => t.id)).toContain(a.json().id);
  });

  it('titles a ticket chat with its reference; a mention pulls a person in', async () => {
    const t = await work('tech', 'ticket', TICKET);
    expect(t.json()).toMatchObject({ kind: 'ticket', title: 'WR-777', workId: TICKET });
    expect((await call('GET', `${P}/threads/${t.json().id}/messages`, 'head')).statusCode).toBe(
      404,
    );
    const sent = await say('tech', t.json().id, 'Need a hand, @Person Head', {
      key: 'w-2',
      mentions: [WHO.head],
    });
    expect(sent.statusCode, sent.body).toBe(200);
    expect((await read('head', t.json().id)).messages.at(-1)?.body).toContain('Need a hand');
  });

  it('refuses an unknown or another plant’s ticket, and the TV board', async () => {
    expect((await work('tech', 'ticket', uuid(1, 999))).statusCode).toBe(404);
    expect((await work('bob', 'machine', MACHINE)).statusCode).toBe(404);
    expect((await work('board', 'machine', MACHINE)).statusCode).toBe(403);
  });
});

describe('ticket events in the ticket chat (ADR 0160)', () => {
  // One open breakdown per machine, so each raise takes its own machine.
  const MACHINES = [uuid(1, 910), uuid(1, 911), uuid(1, 912), uuid(1, 913), uuid(1, 914)];
  beforeAll(async () => {
    for (const [n, id] of MACHINES.entries())
      await db.admin.query(
        "INSERT INTO machine (id, tenant_id, code, criticality) VALUES ($1, $2, $3, 'A')",
        [id, PLANT, `VMC-1${n}`],
      );
  });
  const raise = async () => {
    const res = await command('op', '/api/v1/tickets', {
      machineId: MACHINES.shift(),
      problem: 'Oil leak',
    });
    expect(res.statusCode, res.body).toBe(201);
    return res.json().ticket.id as string;
  };
  let key = 0;
  const command = (who: Who, url: string, payload: object) =>
    app.inject({
      method: 'POST',
      url,
      headers: {
        host: 'cosmos.localhost',
        authorization: `Bearer ${tokens[who]}`,
        'content-type': 'application/json',
        'idempotency-key': `chat-ev-${++key}`,
      },
      payload,
    });
  const lines = (m: MessagesReply) => m.messages.filter((x) => x.kind === 'system');

  it('writes the events so far when the chat is first opened, then each new one, once', async () => {
    const ticket = await raise();
    const chat = await call('PUT', `${P}/work/ticket/${ticket}`, 'tech', {});
    expect(chat.statusCode, chat.body).toBe(200);
    expect(chat.json().ticket).toEqual({
      kind: 'stopped',
      status: 'open',
      running: false,
      onIt: [],
      assignedTo: null,
    });
    const first = lines(await read('tech', chat.json().id));
    expect(first.map((m) => m.event)).toEqual(['down']);
    expect(first[0]).toMatchObject({ authorName: 'Person Operator', body: 'Oil leak' });

    const started = await command('tech', `/api/v1/tickets/${ticket}/start`, {
      personId: WHO.tech,
    });
    expect(started.statusCode, started.body).toBe(200);
    await call('PUT', `${P}/work/ticket/${ticket}`, 'tech', {});
    const after = await read('tech', chat.json().id);
    expect(lines(after).map((m) => m.event)).toEqual(['down', 'start']);
    expect(after.thread.ticket?.status).toBe('working');
  });

  it("lets a supervisor ask someone to take the ticket, which starts nobody's work (ADR 0162)", async () => {
    const ticket = await raise();
    const chat = (
      await call('PUT', `${P}/work/ticket/${ticket}`, 'sup', {})
    ).json() as ThreadSummary;
    const refused = await command('tech', `/api/v1/tickets/${ticket}/assign`, {
      toPersonId: WHO.op,
    });
    expect(refused.statusCode).toBe(403);
    const unknown = await command('sup', `/api/v1/tickets/${ticket}/assign`, {
      toPersonId: uuid(1, 777),
    });
    expect(unknown.statusCode).toBe(422);
    const asked = await command('sup', `/api/v1/tickets/${ticket}/assign`, {
      toPersonId: WHO.tech,
    });
    expect(asked.statusCode, asked.body).toBe(200);
    expect(asked.json().ticket.status).toBe('open');
    const again = await command('sup', `/api/v1/tickets/${ticket}/assign`, {
      toPersonId: WHO.tech,
    });
    expect(again.statusCode).toBe(409);

    // The person asked is now in the chat, sees who asked them, and is not on the ticket yet.
    const seen = await read('tech', chat.id);
    expect(seen.thread.ticket).toMatchObject({ assignedTo: WHO.tech, onIt: [] });
    const line = lines(seen).find((m) => m.event === 'assign');
    expect(line).toMatchObject({ authorName: 'Person Supervisor', eventPersonId: WHO.tech });
    const told = await db.admin.query(
      "SELECT person_id FROM notification WHERE ticket_id = $1 AND kind = 'ticket.assigned'",
      [ticket],
    );
    expect(told.rows.map((r) => r.person_id)).toEqual([WHO.tech]);
    const events = (await call('GET', `/api/v1/tickets/${ticket}`, 'sup')).json().events as {
      type: string;
      toPersonId?: string | null;
    }[];
    expect(events.find((e) => e.type === 'assign')?.toPersonId).toBe(WHO.tech);
  });

  it('names someone not yet in the chat, who joins it and then shows as on the ticket once they take it (ADR 0161)', async () => {
    const ticket = await raise();
    const chat = (
      await call('PUT', `${P}/work/ticket/${ticket}`, 'op', {})
    ).json() as ThreadSummary;
    await say('op', chat.id, '@Person Tech can you look', { key: 'ev-at', mentions: [WHO.tech] });
    const listed = (await chats('tech')).threads.find((t) => t.id === chat.id);
    expect(listed?.ticket).toMatchObject({ status: 'open', onIt: [] });
    await command('tech', `/api/v1/tickets/${ticket}/start`, { personId: WHO.tech });
    const after = (await read('tech', chat.id)).thread.ticket;
    expect(after).toMatchObject({ status: 'working', onIt: [WHO.tech] });
  });

  it('never counts an event as unread or as the last message, and writes nothing for an unopened ticket', async () => {
    const ticket = await raise();
    const chat = (
      await call('PUT', `${P}/work/ticket/${ticket}`, 'op', {})
    ).json() as ThreadSummary;
    await call('PUT', `${P}/work/ticket/${ticket}`, 'tech', {});
    await say('op', chat.id, 'Leak is near the pump', { key: 'ev-1' });
    await command('tech', `/api/v1/tickets/${ticket}/start`, { personId: WHO.tech });
    const row = (await chats('sup')).threads.find((t) => t.id === chat.id);
    expect(row).toBeUndefined();
    const mine = (await chats('tech')).threads.find((t) => t.id === chat.id);
    expect(mine).toMatchObject({ unread: 1, lastBody: 'Leak is near the pump' });
    // The start came through the ticket listener: nobody opened the chat again.
    expect(lines(await read('tech', chat.id)).map((m) => m.event)).toEqual(['down', 'start']);

    const quiet = await raise();
    const none = await db.admin.query(
      'SELECT count(*)::int AS n FROM message m JOIN thread t ON t.id = m.thread_id WHERE t.ticket_id = $1',
      [quiet],
    );
    expect(none.rows[0].n).toBe(0);
  });
});
