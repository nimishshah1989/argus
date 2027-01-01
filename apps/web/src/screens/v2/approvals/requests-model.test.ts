import { describe, expect, it } from 'vitest';
import {
  codeFor,
  readRequestSettings,
  stepDrafts,
  stepsOf,
  typeDrafts,
  typesOf,
  whoOf,
  withSteps,
} from './requests-model.js';

/** Settings › Approvals for requests (ADR 0430): what the editors read, and what they write back. */
describe('who signs requests, and the leave types', () => {
  it('reads an empty plant as the built-in step and one plain leave type', () => {
    const s = readRequestSettings([]);
    expect(s.steps).toEqual({ leave: null, travel: null });
    expect(stepDrafts(s.steps.leave)).toEqual([
      { key: 'approve', label: 'Approved by', who: 'head', over: '' },
    ]);
    expect(s.leave.types.map((t) => t.code)).toEqual(['leave']);
  });

  it('shows a stored role set as its choice, and an odd set as the lowest role it names', () => {
    expect(whoOf(['supervisor'])).toBe('supervisor');
    expect(whoOf(['head', 'plant_head', 'admin'])).toBe('head');
    expect(whoOf(['plant_head', 'admin'])).toBe('plant_head');
    expect(whoOf(['admin', 'head'])).toBe('head');
  });

  it('writes steps with their size rule, and refuses a nameless step or a word for a number', () => {
    const ok = stepsOf([
      { key: 'check', label: ' Checked by ', who: 'supervisor', over: '' },
      { key: 'approve', label: 'Approved by', who: 'plant_head', over: '2' },
    ]);
    expect(ok).toEqual([
      { key: 'check', label: 'Checked by', roles: ['supervisor'] },
      { key: 'approve', label: 'Approved by', roles: ['plant_head', 'admin'], over: 2 },
    ]);
    expect(stepsOf([{ key: 'a', label: ' ', who: 'head', over: '' }])).toBeNull();
    expect(stepsOf([{ key: 'a', label: 'A', who: 'head', over: 'two' }])).toBeNull();
  });

  it('changes one kind and keeps the other; a reset drops the kind back to the built-in step', () => {
    const travel = [{ key: 'approve', label: 'Approved by', roles: ['admin' as const] }];
    const stored = { travel };
    const leave = [{ key: 'check', label: 'Checked by', roles: ['supervisor' as const] }];
    expect(withSteps(stored, 'leave', leave)).toEqual({ travel, leave });
    expect(withSteps({ travel, leave }, 'leave', null)).toEqual({ travel });
  });

  it('gives a new leave type a code from its name that no other type holds, and keeps old codes', () => {
    expect(codeFor('Sick leave', [])).toBe('sick_leave');
    expect(codeFor('Sick leave', ['sick_leave'])).toBe('sick_leave_2');
    expect(codeFor('  ', [])).toBe('leave');
    const drafts = [
      ...typeDrafts([{ code: 'cl', label: 'Casual', daysPerYear: 8 }]),
      { code: '', label: 'Without pay', days: '' },
    ];
    expect(typesOf(drafts, 4)).toEqual({
      types: [
        { code: 'cl', label: 'Casual', daysPerYear: 8 },
        { code: 'without_pay', label: 'Without pay', daysPerYear: null },
      ],
      yearStartsMonth: 4,
    });
    expect(typesOf([{ code: '', label: '', days: '' }], 1)).toBeNull();
  });
});
