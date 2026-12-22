import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { median, pageOf, pageSpeed } from './score.js';

const report = (score: number) => JSON.stringify({ categories: { performance: { score } } });

function lighthouseDir(files: Record<string, number>): string {
  const dir = mkdtempSync(join(tmpdir(), 'page-speed-median-'));
  mkdirSync(join(dir, 'lighthouse'));
  for (const [name, score] of Object.entries(files))
    writeFileSync(join(dir, 'lighthouse', name), report(score));
  return dir;
}

describe('phone pages are scored on the median of their runs', () => {
  it('names the page behind a run file', () => {
    expect(pageOf('mobile_floor.run2.json')).toBe('mobile_floor');
    expect(pageOf('desktop_desk.json')).toBe('desktop_desk');
  });

  it('takes the middle value', () => {
    expect(median([87, 93, 92])).toBe(92);
    expect(median([80])).toBe(80);
  });

  it('does not let one slow run of three miss the target', () => {
    const d = lighthouseDir({
      'mobile_floor.run1.json': 0.93,
      'mobile_floor.run2.json': 0.87,
      'mobile_floor.run3.json': 0.92,
      'desktop_floor.json': 0.99,
    });
    const area = pageSpeed(d);
    expect(area.status).toBe('green');
    expect(area.detail).toContain('2 pages on target');
  });

  it('still misses when most runs are slow, and keeps the same targets', () => {
    const d = lighthouseDir({
      'mobile_floor.run1.json': 0.86,
      'mobile_floor.run2.json': 0.87,
      'mobile_floor.run3.json': 0.95,
    });
    const area = pageSpeed(d);
    expect(area.status).toBe('amber');
    expect(area.detail).toBe('below target: mobile_floor 87');
  });
});
