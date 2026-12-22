/**
 * What the server answered at each URL path during the signed-in ZAP scan, from its own request log (pino JSON
 * lines): { "/api/v1/tickets/id/assign": { "404": 12 } }. zap.ts uses it to tell an address that named nothing
 * (404 every time) from a route the scan really reached. Usage: tsx zap-status.ts <server-zap.log> > zap-status.json
 */
import { readFileSync } from 'node:fs';

export type PathStatuses = Record<string, Record<string, number>>;

type LogLine = { requestId?: string; req?: { url?: string }; res?: { statusCode?: number } };

export function statusesByPath(log: string): PathStatuses {
  const urls = new Map<string, string>();
  const out: PathStatuses = {};
  for (const line of log.split('\n')) {
    let entry: LogLine;
    try {
      entry = JSON.parse(line) as LogLine;
    } catch {
      continue;
    }
    if (!entry.requestId) continue;
    if (entry.req?.url) urls.set(entry.requestId, entry.req.url.split('?')[0] ?? '');
    const url = urls.get(entry.requestId);
    const code = entry.res?.statusCode;
    if (code === undefined || url === undefined) continue;
    const seen = (out[url] ??= {});
    seen[String(code)] = (seen[String(code)] ?? 0) + 1;
  }
  return out;
}

if (process.argv[1]?.endsWith('zap-status.ts')) {
  const file = process.argv[2];
  if (!file) throw new Error('usage: zap-status.ts <server log>');
  process.stdout.write(JSON.stringify(statusesByPath(readFileSync(file, 'utf8'))));
}
