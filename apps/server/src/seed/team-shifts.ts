import type { Pool } from 'pg';
import { withTenant } from '@uptimo/db';
import { listPersonAdmin, updatePerson } from '../modules/identity/index.js';
import { audit } from '../modules/ops/index.js';
import type { Grids } from './cutover-sheets.js';

/**
 * The usual shift of each Settings team member in Bhavin's export (Bhaven's review row 66): the Settings tab's
 * "Team Members | Type | Status | Usual shift" table, read until its first blank row. Loaded onto `person.default_shift`
 * by name, so the workbook's Settings team list prints it again. A name the plant does not hold, or holds twice, is
 * counted and left alone; nothing else on a person changes.
 */
export interface TeamShift {
  name: string;
  shift: string | null;
}

const text = (cell: unknown): string =>
  cell === null || cell === undefined ? '' : String(cell).replace(/\s+/gu, ' ').trim();

/** The Settings tab's team rows, or `null` when the tab or the team table is missing. */
export function readTeamShifts(grids: Grids): TeamShift[] | null {
  const rows = grids['Settings'];
  if (!rows) return null;
  const at = rows.findIndex(
    (row) => text(row[0]) === 'Team Members' && text(row[3]) === 'Usual shift',
  );
  if (at < 0) return null;
  const out: TeamShift[] = [];
  for (const row of rows.slice(at + 1)) {
    const name = text(row[0]);
    if (name === '') break;
    const shift = text(row[3]);
    out.push({ name, shift: shift === '' ? null : shift });
  }
  return out;
}

export interface TeamShiftsResult {
  applied: boolean;
  rows: number;
  set: number;
  unchanged: number;
  noShift: number;
  unknown: number;
  twice: number;
}

const key = (name: string): string => name.replace(/\s+/gu, ' ').trim().toLowerCase();
const tokens = (name: string): string[] =>
  key(name)
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .split(' ')
    .filter((t) => t !== '');

type Named = { name: string; shortName: string | null; active?: boolean };

/**
 * The people a workbook name means. The old tool's team list writes short names ("Ravi K", "Ravi K."), while the
 * plant's people carry full names in any order ("Ravi Kumar Patel", "PATEL RAVI KUMAR"). First the exact full or
 * short name; failing that, a person whose name holds the workbook's first word and another word starting with each
 * of the rest ("K" matches "Kumar"). More than one match stays ambiguous, unless only one of them is active.
 */
export function matchPeople<T extends Named>(people: readonly T[], name: string): T[] {
  const exact = people.filter(
    (p) => key(p.name) === key(name) || (p.shortName !== null && key(p.shortName) === key(name)),
  );
  if (exact.length > 0) return exact;
  const [first, ...rest] = tokens(name);
  if (!first || rest.length === 0) return [];
  const loose = people.filter((p) => {
    const words = tokens(p.name);
    const at = words.indexOf(first);
    if (at < 0) return false;
    const others = words.filter((_, i) => i !== at);
    return rest.every((part) => others.some((w) => w.startsWith(part)));
  });
  const active = loose.filter((p) => p.active !== false);
  return loose.length > 1 && active.length === 1 ? active : loose;
}

/** Sets each named person's usual shift; a dry run (`apply: false`) rolls everything back. */
export async function loadTeamShifts(
  pool: Pool,
  tenantId: string,
  rows: readonly TeamShift[],
  options: { apply: boolean },
): Promise<TeamShiftsResult> {
  const result: TeamShiftsResult = {
    applied: options.apply,
    rows: rows.length,
    set: 0,
    unchanged: 0,
    noShift: 0,
    unknown: 0,
    twice: 0,
  };
  const rollback = new Error('dry run');
  try {
    await withTenant(pool, tenantId, async (client) => {
      const people = await listPersonAdmin(client);
      for (const row of rows) {
        if (row.shift === null) {
          result.noShift += 1;
          continue;
        }
        const found = matchPeople(people, row.name);
        if (found.length === 0) result.unknown += 1;
        else if (found.length > 1) result.twice += 1;
        else if (found[0]!.defaultShift === row.shift) result.unchanged += 1;
        else {
          await updatePerson(client, found[0]!.id, { defaultShift: row.shift });
          result.set += 1;
        }
      }
      await audit.record(client, {
        tenantId,
        loginId: null,
        action: 'person.load_usual_shifts',
        entity: 'person',
        before: null,
        after: { set: result.set, unchanged: result.unchanged, unknown: result.unknown },
      });
      if (!options.apply) throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return result;
}

/** The report the command prints: counts only, never a name. */
export function teamShiftsLines(result: TeamShiftsResult): string[] {
  return [
    `team rows in the workbook: ${result.rows} (${result.noShift} with no usual shift, e.g. a vendor)`,
    `usual shift set: ${result.set}; already right: ${result.unchanged}`,
    `names the plant does not hold: ${result.unknown}; names it holds twice (left alone): ${result.twice}`,
    result.applied ? 'APPLIED.' : 'DRY RUN: nothing written. Add --apply to write.',
  ];
}
