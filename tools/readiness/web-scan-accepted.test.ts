import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { webScan, type Accepted } from './score.js';

const alert = (riskcode: string, alertRef: string) => ({
  riskcode,
  alertRef,
  pluginid: alertRef.split('-')[0],
});

function scanDir(alerts: ReturnType<typeof alert>[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'web-scan-accepted-'));
  const body = JSON.stringify({ site: [{ alerts }] });
  writeFileSync(join(dir, 'zap.json'), body);
  writeFileSync(join(dir, 'zap-auth.json'), JSON.stringify({ site: [{ alerts: [] }] }));
  return dir;
}

const accepted: Accepted = [
  { tool: 'zap', rule: '10055-6', path: '', reason: 'style-src unsafe-inline, ADR 0245' },
];

describe('web attack scan honours triaged ZAP alerts (ADR 0245)', () => {
  it('leaves an accepted alert out of the count and says so', () => {
    const area = webScan(scanDir([alert('2', '10055-6')]), accepted);
    expect(area.status).toBe('green');
    expect(area.detail).toBe(
      'signed out: 0 high, 0 medium, 1 accepted; signed in: 0 high, 0 medium',
    );
  });

  it('still counts a different alert from the same ZAP rule', () => {
    const area = webScan(scanDir([alert('2', '10055-6'), alert('2', '10055-4')]), accepted);
    expect(area.status).toBe('amber');
    expect(area.detail).toContain('0 high, 1 medium, 1 accepted');
  });

  it('counts everything when nothing is accepted', () => {
    expect(webScan(scanDir([alert('2', '10055-6')])).status).toBe('amber');
  });
});
