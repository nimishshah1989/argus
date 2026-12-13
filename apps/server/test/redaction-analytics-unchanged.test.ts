import { DEFAULT_PROFILE } from '@uptimo/shared';
import { run, type EngineData, type EngineResult, type ReportRow } from '@uptimo/domain';
import { describe, expect, it } from 'vitest';
import { ENGINE_DATA } from '../../../packages/domain/test/answer-key/fixture.js';
import type { RedactionTerms } from '../src/modules/identity/index.js';
import { createRedactor, type Redactor } from '../src/modules/identity/redact.js';

/**
 * ADR 0076: the analytics loader runs every free-text field through the same redactor as the AI call
 * (`modules/analytics/load.ts`). Redacting first names and "-bhai" / "-ben" forms must not move one analytics number.
 *
 * The answer-key workbook (2,000+ real breakdown rows, already pseudonymised) gets fake names written into the text
 * the floor writes, in every form people use. The engine then runs twice: over the text as the old redactor left it
 * and as the new one leaves it. Every number, flag and id must match exactly; text may differ only where a name was.
 */

const FIRST = [
  'Tarak',
  'Zubin',
  'Ojas',
  'Navya',
  'Reva',
  'Vihan',
  'Anvi',
  'Yuvan',
  'Ishir',
  'Kiaan',
];
const NAMES = FIRST.map((first) => `${first} Fake${first.toLowerCase()}`);
const TERMS: RedactionTerms = {
  names: NAMES,
  shortNames: [],
  phones: ['+919000000101'],
  usernames: [],
  tenantName: 'Test Plant A',
};
const FORMS = [
  (f: string) => `${f}bhai`,
  (f: string) => `${f} bhai`,
  (f: string) => `${f}ben`,
  (f: string) => f,
  (f: string) => `${f} Fake${f.toLowerCase()}`,
];

/** Every report's free text carries a name, in a rotating form. */
function withNames(data: EngineData): EngineData {
  return {
    ...data,
    reports: data.reports.map((r, i) => {
      const first = FIRST[i % FIRST.length]!;
      const form = FORMS[i % FORMS.length]!;
      return {
        ...r,
        problem: i % 2 === 0 ? `${r.problem} - ${form(first)}` : `${form(first)}: ${r.problem}`,
        correctiveAction:
          r.correctiveAction === null ? null : `${r.correctiveAction} - ${form(first)}`,
        rootCause: `${form(first)} saw it first`,
        observedBy: form(first),
      };
    }),
  };
}

/** What `load.ts` does: every text field through the plant's redactor. */
function cleaned(data: EngineData, redactor: Redactor): EngineData {
  const clean = (v: string): string => redactor.redact(v) as string;
  return {
    ...data,
    reports: data.reports.map((r): ReportRow => {
      const out: ReportRow = { ...r, problem: clean(r.problem) };
      if (typeof r.correctiveAction === 'string') out.correctiveAction = clean(r.correctiveAction);
      if (typeof r.rootCause === 'string') out.rootCause = clean(r.rootCause);
      if (typeof r.observedBy === 'string') out.observedBy = clean(r.observedBy);
      if (typeof r.spareUsed === 'string') out.spareUsed = clean(r.spareUsed);
      if (r.spares) out.spares = r.spares.map(clean);
      return out;
    }),
  };
}

/** A placeholder and the separator the test wrote beside it ("[P1]: …", "… - [P1]"). */
const PLACED = /\s*\[P\d+\]\s*:?\s*|\s+-\s+\[P\d+\]/g;
const strip = (text: string): string => text.replace(PLACED, '').replace(/…$/u, '').trim();

/**
 * Where two results differ. Numbers, flags and ids must be equal. Two texts match when they are equal once the
 * placeholders are taken out, or one is the other cut short (a cell clipped to a width clips at a different word).
 */
function differences(a: unknown, b: unknown, path = '', out: string[] = []): string[] {
  if (typeof a === 'string' && typeof b === 'string') {
    const [x, y] = [strip(a), strip(b)];
    const cut = Math.min(x.length, y.length) - 6;
    const clipped = cut >= 24 && x.slice(0, cut) === y.slice(0, cut);
    if (!(x === y || clipped)) out.push(`${path}: ${b} -> ${a}`);
  } else if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}: length ${b.length} -> ${a.length}`);
    else a.forEach((v, i) => differences(v, b[i], `${path}[${i}]`, out));
  } else if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys)
      differences(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        `${path}.${k}`,
        out,
      );
  } else if (a !== b) out.push(`${path}: ${String(b)} -> ${String(a)}`);
  return out;
}

function numbers(value: unknown, path = '', out: string[] = []): string[] {
  if (typeof value === 'number' || typeof value === 'boolean') out.push(`${path}=${value}`);
  else if (Array.isArray(value)) value.forEach((v, i) => numbers(v, `${path}[${i}]`, out));
  else if (value !== null && typeof value === 'object')
    for (const [k, v] of Object.entries(value)) numbers(v, `${path}.${k}`, out);
  return out;
}

const AS_OF = '2026-11-11';
const OLD = createRedactor({ ...TERMS, firstNames: [], honorifics: [] });
const NEW = createRedactor(TERMS);
const named = withNames(ENGINE_DATA);
const before: EngineResult = run(cleaned(named, OLD), AS_OF, DEFAULT_PROFILE);
const after: EngineResult = run(cleaned(named, NEW), AS_OF, DEFAULT_PROFILE);

describe('redacting first names and -bhai/-ben forms leaves the analytics unchanged', () => {
  it('the old redactor really let names through (so the comparison means something)', () => {
    expect(JSON.stringify(cleaned(named, OLD))).toMatch(/Tarakbhai|Navyaben/);
  });

  it('the new redactor leaves no first name or suffixed form in the engine input', () => {
    for (const r of cleaned(named, NEW).reports) {
      expect(
        NEW.leaks(
          `${r.problem} ${r.correctiveAction ?? ''} ${r.rootCause ?? ''} ${r.observedBy ?? ''}`,
        ),
      ).toBe(false);
    }
  });

  it('every figure computes the same numbers, flags and drill ids as with the old redactor', () => {
    expect(after.figures.length).toBeGreaterThan(40);
    expect(after.figures.map((f) => f.status)).toEqual(before.figures.map((f) => f.status));
    for (const [i, figure] of after.figures.entries()) {
      const was = before.figures[i]!;
      expect(figure.key).toBe(was.key);
      expect(numbers(figure.value), figure.key).toEqual(numbers(was.value));
      expect(figure.drill, figure.key).toEqual(was.drill);
    }
    expect(after.rows).toEqual(before.rows);
  });

  it('only Problem Analysis changes: its suggestions and words table no longer read names', () => {
    const NAME = new RegExp(
      `(?:${FIRST.join('|')})(?:[\\s-]?(?:bhai|ben))?(?:\\s+Fake[a-z]+)?`,
      'g',
    );
    const unnamed = (r: EngineResult): unknown =>
      JSON.parse(
        JSON.stringify(r)
          .replace(NAME, '[P1]')
          .replace(/\[P\d+\]/g, '[P1]'),
      );
    const changed = differences(unnamed(after), unnamed(before));
    const keys = new Set(
      changed.map((d) => after.figures[Number(/^\.figures\[(\d+)\]/.exec(d)?.[1])]?.key),
    );
    // Before ADR 0076 a first name was a word to the problem classifier and the words table ("navya", "bhai" were
    // among the top words); now the names are placeholders and `withoutPlaceholders` drops them.
    expect([...keys]).toEqual(['a10-problems']);
    const words = after.figures.find((f) => f.key === 'a10-problems')!;
    const wordsBefore = before.figures.find((f) => f.key === 'a10-problems')!;
    expect(JSON.stringify(wordsBefore.value)).toMatch(/"(?:navya|ishir|anvi|bhai)"/);
    expect(JSON.stringify(words.value)).not.toMatch(/"(?:p\d+|bhai|ben|tarak|navya|ishir|anvi)"/i);
  });
});
