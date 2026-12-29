import { describe, expect, it } from 'vitest';
import { pmPlanTitle } from './pm-plan-title.js';

describe('pmPlanTitle (ADR 0362)', () => {
  it('names the company its own PM form number', () => {
    expect(pmPlanTitle('CE-MTN-F-02')).toBe('Preventive maintenance (CE-MTN-F-02)');
    expect(pmPlanTitle('  QA-7 ')).toBe('Preventive maintenance (QA-7)');
  });
  it('is plain without a number', () => {
    for (const none of [undefined, null, '', '   '])
      expect(pmPlanTitle(none)).toBe('Preventive maintenance');
  });
});
