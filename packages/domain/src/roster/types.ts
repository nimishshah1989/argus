import {
  POSITION_CATEGORIES,
  ROSTER_TEAMS,
  type PositionCategory,
  type RosterTeam,
} from '@uptimo/shared';

/**
 * The manpower planner (ADR 0100), after Bhavin's Manpower Planner v0.9.0: people placed on positions per roster
 * shift. Everything in this folder is a pure function of a `RosterBoard`; ids are opaque strings.
 */

export interface RosterShift {
  code: string;
  name: string;
  /** `HH:MM`, plant-local. Shifts may overlap (a handover) and the last one may end on the next day. */
  startsAt: string;
  endsAt: string;
  /** False for a shift outside the rotation (the General shift); missing is true. */
  rotates?: boolean;
}

export interface RosterMachine {
  id: string;
  category: string | null;
  cell: string | null;
  /** Where the machine stands; two machines at one location can be run by one person. */
  location: string | null;
  /** True for a machine that should have a position on the board. */
  needsPosition: boolean;
}

export { POSITION_CATEGORIES, ROSTER_TEAMS };
export type { PositionCategory, RosterTeam };

export interface RosterPosition {
  id: string;
  cell: string;
  section: string | null;
  label: string;
  category: PositionCategory;
  team: RosterTeam;
  machineId: string | null;
  /** The group of machines this position belongs to; people are matched to it by `RosterPerson.machineGroup`. */
  machineGroup: string | null;
  /** Head count per shift code; a missing code is 0. */
  required: Readonly<Record<string, number>>;
  active: boolean;
  sort: number;
}

/** What a person agreed to about two machines: not asked (null), no, in a standard shift only, or in a long one too. */
export type TwoMachines = 'no' | 'short' | 'long';

export interface RosterPerson {
  id: string;
  name: string;
  employeeCode: string | null;
  employmentType: 'permanent' | 'contract' | 'apprentice' | null;
  /** Home cell. */
  cell: string | null;
  machineGroup: string | null;
  /** The longest shift the person agreed to; null is "not surveyed". */
  maxShiftHours: number | null;
  twoMachines: TwoMachines | null;
  worksSunday: boolean | null;
  /** A shift code the person never rotates out of. */
  fixedShift: string | null;
  rosterRole: string | null;
  /** False once the person has left. */
  active: boolean;
  team: RosterTeam;
}

export interface Placement {
  positionId: string;
  shiftCode: string;
  personId: string;
  /** Planned hours; null is the standard shift. */
  hours: number | null;
}

export interface RosterBoard {
  shifts: readonly RosterShift[];
  machines: readonly RosterMachine[];
  positions: readonly RosterPosition[];
  people: readonly RosterPerson[];
  /** In board order: within one position and shift, the first placement is the first lane. */
  placements: readonly Placement[];
  /** Roster roles that lead a cell instead of standing at a position. */
  staffRoles: readonly string[];
}

/** The hours of a shift nobody stretched. */
export const STANDARD_HOURS = 8;

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
/** "TC-2" before "TC-10", case ignored: the order every list of the planner uses. */
export const natural = (a: string, b: string): number => collator.compare(a, b);

/** The longest shift a person may be planned for: their answer, or the standard shift when not surveyed. */
export const agreedHours = (p: RosterPerson): number => p.maxShiftHours ?? STANDARD_HOURS;

export const runsTwoMachines = (p: RosterPerson): boolean =>
  p.twoMachines === 'short' || p.twoMachines === 'long';

export const isStaff = (board: Pick<RosterBoard, 'staffRoles'>, p: RosterPerson): boolean =>
  p.rosterRole !== null && board.staffRoles.includes(p.rosterRole);

export const placementKey = (p: Pick<Placement, 'positionId' | 'shiftCode' | 'personId'>): string =>
  `${p.positionId}|${p.shiftCode}|${p.personId}`;

/**
 * May this person stand on all of these positions in one shift? One position always; two when they agreed to two
 * machines, both are in one cell, and the hours are standard (or they agreed to two machines on a long shift too).
 * The database enforces the same rule (migration 0035), so a refused change gets its sentence from here.
 */
export function mayShare(
  person: RosterPerson,
  positions: readonly Pick<RosterPosition, 'cell'>[],
  hours: readonly (number | null)[],
): boolean {
  if (positions.length <= 1) return true;
  if (positions.length > 2 || !runsTwoMachines(person)) return false;
  if (positions[0]!.cell !== positions[1]!.cell) return false;
  return (
    person.twoMachines === 'long' ||
    Math.max(...hours.map((h) => h ?? STANDARD_HOURS)) <= STANDARD_HOURS
  );
}
