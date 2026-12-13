import { basis, byId, inWindow, round1, analysisFrom } from './common.js';
import { isFix } from './first-fix.js';
import type { Basis, InsightCover, InsightInput, InsightReport } from './types.js';

/**
 * Insight 11, warranty and AMC money left on the table: breakdown repairs that used a costed spare on a machine that
 * was under warranty or AMC that day, according to the asset register. Each is a claim to check with the vendor, not
 * a proven one: the register does not say what the contract covers.
 *
 * Rupees are shown only to readers who may see money (`rupeesPerHour` null hides them); the count and the tickets
 * are shown to everyone with analytics access.
 */
export interface Claim {
  reportId: string;
  ticketId: string | null;
  machineId: string;
  machineCode: string;
  date: string;
  spare: string | null;
  cost: number | null;
  coverKind: 'amc' | 'warranty';
  vendor: string | null;
  coverEnds: string | null;
}

export interface CoverClaims {
  basis: Basis;
  claims: Claim[];
  /** Summed spare cost of the claims; null to a reader who may not see money. */
  totalCost: number | null;
  byVendor: { vendor: string; claims: number; cost: number | null }[];
}

const NEEDED = 1;

function coverOn(
  cover: readonly InsightCover[],
  machineId: string,
  day: string,
): InsightCover | null {
  // Warranty first: it is the stronger claim.
  const live = cover.filter(
    (c) =>
      c.machineId === machineId &&
      (c.startsOn === null || c.startsOn <= day) &&
      (c.endsOn === null || c.endsOn >= day), // no end date: cover with no expiry recorded
  );
  return live.find((c) => c.kind === 'warranty') ?? live[0] ?? null;
}

function claimOf(
  report: InsightReport,
  input: InsightInput,
  from: string,
  code: string | undefined,
): Claim | null {
  if (!isFix(report) || !inWindow(report.date, from, input.asOf)) return null;
  if (report.spareCost === null || report.spareCost <= 0) return null;
  const cover = coverOn(input.cover, report.machineId, report.date);
  if (!cover) return null;
  return {
    reportId: report.id,
    ticketId: report.ticketId,
    machineId: report.machineId,
    machineCode: code ?? report.machineId,
    date: report.date,
    spare: report.spareUsed,
    cost: input.rupeesPerHour !== null ? report.spareCost : null,
    coverKind: cover.kind,
    vendor: cover.vendor,
    coverEnds: cover.endsOn,
  };
}

export function coverClaims(input: InsightInput): CoverClaims {
  const from = analysisFrom(input);
  const machines = byId(input.machines);
  const money = input.rupeesPerHour !== null;
  const claims = input.reports.flatMap((report) => {
    const claim = claimOf(report, input, from, machines.get(report.machineId)?.code);
    return claim ? [claim] : [];
  });
  claims.sort((a, b) => b.date.localeCompare(a.date) || a.machineCode.localeCompare(b.machineCode));
  const vendors = new Map<string, { claims: number; cost: number }>();
  for (const claim of claims) {
    const key = claim.vendor ?? 'Vendor not named';
    const row = vendors.get(key) ?? { claims: 0, cost: 0 };
    row.claims += 1;
    row.cost += claim.cost ?? 0;
    vendors.set(key, row);
  }
  return {
    basis: basis(claims.length, NEEDED, from, input.asOf),
    claims,
    totalCost: money ? round1(claims.reduce((s, c) => s + (c.cost ?? 0), 0)) : null,
    byVendor: [...vendors]
      .map(([vendor, row]) => ({
        vendor,
        claims: row.claims,
        cost: money ? round1(row.cost) : null,
      }))
      .sort((a, b) => b.claims - a.claims || a.vendor.localeCompare(b.vendor)),
  };
}
