import { describe, expect, it } from 'vitest';
import type { Figures } from '@uptimo/domain';
import type { StoredReport } from '../src/modules/tickets/index.js';
import { shownReport } from '../src/modules/reports/shown-report.js';

const figures = (responseMin: number, repairMin: number, downtimeMin: number): Figures => ({
  responseMin,
  activeMin: repairMin,
  waitMin: 0,
  vendorMin: 0,
  handoverWaitMin: 0,
  downAccMin: 0,
  downtimeMin,
  followMin: null,
  repairMin,
  perPerson: {},
});

const report = (responseMin: number, repairMin: number, downtimeMin: number) =>
  ({ responseMin, repairMin, downtimeMin }) as StoredReport;

describe('the breakdown PDF prints the minutes the ticket page shows (D6)', () => {
  it('prints a minute the report kept from the ticket the way the page counts it', () => {
    const printed = shownReport(report(1, 12, 12), figures(1, 12, 12), figures(1, 11, 12));
    expect([printed?.responseMin, printed?.repairMin, printed?.downtimeMin]).toEqual([1, 11, 12]);
  });

  it('prints a minute changed on the report form as written', () => {
    const printed = shownReport(report(1, 20, 12), figures(1, 12, 12), figures(1, 11, 12));
    expect(printed?.repairMin).toBe(20);
  });

  it('prints imported history as stored', () => {
    expect(shownReport(report(1, 12, 12), figures(1, 12, 12), null)?.repairMin).toBe(12);
  });
});
