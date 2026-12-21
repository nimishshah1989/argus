/**
 * The fuzz pass mark's second half (docs/TESTING.md §11, ADR 0255): the share of API operations that answered 2xx at
 * least once. Reads the API description and Schemathesis's HAR file, maps each request to its operation, and prints
 * { operations, with2xx, serverErrors }. A request matching no operation is ignored.
 *
 *   pnpm exec tsx tools/readiness/fuzz-share.ts <openapi.json> <fuzz.har>
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export interface Share {
  operations: number;
  with2xx: number;
  serverErrors: number;
}
interface Har {
  log: { entries: { request: { method: string; url: string }; response: { status: number } }[] };
}
type Spec = { paths: Record<string, Record<string, unknown>> };

const METHODS = new Set(['get', 'put', 'post', 'patch', 'delete', 'head', 'options']);

/** "GET /api/v1/tickets/{id}" keys, each with a matcher for a concrete path; fixed paths are tried first. */
export function operations(
  spec: Spec,
): { key: string; method: string; re: RegExp; params: number }[] {
  const ops = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    const params = (path.match(/\{[^}]+\}/g) ?? []).length;
    const source = path
      .split(/\{[^}]+\}/)
      .map((part) => part.replace(/[.*+?^$()|[\]\\]/g, '\\$&'))
      .join('[^/]+');
    for (const method of Object.keys(item)) {
      if (!METHODS.has(method)) continue;
      ops.push({
        key: `${method.toUpperCase()} ${path}`,
        method: method.toUpperCase(),
        re: new RegExp(`^${source}$`),
        params,
      });
    }
  }
  return ops.sort((a, b) => a.params - b.params);
}

export function share(spec: Spec, har: Har): Share {
  const ops = operations(spec);
  const ok = new Set<string>();
  let serverErrors = 0;
  for (const { request, response } of har.log.entries) {
    const path = new URL(request.url).pathname;
    const op = ops.find((o) => o.method === request.method && o.re.test(path));
    if (!op) continue;
    if (response.status >= 200 && response.status < 300) ok.add(op.key);
    if (response.status >= 500) serverErrors += 1;
  }
  return { operations: ops.length, with2xx: ok.size, serverErrors };
}

function main(): void {
  const [specFile, harFile] = process.argv.slice(2);
  if (!specFile || !harFile) throw new Error('usage: fuzz-share.ts <openapi.json> <fuzz.har>');
  const spec = JSON.parse(readFileSync(specFile, 'utf8')) as Spec;
  const har = JSON.parse(readFileSync(harFile, 'utf8')) as Har;
  console.log(JSON.stringify(share(spec, har)));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
