import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APPROVAL_STEPS,
  approvalStepsSettingSchema,
  type ApprovalStep,
  type Signoff,
} from '@uptimo/shared/approval-steps';
import {
  approvalStatus,
  maySign,
  nextStep,
  sign,
  stepsFor,
  whyNotSign,
  type SignerCheck,
} from '../src/approvals/index.js';

const steps: ApprovalStep[] = [
  { key: 'check', label: 'Checked by', roles: ['supervisor', 'head'] },
  { key: 'approve', label: 'Approved by', roles: ['head', 'plant_head'], over: 3 },
];

const at = '2027-01-01T08:00:00.000Z';
const ok = (step: string, by: string): Signoff => ({
  step,
  decision: 'approved',
  by_login: by,
  at,
  note: null,
});

const check = (over: Partial<SignerCheck>): SignerCheck => ({
  steps,
  signoffs: [],
  size: 5,
  role: 'supervisor',
  loginId: 'sup',
  isOwner: false,
  shared: false,
  ...over,
});

describe('approval steps (ADR 0430)', () => {
  it('a step with a size limit applies only above it', () => {
    expect(stepsFor(steps, 3).map((s) => s.key)).toEqual(['check']);
    expect(stepsFor(steps, 3.5).map((s) => s.key)).toEqual(['check', 'approve']);
  });

  it('steps are signed in order and the request is approved after the last', () => {
    expect(nextStep(steps, [], 5)?.key).toBe('check');
    expect(nextStep(steps, [ok('check', 'sup')], 5)?.key).toBe('approve');
    expect(approvalStatus(steps, [ok('check', 'sup')], 5)).toBe('waiting');
    expect(approvalStatus(steps, [ok('check', 'sup'), ok('approve', 'hd')], 5)).toBe('approved');
    expect(approvalStatus(steps, [ok('check', 'sup')], 2)).toBe('approved');
  });

  it('a refusal at any step ends the request', () => {
    const refused: Signoff = { ...ok('check', 'sup'), decision: 'refused' };
    expect(approvalStatus(steps, [refused], 5)).toBe('refused');
    expect(nextStep(steps, [refused], 5)).toBeNull();
    expect(whyNotSign(check({ signoffs: [refused], role: 'head', loginId: 'hd' }))).toBe(
      'not_waiting',
    );
  });

  it('nobody signs their own request, a shared phone signs nothing, the role must be on the step', () => {
    expect(whyNotSign(check({ isOwner: true }))).toBe('own_request');
    expect(whyNotSign(check({ shared: true }))).toBe('shared_login');
    expect(whyNotSign(check({ role: 'technician' }))).toBe('wrong_role');
    expect(whyNotSign(check({ role: 'plant_head' }))).toBe('wrong_role');
    expect(maySign(check({}))).toBe(true);
  });

  it('one person signs at most one step, so two steps mean two people', () => {
    const c = check({ signoffs: [ok('check', 'hd')], role: 'head', loginId: 'hd' });
    expect(whyNotSign(c)).toBe('signed_already');
    expect(maySign({ ...c, loginId: 'hd2' })).toBe(true);
  });

  it('sign appends the decision on the next step and refuses a signer who may not', () => {
    const trail = sign(check({}), { decision: 'approved', at, note: '  ' });
    expect(trail).toEqual([
      { step: 'check', decision: 'approved', by_login: 'sup', at, note: null },
    ]);
    expect(() => sign(check({ isOwner: true }), { decision: 'approved', at })).toThrow(
      'own_request',
    );
  });

  it('the setting takes up to five steps with their own keys; the default is one head step', () => {
    expect(approvalStepsSettingSchema.safeParse({ leave: steps }).success).toBe(true);
    expect(approvalStepsSettingSchema.safeParse({ leave: [steps[0], steps[0]] }).success).toBe(
      false,
    );
    expect(approvalStepsSettingSchema.safeParse({ leave: [] }).success).toBe(false);
    expect(
      approvalStepsSettingSchema.safeParse({ leave: [{ ...steps[0], roles: ['operator'] }] })
        .success,
    ).toBe(false);
    expect(DEFAULT_APPROVAL_STEPS.map((s) => s.roles)).toEqual([['head', 'plant_head', 'admin']]);
  });
});
