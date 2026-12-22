import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { webScan } from './score.js';
import { namedNothing } from './zap.js';
import { statusesByPath, type PathStatuses } from './zap-status.js';

const sqli = (...uris: string[]) => ({
  riskcode: '3',
  alertRef: '40018',
  pluginid: '40018',
  instances: uris.map((uri) => ({ uri })),
});

function scanDir(alerts: ReturnType<typeof sqli>[], statuses?: PathStatuses): string {
  const dir = mkdtempSync(join(tmpdir(), 'web-scan-placeholder-'));
  writeFileSync(join(dir, 'zap.json'), JSON.stringify({ site: [{ alerts: [] }] }));
  writeFileSync(join(dir, 'zap-auth.json'), JSON.stringify({ site: [{ alerts }] }));
  if (statuses) writeFileSync(join(dir, 'zap-status.json'), JSON.stringify(statuses));
  return dir;
}

const ASSIGN = '/api/v1/tickets/id/assign';
const at = (path: string) => `http://127.0.0.1:3003${path}`;

describe("ZAP's placeholder addresses (the word 'id' in place of an id)", () => {
  it('ignores an alert only where the address answered 404 every time', () => {
    const area = webScan(scanDir([sqli(at(ASSIGN))], { [ASSIGN]: { '404': 40 } }));
    expect(area.status).toBe('green');
  });

  it('counts it when that address ever answered anything else, or has no log', () => {
    expect(webScan(scanDir([sqli(at(ASSIGN))], { [ASSIGN]: { '404': 40, '422': 1 } })).status).toBe(
      'red',
    );
    expect(webScan(scanDir([sqli(at(ASSIGN))])).status).toBe('red');
  });

  it('counts an alert also found on a real route', () => {
    const area = webScan(
      scanDir([sqli(at(ASSIGN), at('/api/v1/support-access'))], {
        [ASSIGN]: { '404': 3 },
        '/api/v1/support-access': { '404': 3 },
      }),
    );
    expect(area.status).toBe('red');
  });

  it('never treats a real path as a placeholder, even one that answered 404', () => {
    expect(namedNothing('/api/v1/ideas', { '/api/v1/ideas': { '404': 1 } })).toBe(false);
  });

  it("reads the statuses from the server's own request log", () => {
    const log = [
      JSON.stringify({ requestId: 'a', req: { url: `${ASSIGN}?x=1` } }),
      JSON.stringify({ requestId: 'a', res: { statusCode: 404 } }),
      'not json',
      JSON.stringify({ requestId: 'b', req: { url: ASSIGN } }),
      JSON.stringify({ requestId: 'b', res: { statusCode: 422 } }),
    ].join('\n');
    expect(statusesByPath(log)).toEqual({ [ASSIGN]: { '404': 1, '422': 1 } });
  });
});
