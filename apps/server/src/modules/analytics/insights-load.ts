import type { PoolClient } from 'pg';
import { isBreakdownChannel } from '@uptimo/shared';
import type {
  InsightCover,
  InsightEvent,
  InsightInput,
  InsightIntervention,
  InsightMachine,
  InsightPerson,
  InsightPmPlan,
  InsightReport,
  InsightTicket,
} from '@uptimo/domain/insights';
import {
  createRedactor,
  peopleForEngine,
  personCode,
  personNames,
  redactionTerms,
  tenantInfo,
} from '../identity/index.js';
import {
  assetRegistersForEngine,
  interventionsForInsights,
  listsForEngine,
  machinesForEngine,
  pmPlansForInsights,
  waitReasonsForInsights,
} from '../plant/index.js';
import { eventsForInsights, reportsForInsights, ticketsForInsights } from '../tickets/index.js';

type Db = Pick<PoolClient, 'query'>;
type Row = Record<string, unknown>;
type Clean = (value: string | null) => string | null;

const iso = (value: unknown): string | null =>
  value === null || value === undefined ? null : new Date(value as string | Date).toISOString();
const text = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);
const num = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const machine = (row: Row): InsightMachine => ({
  id: row.id as string,
  code: row.code as string,
  cell: text(row.cell),
  segment: text(row.segment),
  make: text(row.make),
  model: text(row.model),
  criticality: row.criticality as InsightMachine['criticality'],
  status: row.status as InsightMachine['status'],
});

const ticket = (row: Row): InsightTicket => ({
  id: row.id as string,
  ref: row.ref as string,
  kind: row.kind as InsightTicket['kind'],
  status: row.status as InsightTicket['status'],
  machineId: text(row.machine_id),
  reportedAt: iso(row.reported_at)!,
  closedAt: iso(row.closed_at),
  source: isBreakdownChannel(row.raised_channel as string | null) ? 'live' : 'history',
  raisedChannel: String(row.raised_channel),
  responseMin: num(row.response_min),
  activeMin: num(row.active_min),
  waitMin: num(row.wait_min),
  vendorMin: num(row.vendor_min),
  handoverWaitMin: num(row.handover_wait_min),
  downtimeMin: num(row.downtime_min),
  repairMin: num(row.repair_min),
  transfers: num(row.transfers) ?? 0,
  scheduledOn: text(row.task_expected_on),
});

const event = (row: Row): InsightEvent => ({
  ticketId: row.ticket_id as string,
  type: row.type as string,
  at: iso(row.at)!,
  reason: text(row.reason),
  isVendor: typeof row.is_vendor === 'boolean' ? row.is_vendor : null,
});

/** A PM report's readings: numbers only, anything else dropped. */
function readingsOf(value: unknown): Record<string, number> | null {
  if (value === null || value === undefined || typeof value !== 'object') return null;
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>))
    if (typeof raw === 'number' && Number.isFinite(raw)) out[key] = raw;
  return out;
}

function reportOf(row: Row, clean: Clean, label: { failure: Label; maint: Label }): InsightReport {
  return {
    id: row.id as string,
    ticketId: text(row.ticket_id),
    machineId: row.machine_id as string,
    date: row.date as string,
    shift: String(row.shift_code),
    problem: clean(String(row.problem)) ?? '',
    correctiveAction: clean(text(row.corrective_action)),
    downtimeMin: num(row.downtime_min) ?? 0,
    responseMin: num(row.response_min),
    maintCode: text(row.maint_code),
    maintLabel: label.maint(row.maint_code),
    category: text(row.breakdown_category),
    spareUsed: clean(text(row.spare_used)),
    spareCost: num(row.spare_cost),
    doneBy: row.done_by as string[],
    failure: {
      component: label.failure(row.failure_component),
      mode: label.failure(row.failure_mode),
      cause: label.failure(row.failure_cause),
      action: label.failure(row.failure_action),
    },
    readings: row.readings === null || row.readings === undefined ? null : readingsOf(row.readings),
  };
}

function pmPlan(row: Row, machineId: string | null): InsightPmPlan {
  const checklist = Array.isArray(row.checklist) ? (row.checklist as Row[]) : [];
  return {
    id: row.id as string,
    machineId,
    title: String(row.title),
    intervalDays: num(row.interval_days),
    readings: checklist
      .filter((item) => item.kind === 'reading')
      .map((item) => ({
        id: String(item.id),
        label: String(item.label),
        unit: String(item.unit ?? ''),
      })),
    active: row.active === true,
  };
}

function intervention(row: Row, clean: Clean): InsightIntervention {
  const after = (row.after as Record<string, unknown> | null) ?? {};
  const control = Array.isArray(row.control) ? (row.control as unknown[]).map(String) : [];
  return {
    id: row.id as string,
    machineId: text(row.machine_id),
    pmPlanId: text(row.pm_plan_id),
    changedOn: row.changed_on as string,
    what: typeof after.what === 'string' ? (clean(after.what) ?? '') : '',
    control,
  };
}

const coverOf = (rows: readonly Row[]): InsightCover[] =>
  rows
    .filter((row) => (row.kind === 'amc' || row.kind === 'warranty') && row.machine_id)
    .map((row) => ({
      id: row.id as string,
      kind: row.kind as InsightCover['kind'],
      machineId: row.machine_id as string,
      vendor: text(row.vendor),
      startsOn: text(row.starts_on),
      endsOn: text(row.ends_on),
    }));

type Label = (code: unknown) => string | null;

/** The code a report stores, as its label in the plant's list; an unknown code prints as stored. */
function labelsOf(lists: readonly Row[], list: string): Label {
  const labels = new Map(
    lists.filter((row) => row.list === list).map((row) => [String(row.code), String(row.label)]),
  );
  return (code) => {
    const value = text(code)?.trim();
    return value ? (labels.get(value) ?? value) : null;
  };
}

/**
 * Plans by machine: a machine plan as it is, a category plan once for every machine of that category (same plan id),
 * so the insights that look a plan up by machine (advice, readings, data health) see category plans too.
 */
function plansPerMachine(rows: readonly Row[], machines: readonly Row[]): InsightPmPlan[] {
  return rows.flatMap((row) => {
    if (row.machine_id) return [pmPlan(row, row.machine_id as string)];
    return machines
      .filter((m) => m.category !== null && m.category === row.category)
      .map((m) => pmPlan(row, m.id as string));
  });
}

/** A maintenance code as the platform writes it, `ATC (Automatic Tool Changer)` (as `codeTitle` does). */
function maintTitlesOf(lists: readonly Row[]): Label {
  const plain = labelsOf(lists, 'maint_code');
  return (code) => {
    const value = text(code)?.trim();
    if (!value) return null;
    const label = plain(value)!.split('—')[0]!.trim();
    return label === value || label === '' ? value : `${value} (${label})`;
  };
}

/**
 * The plant's rows as the insight layer's input, read through the plant, tickets and identity interfaces in the
 * tenant's transaction. Free text passes the plant's redactor, as the engine's loader does; people carry their
 * names because the coverage insight names who has done a repair (ADR 0059: screens show real names).
 */
export async function loadInsightInput(
  tx: Db,
  tenantId: string,
  window: { asOf: string; from: string | null; rupeesPerHour: number | null },
): Promise<InsightInput> {
  const { asOf, from, rupeesPerHour } = window;
  const { time_zone: timeZone } = await tenantInfo(tx, tenantId);
  const redactor = createRedactor(await redactionTerms(tx, tenantId));
  const clean: Clean = (value) => (value === null ? null : (redactor.redact(value) as string));
  const names = await personNames(tx, tenantId);
  const machineRows = await machinesForEngine(tx);
  const lists = await listsForEngine(tx);
  const label = { failure: labelsOf(lists, 'failure_code'), maint: maintTitlesOf(lists) };
  const people: InsightPerson[] = (await peopleForEngine(tx)).map((row) => ({
    id: row.id,
    displayName: names.get(personCode(row.id)) ?? 'Former staff',
    team: row.team as InsightPerson['team'],
    active: row.active,
  }));
  return {
    asOf,
    from,
    timeZone,
    machines: machineRows.map(machine),
    people,
    tickets: (await ticketsForInsights(tx)).map(ticket),
    events: (await eventsForInsights(tx)).map(event),
    reports: (await reportsForInsights(tx)).map((row) => reportOf(row, clean, label)),
    pmPlans: plansPerMachine(await pmPlansForInsights(tx), machineRows),
    interventions: (await interventionsForInsights(tx)).map((row) => intervention(row, clean)),
    cover: coverOf(await assetRegistersForEngine(tx, tenantId)),
    waitReasons: (await waitReasonsForInsights(tx)).map((row) => ({
      code: String(row.code),
      label: String(row.label),
      isVendor: row.is_vendor === true,
    })),
    rupeesPerHour,
  };
}
