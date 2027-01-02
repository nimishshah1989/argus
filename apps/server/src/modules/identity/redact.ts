import type { RedactionTerms } from './repo.js';

/** Text and structure only: no binary or image member (D22 §6). */
export type AiJson = string | number | boolean | null | AiJson[] | { [key: string]: AiJson };

export interface Redactor {
  /** Replaces in every string leaf and returns a new value. */
  redact(value: AiJson): AiJson;
  /** True if any term or phone-shaped number is present. */
  leaks(text: string): boolean;
}

const EDGE_BEFORE = '(?<![\\p{L}\\p{M}\\p{N}])';
const EDGE_AFTER = '(?![\\p{L}\\p{M}\\p{N}])';
const PHONE_SHAPE = '(?<!\\d)\\+?\\d(?:[\\s-]?\\d){9,13}(?!\\d)';

const PHONE_ONLY = new RegExp(`^${PHONE_SHAPE}$`, 'u');
const escape = (term: string): string => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const byLength = (a: string, b: string): number => b.length - a.length;

/**
 * ADR 0076: how people are called on the floor. A name may come back with a respect suffix, joined or apart
 * ("Tarakbhai", "Tarak bhai", "Navya-ben", "તારકભાઈ"), and often as the first name alone.
 */
export const HONORIFICS: readonly string[] = [
  'bhai',
  'bhau',
  'ben',
  'behen',
  'bahen',
  'ji',
  'ભાઈ',
  'બેન',
  'બહેન',
  'જી',
];
/** Words that open a name but name nobody on their own. */
const TITLES = new Set(['mr', 'mrs', 'ms', 'dr', 'shri', 'sri', 'smt', 'kum', 'md', 'er']);
const MIN_FIRST_NAME = 3;
/**
 * Words that stand in for a name until a company's people list is loaded ("Person 12", "Worker 3"): they name nobody
 * on their own, and taking them as first names made ordinary words ("a maintenance person") read as a leak, which
 * refused every written manual answer on Cosmos (2 Jan 2027). The whole stand-in name is still redacted.
 */
const STAND_INS = new Set([
  'person',
  'worker',
  'operator',
  'technician',
  'employee',
  'staff',
  'user',
  'helper',
  'member',
  'test',
]);

/**
 * The first word of every multi-word name or short name ("Tarak" of "Tarak Patel"), skipping a title ("Asha" of
 * "Dr. Asha"). A word under three letters is left out: it would match ordinary words ("Om", "Al") more often than a
 * person.
 */
export function firstNamesOf(names: readonly string[]): string[] {
  const out = new Set<string>();
  for (const name of names) {
    const words = name.trim().split(/\s+/u);
    if (words.length < 2) continue;
    const first = words.find((w) => !TITLES.has(w.replace(/\.$/u, '').toLowerCase()));
    if (first && [...first].length >= MIN_FIRST_NAME && !STAND_INS.has(first.toLowerCase()))
      out.add(first);
  }
  return [...out];
}

/** The placeholder map lives only inside this closure: never returned, stored, logged or sent. */
export function createRedactor(terms: RedactionTerms): Redactor {
  const firstNames = terms.firstNames ?? firstNamesOf([...terms.names, ...terms.shortNames]);
  const honorifics = (terms.honorifics ?? HONORIFICS).filter(Boolean);
  // A person is named by a name, a short name or a first name, each maybe with a respect suffix (ADR 0076).
  const people = [...new Set([...terms.names, ...terms.shortNames, ...firstNames])]
    .filter((term) => term.length >= 2)
    .sort(byLength);
  const plant = terms.tenantName.toLowerCase();
  const phones = new Set(terms.phones);
  const personKeys = new Set(people.map((p) => p.toLowerCase()));
  const others = [
    ...terms.usernames.filter((t) => t.length >= 2),
    ...terms.phones,
    terms.tenantName,
  ].filter((term) => term && !personKeys.has(term.toLowerCase()));
  const flags = (extra: string): string => `${extra}iu`;
  const suffixes = [...honorifics].sort(byLength).map(escape).join('|');
  const suffix = honorifics.length ? `(?:[\\s-]?(?:${suffixes}))?` : '';
  const trailing = honorifics.length ? new RegExp(`[\\s-]?(?:${suffixes})$`, 'iu') : null;
  // One alternation, longest term first, so a login "tarak.f" wins over the first name "Tarak" inside it.
  const literals = [
    ...people.map((term) => ({ term, source: `${escape(term)}${suffix}` })),
    ...[...new Set(others)].map((term) => ({ term, source: escape(term) })),
  ].sort((x, y) => byLength(x.term, y.term));
  const termSource = literals.length
    ? `${EDGE_BEFORE}(?:${literals.map((l) => l.source).join('|')})${EDGE_AFTER}`
    : null;
  const sources = [termSource, PHONE_SHAPE].filter((s): s is string => s !== null);
  const pattern = sources.join('|');
  const placeholders = new Map<string, string>();

  /** "Tarakbhai" and "Tarak" are the same person to the reader: one placeholder for both. */
  function keyOf(match: string): string {
    const key = match.toLowerCase();
    if (personKeys.has(key) || !trailing) return key;
    const bare = key.replace(trailing, '');
    return personKeys.has(bare) ? bare : key;
  }

  function placeholder(match: string): string {
    const key = keyOf(match);
    if (key === plant) return '[PLANT]';
    if (phones.has(match) || PHONE_ONLY.test(match)) return '[PHONE]';
    let found = placeholders.get(key);
    if (!found) {
      found = `[P${placeholders.size + 1}]`;
      placeholders.set(key, found);
    }
    return found;
  }

  function redact(value: AiJson): AiJson {
    if (typeof value === 'string')
      return value.replace(new RegExp(pattern, flags('g')), placeholder);
    if (Array.isArray(value)) return value.map(redact);
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v)]));
    }
    return value;
  }

  return {
    redact,
    leaks: (text) => (pattern === '' ? false : new RegExp(pattern, flags('')).test(text)),
  };
}
