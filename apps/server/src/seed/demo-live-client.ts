import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { DEMO_SLUG } from './demo-data.js';

/**
 * A signed-in caller of the app's own routes, in-process (Fastify `inject`): the live demo state is written the way a
 * person at a phone writes it, so events, SLA clocks, figures and audit entries agree with real use.
 */

export type Json = Record<string, unknown>;
export type Injector = Pick<FastifyInstance, 'inject'>;

export interface LiveClient {
  /** One call as `user` (a demo login name). A refusal throws: a demo that half-builds is worse than none. */
  call: <T extends object = Json>(
    user: string,
    method: string,
    url: string,
    payload?: object,
  ) => Promise<T>;
  /** The person behind a login name. */
  personId: (user: string) => Promise<string>;
  /** The stock file, sent as a person sends it from the browser. */
  upload: <T extends object = Json>(user: string, url: string, bytes: Uint8Array) => Promise<T>;
}

/** What every live step needs: the plant, its clock, and the signed-in callers. */
export interface LiveContext {
  pool: Pool;
  tenantId: string;
  client: LiveClient;
  /** Machine id by code. */
  machines: ReadonlyMap<string, string>;
  /** The plant day the history ends on, and the instant the live state is built at. */
  asOf: string;
  now: Date;
  /** Today on the plant's clock. */
  today: string;
}

interface Session {
  token: string;
  personId: string;
}

async function signIn(
  app: Injector,
  host: string,
  user: string,
  password: string,
): Promise<Session> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { host, 'content-type': 'application/json' },
    payload: { username: user, password },
  });
  if (res.statusCode !== 200)
    throw new Error(`demo live: ${user} could not sign in (${res.statusCode})`);
  const body = res.json() as { token: string; user: { actingPersonId: string } };
  return { token: body.token, personId: body.user.actingPersonId };
}

function answer<T extends object>(
  label: string,
  res: { statusCode: number; body: string; json: () => unknown },
): T {
  if (res.statusCode >= 300)
    throw new Error(
      `demo live: ${label} was refused (${res.statusCode}): ${res.body.slice(0, 300)}`,
    );
  return (res.body ? res.json() : {}) as T;
}

/** `slug` names the company the calls go to (the host's first label picks it): the demo, or a prospect's trial. */
export function liveClient(app: Injector, password: string, slug: string = DEMO_SLUG): LiveClient {
  const HOST = `${slug}.localhost`;
  const sessions = new Map<string, Session>();
  let keys = 0;
  const session = async (user: string): Promise<Session> => {
    const known = sessions.get(user) ?? (await signIn(app, HOST, user, password));
    sessions.set(user, known);
    return known;
  };
  return {
    personId: async (user) => (await session(user)).personId,
    call: async <T extends object = Json>(
      user: string,
      method: string,
      url: string,
      payload?: object,
    ) => {
      keys += 1;
      const res = await app.inject({
        method: method as 'GET',
        url,
        headers: {
          host: HOST,
          authorization: `Bearer ${(await session(user)).token}`,
          'idempotency-key': `demo-live-${keys}`,
          ...(payload ? { 'content-type': 'application/json' } : {}),
        },
        ...(payload ? { payload } : {}),
      });
      return answer<T>(`${method} ${url}`, res);
    },
    upload: async <T extends object = Json>(user: string, url: string, bytes: Uint8Array) => {
      const res = await app.inject({
        method: 'POST',
        url,
        headers: {
          host: HOST,
          authorization: `Bearer ${(await session(user)).token}`,
          'content-type': 'application/octet-stream',
          'x-file-name': encodeURIComponent('stock list.xlsx'),
        },
        payload: Buffer.from(bytes),
      });
      return answer<T>(`POST ${url}`, res);
    },
  };
}
