import type { PoolClient } from 'pg';
import { EMERGENCY_CHAIN_DEFAULT, emergencyChainSchema, type EmergencyChain } from '@uptimo/shared';
import { onDutyAt } from '../accountability/index.js';
import { alertPeople, type AlertPerson } from '../identity/index.js';
import { setting } from '../plant/index.js';

export const CHAIN_KEY = 'emergency.chain';
/** "On site now": a login used within this long counts as at work (a long shift plus its overlap). */
export const SEEN_WITHIN_MS = 10 * 60 * 60 * 1000;

/** The plant's chain, or the default where it has none or the stored one no longer reads. */
export async function loadChain(tx: PoolClient, tenantId: string): Promise<EmergencyChain> {
  const stored = await setting(tx, tenantId, CHAIN_KEY);
  if (stored === undefined) return EMERGENCY_CHAIN_DEFAULT;
  const parsed = emergencyChainSchema.safeParse({
    ...EMERGENCY_CHAIN_DEFAULT,
    ...(stored as object),
  });
  return parsed.success ? parsed.data : EMERGENCY_CHAIN_DEFAULT;
}

const sameCell = (a: string | null, b: string | null): boolean =>
  a !== null && b !== null && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Every roster level: anyone on the roster for the shift running now is at work, whatever their level. */
const LEVELS = ['L1', 'L2', 'L3', 'L4'] as const;

/**
 * Who round 1 tells (ADR 0185, decision 2), as a pure rule over the plant's people: everyone on site (seen lately, or
 * on the roster for the shift running now (`rostered`), not the board login) when `everyone` is on, the named safety officers, the plant head, the supervisor on shift (`onShift`, the L2 roster line; when that is empty, every supervisor seen
 * lately), the cell's own supervisor, and the people of that cell seen lately.
 */
export function firstRound(
  chain: EmergencyChain,
  people: readonly AlertPerson[],
  where: {
    cell: string | null;
    onShift: readonly string[];
    now: Date;
    /** 23 Dec: a phone locked since the last shift is not "seen", but its owner is at work if rostered now. */
    rostered?: readonly string[];
  },
): Set<string> {
  const known = new Set(people.map((p) => p.id));
  const rostered = new Set(where.rostered ?? []);
  const seen = (p: AlertPerson): boolean =>
    rostered.has(p.id) ||
    (p.seenAt !== null && where.now.getTime() - p.seenAt.getTime() <= SEEN_WITHIN_MS);
  const out = new Set<string>(chain.safetyOfficers.filter((id) => known.has(id)));
  const pick = (rule: boolean, test: (p: AlertPerson) => boolean) => {
    if (rule) for (const p of people) if (test(p)) out.add(p.id);
  };
  // Nimish, 16 Dec: a fire must beep on everyone's phone, not only the chain's.
  pick(chain.everyone, (p) => p.role !== 'board' && seen(p));
  pick(chain.plantHead, (p) => p.role === 'plant_head');
  pick(chain.cellSupervisor, (p) => p.role === 'supervisor' && sameCell(p.cell, where.cell));
  pick(
    chain.cellPeople,
    (p) =>
      (p.role === 'operator' || p.role === 'technician') && sameCell(p.cell, where.cell) && seen(p),
  );
  const supervisors = where.onShift.filter((id) => known.has(id));
  for (const id of chain.shiftSupervisor ? supervisors : []) out.add(id);
  pick(
    chain.shiftSupervisor && supervisors.length === 0,
    (p) => p.role === 'supervisor' && seen(p),
  );
  return out;
}

/** Who a later round adds: the backup roles and people. */
export function backupRound(chain: EmergencyChain, people: readonly AlertPerson[]): Set<string> {
  const known = new Set(people.map((p) => p.id));
  const roles = new Set<string>(chain.backupRoles);
  const out = new Set<string>(chain.backupPeople.filter((id) => known.has(id)));
  for (const p of people) if (roles.has(p.role)) out.add(p.id);
  return out;
}

/** Everyone a round tells: round 1's people, and from round 2 on the backup list as well. */
export async function roundRecipients(
  tx: PoolClient,
  tenantId: string,
  chain: EmergencyChain,
  where: { cell: string | null; round: number; now: Date },
): Promise<Set<string>> {
  const people = await alertPeople(tx, tenantId);
  const rostered: string[] = [];
  for (const level of LEVELS) rostered.push(...(await onDutyAt(tx, tenantId, level, where.now)));
  const onShift = chain.shiftSupervisor ? await onDutyAt(tx, tenantId, 'L2', where.now) : [];
  const first = firstRound(chain, people, {
    cell: where.cell,
    onShift,
    now: where.now,
    rostered,
  });
  if (where.round <= 1) return first;
  for (const id of backupRound(chain, people)) first.add(id);
  return first;
}

/** Everyone the chain could reach on any cell (readiness): named people, the role groups, the backup list. */
export function anyCellChain(chain: EmergencyChain, people: readonly AlertPerson[]): Set<string> {
  const out = backupRound(chain, people);
  for (const id of chain.safetyOfficers) if (people.some((p) => p.id === id)) out.add(id);
  for (const p of people) {
    if (chain.everyone && p.role !== 'board') out.add(p.id);
    if (chain.plantHead && p.role === 'plant_head') out.add(p.id);
    if ((chain.shiftSupervisor || chain.cellSupervisor) && p.role === 'supervisor') out.add(p.id);
  }
  return out;
}
