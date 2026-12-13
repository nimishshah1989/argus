import {
  basis,
  byId,
  closedLiveBreakdowns,
  hoursOf,
  minutesBetween,
  sum,
  WINDOW_DAYS,
  windowStart,
} from './common.js';
import { plantDay } from '../analytics/plant-day.js';
import type { Basis, InsightCover, InsightEvent, InsightInput, InsightTicket } from './types.js';

/**
 * Insight 2, hours lost waiting for spares and vendors. Each pause on a closed live breakdown is one wait: from the
 * pause to the next resume or close (the rule `figures.ts` uses for the ticket's own wait minutes). A wait is grouped
 * by its reason; a spare wait is named by the part the closing report used, and a vendor wait by the machine's AMC or
 * warranty vendor on that day, because the pause itself names neither.
 */
export interface Wait {
  ticketId: string;
  reason: string;
  isVendor: boolean;
  minutes: number;
  at: string;
}

export interface WaitGroup {
  key: string;
  label: string;
  waits: number;
  hours: number;
  ticketIds: string[];
}

export interface WaitsInsight {
  basis: Basis;
  totalHours: number;
  byReason: (WaitGroup & { isVendor: boolean })[];
  byPart: WaitGroup[];
  byVendor: WaitGroup[];
}

const NEEDED = 5;
const NOT_A_PART = new Set(['', '-', 'na', 'n/a', 'nil', 'no', 'none', 'yes']);
const SPARE = /spare|part|material|store/i;
const UNNAMED_VENDOR = 'Vendor not named';

/** The waits of one ticket, in order. A pause still open at the close ends at the close. */
export function waitsOf(ticket: InsightTicket, events: readonly InsightEvent[]): Wait[] {
  const waits: Wait[] = [];
  let open: InsightEvent | null = null;
  const sorted = [...events].sort((a, b) => a.at.localeCompare(b.at));
  for (const event of sorted) {
    if (event.type === 'pause') open = event;
    else if ((event.type === 'resume' || event.type === 'close') && open) {
      waits.push({
        ticketId: ticket.id,
        reason: open.reason ?? 'unknown',
        isVendor: open.isVendor,
        minutes: minutesBetween(open.at, event.at),
        at: open.at,
      });
      open = null;
    }
  }
  return waits;
}

export const partKey = (text: string | null): string | null => {
  const key = (text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return NOT_A_PART.has(key) ? null : key;
};

function vendorOn(cover: readonly InsightCover[], machineId: string | null, day: string): string {
  const line = cover.find(
    (c) =>
      c.machineId === machineId &&
      c.vendor !== null &&
      (c.startsOn === null || c.startsOn <= day) &&
      (c.endsOn === null || c.endsOn >= day),
  );
  return line?.vendor ?? UNNAMED_VENDOR;
}

class Groups {
  private readonly map = new Map<string, WaitGroup>();
  add(key: string, label: string, wait: Wait): void {
    const group = this.map.get(key) ?? { key, label, waits: 0, hours: 0, ticketIds: [] };
    group.waits += 1;
    group.hours += wait.minutes;
    if (!group.ticketIds.includes(wait.ticketId)) group.ticketIds.push(wait.ticketId);
    this.map.set(key, group);
  }
  /** Minutes become hours once, at the end, so rounding never adds up. */
  rows(): WaitGroup[] {
    return [...this.map.values()]
      .map((group) => ({ ...group, hours: hoursOf(group.hours) }))
      .sort((a, b) => b.hours - a.hours || a.label.localeCompare(b.label));
  }
}

function addPart(groups: Groups, used: string | null, wait: Wait): void {
  const key = partKey(used);
  if (key !== null && used !== null) groups.add(key, used.trim(), wait);
}

interface WaitContext {
  machineId: string | null;
  spareUsed: string | null;
}

function groupWaits(
  waits: readonly Wait[],
  input: InsightInput,
  contextOf: (ticketId: string) => WaitContext,
) {
  const reasons = new Map(input.waitReasons.map((r) => [r.code, r]));
  const groups = { reason: new Groups(), part: new Groups(), vendor: new Groups() };
  const vendorFlags = new Map<string, boolean>();
  for (const wait of waits) {
    const reason = reasons.get(wait.reason);
    const isVendor = wait.isVendor || reason?.isVendor === true;
    vendorFlags.set(wait.reason, isVendor);
    groups.reason.add(wait.reason, reason?.label ?? wait.reason, wait);
    const context = contextOf(wait.ticketId);
    if (isVendor) {
      const vendor = vendorOn(input.cover, context.machineId, plantDay(wait.at, input.timeZone));
      groups.vendor.add(vendor.toLowerCase(), vendor, wait);
    } else if (SPARE.test(`${wait.reason} ${reason?.label ?? ''}`)) {
      addPart(groups.part, context.spareUsed, wait);
    }
  }
  return { groups, vendorFlags };
}

export function waitsInsight(input: InsightInput): WaitsInsight {
  const from = windowStart(input.asOf, WINDOW_DAYS.live);
  const tickets = closedLiveBreakdowns(input, from);
  const eventsOf = new Map<string, InsightEvent[]>();
  for (const event of input.events) {
    const list = eventsOf.get(event.ticketId);
    if (list) list.push(event);
    else eventsOf.set(event.ticketId, [event]);
  }
  const reportOf = new Map(input.reports.map((r) => [r.ticketId, r]));
  const ticketsById = byId(tickets);
  const waits = tickets.flatMap((t) => waitsOf(t, eventsOf.get(t.id) ?? []));
  const { groups, vendorFlags } = groupWaits(waits, input, (id) => ({
    machineId: ticketsById.get(id)?.machineId ?? null,
    spareUsed: reportOf.get(id)?.spareUsed ?? null,
  }));
  return {
    basis: basis(waits.length, NEEDED, from, input.asOf),
    totalHours: hoursOf(sum(waits.map((w) => w.minutes))),
    byReason: groups.reason
      .rows()
      .map((g) => ({ ...g, isVendor: vendorFlags.get(g.key) ?? false })),
    byPart: groups.part.rows(),
    byVendor: groups.vendor.rows(),
  };
}
