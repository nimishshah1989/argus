import { describe, expect, it } from 'vitest';
import { workOut, type ProgressFacts } from './progress.js';

const facts = (over: Partial<ProgressFacts> = {}): ProgressFacts => ({
  targets: { machines: 120, people: 80, notKept: [] },
  counts: { segments: 2, machines: 55, shifts: 3, people: 20 },
  pm: { machines: 55, covered: 30, typesWithout: ['HMC', 'DG'] },
  toFix: new Map(),
  loaded: new Map(),
  ...over,
});

describe('setup progress (ADR 0361)', () => {
  it('counts machines and people against the totals the company gave', () => {
    const out = workOut(facts());
    const machines = out.lists.find((l) => l.step === 'machines')!;
    expect(machines).toMatchObject({
      done: 55,
      total: 120,
      percent: 45,
      missing: '65 machines still to add',
    });
    expect(out.lists.find((l) => l.step === 'pm-plans')!.missing).toBe(
      'No PM plan yet for HMC, DG',
    );
  });

  it('never claims a percentage it cannot know: no total means 0 in the overall figure', () => {
    const out = workOut(facts({ targets: null }));
    expect(out.lists.find((l) => l.step === 'machines')).toMatchObject({
      percent: null,
      state: 'no-total',
    });
    expect(out.percent).toBeLessThan(workOut(facts()).percent);
  });

  it('good-to-have lists never hold go-live back, and a list the company does not keep is closed', () => {
    const full = facts({
      counts: { segments: 1, machines: 120, shifts: 3, people: 80 },
      pm: { machines: 120, covered: 120, typesWithout: [] },
      targets: { machines: 120, people: 80, notKept: ['services'] },
    });
    const out = workOut(full);
    expect(out.percent).toBe(100);
    expect(out.ready).toBe(true);
    expect(out.lists.find((l) => l.step === 'services')!.state).toBe('not-kept');
    expect(out.lists.find((l) => l.step === 'glossary')!.state).toBe('empty');
    // A row still to fix in the file holds go-live back even at 100%.
    expect(workOut({ ...full, toFix: new Map([['machines', 2]]) }).ready).toBe(false);
  });
});
