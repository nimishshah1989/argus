import { describe, expect, it } from 'vitest';
import {
  claimSteps,
  editable,
  routesOf,
  signableStep,
  statusAfter,
  totalsOf,
  tripAmountPaise,
  waitingStep,
  type ApprovalStep,
  type Signoff,
  type TripFigures,
} from '../src/travel/index.js';

const trip = (over: Partial<TripFigures>): TripFigures => ({
  date: '2026-12-01',
  from: 'Plant 1',
  to: 'Plant 2',
  times: 1,
  kmEach: 4,
  km: 4,
  vehicle: 'two_wheeler',
  amountPaise: 1500,
  ...over,
});

const sign = (step: string, decision: Signoff['decision'] = 'approved', by = 'l1'): Signoff => ({
  step,
  decision,
  by_login: by,
  at: '2027-01-01T10:00:00Z',
  note: null,
});

const STEPS: ApprovalStep[] = [
  { key: 'check', label: 'Checked by', roles: ['supervisor'] },
  { key: 'approve', label: 'Approved by', roles: ['head'], over: 5000 },
];

describe('travel claims (ADR 0420)', () => {
  it('prices a line as the paper form does: 238 km at Rs 3.75 is Rs 892.50', () => {
    expect(tripAmountPaise(2, 4, 375)).toBe(3000);
    expect(tripAmountPaise(1, 1, 375)).toBe(375);
    expect(tripAmountPaise(1, 238, 375)).toBe(89250);
    expect(tripAmountPaise(3, 0.1, 375)).toBe(113);
  });

  it('adds up the month without float dust', () => {
    const totals = totalsOf([
      { times: 1, km: 0.1, amountPaise: 38 },
      { times: 2, km: 0.2, amountPaise: 75 },
    ]);
    expect(totals).toEqual({ trips: 2, times: 3, km: 0.3, amountPaise: 113 });
  });

  it('offers the routes used most, with the km of their latest trip', () => {
    const routes = routesOf([
      trip({ to: 'Plant 3', kmEach: 1 }),
      trip({ kmEach: 4.5 }),
      trip({ from: ' plant 1', to: 'PLANT 2 ', kmEach: 4 }),
      trip({ to: 'Vendor', kmEach: 6 }),
    ]);
    expect(routes.map((r) => [r.to, r.uses, r.kmEach])).toEqual([
      ['Plant 2', 2, 4.5],
      ['Plant 3', 1, 1],
      ['Vendor', 1, 6],
    ]);
  });

  it('asks only the steps a claim of its size needs', () => {
    const small = { status: 'waiting' as const, signoffs: [], amountPaise: 89250 };
    expect(claimSteps(STEPS, small).map((s) => s.step.key)).toEqual(['check']);
    const big = { ...small, amountPaise: 600_000 };
    expect(claimSteps(STEPS, big).map((s) => s.step.key)).toEqual(['check', 'approve']);
    expect(statusAfter(STEPS, { ...small, signoffs: [sign('check')] })).toBe('approved');
    expect(statusAfter(STEPS, { ...big, signoffs: [sign('check')] })).toBe('waiting');
    expect(waitingStep(STEPS, { ...big, signoffs: [sign('check')] })?.key).toBe('approve');
  });

  it('a claim whose next step was taken out of Settings can still be signed by a head', () => {
    const big = { status: 'waiting' as const, signoffs: [sign('check')], amountPaise: 600_000 };
    const fewer = STEPS.slice(0, 1); // the company removed "Approved by" while the claim waited
    const step = waitingStep(fewer, big);
    expect(step?.roles).toContain('head');
    const head = { login: 'l9', role: 'head', isOwner: false, shared: false };
    expect(signableStep(fewer, big, head)?.key).toBe(step?.key);
    const after = { ...big, signoffs: [...big.signoffs, sign(step!.key, 'approved', 'l9')] };
    expect(statusAfter(fewer, after)).toBe('approved');
  });

  it('uses one head-level step when the company set none', () => {
    const claim = { status: 'waiting' as const, signoffs: [], amountPaise: 100 };
    expect(claimSteps([], claim).map((s) => s.step.label)).toEqual(['Approved by']);
  });

  it('a refusal at any step ends it and gives the month back to the person', () => {
    const claim = {
      status: 'waiting' as const,
      signoffs: [sign('check', 'refused')],
      amountPaise: 100,
    };
    expect(statusAfter(STEPS, claim)).toBe('refused');
    expect(editable('refused')).toBe(true);
    expect(editable('waiting')).toBe(false);
    expect(editable('approved')).toBe(false);
  });

  it('never lets a person sign their own claim, a shared login, or the same signer twice', () => {
    const claim = { status: 'waiting' as const, signoffs: [], amountPaise: 600_000 };
    const reader = { login: 'l1', role: 'supervisor', isOwner: false, shared: false };
    expect(signableStep(STEPS, claim, reader)?.key).toBe('check');
    expect(signableStep(STEPS, claim, { ...reader, isOwner: true })).toBeNull();
    expect(signableStep(STEPS, claim, { ...reader, shared: true })).toBeNull();
    expect(signableStep(STEPS, claim, { ...reader, role: 'head' })).toBeNull();
    const checked = { ...claim, signoffs: [sign('check', 'approved', 'l2')] };
    expect(signableStep(STEPS, checked, { ...reader, login: 'l2', role: 'head' })).toBeNull();
    expect(signableStep(STEPS, checked, { ...reader, login: 'l3', role: 'head' })?.key).toBe(
      'approve',
    );
    expect(signableStep(STEPS, { ...claim, status: 'draft' }, reader)).toBeNull();
  });
});
