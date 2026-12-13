import {
  basis,
  byId,
  closedLiveBreakdowns,
  groupBy,
  hoursOf,
  round1,
  sum,
  WINDOW_DAYS,
  windowStart,
} from './common.js';
import type { Basis, InsightInput, InsightTicket } from './types.js';

/**
 * Insight 1, where the downtime went: each closed live breakdown's downtime split into the minutes the ticket already
 * stores. Response is waiting for a technician, waiting is paused for spares, tools or approval (vendor minutes taken
 * out), vendor is paused for an outside party, handover is the gap after a shift transfer, and repair is the rest.
 *
 * The parts add to the downtime exactly. When the stored waits are more than the downtime (a machine marked running
 * before the waits ended), the waits are scaled down to fit and repair is zero, so no hour is counted twice.
 */
export const SPLIT_PARTS = ['response', 'waiting', 'vendor', 'handover', 'repair'] as const;
export type SplitPart = (typeof SPLIT_PARTS)[number];

export type SplitMinutes = Record<SplitPart, number>;

export interface SplitRow {
  key: string;
  label: string;
  tickets: number;
  hours: Record<SplitPart, number>;
  totalHours: number;
}

export interface DowntimeSplit {
  basis: Basis;
  plant: SplitRow;
  /** Share of downtime per part, 0..1, one decimal of a percent. */
  shares: Record<SplitPart, number>;
  /** The largest part that is not repair, when it is at least a fifth of the downtime: the problem to lead with. */
  leadingWait: { part: Exclude<SplitPart, 'repair'>; share: number } | null;
  byMachine: SplitRow[];
  byCell: SplitRow[];
  ticketIds: string[];
}

const LEAD_SHARE = 0.2;
const NEEDED = 10;
const TOP = 10;

export function splitOf(ticket: InsightTicket): SplitMinutes {
  const downtime = Math.max(0, ticket.downtimeMin ?? 0);
  const vendor = Math.max(0, ticket.vendorMin ?? 0);
  const waits = {
    response: Math.max(0, ticket.responseMin ?? 0),
    waiting: Math.max(0, (ticket.waitMin ?? 0) - vendor),
    vendor,
    handover: Math.max(0, ticket.handoverWaitMin ?? 0),
  };
  const waited = waits.response + waits.waiting + waits.vendor + waits.handover;
  if (waited <= downtime) return { ...waits, repair: downtime - waited };
  const scale = waited === 0 ? 0 : downtime / waited;
  return {
    response: waits.response * scale,
    waiting: waits.waiting * scale,
    vendor: waits.vendor * scale,
    handover: waits.handover * scale,
    repair: 0,
  };
}

function rowOf(key: string, label: string, tickets: readonly InsightTicket[]): SplitRow {
  const minutes = tickets.map(splitOf);
  const hours = Object.fromEntries(
    SPLIT_PARTS.map((part) => [part, hoursOf(sum(minutes.map((m) => m[part])))]),
  ) as Record<SplitPart, number>;
  const total = sum(minutes.map((m) => sum(SPLIT_PARTS.map((part) => m[part]))));
  return { key, label, tickets: tickets.length, hours, totalHours: hoursOf(total) };
}

const byTotal = (a: SplitRow, b: SplitRow): number =>
  b.totalHours - a.totalHours || a.label.localeCompare(b.label);

export function downtimeSplit(input: InsightInput): DowntimeSplit {
  const from = windowStart(input.asOf, WINDOW_DAYS.live);
  const tickets = closedLiveBreakdowns(input, from);
  const machines = byId(input.machines);
  const plant = rowOf('plant', 'Plant', tickets);
  const minutes = tickets.map(splitOf);
  const totalMin = sum(minutes.map((m) => sum(SPLIT_PARTS.map((part) => m[part]))));
  const shares = Object.fromEntries(
    SPLIT_PARTS.map((part) => [
      part,
      totalMin === 0 ? 0 : round1((sum(minutes.map((m) => m[part])) / totalMin) * 100) / 100,
    ]),
  ) as Record<SplitPart, number>;
  const waits = SPLIT_PARTS.filter(
    (part): part is Exclude<SplitPart, 'repair'> => part !== 'repair',
  );
  const top = [...waits].sort((a, b) => shares[b] - shares[a])[0]!;
  const leadingWait =
    tickets.length >= NEEDED && shares[top] >= LEAD_SHARE
      ? { part: top, share: shares[top] }
      : null;
  const machineRows = [...groupBy(tickets, (t) => t.machineId)].map(([id, rows]) =>
    rowOf(id, machines.get(id)?.code ?? id, rows),
  );
  const cellRows = [
    ...groupBy(tickets, (t) => (t.machineId ? (machines.get(t.machineId)?.cell ?? '—') : null)),
  ].map(([cell, rows]) => rowOf(cell, cell, rows));
  return {
    basis: basis(tickets.length, NEEDED, from, input.asOf),
    plant,
    shares,
    leadingWait,
    byMachine: machineRows.sort(byTotal).slice(0, TOP),
    byCell: cellRows.sort(byTotal),
    ticketIds: tickets.map((t) => t.id),
  };
}

/** Insight 12, shift handover cost: how much longer a breakdown takes when it crosses a shift. */
export interface HandoverCost {
  basis: Basis;
  crossed: number;
  stayed: number;
  /** Median downtime hours of each group; null with no rows. */
  medianCrossedHours: number | null;
  medianStayedHours: number | null;
  /** Hours spent waiting for the next shift to pick a job up, summed. */
  handoverWaitHours: number;
  /** The crossed tickets, longest handover wait first. */
  ticketIds: string[];
}

const HANDOVER_NEEDED = 5;

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function handoverCost(input: InsightInput): HandoverCost {
  const from = windowStart(input.asOf, WINDOW_DAYS.live);
  const tickets = closedLiveBreakdowns(input, from);
  const crossed = tickets.filter((t) => t.transfers > 0);
  const stayed = tickets.filter((t) => t.transfers === 0);
  const downtime = (rows: readonly InsightTicket[]) =>
    median(rows.map((t) => (t.downtimeMin ?? 0) / 60));
  const medianOf = (rows: readonly InsightTicket[]) => {
    const value = downtime(rows);
    return value === null ? null : round1(value);
  };
  return {
    basis: basis(crossed.length, HANDOVER_NEEDED, from, input.asOf),
    crossed: crossed.length,
    stayed: stayed.length,
    // No comparison until five crossed jobs: one long job would read as a pattern.
    medianCrossedHours: crossed.length >= HANDOVER_NEEDED ? medianOf(crossed) : null,
    medianStayedHours: crossed.length >= HANDOVER_NEEDED ? medianOf(stayed) : null,
    handoverWaitHours: hoursOf(sum(crossed.map((t) => t.handoverWaitMin ?? 0))),
    ticketIds: [...crossed]
      .sort((a, b) => (b.handoverWaitMin ?? 0) - (a.handoverWaitMin ?? 0))
      .map((t) => t.id),
  };
}
