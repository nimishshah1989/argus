import type { FastifyInstance, FastifyRequest, preParsingAsyncHookHandler } from 'fastify';
import { apiError, VIEW_AS_HEADER } from '@uptimo/shared';
import type { AuthContext } from './context.js';
import type { Refusal } from './contract.js';
import type { RouteContract } from './route-contract.js';
import { bindLog } from './logging.js';
import { markApprovedReplay, REPLAY_HEADER, takeReplay } from './approval-gates.js';

export const AUTH_MESSAGES = {
  missing: 'Missing bearer token',
  ended: 'Your sign-in has ended. Please sign in again.',
} as const;

export const PUBLIC_ROUTES: ReadonlySet<string> = new Set([
  'GET /api/v1/health',
  'GET /api/v1/brand',
  'GET /api/v1/brand/logo',
  'POST /api/v1/auth/login',
  // Floor Mode phones and gate code screens (ADR 0340) carry a device token, which the floor module checks itself.
  'POST /api/v1/floor/phone/pair',
  'GET /api/v1/floor/phone/config',
  'POST /api/v1/floor/phone/events',
  'GET /api/v1/floor/screen/codes',
]);

/** What a login that still has its temporary password may do: see who it is, change it, sign out. */
const PASSWORD_SCREENS: ReadonlySet<string> = new Set([
  'GET /api/v1/auth/me',
  'POST /api/v1/auth/password',
  'POST /api/v1/auth/logout',
]);

/**
 * What a shared phone with nobody acting on it may still do: say who it is, list the people to choose from,
 * choose, drop its push registration, sign out. Everything else waits until the app has asked who is using it.
 */
const PICKER_SCREENS: ReadonlySet<string> = new Set([
  'GET /api/v1/auth/me',
  'GET /api/v1/config',
  'GET /api/v1/auth/acting',
  'POST /api/v1/auth/acting',
  'POST /api/v1/push/unsubscribe',
  'POST /api/v1/auth/logout',
]);

const needsActingPerson = (auth: AuthContext, screen: string): boolean =>
  auth.shared && auth.personId === null && !PICKER_SCREENS.has(screen);

/** Whether this customer makes a login with a temporary password change it before anything else. */
export type PasswordChangeRequired = (auth: AuthContext) => Promise<boolean>;

export interface RouteKey {
  method: string;
  url: string;
  /** What the route reads from a request, when it says (`contract(...)` in its options). */
  contract?: RouteContract;
}

/** The header a call by our own support staff carries: the grant it is made under (D29). */
const SUPPORT_GRANT_HEADER = 'x-support-grant';

/** What the guard knows about a call that names a support grant, so each one can be judged and written down. */
export interface SupportCall {
  grantId: string;
  method: string;
  /** The route as registered (`/api/v1/people/:id`), never the address asked for. */
  route: string;
  ip: string;
}

/**
 * `host` is the request's Host header: a session is only good on its own customer's host. `support` is set
 * when the call names a support grant. Answers who is calling, null (401), or a refusal to send as it is.
 */
export type Authenticate = (
  token: string,
  host: string,
  support?: SupportCall,
  view?: ViewAs,
) => Promise<AuthContext | Refusal | null>;

/** A call that asks to be answered as another role would be. */
export interface ViewAs {
  role: string;
  method: string;
}

function viewAsOf(request: FastifyRequest): ViewAs | undefined {
  const role = request.headers[VIEW_AS_HEADER];
  // an empty header asks for nothing
  return role ? { role: String(role), method: request.method } : undefined;
}

function supportCallOf(request: FastifyRequest): SupportCall | undefined {
  const grant = request.headers[SUPPORT_GRANT_HEADER];
  if (grant === undefined) return undefined;
  return {
    grantId: String(grant),
    method: request.method,
    route: request.routeOptions.url ?? '',
    ip: request.ip,
  };
}

const tables = new WeakMap<FastifyInstance, RouteKey[]>();

/** HEAD is looked up as its GET. */
export function isPublicRoute(method: string, url: string): boolean {
  return PUBLIC_ROUTES.has(`${method === 'HEAD' ? 'GET' : method} ${url}`);
}

export function bearerToken(authorization?: string): string | null {
  if (!authorization || !authorization.startsWith('Bearer ')) return null;
  const token = authorization.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function routeTable(app: FastifyInstance): readonly RouteKey[] {
  return tables.get(app) ?? [];
}

/**
 * Every route outside PUBLIC_ROUTES needs a session. A route-level preParsing hook runs after every
 * onRequest hook, so rate limiting still answers 429 before this answers 401, and unmatched URLs
 * (404) never reach it.
 */
export function registerAuthGuard(
  app: FastifyInstance,
  authenticate: Authenticate,
  enforcePasswordChange?: PasswordChangeRequired,
): void {
  const table: RouteKey[] = [];
  tables.set(app, table);
  app.decorateRequest('auth', null);
  const guard: preParsingAsyncHookHandler = async (request, reply, payload) => {
    // An approved change made again inside this process, as its maker (ADR 0349): the key works once.
    const replay = takeReplay(request.headers[REPLAY_HEADER]);
    if (replay) {
      request.auth = replay.auth;
      markApprovedReplay(request, replay.approvalId);
      bindLog(request, reply, { tenantId: replay.auth.tenantId, loginId: replay.auth.loginId });
      return payload;
    }
    const token = bearerToken(request.headers.authorization);
    if (!token) return reply.code(401).send(apiError('unauthenticated', AUTH_MESSAGES.missing));
    const auth = await authenticate(
      token,
      request.headers.host ?? '',
      supportCallOf(request),
      viewAsOf(request),
    );
    if (!auth) return reply.code(401).send(apiError('unauthenticated', AUTH_MESSAGES.ended));
    if ('status' in auth) return reply.code(auth.status).send(auth.body);
    request.auth = auth;
    // Under a support grant the login is the approving admin's: the log names the grant, not that admin.
    bindLog(
      request,
      reply,
      auth.supportGrantId
        ? { tenantId: auth.tenantId, supportGrantId: auth.supportGrantId }
        : { tenantId: auth.tenantId, loginId: auth.loginId },
    );
    const screen = `${request.method} ${request.routeOptions.url}`;
    if (needsActingPerson(auth, screen))
      return reply
        .code(403)
        .send(apiError('choose_acting_person', 'Choose who is using this phone to continue'));
    if (
      auth.mustChangePassword &&
      !PASSWORD_SCREENS.has(screen) &&
      (await enforcePasswordChange?.(auth))
    )
      return reply
        .code(403)
        .send(apiError('must_change_password', 'Change your temporary password to continue'));
    return payload;
  };
  app.addHook('onRoute', (route) => {
    const methods = [route.method].flat();
    const { contract } = route.config ?? {};
    for (const method of methods) table.push({ method, url: route.url, contract });
    const existing = [route.preParsing ?? []].flat();
    if (methods.some((m) => !isPublicRoute(m, route.url)) && !existing.includes(guard))
      route.preParsing = [...existing, guard];
  });
}
