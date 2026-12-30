import { dmyOf, perMonth, rupeesYear, WINDOW_DAYS } from './common.js';
import type { CoverClaims } from './cover-claims.js';
import type { Coverage, CoverageRow } from './coverage.js';
import { GAP_SHARE, type DataHealth } from './data-health.js';
import type { FirstFix } from './first-fix.js';
import type { PmDrift } from './pm-drift.js';
import type { InboxItem, InsightInput } from './types.js';
import type { WaitGroup, WaitsInsight } from './waits.js';

/**
 * The action-inbox items the insights raise (ADR 0072's `InboxItem`). Only problems: a figure that is fine raises
 * nothing. The inbox ranks by `rupeesYear`, then `hoursMonth`; a warranty claim's `rupeesYear` is its one-off spare
 * cost, the money at stake, and a coverage or drift risk has no hours to rank by yet.
 */
export interface InboxSources {
  firstFix: FirstFix;
  waits: WaitsInsight;
  coverage: Coverage;
  claims: CoverClaims;
  drift: PmDrift;
  health: DataHealth;
}

const refOf = (input: InsightInput, id: string): string =>
  input.tickets.find((t) => t.id === id)?.ref ?? id;
const machinePath = (id: string) => `/analytics/machines/${id}`;
const ticketPath = (id: string) => `/desk/${id}`;
const RECENT = 30;
const BOUNCE_DAYS = 7;
const LEAST_WAITS = 2;
const LEAST_WAIT_HOURS = 4;
const LEAST_FIXES = 5;
const LEAST_GAP_ROWS = 10;

function bounceItems(source: FirstFix, input: InsightInput): InboxItem[] {
  return source.bounces
    .filter((b) => b.days <= BOUNCE_DAYS && b.repeatDate > recentStart(input.asOf))
    .map((b) => ({
      id: `bounce-back:${b.repeatReportId}`,
      kind: 'bounce-back',
      tone: 'loss',
      entities: [{ kind: 'machine', id: b.machineId, label: b.machineCode }],
      // "0 days after" and "1 days after" read as typos: the same day, and one day.
      title:
        b.days === 0
          ? `${b.machineCode} broke again the same day as its ${b.fault} fix`
          : `${b.machineCode} broke again ${b.days} day${b.days === 1 ? '' : 's'} after its ${b.fault} fix`,
      why: `Fixed on ${dmyOf(b.firstDate)}, down again on ${dmyOf(b.repeatDate)} for the same fault.`,
      size: {
        hoursMonth: b.repeatDowntimeHours,
        rupeesYear: rupeesYear(b.repeatDowntimeHours, input),
      },
      action: {
        // It opens one ticket (the repeat; the first fix only when the repeat has none): the words say which.
        label: b.repeatTicketId ? 'Open the repeat ticket' : 'Open the first ticket',
        destination: ticketPath(b.repeatTicketId ?? b.firstTicketId ?? ''),
      },
      owner: null,
      status: 'open',
      source: 'insights.first-fix',
    }));
}

function recentStart(asOf: string, days: number = RECENT): string {
  const day = new Date(`${asOf}T00:00:00Z`).getTime() - days * 86_400_000;
  return new Date(day).toISOString().slice(0, 10);
}

function waitItems(
  rows: readonly WaitGroup[],
  kind: 'spares-wait' | 'vendor-wait',
  input: InsightInput,
): InboxItem[] {
  return rows
    .filter((g) => g.waits >= LEAST_WAITS || g.hours >= LEAST_WAIT_HOURS)
    .map((g) => {
      const hoursMonth = perMonth(g.hours * 60, WINDOW_DAYS.live);
      return {
        id: `${kind}:${g.key}`,
        kind,
        tone: 'loss' as const,
        entities: g.ticketIds
          .slice(0, 3)
          .map((id) => ({ kind: 'ticket' as const, id, label: refOf(input, id) })),
        title: `${g.label}: ${g.waits} waits, ${g.hours} hours in ${WINDOW_DAYS.live} days`,
        why:
          kind === 'spares-wait'
            ? 'Machines stood waiting for this part. Keeping it in stock removes the wait.'
            : 'Machines stood waiting for this vendor. Check the response they owe under the AMC.',
        size: { hoursMonth, rupeesYear: rupeesYear(hoursMonth, input) },
        action: { label: 'See the waits', destination: ticketPath(g.ticketIds[0] ?? '') },
        owner: null,
        status: 'open' as const,
        source: 'insights.waits',
      };
    });
}

function coverageItem(row: CoverageRow, what: 'machine' | 'category'): InboxItem {
  const active = row.fixers.filter((f) => f.active);
  const title =
    row.risk === 'none-active'
      ? `Nobody still here has fixed ${row.label}`
      : `Only ${active[0]!.name} has fixed ${row.label}`;
  return {
    id: `single-technician:${what}:${row.key}`,
    kind: 'single-technician',
    tone: 'risk',
    entities: [
      ...(what === 'machine' ? [{ kind: 'machine' as const, id: row.key, label: row.label }] : []),
      ...active.map((f) => ({ kind: 'person' as const, id: f.personId, label: f.name })),
    ],
    title,
    why: `${row.fixes} breakdowns in the last year. If that person is away, nobody on the team has done this repair.`,
    size: { hoursMonth: null, rupeesYear: null },
    action:
      what === 'machine'
        ? { label: 'Open the machine', destination: machinePath(row.key) }
        : { label: 'Plan a handover', destination: '/analytics/today' },
    owner: null,
    status: 'open',
    source: 'insights.coverage',
  };
}

function claimItems(source: CoverClaims, since: string): InboxItem[] {
  return source.claims
    .filter((claim) => claim.date >= since)
    .map((claim) => ({
      id: `warranty-claim:${claim.reportId}`,
      kind: 'warranty-claim',
      tone: 'decide',
      entities: [{ kind: 'machine', id: claim.machineId, label: claim.machineCode }],
      title: `${claim.machineCode}: paid spare while under ${claim.coverKind === 'amc' ? 'AMC' : 'warranty'}`,
      why: `${claim.spare ?? 'A spare'} on ${dmyOf(claim.date)}; cover with ${claim.vendor ?? 'the vendor'} runs to ${claim.coverEnds ? dmyOf(claim.coverEnds) : 'an unknown date'}. Check whether it can be claimed.`,
      size: { hoursMonth: null, rupeesYear: claim.cost },
      action: {
        label: 'Open the ticket',
        destination: claim.ticketId ? ticketPath(claim.ticketId) : machinePath(claim.machineId),
      },
      owner: null,
      status: 'open',
      source: 'insights.cover-claims',
    }));
}

function driftItems(source: PmDrift, since: string): InboxItem[] {
  return source.flagged
    .filter((s) => (s.points[s.points.length - 1]?.date ?? '') >= since)
    .map((s) => ({
      id: `pm-drift:${s.machineId}:${s.itemId}`,
      kind: 'pm-drift',
      tone: 'risk',
      entities: [{ kind: 'machine', id: s.machineId, label: s.machineCode }],
      title: `${s.machineCode}: ${s.label} is ${s.flag === 'outside' ? 'outside its normal range' : `going ${s.direction}`}`,
      why:
        s.flag === 'outside'
          ? `The latest PM reading is outside the band of its earlier ${s.readings - 1} readings.`
          : 'The last four PM readings moved the same way each time.',
      size: { hoursMonth: null, rupeesYear: null },
      action: { label: 'Open the machine', destination: machinePath(s.machineId) },
      owner: null,
      status: 'open',
      source: 'insights.pm-drift',
    }));
}

function gapItems(source: DataHealth): InboxItem[] {
  return source.gaps
    .filter((gap) => gap.rows >= LEAST_GAP_ROWS && gap.share !== null && gap.share >= GAP_SHARE)
    .map((gap) => ({
      id: `data-gap:${gap.key}`,
      kind: 'data-gap',
      tone: 'plan',
      entities: [],
      title: `${Math.round((gap.share ?? 0) * 100)}%: ${gap.label.toLowerCase()}`,
      why: 'The waiting, spares and failure insights cannot see what is not filled in.',
      size: { hoursMonth: null, rupeesYear: null },
      action: { label: 'See the tickets', destination: ticketPath(gap.ticketIds[0] ?? '') },
      owner: null,
      status: 'open',
      source: 'insights.data-health',
    }));
}

/** Who-can-fix-it risks, once the insight has its 30 fixes and each machine or category at least five. */
function coverageItems(source: Coverage): InboxItem[] {
  if (!source.basis.enough) return [];
  const ripe = (row: { risk: unknown; fixes: number }) => row.risk && row.fixes >= LEAST_FIXES;
  return [
    ...source.machines.filter(ripe).map((row) => coverageItem(row, 'machine')),
    ...source.categories.filter(ripe).map((row) => coverageItem(row, 'category')),
  ];
}

export function inboxItems(sources: InboxSources, input: InsightInput): InboxItem[] {
  return [
    ...bounceItems(sources.firstFix, input),
    ...waitItems(sources.waits.byPart, 'spares-wait', input),
    ...waitItems(sources.waits.byVendor, 'vendor-wait', input),
    ...coverageItems(sources.coverage),
    // Claims and readings from years back are not actionable: only the last 90 days raise an alert.
    ...claimItems(sources.claims, recentStart(input.asOf, WINDOW_DAYS.live)),
    ...driftItems(sources.drift, recentStart(input.asOf, WINDOW_DAYS.live)),
    ...gapItems(sources.health),
  ].sort(
    (a, b) =>
      (b.size.rupeesYear ?? -1) - (a.size.rupeesYear ?? -1) ||
      (b.size.hoursMonth ?? -1) - (a.size.hoursMonth ?? -1) ||
      a.id.localeCompare(b.id),
  );
}
