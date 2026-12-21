import { DEFAULT_PROFILE } from '@uptimo/shared';
import { describe, expect, it } from 'vitest';
import { dashboardComputers } from '../src/analytics/computers.js';
import { todayDrillFreeFigure } from '../src/analytics/today-drill-free.js';
import {
  drillColumns,
  drillEntries,
  FLAG,
  todayDrillsFigure,
  type DrillColumns,
  type DrillEntry,
} from '../src/analytics/today-drills.js';
import { ENGINE_DATA } from './answer-key/fixture.js';

/**
 * Today's drill-downs (Bhaven's review row 18) against the frozen 11 November key: each drill-down's own total is the
 * tile it opens from, so a click never lands on a page that disagrees with the number pressed.
 */

const AS_OF = '2026-11-11';
const input = { data: ENGINE_DATA, asOf: AS_OF, profile: DEFAULT_PROFILE };

interface Drills {
  entries: DrillColumns;
  split: {
    plant: { available: number; bdHours: number; pmHours: number; eventHours: number };
    cells: { available: number; bdHours: number; pmHours: number }[];
  };
  months: { year: number; months: { month: string; bd: number | null }[] }[];
  days: { date: string; breakdowns: number; hours: number }[];
  perMachine: { average: number; rows: { machine: string; hours: number }[] };
}

const drills = todayDrillsFigure(input).value as unknown as Drills;
const entries = drillEntries(ENGINE_DATA);
const tile = (key: string): number =>
  dashboardComputers[`dashboard.${key}`]!(input).value as number;
const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;
const hours = (rows: readonly DrillEntry[]) => rows.reduce((sum, e) => sum + e.minutes, 0) / 60;

describe("Today's drill-downs total what their tiles show", () => {
  it('Total breakdowns: the counted production rows', () => {
    const rows = entries.filter((e) => e.counted && e.production);
    expect(rows.length).toBe(tile('total-breakdowns'));
  });

  it('Total downtime: every row with downtime, hours as the tile rounds them', () => {
    const rows = entries.filter((e) => !e.noDowntime);
    expect(round(hours(rows), 1)).toBe(tile('total-downtime-hours'));
  });

  it('NO DT hours: the counted NO DT rows, their recorded time', () => {
    const rows = entries.filter((e) => e.counted && e.noDowntime);
    expect(round(hours(rows), 1)).toBe(tile('no-downtime-hours'));
  });

  it('the daily pattern divides by the same days as both daily averages', () => {
    const days = drills.days.length;
    const count = drills.days.reduce((sum, d) => sum + d.breakdowns, 0);
    const bdHours = drills.days.reduce((sum, d) => sum + d.hours, 0);
    expect(round(count / days, 2)).toBe(tile('avg-complaints-per-day'));
    expect(round(bdHours / days, 2)).toBe(tile('avg-bd-hours-per-day'));
  });

  it('BD hours per machine: the average is the tile, the rows run worst first', () => {
    expect(round(drills.perMachine.average, 2)).toBe(tile('avg-bd-hours-per-machine'));
    const sorted = drills.perMachine.rows.map((r) => r.hours);
    expect(sorted).toEqual([...sorted].sort((a, b) => b - a));
  });

  it('sends the rows as columns, one flag word per row', () => {
    expect(drills.entries).toEqual(drillColumns(entries, ENGINE_DATA));
    const first = entries[0]!;
    const flags = drills.entries.flags[0]!;
    expect(Boolean(flags & FLAG.noDowntime)).toBe(first.noDowntime);
    expect(Boolean(flags & FLAG.counted)).toBe(first.counted);
    expect(Boolean(flags & FLAG.production)).toBe(first.production);
  });

  it('availability and BD % by cell come with the plant split and monthly shares', () => {
    expect(drills.split.cells.length).toBeGreaterThan(0);
    expect(drills.split.plant.available).toBeGreaterThan(0);
    expect(drills.months.at(-1)?.months).toHaveLength(12);
  });

  it('Fleet availability and Plant BD %: the plant line is the tile, and the cells add up to it', () => {
    const { plant, cells } = drills.split;
    const lost = plant.bdHours + plant.pmHours + plant.eventHours;
    expect(round((1 - lost / plant.available) * 100, 2)).toBe(tile('fleet-availability'));
    expect(round((plant.bdHours / plant.available) * 100, 2)).toBe(tile('plant-bd-pct'));
    const sum = (pick: (c: (typeof cells)[number]) => number) =>
      cells.reduce((s, c) => s + pick(c), 0);
    expect(sum((c) => c.available)).toBeCloseTo(plant.available, 6);
    expect(sum((c) => c.bdHours)).toBeCloseTo(plant.bdHours, 6);
    expect(sum((c) => c.pmHours)).toBeCloseTo(plant.pmHours, 6);
  });

  it('Breakdown-free machines: the tile count is the number of clean rows', () => {
    const free = todayDrillFreeFigure(input).value as unknown as {
      runningClean: number;
      inService: number;
      rows: { clean: boolean }[];
    };
    expect(free.rows).toHaveLength(free.inService);
    expect(free.rows.filter((r) => r.clean)).toHaveLength(free.runningClean);
  });
});
