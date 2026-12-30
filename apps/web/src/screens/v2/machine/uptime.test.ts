// @vitest-environment node
import { describe, expect, it } from 'vitest';
import i18n from 'i18next';
import { ENGINE_DATA } from '../../../../../../packages/domain/test/answer-key/fixture.js';
import '../../../i18n/index.js';
import { realReply } from '../figures/real-reply.js';
import { machinePageModel } from './adapter.js';

const t = (key: string, values?: Record<string, string | number>) =>
  i18n.t(key, { ...values }) as string;

/** Nimish, 30 Dec: the machine's uptime takes the floor area's place in the key figures row. */
describe('the machine page shows uptime in place of floor area', () => {
  const reply = realReply();
  const machines = ENGINE_DATA.machines.map((m) => ({
    id: m.id,
    code: m.code,
    category: m.category ?? null,
    cell: m.cell ?? null,
  }));
  const modelOf = (param: string) =>
    machinePageModel(reply, { param, machines, tickets: [], timeZone: 'Asia/Kolkata' }, t)!;
  const page = reply.figures.find((f) => f.key === 'machine-page')!.value as {
    uptime: { from: string; to: string; byCode: Record<string, number | null> };
  };

  it('prints the engine share with its window, ranked, opening the breakdowns it comes from', () => {
    const card = modelOf('HMC-2').keyFigures.find((k) => k.id === 'uptime')!;
    const pct = page.uptime.byCode['HMC-2']!;
    expect(pct).toBeGreaterThan(0);
    expect(pct).toBeLessThan(100);
    expect(card.label).toBe('Uptime');
    expect(card.value).toBe(`${pct.toFixed(1)}%`);
    expect(card.meaning).toMatch(
      /^Hours not lost to breakdowns, \d{2}-\w{3}-\d{4} to \d{2}-\w{3}-\d{4}$/,
    );
    expect(card.yardstick).toMatch(/^\d+ of \d+ machines, highest first$/);
    expect(card.drill?.figure).toBe('machine-page:HMC-2:breakdowns');
    expect(modelOf('HMC-2').keyFigures.some((k) => k.id === 'floor-area')).toBe(false);
  });

  it('agrees with the breakdown hours and MTBF on the same row, by hand', () => {
    // 1 Jan to 11 Nov 2026 = 315 days at 6,000 production hours a year (the hours MTBF divides by: (6,000 - 114.86)
    // / 50 = 117.7) = 315 x 6,000 / 365 = 5,178.08 h; 114.86 BD hours lost: 1 - 114.86 / 5,178.08 = 97.78%.
    expect([page.uptime.from, page.uptime.to]).toEqual(['2026-01-01', '2026-11-11']);
    expect(page.uptime.byCode['HMC-2']).toBe(97.78);
    const row = modelOf('HMC-2').keyFigures;
    expect(row.find((k) => k.id === 'breakdown-hours')!.value).toBe('114.86 hrs');
    expect(row.find((k) => k.id === 'mtbf')!.value).toBe('117.70 hrs');
    expect(row.find((k) => k.id === 'uptime')!.value).toBe('97.8%');
  });

  it('shows a machine outside breakdown tracking as missing, never 100%', () => {
    const untracked = Object.entries(page.uptime.byCode).find(([, pct]) => pct === null);
    expect(untracked).toBeDefined();
    const card = modelOf(untracked![0]).keyFigures.find((k) => k.id === 'uptime')!;
    expect(card.value).toBe('—');
    expect(card.meaning).toBe('Not tracked in the breakdown log');
    expect(card.yardstick).toBeUndefined();
  });
});
