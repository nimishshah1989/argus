import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { webScan } from './score.js';
import { isPlaceholder } from './zap.js';

const sqli = (...uris: string[]) => ({
  riskcode: '3',
  alertRef: '40018',
  pluginid: '40018',
  instances: uris.map((uri) => ({ uri })),
});

function scanDir(alerts: ReturnType<typeof sqli>[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'web-scan-placeholder-'));
  writeFileSync(join(dir, 'zap.json'), JSON.stringify({ site: [{ alerts: [] }] }));
  writeFileSync(join(dir, 'zap-auth.json'), JSON.stringify({ site: [{ alerts }] }));
  return dir;
}

describe("ZAP's placeholder addresses (the word 'id' in place of an id)", () => {
  it('knows a placeholder segment from a real path', () => {
    expect(isPlaceholder('/api/v1/tickets/id/assign')).toBe(true);
    expect(isPlaceholder('/api/v1/tickets/3a2ae416-38f6-4c0b-8f38-2700220d336a/assign')).toBe(
      false,
    );
    expect(isPlaceholder('/api/v1/ideas')).toBe(false);
  });

  it('does not count an alert found only at placeholder addresses', () => {
    const area = webScan(
      scanDir([
        sqli('http://localhost:8080/api/v1/tickets/id/assign', 'http://localhost:8080/api/v1/x/id'),
      ]),
    );
    expect(area.status).toBe('green');
  });

  it('still counts the alert when it was also found at a real address', () => {
    const area = webScan(
      scanDir([
        sqli(
          'http://localhost:8080/api/v1/tickets/id/assign',
          'http://localhost:8080/api/v1/support-access',
        ),
      ]),
    );
    expect(area.status).toBe('red');
  });
});
