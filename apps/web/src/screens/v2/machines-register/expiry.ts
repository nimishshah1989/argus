import { groupOfKind, type ServiceExpiryReply, type ServiceGroup } from '@uptimo/shared';

/**
 * Contracts and tests (S82b, ADR 0344): every AMC, warranty, legal test and calibration line with how many days it has
 * left, its state, the four tiles and the next 12 months of what ends or falls due. Pure: the live page hands in the
 * reply and the plant's today.
 */

export type ExpiryState = 'expired' | 'soon' | 'valid' | 'none';

export interface ExpiryRow {
  id: string;
  machineId: string | null;
  machine: string;
  kind: ServiceExpiryReply['lines'][number]['kind'];
  group: ServiceGroup;
  type: string;
  form: string | null;
  vendor: string | null;
  endsOn: string | null;
  /** Days from today to the end or due day: below 0 once it has passed; null with no day. */
  left: number | null;
  state: ExpiryState;
  notRenewing: boolean;
}

export interface ExpirySummary {
  lines: number;
  machinesWithLines: number;
  expired: number;
  soon: number;
  /** Machines (not scrapped) with no AMC or warranty line that ends today or later. */
  noCover: number;
  machines: number;
  /** Lines still running that will not be renewed. */
  notRenewing: number;
}

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

function stateOf(left: number | null, remindDays: number): ExpiryState {
  if (left === null) return 'none';
  if (left < 0) return 'expired';
  return left <= remindDays ? 'soon' : 'valid';
}

/** Every line, soonest first (passed lines first, undated last), with its machine's code. */
export function expiryRows(reply: ServiceExpiryReply, today: string): ExpiryRow[] {
  const codes = new Map(reply.machines.map((m) => [m.id, m.code]));
  const rows = reply.lines.map((line): ExpiryRow => {
    const left = line.endsOn === null ? null : daysBetween(today, line.endsOn);
    return {
      id: line.id,
      machineId: line.machineId,
      machine: line.machineId ? (codes.get(line.machineId) ?? '') : '',
      kind: line.kind,
      group: groupOfKind(line.kind),
      type: line.type,
      form: line.form,
      vendor: line.vendor,
      endsOn: line.endsOn,
      left,
      state: stateOf(left, line.remindDays),
      notRenewing: line.notRenewing,
    };
  });
  return rows.sort(
    (a, b) =>
      (a.left ?? Number.POSITIVE_INFINITY) - (b.left ?? Number.POSITIVE_INFINITY) ||
      a.machine.localeCompare(b.machine) ||
      a.id.localeCompare(b.id),
  );
}

/** The answer line's and the tiles' counts. A line on a scrapped machine is left out of the machine counts. */
export function expirySummary(
  reply: ServiceExpiryReply,
  rows: readonly ExpiryRow[],
): ExpirySummary {
  const live = new Set(reply.machines.map((m) => m.id));
  const covered = new Set(
    rows
      .filter((r) => r.group === 'amc' && r.left !== null && r.left >= 0 && r.machineId)
      .map((r) => r.machineId as string),
  );
  const withLines = new Set(rows.map((r) => r.machineId).filter((id) => id && live.has(id)));
  return {
    lines: rows.length,
    machinesWithLines: withLines.size,
    expired: rows.filter((r) => r.state === 'expired').length,
    soon: rows.filter((r) => r.state === 'soon').length,
    noCover: [...live].filter((id) => !covered.has(id)).length,
    machines: live.size,
    notRenewing: rows.filter((r) => r.notRenewing && r.left !== null && r.left >= 0).length,
  };
}

/** This month and the 11 after it, as `YYYY-MM`. */
export function nextMonths(today: string, count = 12): string[] {
  const [y, m] = today.split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => {
    const at = new Date(Date.UTC(y, m - 1 + i, 1));
    return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
  });
}

/** How many lines of each heading end or fall due in each of the next 12 months (passed and undated left out). */
export function monthCounts(
  rows: readonly ExpiryRow[],
  months: readonly string[],
): Record<ServiceGroup, number[]> {
  const out: Record<ServiceGroup, number[]> = {
    amc: months.map(() => 0),
    legal: months.map(() => 0),
    calibration: months.map(() => 0),
  };
  for (const row of rows) {
    if (row.endsOn === null || row.left === null || row.left < 0) continue;
    const at = months.indexOf(row.endsOn.slice(0, 7));
    if (at >= 0) out[row.group][at]! += 1;
  }
  return out;
}
