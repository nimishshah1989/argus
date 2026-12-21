import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildApp } from '../../apps/server/src/app.js';
import { createPool } from '../../apps/server/src/kernel/db.js';

/**
 * Argus has no hand-written API description, so the readiness run builds one from the server's own route table
 * (ADR 0240). It names every path, method and path parameter; request bodies are open objects, so the fuzzer
 * tests paths and parameters, not body schemas.
 */
export type Operation = { method: string; path: string };

/** Fastify's `printRoutes({ commonPrefix: false })` tree, flattened to method + full path. HEAD and OPTIONS are left out. */
export function routesFromTree(tree: string): Operation[] {
  const stack: string[] = [];
  const out: Operation[] = [];
  for (const line of tree.split('\n')) {
    const m = /^([│ ]*)[├└]── (\S+)(?: \(([^)]*)\))?/.exec(line);
    if (!m) continue;
    const depth = (m[1] ?? '').length / 4;
    stack.length = depth;
    stack.push(m[2] ?? '');
    if (!m[3]) continue;
    for (const method of m[3].split(', ')) {
      if (method === 'HEAD' || method === 'OPTIONS') continue;
      out.push({ method: method.toLowerCase(), path: stack.join('') });
    }
  }
  return out;
}

export function openApiFrom(ops: Operation[]): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const { method, path } of ops) {
    if (!path.startsWith('/api/')) continue;
    const names = [...path.matchAll(/:(\w+)/g)].map((m) => m[1] as string);
    let templated = path.replace(/:(\w+)/g, '{$1}');
    if (templated.includes('*')) {
      templated = templated.replace('*', '{wild}');
      names.push('wild');
    }
    const op: Record<string, unknown> = {
      operationId: `${method} ${templated}`,
      responses: { default: { description: 'any' } },
    };
    if (names.length)
      op.parameters = names.map((name) => ({
        name,
        in: 'path',
        required: true,
        schema: { type: 'string' },
      }));
    if (method === 'post' || method === 'put' || method === 'patch')
      op.requestBody = {
        required: true,
        content: { 'application/json': { schema: { type: 'object' } } },
      };
    (paths[templated] ??= {})[method] = op;
  }
  return {
    openapi: '3.0.3',
    info: { title: 'Argus API (from the route table)', version: '0' },
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    security: [{ bearer: [] }],
    paths,
  };
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  const out = process.argv[2];
  if (!url || !out)
    throw new Error('usage: DATABASE_URL=... tsx tools/readiness/openapi.ts <out.json>');
  const pool = createPool(url);
  const app = await buildApp({ pool, databaseUrl: url } as Parameters<typeof buildApp>[0]);
  await app.ready();
  const ops = routesFromTree(app.printRoutes({ commonPrefix: false }));
  writeFileSync(out, JSON.stringify(openApiFrom(ops), null, 1));
  console.log(`openapi: ${ops.length} operations -> ${out}`);
  await app.close();
  await pool.end();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
