import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { webScan, type Accepted } from './score.js';

const sqli = (...uris: string[]) => ({
  riskcode: '3',
  alertRef: '40018',
  pluginid: '40018',
  instances: uris.map((uri) => ({ uri })),
});

function scanDir(alerts: ReturnType<typeof sqli>[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'web-scan-paths-'));
  writeFileSync(join(dir, 'zap.json'), JSON.stringify({ site: [{ alerts: [] }] }));
  writeFileSync(join(dir, 'zap-auth.json'), JSON.stringify({ site: [{ alerts }] }));
  return dir;
}

const accepted: Accepted = [
  {
    tool: 'zap',
    rule: '40018',
    path: '/api/v1/settings/lists/',
    reason: 'false positive on one route',
  },
];

describe('a ZAP accept scoped to a route covers only that route (ADR 0245)', () => {
  it('drops the alert when every place it was found is under the accepted path', () => {
    const area = webScan(
      scanDir([sqli('http://localhost:8080/api/v1/settings/lists/maint_code/1?x=1')]),
      accepted,
    );
    expect(area.status).toBe('green');
    expect(area.detail).toContain('signed in: 0 high, 0 medium, 1 accepted');
  });

  it('still counts the same rule on another route', () => {
    const area = webScan(scanDir([sqli('http://localhost:8080/api/v1/tickets/1')]), accepted);
    expect(area.status).toBe('red');
  });

  it('counts the alert when only some of its places are accepted', () => {
    const area = webScan(
      scanDir([
        sqli(
          'http://localhost:8080/api/v1/settings/lists/a/1',
          'http://localhost:8080/api/v1/tickets/1',
        ),
      ]),
      accepted,
    );
    expect(area.detail).toContain('signed in: 1 high');
  });
});
