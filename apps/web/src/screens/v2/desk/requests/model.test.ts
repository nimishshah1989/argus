import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import type { ApprovalStep } from '@uptimo/shared/approval-steps';
import { waitsFor } from './model.js';

const t = ((key: string) => key) as unknown as TFunction;

// Both steps keep the built-in label, as a plant that never renamed them would (re-walk, 1 Jan 2027).
const steps: ApprovalStep[] = [
  { key: 'approve', label: 'Approved by', roles: ['supervisor'] },
  { key: 'step_2', label: 'Approved by', roles: ['head', 'plant_head', 'admin'], over: 2 },
];

const signedBySupervisor = [
  {
    step: 'approve',
    stepLabel: 'Approved by',
    decision: 'approved' as const,
    byName: 'Person 002',
    at: '2027-01-01T10:00:00Z',
    note: null,
  },
];

/** "Waiting for …" names who signs next, found by the first unsigned step, never by a label two steps share. */
describe('who a leave request waits for', () => {
  it('names the supervisor before anyone has signed', () => {
    expect(waitsFor(t, steps, { signoffs: [], days: 3, waitingOn: 'Approved by' })).toBe(
      'requests.who.supervisor',
    );
  });

  it('names the head step once the supervisor has signed a 3-day request', () => {
    expect(
      waitsFor(t, steps, { signoffs: signedBySupervisor, days: 3, waitingOn: 'Approved by' }),
    ).toBe('requests.who.head');
  });

  it('says the steps changed when the step it waited on was taken out', () => {
    expect(
      waitsFor(t, [steps[0]!], { signoffs: signedBySupervisor, days: 3, waitingOn: 'Approved by' }),
    ).toBe('requests.who.changed');
  });

  it('names nobody when the request no longer waits', () => {
    expect(waitsFor(t, steps, { signoffs: signedBySupervisor, days: 1, waitingOn: null })).toBe(
      null,
    );
  });
});
