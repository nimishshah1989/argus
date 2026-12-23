import type { PoolClient } from 'pg';
import { pmAnalysis } from '@uptimo/domain/pm-analysis';
import {
  addDays,
  plantDayOf,
  PM_ANALYSIS_MONTHS_DEFAULT,
  type PmAnalysisQuery,
  type PmAnalysisReply,
} from '@uptimo/shared';
import { tenantInfo } from '../identity/index.js';
import { machinesByIds } from '../plant/index.js';
import { pmResultsBetween } from '../tickets/index.js';

/** The period ending on `today`: the day after the same day `months` months back, or that month's end when it has no such day. */
export function analysisPeriod(today: string, months: number): { from: string; to: string } {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 - months, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(d, lastDay));
  return { from: addDays(first.toISOString().slice(0, 10), 1), to: today };
}

/**
 * PM analytics of a period (ADR 0315, PM20): the PMs of the plant's PM log, read through the tickets module, with
 * each machine's code, category and cell, and the pure rules' averages. Nothing is written.
 */
export async function pmAnalysisFor(
  client: PoolClient,
  tenantId: string,
  query: PmAnalysisQuery,
  now: Date = new Date(),
): Promise<PmAnalysisReply> {
  const { time_zone: timeZone } = await tenantInfo(client, tenantId);
  const period = analysisPeriod(
    plantDayOf(now.toISOString(), timeZone),
    Number(query.months ?? PM_ANALYSIS_MONTHS_DEFAULT),
  );
  const results = await pmResultsBetween(client, tenantId, period);
  const machines = new Map(
    (await machinesByIds(client, tenantId, [...new Set(results.map((row) => row.machineId))])).map(
      (machine) => [machine.id, machine],
    ),
  );
  return pmAnalysis(
    period,
    results.map((row) => {
      const machine = machines.get(row.machineId);
      return {
        ...row,
        machineCode: machine?.code ?? '',
        category: machine?.category ?? null,
        cell: machine?.cell ?? null,
      };
    }),
  );
}
