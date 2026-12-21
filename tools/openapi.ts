/**
 * `pnpm openapi [out.json]` writes the API's OpenAPI 3.0 description (ADR draft: route contracts).
 *
 * Built from the app itself, never by hand: every route Fastify registers, the request schemas each route names
 * in `contract(...)` (the same zod schemas its handler parses), and the reply schemas in `REPLY_SCHEMAS`. The
 * fuzzer (Schemathesis) reads it to send bodies the routes really take and to check what they answer.
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import type { Pool } from 'pg';
import type { ZodTypeAny } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { errorBodySchema, REPLY_SCHEMAS } from '../packages/shared/src/replies.js';
import { buildApp } from '../apps/server/src/app.js';
import {
  isPublicRoute,
  routeTable,
  type AppConfig,
  type RouteKey,
} from '../apps/server/src/kernel/index.js';

type Json = Record<string, unknown>;

/** The contracts' calendar day (`calendarDay`): a regex plus a refinement JSON Schema cannot carry. */
const DAY_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$';

/**
 * What zod-to-json-schema cannot say in OpenAPI 3.0, said the OpenAPI way: a calendar day is `format: date`
 * (its "real day" refinement is invisible otherwise), and a nullable enum lists `null` among its values.
 */
function tidy(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(tidy);
  if (node === null || typeof node !== 'object') return node;
  const out: Json = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, tidy(v)]));
  if (out.type === 'string' && out.pattern === DAY_PATTERN) {
    delete out.pattern;
    out.format = 'date';
  }
  if (out.nullable === true && Array.isArray(out.enum) && !out.enum.includes(null))
    out.enum = [...out.enum, null];
  return out;
}

/**
 * A zod schema as OpenAPI 3.0 JSON Schema, inlined (no `$ref`s), as its input is read. Only a `.strict()`
 * object refuses other keys: a plain zod object drops them, so the description lets them through too.
 */
export function jsonSchema(schema: ZodTypeAny): Json {
  const { $schema: _drop, ...rest } = zodToJsonSchema(schema, {
    target: 'openApi3',
    $refStrategy: 'none',
    removeAdditionalStrategy: 'strict',
    // A pipe (`ids=a,b` read as a list) is described by what the caller sends, not what the handler gets.
    pipeStrategy: 'input',
  }) as Json;
  return tidy(rest) as Json;
}

/** `/a/:id/b/:key` → `/a/{id}/b/{key}`, and the names in order. */
export function openApiPath(url: string): { path: string; params: string[] } {
  const params: string[] = [];
  const path = url.replace(/:([A-Za-z0-9_]+)/g, (_m, name: string) => {
    params.push(name);
    return `{${name}}`;
  });
  return { path, params };
}

/** Each property of an object query schema as one `in: query` parameter. */
function queryParameters(schema: ZodTypeAny): Json[] {
  const json = jsonSchema(schema);
  const properties = (json.properties ?? {}) as Record<string, Json>;
  const required = new Set((json.required ?? []) as string[]);
  return Object.entries(properties).map(([name, property]) => ({
    name,
    in: 'query',
    required: required.has(name),
    schema: property,
  }));
}

const BINARY = { type: 'string', format: 'binary' };

function requestBody(route: RouteKey): Json | undefined {
  const { body, upload } = route.contract ?? {};
  if (upload)
    return {
      required: true,
      content: Object.fromEntries(upload.map((type) => [type, { schema: BINARY }])),
    };
  // A handler reads a missing body as `{}`, so a body every field of which is optional may be left out.
  const required = !body?.safeParse({}).success;
  if (body) return { required, content: { 'application/json': { schema: jsonSchema(body) } } };
  return undefined;
}

function responses(key: string): Json {
  const reply = REPLY_SCHEMAS[key];
  const success =
    reply === null || reply === undefined
      ? { description: 'The file asked for' }
      : { description: 'Success', content: { 'application/json': { schema: jsonSchema(reply) } } };
  return {
    '2XX': success,
    default: {
      description: 'A refusal or an error, in the one error shape',
      content: { 'application/json': { schema: jsonSchema(errorBodySchema) } },
    },
  };
}

function operation(route: RouteKey): Json {
  const key = `${route.method} ${route.url}`;
  const { params } = openApiPath(route.url);
  const words = route.contract?.params ?? {};
  const parameters: Json[] = params.map((name) => ({
    name,
    in: 'path',
    required: true,
    schema: words[name]?.length ? { type: 'string', enum: [...words[name]] } : { type: 'string' },
  }));
  if (route.contract?.query) parameters.push(...queryParameters(route.contract.query));
  if (route.contract?.idempotent)
    parameters.push({
      name: 'Idempotency-Key',
      in: 'header',
      required: true,
      // The server takes any text up to 200 characters; the web sends a fresh uuid. Described as the uuid, so a
      // fuzzer does not send one short key to every action and get "key reused" back instead of the action.
      description: 'A fresh key per action',
      schema: { type: 'string', format: 'uuid' },
    });
  const tag = route.url.split('/')[3] ?? 'api';
  const body = requestBody(route);
  return {
    operationId: key,
    tags: [tag],
    ...(parameters.length > 0 && { parameters }),
    ...(body && { requestBody: body }),
    responses: responses(key),
    ...(isPublicRoute(route.method, route.url) && { security: [] }),
  };
}

/** The whole description for a set of routes (HEAD is Fastify's echo of GET and is left out). */
export function openApiDocument(routes: readonly RouteKey[]): Json {
  const paths: Record<string, Record<string, Json>> = {};
  const sorted = [...routes]
    .filter((r) => r.method !== 'HEAD')
    .sort((a, b) => a.url.localeCompare(b.url) || a.method.localeCompare(b.method));
  for (const route of sorted) {
    const { path } = openApiPath(route.url);
    (paths[path] ??= {})[route.method.toLowerCase()] = operation(route);
  }
  return {
    openapi: '3.0.3',
    info: {
      title: 'Uptimo API',
      version: '1',
      description:
        'Generated by `pnpm openapi` from the routes, their request contracts and REPLY_SCHEMAS. Do not edit.',
    },
    components: { securitySchemes: { session: { type: 'http', scheme: 'bearer' } } },
    security: [{ session: [] }],
    paths,
  };
}

/** The routes as the real app registers them; nothing is connected or started. */
export async function appRoutes(): Promise<readonly RouteKey[]> {
  const pool = { query: async () => ({ rows: [], rowCount: 0 }) } as unknown as Pool;
  const app = await buildApp({
    pool,
    logger: false,
    jobBoss: { getQueue: async () => ({}) } as unknown as AppConfig['jobBoss'],
  });
  await app.ready();
  const routes = [...routeTable(app)];
  await app.close();
  return routes;
}

export async function main(argv = process.argv.slice(2)): Promise<void> {
  const text = `${JSON.stringify(openApiDocument(await appRoutes()), null, 2)}\n`;
  if (argv[0]) writeFileSync(argv[0], text);
  else process.stdout.write(text);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
