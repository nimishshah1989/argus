import { DEFAULT_GLOSSARY, normaliseText, type Glossary } from '../glossary/normalise.js';
import { ACTIONS, FAULTS, ITEMS, SYSTEMS, type CodeEntry } from './catalogue.js';

/** One code the reader found, and the word in the text that made it. */
export interface ReadCode {
  readonly code: string;
  readonly word: string;
  readonly from: 'problem' | 'action';
}

/** What the reader made of one breakdown. A null field is left blank: the text did not say. */
export interface FaultReading {
  readonly system: ReadCode | null;
  readonly item: ReadCode | null;
  readonly fault: ReadCode | null;
  readonly action: ReadCode | null;
}

/** What the caller knows about the machine. A lathe or grinder clamps work in a chuck; a machining centre clamps tools. */
export interface ReadHint {
  readonly turning?: boolean;
}

/** "Clamp/declamp" with no part named: the chuck on a turning machine, the tool clamp on a machining centre. */
const CLAMPING = /(?<![\p{L}])(clamp|declamp|unclamp)/u;

/** Faults that say more than "it stopped" or "an alarm came". An action text may name one of these. */
const TELLING = new Set(['LEAK', 'BROKEN', 'LOOSE', 'STUCK', 'HEAT', 'LOWP', 'NOISE']);
const GENERIC = new Set(['NOWORK']);

const escape = (word: string): string => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A word list as one test. A word of three letters or fewer must stand alone ("arm" is not "armature", "pm" is not
 * "pmc"); a longer word may run on ("leak" finds "leakage").
 */
function pattern(word: string): RegExp {
  const tail = word.replace(/\s+/g, ' ').length <= 3 ? '(?![\\p{L}\\p{N}])' : '';
  return new RegExp(`(?<![\\p{L}\\p{N}])${escape(word).replace(/ /g, '[ -]?')}${tail}`, 'u');
}

const compiled = new Map<CodeEntry, { word: string; test: RegExp }[]>();
function testsOf(entry: CodeEntry): { word: string; test: RegExp }[] {
  let tests = compiled.get(entry);
  if (tests === undefined) {
    tests = entry.words.map((word) => ({ word, test: pattern(word) }));
    compiled.set(entry, tests);
  }
  return tests;
}

function first(
  list: readonly CodeEntry[],
  text: string,
  from: ReadCode['from'],
  only?: ReadonlySet<string>,
): ReadCode | null {
  if (text === '') return null;
  for (const entry of list) {
    if (only !== undefined && !only.has(entry.code)) continue;
    const hit = testsOf(entry).find(({ test }) => test.test(text));
    if (hit !== undefined) return { code: entry.code, word: hit.word, from };
  }
  return null;
}

/** The text as the reader sees it: glossary terms in place of the floor's spellings, one space between words. */
function prepare(text: string | null | undefined, glossary: Glossary): string {
  return text ? normaliseText(text, glossary).normalised : '';
}

/**
 * Read part, fault and action from a breakdown's own words. Pure and deterministic, so the same text always gives
 * the same codes and nothing leaves the plant. The original words are never changed; the caller stores this
 * reading beside them, marked as read by the app until a person confirms it.
 *
 * The system is read from the problem first (where the operator names what stopped), the part from the corrective
 * action first (where the technician names what was replaced or set), and the fault from the problem unless the
 * problem says only "problem", "stopped" or "alarm" and the action names something more telling.
 */
export function readFault(
  problem: string | null | undefined,
  action: string | null | undefined,
  hint: ReadHint = {},
  glossary: Glossary = DEFAULT_GLOSSARY,
): FaultReading {
  const said = prepare(problem, glossary);
  const done = prepare(action, glossary);
  const system =
    first(SYSTEMS, said, 'problem') ?? first(SYSTEMS, done, 'action') ?? clampingSystem(said, hint);
  const item = first(ITEMS, done, 'action') ?? first(ITEMS, said, 'problem');
  const fault = faultOf(said, done);
  const plannedWork = fault?.code === 'PM';
  return {
    system: plannedWork ? null : system,
    item: plannedWork ? null : item,
    fault,
    action: plannedWork ? null : first(ACTIONS, done, 'action'),
  };
}

function faultOf(said: string, done: string): ReadCode | null {
  const fault = first(FAULTS, said, 'problem');
  if (fault !== null && !GENERIC.has(fault.code)) return fault;
  return first(FAULTS, done, 'action', TELLING) ?? fault;
}

function clampingSystem(said: string, hint: ReadHint): ReadCode | null {
  if (hint.turning === undefined) return null;
  const hit = CLAMPING.exec(said);
  if (hit === null) return null;
  return { code: hint.turning ? 'CHK' : 'ATC', word: hit[1] ?? 'clamp', from: 'problem' };
}
