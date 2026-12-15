import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { bubbleChart } from '../src/analytics/dashboard-charts.js';
import { hurtOf, registers, type RegisterHurt } from '../src/analytics/registers.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

const AS_OF = '2026-11-11';
const input = { data: ENGINE_DATA, asOf: AS_OF, profile: DEFAULT_PROFILE };

/**
 * Each register page says which of its own machines hurt (Machines register, 15 Dec 2026): the registers figure
 * carries every listed machine's breakdowns and hours on record, by the bubble chart's rule but for every register.
 */
describe('the registers figure names the breakdowns of every listed machine', () => {
  const hurt = (registers(input).value as unknown as { hurt: RegisterHurt[] }).hurt;

  it('agrees with the bubble chart on every CNC production machine', () => {
    const bubble = bubbleChart(input).value as unknown as {
      datasets: { data: { code: string; x: number; y: number }[] }[];
    };
    const points = bubble.datasets.flatMap((set) => set.data);
    expect(points.length).toBeGreaterThan(0);
    for (const point of points) {
      const row = hurt.find((h) => h.code === point.code);
      expect(row, point.code).toBeDefined();
      expect(row!.breakdowns).toBe(point.y);
      expect(row!.hours).toBeCloseTo(point.x, 2);
    }
  });

  it('lists only machines that broke down, most hours first', () => {
    expect(hurt.every((h) => h.breakdowns > 0)).toBe(true);
    const hours = hurt.map((h) => h.hours);
    expect(hours).toEqual([...hours].sort((a, b) => b - a));
  });

  it('counts machines off the CNC register too when they have breakdowns', () => {
    const listed = ENGINE_DATA.machines.filter((m) => m.segment !== 'CNC');
    const off = hurtOf(ENGINE_DATA, listed);
    const codes = new Set(listed.map((m) => m.code));
    expect(off.every((h) => codes.has(h.code))).toBe(true);
  });

  it('is empty for machines with no breakdowns', () => {
    expect(hurtOf({ ...ENGINE_DATA, reports: [] }, ENGINE_DATA.machines)).toEqual([]);
  });
});
