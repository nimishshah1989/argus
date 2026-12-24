import { DEFAULT_GLOSSARY, normaliseText, type Glossary } from '../glossary/normalise.js';
import { ACTIONS, CODE_LISTS, FAULTS, ITEMS, SYSTEMS } from './catalogue.js';
import type { PlantRule } from './read.js';

/** The codes a person checks at close-out and the reader can learn: what was done is never asked, a cause never read. */
export const LEARN_KINDS = ['system', 'part', 'fault'] as const;
export type LearnKind = (typeof LEARN_KINDS)[number];

/** One field of one person's check (ADR 0330 point 8): what the app suggested beside what the person chose. */
export interface CodeCheck {
  readonly kind: LearnKind;
  readonly suggested: string | null;
  readonly chosen: string | null;
  /** The two texts the app read when it suggested. */
  readonly problem: string | null;
  readonly action: string | null;
  /** Who checked; two different people are needed before a draft is shown. */
  readonly person: string | null;
  /** The plant month of the check, `YYYY-MM`, for accuracy over time. */
  readonly month: string;
}

/** How a check of one field went. */
export type CheckOutcome = 'agreed' | 'corrected' | 'missed' | 'blank';

/** Agreed: the person kept the suggestion. Corrected: changed or cleared it. Missed: filled a field the app left blank. */
export function outcomeOf(check: Pick<CodeCheck, 'suggested' | 'chosen'>): CheckOutcome {
  if (check.suggested === null) return check.chosen === null ? 'blank' : 'missed';
  return check.chosen === check.suggested ? 'agreed' : 'corrected';
}

/** The thresholds of ADR 0331 point 1. */
export const DRAFT_RULES = { minCorrections: 3, minPeople: 2, minShare: 0.8 } as const;

/** A rule drafted from the checks, with the test on checks already made (ADR 0331 points 1 and 2). */
export interface RuleDraft {
  readonly kind: LearnKind;
  readonly word: string;
  readonly code: string;
  /** Corrections and misses that chose this code where the word appears. */
  readonly corrections: number;
  readonly people: number;
  /** The share of the weighted evidence for this word that points to this code, 0 to 1. */
  readonly share: number;
  readonly replay: Replay;
}

/** What a rule would have done on the checks already made. */
export interface Replay {
  /** The person chose the rule's code and the reader had not suggested it. */
  readonly fixes: number;
  /** The reader had it right and the rule would change it. */
  readonly breaks: number;
  /** Checks whose words contain the rule's word. */
  readonly checked: number;
}

/** Words that say nothing about a place, a part or a fault, however often they come with a correction. */
const FILLER = new Set(
  'the and not was are has had have for with from into this that then than but all any new old one two out off yes now done did does got get set put see seen give gave came come went made make work worked working check checked checking found machine problem issue please also again some same very more less ok okay sir shift time after before when while because due its his her they them there here day night'.split(
    ' ',
  ),
);

/**
 * Words that say what was done ("cleaned", "replaced"), unless the lists also use them for a place, part or fault:
 * they come with every kind of repair, so they never mean a place or a part.
 */
const DOING = (() => {
  const named = new Set(
    [...SYSTEMS, ...ITEMS, ...FAULTS].flatMap((entry) => entry.words.map((w) => w.toLowerCase())),
  );
  const doing = new Set<string>();
  for (const word of ACTIONS.flatMap((entry) => entry.words.map((w) => w.toLowerCase()))) {
    if (word.includes(' ') || named.has(word)) continue;
    for (const end of ['', 's', 'd', 'ed', 'ing']) doing.add(word + end);
  }
  return doing;
})();

/** The words and two-word phrases of a text as the reader sees it; filler, numbers and short words left out. */
export function phrasesOf(text: string | null, glossary: Glossary = DEFAULT_GLOSSARY): Set<string> {
  const found = new Set<string>();
  if (!text) return found;
  const words = normaliseText(text, glossary)
    .normalised.toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
  const keep = (word: string) =>
    word.length >= 3 && !FILLER.has(word) && !DOING.has(word) && !/^\p{N}+$/u.test(word);
  words.forEach((word, i) => {
    if (keep(word)) found.add(word);
    const next = words[i + 1];
    if (next !== undefined && keep(word) && keep(next)) found.add(`${word} ${next}`);
  });
  return found;
}

/** The words the reader's own lists already read as each code of a kind. */
function listWords(kind: LearnKind): Map<string, Set<string>> {
  const byCode = new Map<string, Set<string>>();
  for (const entry of CODE_LISTS[kind]) {
    const words = byCode.get(entry.code) ?? new Set<string>();
    for (const word of entry.words) words.add(word.toLowerCase());
    byCode.set(entry.code, words);
  }
  return byCode;
}

interface Tally {
  weight: Map<string, number>;
  corrections: Map<string, number>;
  people: Map<string, Set<string>>;
}

const keyOf = (kind: LearnKind, word: string) => `${kind}\u0000${word}`;

function tally(checks: readonly CodeCheck[], phrases: readonly Set<string>[]): Map<string, Tally> {
  const tallies = new Map<string, Tally>();
  checks.forEach((check, i) => {
    if (check.chosen === null) return;
    const outcome = outcomeOf(check);
    // A correction or a miss is a person's own word on the code; agreeing can be a tap without reading.
    const strong = outcome === 'corrected' || outcome === 'missed';
    for (const word of phrases[i] ?? []) {
      const key = keyOf(check.kind, word);
      const t = tallies.get(key) ?? {
        weight: new Map(),
        corrections: new Map(),
        people: new Map(),
      };
      t.weight.set(check.chosen, (t.weight.get(check.chosen) ?? 0) + (strong ? 1 : 0.5));
      if (strong) {
        t.corrections.set(check.chosen, (t.corrections.get(check.chosen) ?? 0) + 1);
        const people = t.people.get(check.chosen) ?? new Set<string>();
        if (check.person !== null) people.add(check.person);
        t.people.set(check.chosen, people);
      }
      tallies.set(key, t);
    }
  });
  return tallies;
}

/** What a rule "this word means this code" would have done on the checks already made. */
export function replayRule(
  rule: Pick<PlantRule, 'word' | 'code'> & { kind: LearnKind },
  checks: readonly CodeCheck[],
  glossary: Glossary = DEFAULT_GLOSSARY,
  phrases?: readonly Set<string>[],
): Replay {
  let fixes = 0;
  let breaks = 0;
  let checked = 0;
  checks.forEach((check, i) => {
    if (check.kind !== rule.kind || check.chosen === null) return;
    const words = phrases?.[i] ?? textPhrases(check, glossary);
    if (!words.has(rule.word)) return;
    checked += 1;
    if (check.chosen === rule.code && check.suggested !== rule.code) fixes += 1;
    if (check.suggested === check.chosen && check.chosen !== rule.code) breaks += 1;
  });
  return { fixes, breaks, checked };
}

function textPhrases(check: CodeCheck, glossary: Glossary): Set<string> {
  return new Set([...phrasesOf(check.problem, glossary), ...phrasesOf(check.action, glossary)]);
}

/** A word already decided, either way, for its kind and code; an approved word is taken for its kind. */
export interface Decided {
  readonly kind: string;
  readonly word: string;
  readonly code: string;
  readonly decision: 'approved' | 'rejected';
}

const overlaps = (a: string, b: string): boolean => {
  const words = new Set(a.split(' '));
  return b.split(' ').some((w) => words.has(w));
};

/**
 * Decided before: the same word and code either way, the word approved for another code, or a word that shares a
 * word with an approved one for the same code ("hand" once "hand wheel" is approved: the checks behind it are read
 * right already).
 */
function isDecided(decided: readonly Decided[], kind: LearnKind, word: string, code: string) {
  return decided.some(
    (d) =>
      d.kind === kind &&
      ((d.word === word && (d.code === code || d.decision === 'approved')) ||
        (d.decision === 'approved' && d.code === code && overlaps(d.word, word))),
  );
}

/**
 * The drafts the checks support (ADR 0331): at least 3 corrections from at least 2 people, 80% of the weighted
 * evidence for the word on one code, not already a word of that code in the lists, not decided before, and fixing
 * more than it breaks on the checks already made.
 * One draft per idea (`withoutTwins`). Most fixes first.
 */
export function draftRules(
  checks: readonly CodeCheck[],
  decided: readonly Decided[] = [],
  glossary: Glossary = DEFAULT_GLOSSARY,
): RuleDraft[] {
  const phrases = checks.map((check) => textPhrases(check, glossary));
  const lists = new Map(LEARN_KINDS.map((kind) => [kind, listWords(kind)] as const));
  const drafts: RuleDraft[] = [];
  for (const [key, t] of tally(checks, phrases)) {
    const [kind, word] = key.split('\u0000') as [LearnKind, string];
    const total = [...t.weight.values()].reduce((a, b) => a + b, 0);
    for (const [code, corrections] of t.corrections) {
      const draft: Omit<RuleDraft, 'replay'> = {
        kind,
        word,
        code,
        corrections,
        people: sizeOf(t.people.get(code)),
        share: weightOf(t, code) / total,
      };
      if (!supported(draft) || known(lists, decided, draft)) continue;
      const replay = replayRule(draft, checks, glossary, phrases);
      if (replay.fixes > replay.breaks) drafts.push({ ...draft, replay });
    }
  }
  return withoutTwins(drafts).sort(
    (a, b) => b.replay.fixes - a.replay.fixes || a.word.localeCompare(b.word),
  );
}

const sizeOf = (people: Set<string> | undefined): number => people?.size ?? 0;
const weightOf = (t: Tally, code: string): number => t.weight.get(code) ?? 0;

/** Already a word of that code in the lists, or decided before. */
const known = (
  lists: Map<LearnKind, Map<string, Set<string>>>,
  decided: readonly Decided[],
  d: Omit<RuleDraft, 'replay'>,
): boolean =>
  (lists.get(d.kind)?.get(d.code)?.has(d.word) ?? false) ||
  isDecided(decided, d.kind, d.word, d.code);

const supported = (d: Omit<RuleDraft, 'replay'>): boolean =>
  d.corrections >= DRAFT_RULES.minCorrections &&
  d.people >= DRAFT_RULES.minPeople &&
  d.share >= DRAFT_RULES.minShare;

/**
 * One draft per idea: when a two-word phrase has exactly the corrections of its words ("hand wheel" and "hand" and
 * "wheel" always together), the phrase stays and the single words go, since it says what people meant. Otherwise the
 * single words stay and the phrase goes.
 */
function withoutTwins(drafts: RuleDraft[]): RuleDraft[] {
  const key = (d: Pick<RuleDraft, 'kind' | 'code'>, word: string) => `${d.kind}|${d.code}|${word}`;
  const byKey = new Map(drafts.map((d) => [key(d, d.word), d] as const));
  const drop = new Set<RuleDraft>();
  for (const phrase of drafts.filter((d) => d.word.includes(' '))) {
    const parts = phrase.word.split(' ').map((w) => byKey.get(key(phrase, w)));
    const same = parts.every((d) => d === undefined || d.corrections === phrase.corrections);
    if (same) parts.forEach((d) => d && drop.add(d));
    else drop.add(phrase);
  }
  return drafts.filter((d) => !drop.has(d));
}

/** One field in one month, from people's checks. */
export interface AccuracyRow {
  readonly month: string;
  readonly kind: LearnKind;
  readonly agreed: number;
  readonly corrected: number;
  readonly missed: number;
  /** Agreed ÷ (agreed + corrected + missed); null with no such check. */
  readonly rightFirstTime: number | null;
}

/** Accuracy per field and month (ADR 0331 point 5); a field blank on both sides counts as neither. Oldest first. */
export function accuracyByMonth(checks: readonly CodeCheck[]): AccuracyRow[] {
  const rows = new Map<string, { agreed: number; corrected: number; missed: number }>();
  for (const check of checks) {
    const outcome = outcomeOf(check);
    if (outcome === 'blank') continue;
    const key = `${check.month}|${check.kind}`;
    const row = rows.get(key) ?? { agreed: 0, corrected: 0, missed: 0 };
    row[outcome] += 1;
    rows.set(key, row);
  }
  return [...rows.entries()]
    .map(([key, row]) => {
      const [month, kind] = key.split('|') as [string, LearnKind];
      const all = row.agreed + row.corrected + row.missed;
      return { month, kind, ...row, rightFirstTime: all === 0 ? null : row.agreed / all };
    })
    .sort(
      (a, b) =>
        a.month.localeCompare(b.month) || LEARN_KINDS.indexOf(a.kind) - LEARN_KINDS.indexOf(b.kind),
    );
}
