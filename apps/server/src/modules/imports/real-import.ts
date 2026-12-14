import { withTenant } from '@uptimo/db';
import type { Pool, PoolClient } from 'pg';
import {
  activePeople,
  ensurePendingPerson,
  erasedNamesAmong,
  normaliseName,
} from '../identity/index.js';
import { activeListItems, activeMachineByCode } from '../plant/index.js';
import {
  importTickets,
  lockRefCounter,
  raiseRefCounter,
  refCounterRows,
  refsByIds,
  setParent,
  ticketParents,
  type ImportedTicketRow,
} from '../tickets/index.js';
import { ImportFatalError, markBatchFatal, openBatch } from './batch.js';
import type { AfterImport } from './bhavin.js';
import { REAL_SOURCE, parseBhavinExport, type RealTicket } from './bhavin-export.js';
import { loadBatchSnapshot } from './fingerprint-sql.js';
import { makeCompletionFingerprint } from './fingerprint.js';
import { canonicalSha256, normalizeKey } from './json.js';
import { checkTicketFigures, type FigureCheck } from './real-oracle.js';
import { namesIn, toRow, type RowContext } from './real-rows.js';
import { personName } from './real-people.js';
import {
  finishBatch,
  insertPendingRow,
  isErasedPayload,
  provenanceRows,
  updateImportRow,
} from './repo.js';
import { makeRawEnvelope, type CompletionFingerprint } from './schema.js';

export interface RealImportStats {
  contract: typeof REAL_SOURCE;
  status: 'done' | 'failed';
  tickets: number;
  imported: number;
  skipped: number;
  /** Tickets that name a person created by this import whose name matches an erased one: imported, to be looked at. */
  possiblyErasedMatches: number;
  possiblyErasedRows: number[];
  events: number;
  crew: number;
  segments: number;
  reports: number;
  pendingPeople: number;
  figures: Record<FigureCheck['verdict'], number> & { differences: FigureCheck[] };
  refCounters: { BD: number; WR: number };
  /** `keepHeld` only: tickets this import loaded before and whose file content has changed since; left as they are. */
  changedSinceLoad: string[];
  /** `keepHeld` only: tickets the plant holds under the same number from another load; left as they are. */
  heldElsewhere: string[];
  fatal: { message: string } | null;
  completion: CompletionFingerprint | null;
}

const NO_ALIASES = { machines: {}, people: {}, maintenanceCodes: {} };

function summarise(checks: FigureCheck[]): RealImportStats['figures'] {
  const count = (verdict: FigureCheck['verdict']) =>
    checks.filter((c) => c.verdict === verdict).length;
  return {
    equal: count('equal'),
    edit: count('edit'),
    rule: count('rule'),
    timing: count('timing'),
    unexplained: count('unexplained'),
    differences: checks.filter((c) => c.verdict !== 'equal'),
  };
}

async function resolvePeople(
  tx: PoolClient,
  tenantId: string,
  tickets: RealTicket[],
): Promise<{ ids: Map<string, string>; pending: number; created: string[] }> {
  const ids = new Map<string, string>();
  for (const row of await activePeople(tx, tenantId)) {
    const key = normalizeKey(row.name);
    ids.set(key, ids.has(key) ? '' : row.id);
  }
  let pending = 0;
  const created: string[] = [];
  for (const name of new Set(tickets.flatMap(namesIn))) {
    const key = normalizeKey(name);
    if (ids.get(key) === '') throw new Error('Ambiguous active person in the export');
    if (ids.has(key)) continue;
    ids.set(key, await ensurePendingPerson(tx, tenantId, name));
    pending += 1;
    created.push(name);
  }
  return { ids, pending, created };
}

async function context(
  tx: PoolClient,
  tenantId: string,
  tickets: RealTicket[],
): Promise<{
  ctx: RowContext;
  pending: number;
  created: string[];
  pausesSla: Map<string, boolean>;
}> {
  const { ids, pending, created } = await resolvePeople(tx, tenantId, tickets);
  const machines = new Map<string, ImportedTicketRow['machine']>();
  for (const code of new Set(tickets.filter((t) => t.kind !== 'general').map((t) => t.machine))) {
    const rows = await activeMachineByCode(tx, tenantId, code.toUpperCase());
    if (rows.length !== 1) throw new Error(`Unknown or inactive machine: ${code}`);
    const m = rows[0] as NonNullable<(typeof rows)[number]>;
    machines.set(code, {
      id: m.id,
      snapshot: { code: m.code, category: m.category, cell: m.cell },
      criticality: m.criticality ?? null,
    });
  }
  const pausesSla = new Map<string, boolean>();
  for (const item of await activeListItems(tx, tenantId, ['wait_reason'])) {
    pausesSla.set(normalizeKey(item.code as string), item.pauses_sla as boolean);
  }
  const personOf = (raw: string): string | null => {
    const name = personName(raw);
    return name ? (ids.get(normalizeKey(name)) ?? null) : null;
  };
  return {
    ctx: { personOf, machineOf: (code) => machines.get(code) ?? null },
    pending,
    created,
    pausesSla,
  };
}

function flagPauses(row: ImportedTicketRow, pausesSla: Map<string, boolean>): void {
  for (const e of row.events) {
    if (e.type === 'pause') {
      e.payload.pausesSla = pausesSla.get(normalizeKey(String(e.payload.reason))) ?? false;
    }
  }
}

async function linkParents(tx: PoolClient, tenantId: string, tickets: RealTicket[]): Promise<void> {
  const byRef = new Map(
    (await ticketParents(tx, tenantId)).map((r) => [r.ref as string, r.id as string]),
  );
  for (const t of tickets) {
    const parent = byRef.get(t.parentRef);
    const child = byRef.get(t.ref);
    if (t.parentRef && (!parent || !child)) throw new Error(`Missing parent ${t.parentRef}`);
    if (parent && child) await setParent(tx, { tenantId, childId: child, parentId: parent });
  }
}

async function advanceCounters(tx: PoolClient, tenantId: string, tickets: RealTicket[]) {
  const next = { BD: 1, WR: 1 };
  for (const prefix of ['BD', 'WR'] as const) {
    const counter = await refCounterRows(tx, tenantId, prefix);
    const used = tickets
      .filter((t) => t.ref.startsWith(`${prefix}-`))
      .map((t) => Number(t.ref.slice(3)));
    next[prefix] = Math.max(Number(counter[0]?.next_value ?? 1), ...used.map((n) => n + 1));
    await raiseRefCounter(tx, { tenantId, prefix, next: next[prefix] });
  }
  return next;
}

interface Known {
  ticketId: string;
  ref: string;
  /** null: the row's raw envelope was erased with a person, so only the ticket and its ref are known. */
  hash: string | null;
}

async function ledgerIdentity(tx: PoolClient, tenantId: string): Promise<Map<string, Known>> {
  const rows = (await provenanceRows(tx, tenantId, REAL_SOURCE)).filter((r) => r.ticket_id);
  const refs = await refsByIds(
    tx,
    tenantId,
    rows.map((r) => r.ticket_id as string),
  );
  const found = new Map<string, Known>();
  for (const r of rows) {
    found.set(r.source_ref as string, {
      ticketId: r.ticket_id as string,
      ref: refs.get(r.ticket_id as string) ?? '',
      hash: isErasedPayload(r.payload)
        ? null
        : (r.payload as { identitySha256: string }).identitySha256,
    });
  }
  return found;
}

/** What decides, before anything is read or written for a ticket, whether the plant's copy is kept. */
interface Held {
  known: Map<string, Known>;
  /** `keepHeld`: every ticket number the plant holds. Undefined in the strict mode, where a held ticket is an error. */
  heldRefs?: ReadonlySet<string>;
  stats: RealImportStats;
}

interface Run {
  tx: PoolClient;
  tenantId: string;
  batchId: string;
  ctx: RowContext;
  pausesSla: Map<string, boolean>;
  known: Map<string, Known>;
  stats: RealImportStats;
}

/**
 * A ticket the plant already holds in a way this pull must not touch. Strict mode: a changed ticket stops the pull.
 * `keepHeld`: it is listed and left exactly as it is, with no ledger row of its own.
 */
function keptAsHeld(r: Held, t: RealTicket): boolean {
  const identity = makeRawEnvelope(
    { ...t, legacyId: t.id, entryType: 'ordinary' },
    NO_ALIASES,
  ).identitySha256;
  const before = r.known.get(t.id);
  if (!before) {
    if (!r.heldRefs?.has(t.ref)) return false;
    r.stats.heldElsewhere.push(t.ref);
    return true;
  }
  const same = (before.hash === null || before.hash === identity) && before.ref === t.ref;
  if (same) return false;
  if (!r.heldRefs) throw new Error(`Changed payload for ${t.ref}`);
  r.stats.changedSinceLoad.push(t.ref);
  return true;
}

/** One ticket: its ledger row, then either "already loaded" (same identity) or the write. */
async function importOne(r: Run, t: RealTicket, rowNumber: number): Promise<void> {
  const { tx, tenantId, batchId, stats } = r;
  const envelope = makeRawEnvelope({ ...t, legacyId: t.id, entryType: 'ordinary' }, NO_ALIASES);
  const before = r.known.get(t.id);
  // The earlier row was erased with a person: this one names the same people, so it keeps no raw text either.
  const erased = before !== undefined && before.hash === null;
  const rowId = await insertPendingRow(tx, {
    tenantId,
    batchId,
    rowNumber,
    sourceRef: t.id,
    payload: erased ? '{}' : JSON.stringify(envelope),
  });
  if (before) {
    await updateImportRow(tx, {
      rowId,
      tenantId,
      batchId,
      status: 'skipped',
      ticketId: before.ticketId,
    });
    stats.skipped += 1;
    return;
  }
  const row = toRow(t, r.ctx);
  flagPauses(row, r.pausesSla);
  const [ticketId] = await importTickets(tx, tenantId, [row]);
  await updateImportRow(tx, {
    rowId,
    tenantId,
    batchId,
    status: 'imported',
    ticketId: ticketId as string,
  });
  stats.imported += 1;
  stats.events += row.events.length;
  stats.crew += row.crew.length;
  stats.segments += row.segments.length;
  stats.reports += row.report ? 1 : 0;
}

/** Rows naming a person this import created whose name matches an erased one: counted, by row number only. */
async function flagPossiblyErased(
  tx: PoolClient,
  tenantId: string,
  found: { tickets: RealTicket[]; created: string[] },
  stats: RealImportStats,
): Promise<void> {
  const { tickets, created } = found;
  const erased = await erasedNamesAmong(tx, tenantId, created);
  if (erased.size === 0) return;
  for (const [index, t] of tickets.entries()) {
    if (namesIn(t).some((n) => erased.has(normaliseName(n))))
      stats.possiblyErasedRows.push(index + 1);
  }
  stats.possiblyErasedMatches = stats.possiblyErasedRows.length;
}

function newStats(tickets: number, pending: number, figures: RealImportStats['figures']) {
  return {
    contract: REAL_SOURCE,
    status: 'done',
    tickets,
    imported: 0,
    skipped: 0,
    possiblyErasedMatches: 0,
    possiblyErasedRows: [],
    events: 0,
    crew: 0,
    segments: 0,
    reports: 0,
    pendingPeople: pending,
    figures,
    refCounters: { BD: 0, WR: 0 },
    changedSinceLoad: [],
    heldElsewhere: [],
    fatal: null,
    completion: null,
  } satisfies RealImportStats;
}

async function run(
  pool: Pool,
  tenantId: string,
  batchId: string,
  input: { tickets: RealTicket[]; afterImport?: AfterImport; keepHeld?: boolean },
): Promise<RealImportStats> {
  const { tickets } = input;
  const figures = summarise(tickets.flatMap(checkTicketFigures));
  if (figures.unexplained > 0) {
    throw new Error(
      `${figures.unexplained} stored figure(s) are not explained by the ticket's events`,
    );
  }
  return withTenant(pool, tenantId, async (tx) => {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`bhavin-import:${tenantId}`]);
    await lockRefCounter(tx, tenantId, 'BD');
    await lockRefCounter(tx, tenantId, 'WR');
    const stats: RealImportStats = newStats(tickets.length, 0, figures);
    const known = await ledgerIdentity(tx, tenantId);
    const heldRefs = input.keepHeld
      ? new Set((await ticketParents(tx, tenantId)).map((row) => row.ref as string))
      : undefined;
    // Decided first: a ticket the plant keeps is not read for people or machines, not written and not re-parented.
    const load = tickets
      .map((t, index) => ({ t, rowNumber: index + 1 }))
      .filter(({ t }) => !keptAsHeld({ known, heldRefs, stats }, t));
    const loading = load.map(({ t }) => t);
    const { ctx, pending, created, pausesSla } = await context(tx, tenantId, loading);
    stats.pendingPeople = pending;
    await flagPossiblyErased(tx, tenantId, { tickets, created }, stats);
    const r: Run = { tx, tenantId, batchId, ctx, pausesSla, known, stats };
    for (const { t, rowNumber } of load) await importOne(r, t, rowNumber);
    await linkParents(tx, tenantId, loading);
    stats.refCounters = await advanceCounters(tx, tenantId, tickets);
    await input.afterImport?.(tx, tenantId);
    stats.completion = makeCompletionFingerprint(
      await loadBatchSnapshot(tx, tenantId, batchId, false),
    );
    await finishBatch(tx, {
      status: stats.status,
      stats: JSON.stringify(stats),
      batchId,
      tenantId,
    });
    return stats;
  });
}

/**
 * Imports Bhavin's own `/api/export`: his numbers as recorded, proved against his arithmetic, all or nothing.
 * `keepHeld` is for a later pull of the same plant: a ticket the plant already holds (changed since its load, or held
 * under the same number from a workbook load) is left untouched and listed in the stats instead of stopping the file.
 */
export async function importRealExport(
  pool: Pool,
  tenantId: string,
  input: unknown,
  options: { afterImport?: AfterImport; keepHeld?: boolean } = {},
): Promise<{ batchId: string; stats: RealImportStats }> {
  const tickets = parseBhavinExport(input).tickets.sort(
    (a, b) => a.downAt.localeCompare(b.downAt) || a.ref.localeCompare(b.ref),
  );
  const aliasSha256 = canonicalSha256(NO_ALIASES);
  const batchId = await openBatch(pool, tenantId, {
    ticketCount: tickets.length,
    aliasSha256,
    now: new Date(),
    contract: REAL_SOURCE,
  });
  try {
    return { batchId, stats: await run(pool, tenantId, batchId, { tickets, ...options }) };
  } catch (error) {
    await markBatchFatal(pool, tenantId, batchId, {
      ticketCount: tickets.length,
      aliasSha256,
      error,
    });
    throw new ImportFatalError(batchId, error);
  }
}
