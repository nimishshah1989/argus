import { describe, expect, it } from 'vitest';
import { workOut, type ProgressFacts } from './progress.js';

const facts = (over: Partial<ProgressFacts> = {}): ProgressFacts => ({
  targets: { machines: 120, people: 80, notKept: [] },
  counts: { segments: 2, machines: 55, shifts: 3, people: 20 },
  pm: { machines: 55, covered: 30, typesWithout: ['HMC', 'DG'] },
  toFix: new Map(),
  loaded: new Map(),
  tickets: 0,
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
      '90 machines still need a PM plan (HMC, DG)',
    );
  });

  it('counts rows, not lists: an empty company that loads 1 of 40 machines is barely started', () => {
    const out = workOut(
      facts({
        targets: { machines: 40, people: 25, notKept: [] },
        counts: { segments: 1, machines: 1, shifts: 0, people: 1 },
        pm: { machines: 1, covered: 0, typesWithout: ['VMC'] },
      }),
    );
    // 2 answers + 1 segment + 1 machine + 1 person of 2 + 1 + 1 + 40 + 25 + 40 rows.
    expect(out.percent).toBe(4);
    // PM plans count over the 40 machines the company said it has, not the 1 held so far.
    expect(out.lists.find((l) => l.step === 'pm-plans')).toMatchObject({ done: 0, total: 40 });
    // A demo-size plant: 37 of 40 machines, 19 of 25 people, PM over 36 of 40.
    const most = workOut(
      facts({
        targets: { machines: 40, people: 25, notKept: [] },
        counts: { segments: 7, machines: 37, shifts: 2, people: 19 },
        pm: { machines: 37, covered: 36, typesWithout: [] },
      }),
    );
    expect(most.percent).toBe(88);
  });

  it('never claims a percentage it cannot know: no total means no overall figure, not 0', () => {
    const out = workOut(facts({ targets: null }));
    expect(out.lists.find((l) => l.step === 'machines')).toMatchObject({
      percent: null,
      state: 'no-total',
    });
    expect(out.percent).toBeNull();
    expect(out.inUse).toBe(false);
  });

  it('a company in use is live: no figure, no ask for totals, only real gaps (rule 7)', () => {
    // Cosmos on 29 Dec: 199 machines, 73 people, 6 segments, 2 shifts, PM over 132 machines, thousands of tickets.
    const out = workOut(
      facts({
        targets: null,
        counts: { segments: 6, machines: 199, shifts: 2, people: 73 },
        pm: { machines: 199, covered: 132, typesWithout: ['DG'] },
        tickets: 6451,
      }),
    );
    expect(out).toMatchObject({ inUse: true, percent: null, ready: true });
    const of = (step: string) => out.lists.find((l) => l.step === step)!;
    expect(of('machines')).toMatchObject({ done: 199, percent: null, missing: '' });
    expect(of('people')).toMatchObject({ done: 73, percent: null, missing: '' });
    expect(of('pm-plans').missing).toBe('67 machines still need a PM plan (DG)');
    // A few test tickets during setup do not make a company live.
    expect(workOut(facts({ targets: null, tickets: 3 })).inUse).toBe(false);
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
