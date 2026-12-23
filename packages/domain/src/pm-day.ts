/**
 * One day of planned PMs against the people who do them (ADR 0317, Bhaven's row PM32): how much of each person's
 * working time is planned, and what is free. A PM with no standard time is never counted as zero: whoever is on one has
 * no known free time, and says so. Nothing here reads a clock or a database.
 */

export interface PmDayPerson {
  personId: string;
  /** False when the roster plans people that day and this one is not among them. */
  onShift: boolean;
  /** The length of the person's working day; null when the plant has given no shift. */
  minutes: number | null;
}

/** A done PM that was closed on another day: it stays on the day it was planned for, and takes nobody's time there. */
export const doneElsewhere = (
  pm: { stage: string | null; doneOn?: string | undefined },
  day: string,
): boolean => pm.stage === 'done' && pm.doneOn !== undefined && pm.doneOn !== day;

/** Whether a PM of the day still takes, or took, its people's time that day: not a missed one, nor one done elsewhere. */
export const takesTime = (
  pm: { stage: string | null; doneOn?: string | undefined },
  day: string,
): boolean => pm.stage !== 'missed' && !doneElsewhere(pm, day);

/** A PM of the day that still takes, or took, its people's time. */
export interface PmDayWork {
  id: string;
  /** The PM's standard time; null while nobody has set one. */
  minutes: number | null;
  personIds: readonly string[];
}

export interface PmDayLoad {
  personId: string;
  /** The PMs the person is on, in the order given. */
  pms: string[];
  /** The standard time of those that have one. */
  plannedMinutes: number;
  /** How many of them have none. */
  untimed: number;
  /** What is left of the working day; null when it cannot be known (off shift, no shift given, a PM with no time). */
  freeMinutes: number | null;
  /** Planned beyond the working day. */
  overMinutes: number;
}

export interface PmDayTeam {
  /** People at work that day, and how many of them are on a PM. */
  onShift: number;
  onPm: number;
  plannedMinutes: number;
  /** The free time of everyone whose free time is known; null when nobody's is. */
  freeMinutes: number | null;
  /** People at work whose free time is not known. */
  unknown: number;
}

function loadOf(person: PmDayPerson, work: readonly PmDayWork[]): PmDayLoad {
  const mine = work.filter((one) => one.personIds.includes(person.personId));
  const plannedMinutes = mine.reduce((sum, one) => sum + (one.minutes ?? 0), 0);
  const untimed = mine.filter((one) => one.minutes === null).length;
  const day = person.onShift ? person.minutes : null;
  return {
    personId: person.personId,
    pms: mine.map((one) => one.id),
    plannedMinutes,
    untimed,
    freeMinutes: day === null || untimed > 0 ? null : Math.max(0, day - plannedMinutes),
    overMinutes: day === null ? 0 : Math.max(0, plannedMinutes - day),
  };
}

export function pmDayLoad(
  people: readonly PmDayPerson[],
  work: readonly PmDayWork[],
): { people: PmDayLoad[]; team: PmDayTeam } {
  const loads = people.map((person) => loadOf(person, work));
  const atWork = loads.filter((_, i) => people[i]!.onShift);
  const known = atWork.flatMap((load) => (load.freeMinutes === null ? [] : [load.freeMinutes]));
  return {
    people: loads,
    team: {
      onShift: atWork.length,
      onPm: atWork.filter((load) => load.pms.length > 0).length,
      plannedMinutes: work.reduce(
        (sum, one) => sum + (one.minutes ?? 0) * new Set(one.personIds).size,
        0,
      ),
      freeMinutes: known.length === 0 ? null : known.reduce((sum, minutes) => sum + minutes, 0),
      unknown: atWork.length - known.length,
    },
  };
}
