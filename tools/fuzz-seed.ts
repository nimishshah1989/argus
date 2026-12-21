/**
 * Gives the fuzzer one of each thing a fresh demo plant has none of (ADR 0255): a dashboard of the signed-in login, a
 * roster entry, an open emergency, and a chat room with a member and a file. `pnpm fuzz:config` reads ids from the
 * database before the run, so without these every call that names one answers 404 and the 2xx share drops.
 * Everything goes through the API, so the rows are the ones a person would make. Local servers only.
 *
 *   pnpm fuzz:seed <base url> <host header> <username> <password>
 */
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';

const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
/** The smallest real PNG: chat uploads keep only bytes whose type the first bytes prove. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

type Call = (method: string, path: string, body?: unknown) => Promise<Record<string, unknown>>;

export function caller(base: string, host: string, token?: string): Call {
  if (!LOCAL.has(new URL(base).hostname))
    throw new Error(`Fuzz seeding runs only on a local server, not ${base}`);
  return (method, path, body) =>
    new Promise((resolve, reject) => {
      const bytes = Buffer.isBuffer(body);
      const payload =
        body === undefined ? undefined : bytes ? body : Buffer.from(JSON.stringify(body));
      // node:http, not fetch: fetch drops the Host header, and the plant is picked by it.
      const req = request(
        new URL(path, base),
        {
          method,
          headers: {
            host,
            ...(token ? { authorization: `Bearer ${token}` } : {}),
            ...(payload
              ? { 'content-type': bytes ? 'application/octet-stream' : 'application/json' }
              : {}),
            ...(bytes ? { 'x-file-name': 'fuzz.png' } : {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            const status = res.statusCode ?? 0;
            if (status < 200 || status > 299) {
              reject(
                Object.assign(
                  new Error(`${method} ${path} answered ${status}: ${text.slice(0, 200)}`),
                  { status },
                ),
              );
            } else resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
          });
        },
      );
      req.on('error', reject);
      req.end(payload);
    });
}

function idOf(value: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const inner = value[key];
    if (typeof inner === 'string') return inner;
    if (inner && typeof inner === 'object' && typeof (inner as { id?: unknown }).id === 'string') {
      return (inner as { id: string }).id;
    }
  }
  throw new Error(`No id in ${JSON.stringify(value).slice(0, 200)}`);
}

export async function seed(
  base: string,
  host: string,
  username: string,
  password: string,
): Promise<string[]> {
  const login = await caller(base, host)('POST', '/api/v1/auth/login', { username, password });
  const call = caller(base, host, String(login.token));
  const me = (await call('GET', '/api/v1/auth/me')).user as { actingPersonId: string };
  const person = me.actingPersonId;
  const done: string[] = [];

  /** A re-run on a plant already seeded meets 409 (already there, or a cap reached): keep what is there. */
  const step = async (name: string, work: () => Promise<unknown>) => {
    try {
      await work();
      done.push(name);
    } catch (error) {
      if ((error as { status?: number }).status !== 409) throw error;
      done.push(`${name} (already there)`);
    }
  };

  await step('dashboard', () =>
    call('POST', '/api/v1/dashboards', { name: 'Fuzz board', items: [] }),
  );

  const shifts = (await call('GET', '/api/v1/shifts')).items as { id: string; active: boolean }[];
  const shift = shifts.find((s) => s.active) ?? shifts[0];
  if (shift) {
    const date = new Date().toISOString().slice(0, 10);
    await step('roster entry', () =>
      call('POST', '/api/v1/roster', { date, shiftId: shift.id, personId: person, level: 'L1' }),
    );
  }

  await step('emergency', () =>
    call('POST', '/api/v1/emergencies', { clientKey: `fuzz-${randomUUID()}`, kind: 'other' }),
  );

  const room = await call('POST', '/api/v1/conversation/rooms', {
    title: 'Fuzz room',
    memberIds: [person],
  });
  const thread = idOf(room, 'id', 'thread', 'threadId');
  await call(
    'POST',
    `/api/v1/conversation/threads/${thread}/files?clientKey=fuzz-${randomUUID()}`,
    PNG,
  );
  done.push('chat room with a file');
  return done;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [base, host, username, password] = process.argv.slice(2);
  if (!base || !host || !username || !password) {
    console.error('usage: fuzz-seed <base url> <host header> <username> <password>');
    process.exit(2);
  }
  seed(base, host, username, password).then(
    (done) => console.log(`Seeded: ${done.join(', ')}`),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    },
  );
}
