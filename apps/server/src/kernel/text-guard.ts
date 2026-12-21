import type { FastifyInstance } from 'fastify';
import { apiError } from '@uptimo/shared';

/** Parsed JSON or a query object; an upload's Buffer or stream is bytes, not text. */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value &&
  typeof value === 'object' &&
  !ArrayBuffer.isView(value) &&
  typeof (value as { pipe?: unknown }).pipe !== 'function';

/** The first place in a request value that holds a NUL character, as a dotted path, or null. */
export function nulAt(value: unknown, path: string[] = []): string | null {
  if (typeof value === 'string') return value.includes('\u0000') ? path.join('.') : null;
  if (Array.isArray(value)) {
    for (const [i, item] of value.entries()) {
      const at = nulAt(item, [...path, String(i)]);
      if (at !== null) return at;
    }
    return null;
  }
  if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      const at = key.includes('\u0000') ? [...path, key].join('.') : nulAt(item, [...path, key]);
      if (at !== null) return at;
    }
  }
  return null;
}

/**
 * Postgres can store no NUL character in text or jsonb, so a request that carries one is refused
 * here with a 422 before any module reads it, instead of failing in the database as a 500.
 */
export function registerTextGuard(app: FastifyInstance): void {
  app.addHook('preValidation', async (request, reply) => {
    for (const part of [request.params, request.query, request.body]) {
      const at = nulAt(part);
      if (at === null) continue;
      return reply
        .code(422)
        .send(apiError('validation', 'Text cannot contain a NUL character', at || undefined));
    }
  });
}
