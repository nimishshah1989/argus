import type { ZodTypeAny } from 'zod';

/**
 * What a route reads from a request, named by the same zod schemas its handler parses. It changes nothing
 * at run time: Fastify keeps it on the route's `config`, and the OpenAPI description (`pnpm openapi`) is
 * built from it, so the fuzzer sends bodies the route really takes.
 */
export interface RouteContract {
  /** The JSON body the handler parses. */
  body?: ZodTypeAny;
  /** A raw upload instead of JSON: the content types the route's parser takes. */
  upload?: readonly string[];
  /** Path parameters that take only a fixed set of words (a role, a setup step); an id needs none. */
  params?: Readonly<Record<string, readonly string[]>>;
  /** The query string the handler parses. */
  query?: ZodTypeAny;
  /** The route refuses a call without an `Idempotency-Key` header. */
  idempotent?: true;
}

declare module 'fastify' {
  interface FastifyContextConfig {
    contract?: RouteContract;
  }
}

/** Route options that carry a contract: `app.post(url, contract({ body }), handler)`. */
export const contract = (shape: RouteContract) => ({ config: { contract: shape } });

/** A write route that reads no body (the id in its path says everything). */
export const NO_BODY = contract({});
