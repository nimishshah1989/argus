import { indexBoard } from './board.js';
import { STANDARD_HOURS, type RosterBoard, type RosterTeam } from './types.js';

/**
 * What the plant agreed about overtime. The board is one standing day, so a week of it is `daysPerWeek` such days.
 * A team with no limit is never warned about.
 */
export interface OvertimeRules {
  daysPerWeek: number;
  /** The most planned overtime hours a person of that team may have in a week. */
  weeklyLimit: Partial<Record<RosterTeam, number | null>>;
}

export interface OvertimeRow {
  personId: string;
  team: RosterTeam;
  hoursPerDay: number;
  overtimePerDay: number;
  overtimePerWeek: number;
  weeklyLimit: number | null;
  overLimit: boolean;
}

/**
 * Planned overtime per person: the hours of each shift they stand in (two machines in one shift count once, at the
 * longer of the two), less one standard shift. Only people with overtime are listed.
 */
export function overtimeOf(board: RosterBoard, rules: OvertimeRules): OvertimeRow[] {
  const ix = indexBoard(board);
  const out: OvertimeRow[] = [];
  for (const p of board.people) {
    if (!p.active) continue;
    const perShift = new Map<string, number>();
    for (const x of ix.of(p.id)) {
      if (!ix.position.get(x.positionId)!.active) continue;
      perShift.set(
        x.shiftCode,
        Math.max(perShift.get(x.shiftCode) ?? 0, x.hours ?? STANDARD_HOURS),
      );
    }
    const hoursPerDay = [...perShift.values()].reduce((a, b) => a + b, 0);
    const overtimePerDay = Math.max(0, hoursPerDay - STANDARD_HOURS);
    if (!overtimePerDay) continue;
    const weeklyLimit = rules.weeklyLimit[p.team] ?? null;
    const overtimePerWeek = overtimePerDay * rules.daysPerWeek;
    out.push({
      personId: p.id,
      team: p.team,
      hoursPerDay,
      overtimePerDay,
      overtimePerWeek,
      weeklyLimit,
      overLimit: weeklyLimit !== null && overtimePerWeek > weeklyLimit,
    });
  }
  return out;
}
