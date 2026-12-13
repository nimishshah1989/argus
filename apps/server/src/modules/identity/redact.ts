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
 * ("Rameshbhai", "Ramesh bhai", "Mina-ben", "રમેશભાઈ"), and often as the first name alone.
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
 * The first word of every multi-word name or short name ("Ramesh" of "Ramesh Patel"), skipping a title. A word under
 * three letters is left out: it would match ordinary words ("Om", "Al") more often than a person.
 */
export function firstNamesOf(names: readonly string[]): string[] {
  const out = new Set<string>();
  for (const name of names) {
    const words = name.trim().split(/\s+/u);
    if (words.length < 2) continue;
    const first = words.find((w) => !TITLES.has(w.replace(/\.$/u, '').toLowerCase()));
    if (first && first !== words[words.length - 1] && [...first].length >= MIN_FIRST_NAME)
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
  const others = [
    ...new Set([
      ...terms.usernames.filter((t) => t.length >= 2),
      ...terms.phones,
      terms.tenantName,
    ]),
  ]
    .filter((term) => term && !people.some((p) => p.toLowerCase() === term.toLowerCase()))
    .sort(byLength);
  const flags = (extra: string): string => `${extra}iu`;
  const suffix = honorifics.length
    ? `(?<honorific>[\\s-]?(?:${[...honorifics].sort(byLength).map(escape).join('|')}))?`
    : '';
  const personSource = people.length
    ? `${EDGE_BEFORE}(?<person>${people.map(escape).join('|')})${suffix}${EDGE_AFTER}`
    : null;
  const otherSource = others.length
    ? `${EDGE_BEFORE}(?:${others.map(escape).join('|')})${EDGE_AFTER}`
    : null;
  const sources = [personSource, otherSource, PHONE_SHAPE].filter((s): s is string => s !== null);
  const pattern = sources.join('|');
  const placeholders = new Map<string, string>();

  function placeholder(match: string, ...rest: unknown[]): string {
    const groups = rest[rest.length - 1] as { person?: string } | undefined;
    // "Rameshbhai" and "Ramesh" are the same person to the reader: one placeholder for both.
    const key = (groups?.person ?? match).toLowerCase();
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
