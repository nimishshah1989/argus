import type { PoolClient } from 'pg';
import {
  EMERGENCY_MISTAKE_SECONDS,
  type Emergency,
  type EmergencyChain,
  type EmergencyDetail,
  type EmergencyEvent,
} from '@uptimo/shared';
import { canCloseEmergency, canRespondEmergency, type Role } from '@uptimo/domain';
import { peopleByIds } from '../identity/index.js';
import { machinesByIds } from '../plant/index.js';
import { loadChain } from './chain.js';
import { emergencyById, type EmergencyRow, type TimelineEntry } from './repo.js';

/** Who is asking. */
export interface Actor {
  tenantId: string;
  loginId: string;
  personId: string | null;
  role: Role;
  grants: readonly string[];
}

/** Who is looking, at what moment, under which chain. */
export interface Viewer {
  actor: Actor;
  chain: EmergencyChain;
  now: Date;
}

export const grantee = (a: Actor) => ({ role: a.role, grants: a.grants });
const iso = (d: Date) => d.toISOString();

/** The people who answered "I'm going", each once, with their first answer's time. */
export function respondedBy(row: EmergencyRow): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of row.timeline)
    if (e.type === 'responded' && e.personId && !out.has(e.personId)) out.set(e.personId, e.at);
  return out;
}

/** Whether this login may close an emergency: a closing role, or a safety officer named in the chain. */
export function mayClose(actor: Actor, chain: EmergencyChain): boolean {
  return (
    canCloseEmergency(grantee(actor)) ||
    (actor.personId !== null && chain.safetyOfficers.includes(actor.personId))
  );
}

/** The ids every view of these rows names, so one read finds every name. */
function idsOf(rows: readonly EmergencyRow[]): string[] {
  const ids = new Set<string>();
  for (const r of rows) {
    for (const id of [r.raised_by_person_id, r.closed_by_person_id, r.first_responder_id])
      if (id) ids.add(id);
    for (const e of r.timeline) {
      if (e.personId) ids.add(e.personId);
      for (const id of e.told ?? []) ids.add(id);
    }
  }
  return [...ids];
}

export interface Lookup {
  names: Map<string, string>;
  machines: Map<string, string>;
}

export async function lookupFor(
  tx: PoolClient,
  tenantId: string,
  rows: readonly EmergencyRow[],
): Promise<Lookup> {
  const people = await peopleByIds(tx, tenantId, idsOf(rows));
  const machineIds = [...new Set(rows.map((r) => r.machine_id).filter((id): id is string => !!id))];
  const machines = machineIds.length > 0 ? await machinesByIds(tx, tenantId, machineIds) : [];
  return {
    names: new Map(people.map((p) => [p.id, p.name])),
    machines: new Map(machines.map((m) => [m.id, m.code])),
  };
}

/**
 * Whether this person's open app rings for it. Everyone a round told; and, while the plant's chain says everyone
 * (Nimish, 16 Dec: "a red button which beeps on everyone's phone"), every person whose app is open now, even one the
 * rounds did not count as on site (the 10-hour rule misses a phone locked since yesterday's login). Never the
 * presser, whose own screen already shows it, nor the wall board, which turns red without sound.
 */
function ringsFor(row: EmergencyRow, viewer: Viewer): boolean {
  const me = viewer.actor.personId;
  if (me === null) return false;
  if (row.alerted.includes(me)) return true;
  return (
    viewer.chain.everyone &&
    row.status === 'open' &&
    viewer.actor.role !== 'board' &&
    me !== row.raised_by_person_id
  );
}

/** What the asking login may do with this emergency now. */
function mine(row: EmergencyRow, viewer: Viewer, responders: ReadonlyMap<string, string>) {
  const { actor, chain, now } = viewer;
  const open = row.status === 'open';
  const me = actor.personId;
  const mistakeEnds = new Date(row.raised_at.getTime() + EMERGENCY_MISTAKE_SECONDS * 1000);
  const presser = row.raised_by_login_id === actor.loginId;
  return {
    alerted: ringsFor(row, viewer),
    responded: me !== null && responders.has(me),
    mayRespond: open && me !== null && canRespondEmergency(grantee(actor)),
    mayClose: open && mayClose(actor, chain),
    mistakeUntil: open && presser && now < mistakeEnds ? iso(mistakeEnds) : null,
  };
}

function closing(row: EmergencyRow, name: (id: string | null) => string | null) {
  return {
    closedAt: row.closed_at ? iso(row.closed_at) : null,
    closedBy: row.closed_at
      ? { personId: row.closed_by_person_id, name: name(row.closed_by_person_id) }
      : null,
    outcome: row.outcome,
    injured: row.injured,
    note: row.close_note,
  };
}

export function toView(row: EmergencyRow, look: Lookup, viewer: Viewer): Emergency {
  const name = (id: string | null) => (id ? (look.names.get(id) ?? null) : null);
  const answered = respondedBy(row);
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    raisedAt: iso(row.raised_at),
    raisedBy: { personId: row.raised_by_person_id, name: name(row.raised_by_person_id) },
    machine: row.machine_id
      ? { id: row.machine_id, code: look.machines.get(row.machine_id) ?? '' }
      : null,
    cell: row.cell,
    round: row.round,
    alertedCount: row.alerted.length,
    responders: [...answered].map(([personId, at]) => ({ personId, name: name(personId), at })),
    firstResponseAt: row.first_response_at ? iso(row.first_response_at) : null,
    ...closing(row, name),
    me: mine(row, viewer, answered),
  };
}

function toEvent(e: TimelineEntry, look: Lookup): EmergencyEvent {
  return {
    at: e.at,
    type: e.type,
    who: e.personId ? (look.names.get(e.personId) ?? null) : null,
    round: e.round ?? null,
    kind: e.kind ?? null,
    told: e.told ? e.told.map((id) => look.names.get(id) ?? '?') : null,
    withPush: e.withPush ?? null,
  };
}

/** Many rows as one login sees them. */
export async function viewsOf(
  tx: PoolClient,
  actor: Actor,
  rows: readonly EmergencyRow[],
): Promise<Emergency[]> {
  if (rows.length === 0) return [];
  const chain = await loadChain(tx, actor.tenantId);
  const look = await lookupFor(tx, actor.tenantId, rows);
  const viewer: Viewer = { actor, chain, now: new Date() };
  return rows.map((r) => toView(r, look, viewer));
}

export async function detailOf(
  tx: PoolClient,
  actor: Actor,
  id: string,
): Promise<EmergencyDetail | undefined> {
  const row = await emergencyById(tx, actor.tenantId, id);
  if (!row) return undefined;
  const chain = await loadChain(tx, actor.tenantId);
  const look = await lookupFor(tx, actor.tenantId, [row]);
  return {
    emergency: toView(row, look, { actor, chain, now: new Date() }),
    timeline: row.timeline.map((e) => toEvent(e, look)),
  };
}

/** Who may read one emergency: anyone while it is open; afterwards the closers, the presser and those told. */
export function mayRead(actor: Actor, row: EmergencyRow, chain: EmergencyChain): boolean {
  if (row.status === 'open' || mayClose(actor, chain)) return true;
  if (row.raised_by_login_id === actor.loginId) return true;
  return actor.personId !== null && row.alerted.includes(actor.personId);
}

/** May this login read the whole log? */
export async function mayReadLog(tx: PoolClient, actor: Actor): Promise<boolean> {
  return mayClose(actor, await loadChain(tx, actor.tenantId));
}
