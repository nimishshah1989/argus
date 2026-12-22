import { describe, expect, it } from 'vitest';
import { historyLineText, historyLines, shareDay, withTaskAnswers } from '../src/index.js';

/** Re-test of Bhaven's notes D9-D11: production's answer on a task in the shared history, and plain dates. */
const OPTIONS = { names: { a: 'Person A', op: 'Operator C' }, timeZone: 'Asia/Kolkata' };

describe('task answers and dates in the history lines', () => {
  it('adds production’s OK on a done task at its time, after "Task done", with who said it', () => {
    const events = withTaskAnswers(
      [
        {
          type: 'task',
          at: '2026-12-22T10:00:00Z',
          task: { ref: 'BD-1-T1', expectedOn: '2026-12-24' },
        },
        {
          type: 'task',
          at: '2026-12-22T12:00:00Z',
          task: { ref: 'BD-1-T1', stage: 'done', expectedOn: '2026-12-24' },
        },
        { type: 'update', at: '2026-12-22T14:00:00Z', text: 'Later note' },
      ],
      [
        {
          ref: 'BD-1-T1',
          production: { state: 'confirmed', byPersonId: 'op', at: '2026-12-22T13:00:00Z' },
        },
      ],
    );
    expect(historyLines(events, OPTIONS).map(historyLineText)).toEqual([
      '22 Dec, 15:30 Task created: BD-1-T1 · expected 24 Dec',
      '22 Dec, 17:30 Task done: BD-1-T1',
      '22 Dec, 18:30 Production OK on the task - Operator C: BD-1-T1',
      '22 Dec, 19:30 Update: Later note',
    ]);
  });

  it('writes a refusal its own way, and leaves waiting or unasked tasks out', () => {
    const events = withTaskAnswers(
      [],
      [
        {
          ref: 'T1',
          production: { state: 'disputed', byPersonId: 'op', at: '2026-12-22T13:00:00Z' },
        },
        { ref: 'T2', production: { state: 'waiting', byPersonId: null, at: null } },
        { ref: 'T3', production: null },
      ],
    );
    expect(historyLines(events, OPTIONS).map((line) => line.label)).toEqual([
      'Production said the task is not done',
    ]);
  });

  it('reads a day as "24 Dec", with the year only when it differs from the line’s', () => {
    expect(shareDay('2026-12-24', '2026-12-22T10:00:00Z')).toBe('24 Dec');
    expect(shareDay('2027-01-20', '2026-12-22T10:00:00Z')).toBe('20 Jan 2027');
    expect(shareDay('not a day', '2026-12-22T10:00:00Z')).toBe('not a day');
  });
});
