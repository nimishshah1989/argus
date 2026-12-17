import type { PoolClient } from 'pg';
import type { PgBoss } from 'pg-boss';
import {
  EMERGENCY_MISTAKE_SECONDS,
  type EmergencyChain,
  type EmergencyClose,
  type EmergencyKind,
  type EmergencyRaise,
} from '@uptimo/shared';
import { canRaiseEmergency, canRespondEmergency } from '@uptimo/domain';
import { refuse, type Refusal } from '../../kernel/index.js';
import { notify, peopleWithPush } from '../notifications/index.js';
import { machinesByIds } from '../plant/index.js';
import { loadChain, roundRecipients } from './chain.js';
import { scheduleRound } from './queue.js';
import {
  appendTimeline,
  closeEmergency,
  emergencyByClientKey,
  emergencyById,
  insertEmergency,
  openEmergencyNear,
  recordFirstResponse,
  recordRound,
  setKind,
  type EmergencyRow,
  type TimelineEntry,
} from './repo.js';
import { grantee, mayClose, respondedBy, type Actor } from './view.js';

/** A second press at the same place within this long joins the open emergency instead of raising another. */
export const JOIN_WITHIN_MS = 2 * 60 * 1000;

export type Outcome<T> = { ok: T; refusal?: never } | { refusal: Refusal; ok?: never };

/** One write: its transaction, who asks, the job queue (null in a test that runs rounds itself), and the moment. */
export interface Call {
  tx: PoolClient;
  actor: Actor;
  boss: PgBoss | null;
  now: Date;
}

const iso = (d: Date) => d.toISOString();
const notFound = (): { refusal: Refusal } => ({
  refusal: refuse(404, 'not_found', 'Unknown emergency', 'id'),
});

interface Round {
  row: EmergencyRow;
  tenantId: string;
  round: number;
  chain: EmergencyChain;
  now: Date;
}

/**
 * Sends one round: everyone the chain names for it (the presser left out: their own screen shows who answered),
 * one push each with a key per round, so a retry of the same round tells nobody twice. Records who was told and how
 * many of them have a phone that takes push.
 */
export async function sendRound(tx: PoolClient, boss: PgBoss | null, r: Round): Promise<string[]> {
  const { row, tenantId, round, chain, now } = r;
  const to = await roundRecipients(tx, tenantId, chain, { cell: row.cell, round, now });
  if (row.raised_by_person_id) to.delete(row.raised_by_person_id);
  const told = [...to].sort();
  await notify(tx, boss, {
    tenantId,
    to: told,
    kind: 'emergency.raised',
    dedupeKey: `emergency:${row.id}:r${round}`,
    now,
  });
  const withPush = (await peopleWithPush(tx, tenantId, told)).size;
  const alerted = [...new Set([...row.alerted, ...told])];
  await recordRound(tx, tenantId, row.id, { round, alerted });
  await appendTimeline(tx, tenantId, row.id, [
    { at: iso(now), type: 'alerted', round, told, withPush },
  ]);
  return told;
}

/** Where the press was: the machine's own cell unless the phone named one. */
async function placeOf(
  call: Call,
  body: EmergencyRaise,
): Promise<{ machineId: string | null; cell: string | null } | { refusal: Refusal }> {
  const machineId = body.machineId ?? null;
  if (!machineId) return { machineId, cell: body.cell ?? null };
  const [machine] = await machinesByIds(call.tx, call.actor.tenantId, [machineId]);
  if (!machine) return { refusal: refuse(422, 'validation', 'Unknown machine', 'machineId') };
  return { machineId, cell: body.cell ?? (machine.cell as string | null) ?? null };
}

/** A second press at the same place joins the open emergency: a line in its timeline, and its kind if it had none. */
async function joinOpen(
  call: Call,
  near: EmergencyRow,
  kind: EmergencyKind | undefined,
): Promise<void> {
  const { tx, actor, now } = call;
  const entries: TimelineEntry[] = [
    { at: iso(now), type: 'pressed_again', personId: actor.personId },
  ];
  if (kind && near.kind === 'unknown') {
    await setKind(tx, actor.tenantId, near.id, kind);
    entries.push({ at: iso(now), type: 'kind', personId: actor.personId, kind });
  }
  await appendTimeline(tx, actor.tenantId, near.id, entries);
}

/** A new emergency: the row, round 1 at once, and round 2 booked for when the wait runs out. */
async function raiseNew(
  call: Call,
  body: EmergencyRaise,
  place: { machineId: string | null; cell: string | null },
): Promise<Outcome<string>> {
  const { tx, actor, boss, now } = call;
  const timeline: TimelineEntry[] = [{ at: iso(now), type: 'raised', personId: actor.personId }];
  if (body.kind)
    timeline.push({ at: iso(now), type: 'kind', personId: actor.personId, kind: body.kind });
  const id = await insertEmergency(tx, {
    tenantId: actor.tenantId,
    clientKey: body.clientKey,
    kind: body.kind ?? 'unknown',
    raisedAt: now,
    loginId: actor.loginId,
    personId: actor.personId,
    ...place,
    timeline,
  });
  // Two retries of one press at the same instant: the other insert won; answer with its row.
  if (!id) {
    const winner = await emergencyByClientKey(tx, actor.tenantId, body.clientKey);
    return winner ? { ok: winner.id } : notFound();
  }
  const row = (await emergencyById(tx, actor.tenantId, id, true))!;
  const chain = await loadChain(tx, actor.tenantId);
  await sendRound(tx, boss, { row, tenantId: actor.tenantId, round: 1, chain, now });
  if (boss)
    await scheduleRound(tx, boss, {
      tenantId: actor.tenantId,
      emergencyId: id,
      round: 2,
      at: new Date(now.getTime() + chain.waitSeconds * 1000),
    });
  return { ok: id };
}

/** The press: a new emergency told to round 1 at once, or the open one at the same place joined. */
export async function raise(call: Call, body: EmergencyRaise): Promise<Outcome<string>> {
  const { tx, actor, now } = call;
  if (!canRaiseEmergency(grantee(actor)))
    return { refusal: refuse(403, 'forbidden', 'Your role cannot raise an emergency') };
  const again = await emergencyByClientKey(tx, actor.tenantId, body.clientKey);
  if (again) return { ok: again.id };
  const place = await placeOf(call, body);
  if ('refusal' in place) return { refusal: place.refusal };
  const since = new Date(now.getTime() - JOIN_WITHIN_MS);
  const near = await openEmergencyNear(tx, actor.tenantId, place, since);
  if (!near) return raiseNew(call, body, place);
  await joinOpen(call, near, body.kind);
  return { ok: near.id };
}

async function openRow(
  call: Call,
  id: string,
): Promise<{ row: EmergencyRow } | { refusal: Refusal }> {
  const row = await emergencyById(call.tx, call.actor.tenantId, id, true);
  if (!row) return notFound();
  if (row.status !== 'open')
    return { refusal: refuse(409, 'conflict', 'This emergency is already closed') };
  return { row };
}

export async function pickKind(
  call: Call,
  id: string,
  kind: EmergencyKind,
): Promise<Outcome<string>> {
  const { tx, actor, now } = call;
  if (!canRaiseEmergency(grantee(actor)) && !canRespondEmergency(grantee(actor)))
    return { refusal: refuse(403, 'forbidden', 'Your role cannot change an emergency') };
  const found = await openRow(call, id);
  if ('refusal' in found) return { refusal: found.refusal };
  await setKind(tx, actor.tenantId, id, kind);
  await appendTimeline(tx, actor.tenantId, id, [
    { at: iso(now), type: 'kind', personId: actor.personId, kind },
  ]);
  return { ok: id };
}

/** "I'm going": every answer is kept; the first stops further rounds. */
export async function respond(call: Call, id: string): Promise<Outcome<string>> {
  const { tx, actor, now } = call;
  const personId = actor.personId;
  if (!canRespondEmergency(grantee(actor)) || !personId)
    return {
      refusal: refuse(403, 'forbidden', 'Only a person’s own login can answer an emergency'),
    };
  const found = await openRow(call, id);
  if ('refusal' in found) return { refusal: found.refusal };
  if (respondedBy(found.row).has(personId)) return { ok: id };
  await appendTimeline(tx, actor.tenantId, id, [{ at: iso(now), type: 'responded', personId }]);
  await recordFirstResponse(tx, actor.tenantId, id, { personId, at: now });
  return { ok: id };
}

/** The presser's own undo, in the first seconds only; the record stays, closed as a mistake. */
export async function mistake(call: Call, id: string): Promise<Outcome<string>> {
  const { tx, actor, now } = call;
  const found = await openRow(call, id);
  if ('refusal' in found) return { refusal: found.refusal };
  const { row } = found;
  if (row.raised_by_login_id !== actor.loginId)
    return { refusal: refuse(403, 'forbidden', 'Only the person who pressed can undo it') };
  if (now.getTime() - row.raised_at.getTime() > EMERGENCY_MISTAKE_SECONDS * 1000)
    return {
      refusal: refuse(409, 'conflict', 'Too late to undo: ask a supervisor to close it'),
    };
  await closeEmergency(tx, actor.tenantId, id, {
    at: now,
    personId: actor.personId,
    loginId: actor.loginId,
    outcome: 'mistake',
    injured: null,
    note: null,
  });
  await appendTimeline(tx, actor.tenantId, id, [
    { at: iso(now), type: 'closed', personId: actor.personId },
  ]);
  return { ok: id };
}

export async function close(
  call: Call,
  id: string,
  body: EmergencyClose,
): Promise<Outcome<string>> {
  const { tx, actor, now } = call;
  if (!mayClose(actor, await loadChain(tx, actor.tenantId)))
    return {
      refusal: refuse(403, 'forbidden', 'A supervisor or a safety officer closes an emergency'),
    };
  const found = await openRow(call, id);
  if ('refusal' in found) return { refusal: found.refusal };
  await closeEmergency(tx, actor.tenantId, id, {
    at: now,
    personId: actor.personId,
    loginId: actor.loginId,
    outcome: body.outcome,
    injured: body.injured,
    note: body.note,
  });
  await appendTimeline(tx, actor.tenantId, id, [
    { at: iso(now), type: 'closed', personId: actor.personId },
  ]);
  return { ok: id };
}

/**
 * One later round, as the `emergency.round` job runs it: nothing when the emergency is closed, someone answered, or a
 * newer round already went; past the plant's last round it records that the rounds ended. Otherwise it tells round
 * 1's people and the backup list again and books the next round.
 */
export async function runRound(
  tx: PoolClient,
  boss: PgBoss | null,
  job: { tenantId: string; emergencyId: string; round: number },
  now: Date,
): Promise<'sent' | 'ended' | 'skipped'> {
  const row = await emergencyById(tx, job.tenantId, job.emergencyId, true);
  if (!row || row.status !== 'open' || row.first_response_at || row.round !== job.round - 1)
    return 'skipped';
  const chain = await loadChain(tx, job.tenantId);
  if (job.round > chain.maxRounds) {
    await recordRound(tx, job.tenantId, row.id, { round: job.round, alerted: row.alerted });
    await appendTimeline(tx, job.tenantId, row.id, [
      { at: iso(now), type: 'rounds_ended', round: job.round - 1 },
    ]);
    return 'ended';
  }
  await sendRound(tx, boss, { row, tenantId: job.tenantId, round: job.round, chain, now });
  if (boss)
    await scheduleRound(tx, boss, {
      tenantId: job.tenantId,
      emergencyId: row.id,
      round: job.round + 1,
      at: new Date(now.getTime() + chain.repeatSeconds * 1000),
    });
  return 'sent';
}
