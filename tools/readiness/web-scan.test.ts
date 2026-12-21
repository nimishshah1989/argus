import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { webScan } from './score.js';

const report = (...riskcodes: string[]) =>
  JSON.stringify({ site: [{ alerts: riskcodes.map((riskcode) => ({ riskcode })) }] });

function scanDir(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'web-scan-'));
  for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, name), body);
  return dir;
}

describe('web attack scan (ADR 0245): signed-out baseline and signed-in API scan', () => {
  it('is green when both scans find nothing above low', () => {
    const area = webScan(scanDir({ 'zap.json': report('1', '0'), 'zap-auth.json': report('1') }));
    expect(area.status).toBe('green');
    expect(area.detail).toBe('signed out: 0 high, 0 medium; signed in: 0 high, 0 medium');
  });

  it('takes the worse of the two scans', () => {
    expect(webScan(scanDir({ 'zap.json': report('2'), 'zap-auth.json': report() })).status).toBe(
      'amber',
    );
    expect(webScan(scanDir({ 'zap.json': report('2'), 'zap-auth.json': report('3') })).status).toBe(
      'red',
    );
    expect(webScan(scanDir({ 'zap.json': report('3'), 'zap-auth.json': report('2') })).status).toBe(
      'red',
    );
  });

  it('caps a clean result at amber when one scan did not run', () => {
    const area = webScan(scanDir({ 'zap.json': report() }));
    expect(area.status).toBe('amber');
    expect(area.detail).toBe('signed out: 0 high, 0 medium; signed in: did not run');
    expect(webScan(scanDir({ 'zap-auth.json': report('3') })).status).toBe('red');
  });

  it('is missing when neither scan ran', () => {
    expect(webScan(scanDir({})).status).toBe('missing');
  });
});
