import { legacyCode } from './legacy-people.js';

/**
 * The plant's on-roll list (ADR 0250): plans how its maintenance staff replace the code names and import duplicates
 * the plant collected. Pure: the caller reads the sheet and the database, this decides, `people-hr-load.ts` writes.
 * No name in this file or its tests is a real person.
 */

export interface HrRow {
  empId: string;
  name: string;
  department: string;
  designation: string;
}

export interface PlantPerson {
  id: string;
  name: string;
  team: string;
  pending: boolean;
  active: boolean;
  /** The person's own (not shared) login, if any. */
  login: { id: string; username: string; role: string } | null;
}

/** How sure a match is: `sure` is merged on --apply, `confirm` only once its employee id is in the answers. */
export type Certainty = 'sure' | 'confirm';

export interface Match {
  person: PlantPerson;
  certainty: Certainty;
  why: string;
}

export interface StaffPlan {
  hr: HrRow;
  username: string;
  /** The person kept (renamed to the HR name); null makes a new person. */
  keeper: Match | null;
  /** Other people folded into the keeper: their history moves over and they are switched off. */
  duplicates: Match[];
  /** Waiting for an answer: a `confirm` match whose employee id is in neither list. */
  waiting: boolean;
}

export interface Answers {
  /** Employee ids whose `confirm` matches are right. */
  accept: string[];
  /** Employee ids whose `confirm` matches are wrong: those people stay as they are. */
  reject: string[];
  /** People the plant says are this employee though the names differ ("Quentin V" for a roll "Quincy ..."), by name. */
  link?: Record<string, string[]>;
}

export interface Plan {
  staff: StaffPlan[];
  /** Personal maintenance logins (not admins) of people on no row of the maintenance list. */
  unlisted: PlantPerson[];
  /** Old-workbook codes that name exactly one person on the whole roll, outside maintenance. */
  namedCodes: Array<{ person: PlantPerson; hr: HrRow }>;
  /** Old-workbook codes no row explains. */
  unknownCodes: PlantPerson[];
  /** The cell reporting phones that were made people (`cell1`...). */
  cellPhones: Array<{ person: PlantPerson; cellNumber: number }>;
}

export const MAINTENANCE = 'maintenance';
const LEGACY = /^LG-[0-9a-f]{8}$/;
const CELL_PHONE = /^cell\s*(\d+)$/i;

/** The username of an employee: `cepl` and the id. Stored lower case like every username; sign-in ignores case. */
export const usernameOf = (empId: string): string => `cepl${empId}`;

const words = (name: string): string[] =>
  name
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean);

/** Title case for a roll name written in capitals or lower case; a mixed-case name is kept as written. */
export function displayName(name: string): string {
  const clean = name.trim().replace(/\s+/gu, ' ');
  if (clean !== clean.toUpperCase() && clean !== clean.toLowerCase()) return clean;
  return clean.replace(/\p{L}+/gu, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}

function oneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    a.slice(i) === b.slice(i + 1) ||
    a.slice(i + 1) === b.slice(i)
  );
}

/**
 * Does a name the plant holds ("Asha K", "Asha", "Ashaa") name this roll row ("Asha Kumari")? The roll may put the
 * surname first, so the first word may match any word of the roll name. `sure` needs the first word equal and the
 * second word, if any, to begin another word of the roll name, or a short form of the first name with the whole
 * surname. A one-letter typo, or a second word that fits no roll word, only asks.
 */
/** Where the plant's first word sits in the roll name: equal, else a one-letter typo or a short form; -1 if nowhere. */
function firstWordAt(first: string, roll: readonly string[]): { at: number; exact: boolean } {
  const exact = roll.indexOf(first);
  if (exact >= 0) return { at: exact, exact: true };
  const at = roll.findIndex(
    (w) => (first.length >= 5 && oneEdit(first, w)) || (first.length >= 4 && w.startsWith(first)),
  );
  return { at, exact: false };
}

export function matchName(held: string, hr: HrRow): Match['certainty'] | null {
  const [first, second, ...more] = words(held);
  const roll = words(hr.name);
  if (!first || more.length > 0) return null;
  const { at, exact } = firstWordAt(first, roll);
  if (at < 0) return null;
  if (second === undefined) return exact ? 'sure' : 'confirm';
  const rest = roll.filter((_, i) => i !== at);
  // A short form of the first name is sure only with the whole surname ("Sam Rao" for "Samuel Rao").
  if (exact) return rest.some((w) => w.startsWith(second)) ? 'sure' : 'confirm';
  return (roll[at] ?? '').startsWith(first) && rest.includes(second) ? 'sure' : 'confirm';
}

/** Every old-workbook code this roll row could have been written as. */
export function codesOf(hr: HrRow): Set<string> {
  const w = words(hr.name);
  const forms = new Set<string>([hr.name]);
  for (const first of [w[0], w[w.length - 1]]) {
    if (!first) continue;
    const others = w.filter((x) => x !== first);
    forms.add(first);
    forms.add(`${first}bhai`);
    forms.add(`${first} bhai`);
    for (const o of others)
      forms.add(`${first} ${o}`).add(`${first} ${o[0]}`).add(`${first} ${o[0]}.`);
  }
  return new Set([...forms].map(legacyCode));
}

/** The kept person: whoever already signs in first, then the surer match, then a confirmed (not pending) person. */
const rank = (m: Match): number =>
  (m.person.login ? 0 : 4) + (m.certainty === 'sure' ? 0 : 2) + (m.person.pending ? 1 : 0);

/** How one plant person fits a roll row, if at all. */
function matchOf(
  person: PlantPerson,
  hr: HrRow,
  ctx: { codes: Set<string>; linked: Set<string>; rejected: boolean },
): Match | null {
  if (ctx.linked.has(words(person.name).join(' ')))
    return { person, certainty: 'sure', why: 'named by the plant' };
  if (LEGACY.test(person.name))
    return ctx.codes.has(person.name)
      ? { person, certainty: 'sure', why: 'old-workbook code' }
      : null;
  const certainty = matchName(person.name, hr);
  if (!certainty || (ctx.rejected && certainty === 'confirm')) return null;
  return { person, certainty, why: certainty === 'sure' ? 'same name' : 'similar name' };
}

function planOne(hr: HrRow, people: readonly PlantPerson[], answers: Answers): StaffPlan {
  const ctx = {
    codes: codesOf(hr),
    linked: new Set((answers.link?.[hr.empId] ?? []).map((n) => words(n).join(' '))),
    rejected: answers.reject.includes(hr.empId),
  };
  const matches = people.flatMap((p) => matchOf(p, hr, ctx) ?? []);
  const named = matches
    .filter((m) => !LEGACY.test(m.person.name))
    .sort((a, b) => rank(a) - rank(b));
  const keeper = named[0] ?? null;
  const duplicates = matches.filter((m) => m !== keeper);
  const asks = matches.some((m) => m.certainty === 'confirm');
  return {
    hr,
    username: usernameOf(hr.empId),
    keeper,
    duplicates,
    waiting: asks && !answers.accept.includes(hr.empId),
  };
}

/**
 * The whole plan. Only maintenance rows with an employee id get a login (Bhavin, 21 Dec); every other row of the
 * roll only names an old-workbook code that fits it alone. A person two rows both claim is left out of both and
 * the rows wait.
 */
/** A person two rows both claim is left out of both, and those rows wait. Returns everyone claimed. */
function markShared(staff: StaffPlan[]): Set<string> {
  const claims = new Map<string, number>();
  const matchesOf = (s: StaffPlan): Match[] =>
    [s.keeper, ...s.duplicates].filter((m) => m !== null);
  for (const s of staff)
    for (const m of matchesOf(s)) claims.set(m.person.id, (claims.get(m.person.id) ?? 0) + 1);
  for (const s of staff)
    if (matchesOf(s).some((m) => (claims.get(m.person.id) ?? 0) > 1)) s.waiting = true;
  return new Set(claims.keys());
}

/** Old-workbook codes no maintenance row took: named when exactly one other roll row fits, else unknown. */
function sortCodes(
  others: readonly HrRow[],
  codes: readonly PlantPerson[],
): Pick<Plan, 'namedCodes' | 'unknownCodes'> {
  const fitting = new Map<string, HrRow[]>();
  for (const hr of others)
    for (const code of codesOf(hr)) fitting.set(code, [...(fitting.get(code) ?? []), hr]);
  const namedCodes: Plan['namedCodes'] = [];
  const unknownCodes: PlantPerson[] = [];
  for (const person of codes) {
    const fits = fitting.get(person.name) ?? [];
    if (fits.length === 1 && fits[0]) namedCodes.push({ person, hr: fits[0] });
    else unknownCodes.push(person);
  }
  return { namedCodes, unknownCodes };
}

/**
 * The whole plan. Only maintenance rows with an employee id get a login (Bhavin, 21 Dec); every other row of the
 * roll only names an old-workbook code that fits it alone.
 */
export function planPeople(
  roll: readonly HrRow[],
  people: readonly PlantPerson[],
  answers: Answers = { accept: [], reject: [] },
): Plan {
  const isStaff = (r: HrRow): boolean =>
    r.empId !== '' && r.department.trim().toLowerCase() === MAINTENANCE;
  const staff = roll.filter(isStaff).map((hr) => planOne(hr, people, answers));
  const claimed = markShared(staff);
  const unlisted = people.filter(
    (p) =>
      p.team === MAINTENANCE &&
      p.active &&
      p.login &&
      p.login.role !== 'admin' &&
      !claimed.has(p.id),
  );
  const codes = people.filter((p) => LEGACY.test(p.name) && !claimed.has(p.id));
  const others = roll.filter((r) => r.empId !== '' && !isStaff(r));
  const cellPhones = people.flatMap((person) => {
    const m = CELL_PHONE.exec(person.name.trim());
    return m && person.login ? [{ person, cellNumber: Number(m[1]) }] : [];
  });
  return { staff, unlisted, ...sortCodes(others, codes), cellPhones };
}
