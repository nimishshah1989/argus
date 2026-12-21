import type { PoolClient } from 'pg';
import {
  CRITICAL_DAYS,
  isCriticalCandidate,
  plantDayStart,
  qty3,
  spareWaitMinutes,
} from '@uptimo/domain';
import type { CriticalReply, Spare, SparesAnalysisReply } from '@uptimo/shared';
import { refuse, type AuthContext } from '../../kernel/index.js';
import { audit } from '../ops/index.js';
import { tenantInfo } from '../identity/index.js';
import { listsForEngine, machinesByIds, waitReasonsForInsights } from '../plant/index.js';
import { eventsForInsights, reportCodesByTicketIds, ticketFactsByIds } from '../tickets/index.js';
import type { Outcome } from './lines.js';
import * as repo from './repo.js';
import { spareView } from './view.js';

const DAY = 86_400_000;

async function waitsByTicket(tx: PoolClient, from: Date, to: Date): Promise<Map<string, number>> {
  const events = (await eventsForInsights(tx)).map((row) => ({
    ticketId: row.ticket_id as string,
    type: row.type as string,
    at: new Date(row.at as string).toISOString(),
    reason: (row.reason as string | null) ?? null,
    isVendor: (row.is_vendor as boolean | null) ?? null,
  }));
  // The plant words its own reasons: a code that says nothing ("R3") is known by its label, and a vendor reason
  // stays the vendor's.
  const reasons = new Map(
    (await waitReasonsForInsights(tx)).map((row) => [
      String(row.code),
      { label: String(row.label ?? ''), isVendor: row.is_vendor === true },
    ]),
  );
  return spareWaitMinutes(events, from.toISOString(), to.toISOString(), (reason) =>
    reasons.get(reason),
  );
}

/** The critical list, and the spares a supervisor has not yet been asked about (ADR 0090, point 8). */
export async function critical(tx: PoolClient): Promise<CriticalReply> {
  const to = new Date();
  const from = new Date(to.getTime() - CRITICAL_DAYS * DAY);
  const lines = await repo.linesBetween(tx, from, to);
  const waited = await waitsByTicket(tx, from, to);
  const jobs = new Map<string, Set<string>>();
  const sparesOf = new Map<string, Set<string>>();
  for (const line of lines) {
    jobs.set(line.spareId, (jobs.get(line.spareId) ?? new Set()).add(line.ticketId));
    sparesOf.set(line.ticketId, (sparesOf.get(line.ticketId) ?? new Set()).add(line.spareId));
  }
  // A wait says "for a spare", not which one. Only a job that used one spare can pin its wait on that spare.
  const waitedFor = (ticketId: string): boolean =>
    (waited.get(ticketId) ?? 0) > 0 && sparesOf.get(ticketId)?.size === 1;
  const used = await repo.sparesByIds(tx, [...jobs.keys()]);
  const candidates = used
    .map((spare) => {
      const tickets = jobs.get(spare.id) ?? new Set<string>();
      const waits = [...tickets].filter(waitedFor).length;
      return { spare, jobs: tickets.size, waits };
    })
    .filter(({ spare, jobs: n, waits }) =>
      isCriticalCandidate({
        critical: spare.critical,
        decided: spare.criticalDecidedAt !== null,
        active: spare.active,
        pending: spare.pending,
        jobs: n,
        waits,
      }),
    )
    .sort(
      (a, b) => b.waits - a.waits || b.jobs - a.jobs || a.spare.name.localeCompare(b.spare.name),
    );
  const list = await repo.listSpares(tx, { q: '', filter: 'critical', limit: 2000 });
  return {
    candidates: candidates.map((c) => ({
      spare: spareView(c.spare),
      jobs: c.jobs,
      waits: c.waits,
    })),
    list: list.map(spareView),
  };
}

/** A supervisor's yes or no. Both are kept with who and when, so a "no" is not asked again. */
export async function decideCritical(
  tx: PoolClient,
  ctx: AuthContext,
  spareId: string,
  yes: boolean,
): Promise<Outcome<Spare>> {
  const spare = await repo.spareById(tx, spareId, true);
  if (!spare || !spare.active) return { refusal: refuse(404, 'not_found', 'Unknown spare', 'id') };
  if (spare.pending)
    return {
      refusal: refuse(409, 'conflict', 'Match this name to the spare list first', 'id'),
    };
  await repo.updateSpare(tx, spare.id, {
    critical: yes,
    criticalDecidedAt: new Date(),
    criticalDecidedByPersonId: ctx.personId,
  });
  await audit.record(tx, {
    tenantId: ctx.tenantId,
    loginId: ctx.loginId,
    supportGrantId: ctx.supportGrantId,
    action: 'spare.critical',
    entity: 'spare',
    entityId: spare.id,
    before: { critical: spare.critical },
    after: { critical: yes },
  });
  return { ok: spareView((await repo.spareById(tx, spare.id)) as repo.SpareRow) };
}

interface Group {
  key: string;
  label: string;
  tickets: Set<string>;
  lines: number;
  cost: number;
  priced: number;
  qty: number;
  unit: string;
}

class Groups {
  private readonly map = new Map<string, Group>();
  add(key: string, label: string, line: repo.LineRow): void {
    const group = this.map.get(key) ?? {
      key,
      label,
      tickets: new Set<string>(),
      lines: 0,
      cost: 0,
      priced: 0,
      qty: 0,
      unit: line.unit,
    };
    group.tickets.add(line.ticketId);
    group.lines += 1;
    group.qty += line.qty;
    if (line.unitCost !== null) {
      group.cost += line.qty * line.unitCost;
      group.priced += 1;
    }
    this.map.set(key, group);
  }
  rows(hasCost: boolean) {
    return [...this.map.values()]
      .sort((a, b) => b.lines - a.lines || a.label.localeCompare(b.label))
      .map((g) => ({
        key: g.key,
        label: g.label,
        jobs: g.tickets.size,
        lines: g.lines,
        // A group with no priced line shows no money, never a zero that reads as "free".
        cost: hasCost && g.priced > 0 ? Math.round(g.cost * 100) / 100 : null,
        qty: qty3(g.qty),
        unit: g.unit,
      }));
  }
}

const NO_PROBLEM = 'No problem code on the report';
const NO_MACHINE = 'No machine';
const rupees = (value: number): number => Math.round(value * 100) / 100;

interface Facts {
  /** The machine of each ticket, and each machine's code. */
  machineOf: Map<string, string | null>;
  machineCode: Map<string, string>;
  /** The problem code on each ticket's report, and the plant's label for each code. */
  problemOf: Map<string, string>;
  problemLabel: Map<string, string>;
}

/** What the tickets and the plant say about the jobs of the period; spares names none of their tables itself. */
async function factsOf(tx: PoolClient, tenantId: string, ticketIds: string[]): Promise<Facts> {
  const tickets = await ticketFactsByIds(tx, tenantId, ticketIds);
  const machineIds = [...new Set(tickets.flatMap((t) => (t.machineId ? [t.machineId] : [])))];
  const machines = await machinesByIds(tx, tenantId, machineIds);
  const problemOf = new Map<string, string>();
  for (const report of await reportCodesByTicketIds(tx, ticketIds)) {
    const code = (report.maintCode ?? '').trim();
    if (code !== '') problemOf.set(report.ticketId, code);
  }
  const lists = (await listsForEngine(tx)).filter((row) => row.list === 'maint_code');
  return {
    machineOf: new Map(tickets.map((t) => [t.id, t.machineId])),
    machineCode: new Map(machines.map((m) => [m.id, m.code])),
    problemOf,
    problemLabel: new Map(lists.map((row) => [String(row.code), String(row.label ?? '')])),
  };
}

function usedTables(lines: readonly repo.LineRow[], facts: Facts, hasCost: boolean) {
  const bySpare = new Groups();
  const byMachine = new Groups();
  const byProblem = new Groups();
  for (const line of lines) {
    bySpare.add(line.spareId, line.pending ? line.name : `${line.code} · ${line.name}`, line);
    const machineId = facts.machineOf.get(line.ticketId) ?? '';
    byMachine.add(machineId, facts.machineCode.get(machineId) ?? NO_MACHINE, line);
    const code = facts.problemOf.get(line.ticketId) ?? '';
    const label = facts.problemLabel.get(code);
    byProblem.add(code, code === '' ? NO_PROBLEM : label ? `${code} · ${label}` : code, line);
  }
  const plain = (rows: ReturnType<Groups['rows']>) =>
    rows.map(({ key, label, jobs, lines: count, cost }) => ({
      key,
      label,
      jobs,
      lines: count,
      cost,
    }));
  return {
    bySpare: bySpare.rows(hasCost),
    byMachine: plain(byMachine.rows(hasCost)),
    byProblem: plain(byProblem.rows(hasCost)),
  };
}

function waitingTable(waited: Map<string, number>, facts: Facts): SparesAnalysisReply['waiting'] {
  const byMachine = new Map<
    string,
    { key: string; label: string; jobs: number; minutes: number }
  >();
  let minutes = 0;
  for (const [ticketId, waitedFor] of waited) {
    const key = facts.machineOf.get(ticketId) ?? '';
    const row = byMachine.get(key) ?? {
      key,
      label: facts.machineCode.get(key) ?? NO_MACHINE,
      jobs: 0,
      minutes: 0,
    };
    row.jobs += 1;
    row.minutes += waitedFor;
    minutes += waitedFor;
    byMachine.set(key, row);
  }
  return {
    jobs: waited.size,
    minutes,
    byMachine: [...byMachine.values()].sort((a, b) => b.minutes - a.minutes),
  };
}

/**
 * What the period used: per spare, per machine and per problem code, and the minutes jobs waited for a spare. Money
 * appears only when at least one line has a price (ADR 0090, point 10) and the reader may see money.
 */
export async function analysis(
  tx: PoolClient,
  tenantId: string,
  period: { from: string; to: string },
  money: boolean,
): Promise<SparesAnalysisReply> {
  // The period's days are the plant's days: each begins at the plant's own midnight, not at UTC's.
  const { time_zone: zone } = await tenantInfo(tx, tenantId);
  const dayAfter = new Date(new Date(`${period.to}T00:00:00.000Z`).getTime() + DAY);
  const from = plantDayStart(period.from, zone);
  const to = plantDayStart(dayAfter.toISOString().slice(0, 10), zone);
  const lines = await repo.linesBetween(tx, from, to);
  const waited = await waitsByTicket(tx, from, to);
  const ticketIds = [...new Set([...lines.map((l) => l.ticketId), ...waited.keys()])];
  const facts = await factsOf(tx, tenantId, ticketIds);
  // Money is for heads and admin, like every other rupee figure (DATA-MAP).
  const hasCost = money && lines.some((line) => line.unitCost !== null);
  const total = lines.reduce((sum, l) => sum + l.qty * (l.unitCost ?? 0), 0);
  return {
    from: period.from,
    to: period.to,
    hasCost,
    totals: {
      jobs: new Set(lines.map((l) => l.ticketId)).size,
      lines: lines.length,
      cost: hasCost ? rupees(total) : null,
    },
    ...usedTables(lines, facts, hasCost),
    waiting: waitingTable(waited, facts),
  };
}
