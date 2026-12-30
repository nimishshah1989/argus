import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { run } from '../src/index.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

type Registers = {
  pages: { page: string; kpis: { label: string; value: string }[] }[];
};

/** BOXY as Cosmos files it (Nimish, 30 Dec: "Boxy will be in robot, not CNC"): its own Robot segment. */
const asRobot = {
  ...ENGINE_DATA,
  machines: ENGINE_DATA.machines.map((m) =>
    m.category === 'Robot' ? { ...m, segment: 'Robot', excludedFromProduction: true } : m,
  ),
};
const figures = (data: typeof ENGINE_DATA) => run(data, '2026-11-11', DEFAULT_PROFILE).figures;
const value = <T>(data: typeof ENGINE_DATA, key: string): T =>
  figures(data).find((f) => f.key === key)!.value as unknown as T;
const kpi = (r: Registers, page: string, label: string) =>
  r.pages.find((p) => p.page === page)!.kpis.find((k) => k.label === label)!.value;

/**
 * ADR 0399: a machine in the plant's own Robot segment is a robot, not a CNC machine. It shows on the Robots register
 * page and stays out of the CNC count and every CNC figure.
 */
describe('a machine in the Robot segment', () => {
  it('shows on the Robots register page', () => {
    const robots = ENGINE_DATA.machines.filter((m) => m.category === 'Robot').length;
    expect(robots).toBeGreaterThan(0);
    expect(kpi(value<Registers>(asRobot, 'registers'), 'robots', 'Robots')).toBe(String(robots));
  });

  it('stays out of the CNC count and the CNC register', () => {
    const cnc = ENGINE_DATA.machines.filter(
      (m) => m.segment === 'CNC' && m.category !== 'Robot',
    ).length;
    expect(value<number>(asRobot, 'dashboard.cnc-machines')).toBe(cnc);
    expect(kpi(value<Registers>(asRobot, 'registers'), 'machines', 'CNC Machines')).toBe(
      String(cnc),
    );
  });
});
