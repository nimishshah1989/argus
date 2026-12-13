import rateLimit from '@fastify/rate-limit';
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { bearerToken } from './guard.js';
import type { AppConfig } from './module.js';

/** Calls a minute one signed-in session may make, and one address may make without a session. */
export const PER_SESSION_PER_MINUTE = 1000;

/**
 * Calls a minute one address may make in all, signed in or not. Every phone and TV on a factory's Wi-Fi
 * shares one public address and refetches its screens every 30 seconds, so this sits far above one
 * session's budget: a plant of a few hundred devices fits under it. It is still a ceiling, so one address
 * cannot flood the API, not even by sending a fresh made-up token on every call to dodge the session budget.
 */
export const PER_ADDRESS_CEILING_PER_MINUTE = 10_000;

/**
 * The key a call is counted under: its session for a call carrying a Bearer token, else its address.
 * The token is hashed and cut to 16 hex characters, so the raw token never sits in the limiter's memory.
 */
export function rateLimitKey(request: FastifyRequest): string {
  const token = bearerToken(request.headers.authorization);
  if (!token) return `ip:${request.ip}`;
  return `session:${createHash('sha256').update(token).digest('hex').slice(0, 16)}`;
}

/**
 * The API's rate limits (ADR 0070). Signed-in calls are counted per session, not per address: a factory's
 * phones and TVs share one public address. The address ceiling, checked on every call (404s included)
 * before the session budget, still caps everything one address sends. An explicit `rateLimitMax`
 * overrides both, as it does every cap, so tests and the E2E stack lift them.
 */
export async function registerRateLimits(app: FastifyInstance, config: AppConfig): Promise<void> {
  await app.register(rateLimit, {
    max: config.rateLimitMax ?? PER_SESSION_PER_MINUTE,
    timeWindow: '1 minute',
    keyGenerator: rateLimitKey,
  });
  // Route caps (publicRouteCap) set their own key; `createRateLimit` needs the plugin registered above.
  const check = app.createRateLimit({
    max: config.rateLimitMax ?? PER_ADDRESS_CEILING_PER_MINUTE,
    timeWindow: '1 minute',
    keyGenerator: (request) => request.ip,
  });
  app.addHook('onRequest', async (request, reply) => {
    // A route that opts out of rate limiting (health, which the uptime check calls) skips the ceiling too.
    if (request.routeOptions.config?.rateLimit === false) return;
    const limit = await check(request);
    if (limit.isAllowed || !limit.isExceeded) return;
    reply.header('retry-after', limit.ttlInSeconds);
    // Thrown, like the plugin's own 429, so the app's error handler answers it in the usual shape.
    throw Object.assign(new Error('Too many requests'), { statusCode: 429 });
  });
}
