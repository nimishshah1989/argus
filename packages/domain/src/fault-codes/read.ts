import { DEFAULT_GLOSSARY, normaliseText, type Glossary } from '../glossary/normalise.js';
import { ACTIONS, FAULTS, ITEMS, SYSTEMS, type CodeEntry } from './catalogue.js';

/**
 * The reader's version, stored on every row it reads (`code_read_version`). Bump it whenever the word lists or the
 * rules change what a text reads as; `pnpm codes:read` then re-reads only the rows the app wrote.
 */
export const FAULT_READER_VERSION = 1;

/** One code the reader found, and the word in the text that made it. */
export interface ReadCode {
  readonly code: string;
  readonly word: string;
  readonly from: 'problem' | 'action';
  /**
   * True only when the word points to this code alone: not a loose word, and no other code of the same list is
   * named in the same text (a generic "stopped" aside). Old records keep only sure codes; a close-out may suggest
   * an unsure one for the technician to confirm.
   */
  readonly sure: boolean;
}

/** What the reader made of one breakdown. A null field is left blank: the text did not say. */
export interface FaultReading {
  readonly system: ReadCode | null;
  readonly item: ReadCode | null;
  readonly fault: ReadCode | null;
  readonly action: ReadCode | null;
}

/** A word a named person at the plant approved as one code of its kind (ADR 0331). */
export interface PlantRule {
  readonly kind: 'system' | 'part' | 'fault' | 'action';
  /** As the glossary normalises it: lower case, spellings folded, one or two words. */
  readonly word: string;
  readonly code: string;
}

/**
 * What the caller knows about the machine and the plant. A lathe or grinder clamps work in a chuck; a machining
 * centre clamps tools. `rules` are the plant's approved words, checked before the reader's own lists.
 */
export interface ReadHint {
  readonly turning?: boolean;
  readonly rules?: readonly PlantRule[];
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
  let found: { entry: CodeEntry; word: string } | null = null;
  const others = new Set<string>();
  for (const entry of list) {
    if (only !== undefined && !only.has(entry.code)) continue;
    const hit = testsOf(entry).find(({ test }) => test.test(text));
    if (hit === undefined) continue;
    if (found === null) found = { entry, word: hit.word };
    else if (entry.code !== found.entry.code && !GENERIC.has(entry.code)) others.add(entry.code);
  }
  if (found === null) return null;
  // "Stopped / not working" says nothing about the part, so it is only ever a suggestion.
  const sure =
    !found.entry.loose.has(found.word) && others.size === 0 && !GENERIC.has(found.entry.code);
  return { code: found.entry.code, word: found.word, from, sure };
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
  const reading = readLists(said, done, hint);
  return hint.rules?.length ? withPlantRules(reading, said, done, hint.rules) : reading;
}

function readLists(said: string, done: string, hint: ReadHint): FaultReading {
  const system =
    first(SYSTEMS, said, 'problem') ??
    unsure(first(SYSTEMS, done, 'action')) ??
    clampingSystem(said, hint);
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

const RULE_TEXTS: Record<PlantRule['kind'], ('problem' | 'action')[]> = {
  system: ['problem', 'action'],
  part: ['action', 'problem'],
  fault: ['problem', 'action'],
  action: ['action'],
};
const rulePatterns = new Map<string, RegExp>();

/** The plant's approved word for one kind in the texts, in the order that kind is read; sure, a person approved it. */
function plantCode(
  rules: readonly PlantRule[],
  kind: PlantRule['kind'],
  texts: Record<'problem' | 'action', string>,
): ReadCode | null {
  for (const from of RULE_TEXTS[kind]) {
    for (const rule of rules) {
      if (rule.kind !== kind || texts[from] === '') continue;
      let test = rulePatterns.get(rule.word);
      if (test === undefined) {
        test = pattern(rule.word);
        rulePatterns.set(rule.word, test);
      }
      if (test.test(texts[from])) return { code: rule.code, word: rule.word, from, sure: true };
    }
  }
  return null;
}

/** The plant's approved words win over the lists; planned maintenance still names no part or place. */
function withPlantRules(
  reading: FaultReading,
  said: string,
  done: string,
  rules: readonly PlantRule[],
): FaultReading {
  const texts = { problem: said, action: done };
  const fault = plantCode(rules, 'fault', texts) ?? reading.fault;
  if (fault?.code === 'PM') return { system: null, item: null, fault, action: null };
  return {
    system: plantCode(rules, 'system', texts) ?? reading.system,
    item: plantCode(rules, 'part', texts) ?? reading.item,
    fault,
    action: plantCode(rules, 'action', texts) ?? reading.action,
  };
}

/** A code read only from the technician's action: a good suggestion, never sure on its own. */
function unsure(code: ReadCode | null): ReadCode | null {
  return code === null ? null : { ...code, sure: false };
}

function faultOf(said: string, done: string): ReadCode | null {
  const fault = first(FAULTS, said, 'problem');
  if (fault !== null && !GENERIC.has(fault.code)) return fault;
  return unsure(first(FAULTS, done, 'action', TELLING)) ?? fault;
}

function clampingSystem(said: string, hint: ReadHint): ReadCode | null {
  if (hint.turning === undefined) return null;
  const hit = CLAMPING.exec(said);
  if (hit === null) return null;
  return {
    code: hint.turning ? 'CHK' : 'ATC',
    word: hit[1] ?? 'clamp',
    from: 'problem',
    sure: false,
  };
}
