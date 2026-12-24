import { describe, expect, it } from 'vitest';
import {
  accuracyByMonth,
  draftRules,
  outcomeOf,
  phrasesOf,
  readFault,
  replayRule,
  type CodeCheck,
} from './index.js';

// Invented sentences. "Hand wheel" is not in the starting lists; people keep telling the app it is the encoder.
const check = (over: Partial<CodeCheck>): CodeCheck => ({
  kind: 'part',
  suggested: null,
  chosen: 'ENCODER',
  problem: 'Hand wheel not responding',
  action: 'Rewired it',
  person: 'p1',
  month: '2026-12',
  ...over,
});

describe('learning from checks (ADR 0331)', () => {
  it('names how a check went', () => {
    expect(outcomeOf({ suggested: 'PUMP', chosen: 'PUMP' })).toBe('agreed');
    expect(outcomeOf({ suggested: 'PUMP', chosen: 'VALVE' })).toBe('corrected');
    expect(outcomeOf({ suggested: 'PUMP', chosen: null })).toBe('corrected');
    expect(outcomeOf({ suggested: null, chosen: 'PUMP' })).toBe('missed');
    expect(outcomeOf({ suggested: null, chosen: null })).toBe('blank');
  });

  it('keeps meaningful words and two-word phrases, never filler or numbers', () => {
    const words = phrasesOf('The hand wheel is not working on 2 machine');
    expect(words.has('hand wheel')).toBe(true);
    expect(words.has('wheel')).toBe(true);
    expect(words.has('the')).toBe(false);
    expect(words.has('working')).toBe(false);
    expect(words.has('2')).toBe(false);
    const done = phrasesOf('Cleaned TSC filter and replaced seal');
    expect(done.has('tsc')).toBe(true);
    expect([...done].some((w) => w.includes('clean') || w.includes('replac'))).toBe(false);
  });

  it('drafts a rule from 3 corrections by 2 people, tested on the checks', () => {
    const checks = [check({}), check({ person: 'p2' }), check({ person: 'p1' })];
    const drafts = draftRules(checks);
    const wheel = drafts.find((d) => d.word === 'hand wheel' || d.word === 'wheel');
    expect(wheel).toMatchObject({ kind: 'part', code: 'ENCODER', corrections: 3, people: 2 });
    expect(wheel?.replay).toEqual({ fixes: 3, breaks: 0, checked: 3 });
  });

  it('one person, or only two corrections, never makes a draft', () => {
    expect(draftRules([check({}), check({}), check({})])).toEqual([]);
    expect(draftRules([check({}), check({ person: 'p2' })])).toEqual([]);
  });

  it('a split opinion makes no draft; agreeing counts half against', () => {
    const split = [
      check({}),
      check({ person: 'p2' }),
      check({ person: 'p3' }),
      check({ suggested: 'CABLE', chosen: 'CABLE', person: 'p4' }),
      check({ suggested: 'CABLE', chosen: 'CABLE', person: 'p5' }),
    ];
    // ENCODER 3 against CABLE 2 × ½ = 1: 75% < 80%.
    expect(draftRules(split).filter((d) => d.word.includes('wheel'))).toEqual([]);
  });

  it('never drafts a word already decided, or one the lists already read as that code', () => {
    const checks = [check({}), check({ person: 'p2' }), check({ person: 'p3' })];
    const decided = [
      { kind: 'part', word: 'wheel', code: 'ENCODER', decision: 'rejected' as const },
      { kind: 'part', word: 'hand wheel', code: 'ENCODER', decision: 'rejected' as const },
      { kind: 'part', word: 'hand', code: 'ENCODER', decision: 'rejected' as const },
      { kind: 'part', word: 'responding', code: 'ENCODER', decision: 'rejected' as const },
      { kind: 'part', word: 'rewired', code: 'ENCODER', decision: 'rejected' as const },
    ];
    expect(draftRules(checks, decided).filter((d) => d.code === 'ENCODER')).toEqual([]);
    const pump = [1, 2, 3].map((n) =>
      check({ problem: 'Pump noise', chosen: 'PUMP', person: `p${n}` }),
    );
    expect(draftRules(pump).some((d) => d.word === 'pump')).toBe(false);
  });

  it('counts what a rule would break as well as fix', () => {
    const checks = [
      check({}),
      check({ suggested: 'CABLE', chosen: 'CABLE', person: 'p2' }),
      check({ kind: 'fault', chosen: 'NOWORK' }),
    ];
    expect(replayRule({ kind: 'part', word: 'wheel', code: 'ENCODER' }, checks)).toEqual({
      fixes: 1,
      breaks: 1,
      checked: 2,
    });
  });

  it('an approved word reads as its code, sure, before the lists', () => {
    const rules = [{ kind: 'part' as const, word: 'hand wheel', code: 'ENCODER' }];
    expect(readFault('Hand wheel not responding', 'Rewired', {}).item?.code).not.toBe('ENCODER');
    expect(readFault('Hand wheel not responding', 'Rewired', { rules }).item).toEqual({
      code: 'ENCODER',
      word: 'hand wheel',
      from: 'problem',
      sure: true,
    });
    expect(readFault('PM done', '', { rules }).item).toBeNull();
  });

  it('accuracy per field and month from the checks', () => {
    const rows = accuracyByMonth([
      check({ suggested: 'ENCODER' }),
      check({ suggested: 'CABLE' }),
      check({ suggested: null, chosen: null }),
      check({ month: '2026-11', suggested: 'ENCODER' }),
      check({ kind: 'fault', suggested: null, chosen: 'NOWORK' }),
    ]);
    expect(rows).toEqual([
      { month: '2026-11', kind: 'part', agreed: 1, corrected: 0, missed: 0, rightFirstTime: 1 },
      { month: '2026-12', kind: 'part', agreed: 1, corrected: 1, missed: 0, rightFirstTime: 0.5 },
      { month: '2026-12', kind: 'fault', agreed: 0, corrected: 0, missed: 1, rightFirstTime: 0 },
    ]);
  });

  it('once a phrase is approved, its single words are not offered again', () => {
    const checks = [check({}), check({ person: 'p2' }), check({ person: 'p3' })];
    const approved = [
      { kind: 'part', word: 'hand wheel', code: 'ENCODER', decision: 'approved' as const },
    ];
    const words = draftRules(checks, approved).map((d) => d.word);
    expect(words).not.toContain('hand');
    expect(words).not.toContain('wheel');
  });
});
