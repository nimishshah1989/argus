import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  api,
  band,
  isAccepted,
  isProductPath,
  load,
  pageSpeed,
  pageTarget,
  secrets,
  total,
  type Area,
} from './score.js';

const dir = () => mkdtempSync(join(tmpdir(), 'readiness-'));

describe('readiness score (ADR 0240)', () => {
  it('counts only code that ships', () => {
    expect(isProductPath('apps/server/src/app.ts')).toBe(true);
    expect(isProductPath('.github/workflows/loop.yml')).toBe(true);
    expect(isProductPath('apps/server/test/x.test.ts')).toBe(false);
    expect(isProductPath('apps/web/src/a/b.test.tsx')).toBe(false);
    expect(isProductPath('docs/discovery/source/x.html')).toBe(false);
    expect(isProductPath('tools/pr-body.ts')).toBe(false);
  });

  it('accepts a triaged finding by tool, rule and path prefix', () => {
    const accepted = [{ tool: 'sonar', rule: 'terraform:S6329', path: 'infra/', reason: 'r' }];
    expect(isAccepted(accepted, 'sonar', 'terraform:S6329', 'infra/demo/main.tf')).toBe(true);
    expect(isAccepted(accepted, 'semgrep', 'terraform:S6329', 'infra/demo/main.tf')).toBe(false);
  });

  it('weighs green full, amber half, red and missing nothing', () => {
    const areas: Area[] = [
      { id: 'a', name: 'a', weight: 10, status: 'green', detail: '' },
      { id: 'b', name: 'b', weight: 10, status: 'amber', detail: '' },
      { id: 'c', name: 'c', weight: 10, status: 'red', detail: '' },
      { id: 'd', name: 'd', weight: 10, status: 'missing', detail: '' },
    ];
    expect(total(areas)).toBe(15);
    expect(band(0, 3)).toBe('green');
    expect(band(3, 3)).toBe('amber');
    expect(band(4, 3)).toBe('red');
  });

  it('scores a tool that did not run as missing, never as a pass', () => {
    const empty = dir();
    expect(secrets(empty, []).status).toBe('missing');
    expect(api(empty).status).toBe('missing');
    expect(load(empty).status).toBe('missing');
    expect(pageSpeed(empty).status).toBe('missing');
  });

  it('fails load on any crash even when it is fast', () => {
    const d = dir();
    writeFileSync(
      join(d, 'k6.json'),
      JSON.stringify({ metrics: { http_req_duration: { 'p(99)': 50 }, checks: { fails: 1 } } }),
    );
    expect(load(d).status).toBe('red');
    writeFileSync(
      join(d, 'k6.json'),
      JSON.stringify({ metrics: { http_req_duration: { 'p(99)': 1500 }, checks: { fails: 0 } } }),
    );
    expect(load(d).status).toBe('amber');
  });

  it('holds Floor pages on a phone to 90 and other phone pages to 80', () => {
    expect(pageTarget('desktop_desk.json')).toBe(90);
    expect(pageTarget('mobile_floor.json')).toBe(90);
    expect(pageTarget('mobile_analytics_today.json')).toBe(80);
    const d = dir();
    mkdirSync(join(d, 'lighthouse'));
    const report = (score: number) => JSON.stringify({ categories: { performance: { score } } });
    writeFileSync(join(d, 'lighthouse', 'mobile_analytics_today.json'), report(0.72));
    writeFileSync(join(d, 'lighthouse', 'desktop_desk.json'), report(0.99));
    expect(pageSpeed(d).status).toBe('amber');
    writeFileSync(join(d, 'lighthouse', 'mobile_floor.json'), report(0.78));
    expect(pageSpeed(d).status).toBe('red');
  });
});
