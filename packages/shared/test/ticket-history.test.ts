import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en.js';
import { shareText, type ShareTicket } from '../src/share.js';
import {
  HISTORY_LABEL_KEYS,
  HISTORY_LABELS_EN,
  cutHistory,
  historyLineText,
  historyLines,
  type HistoryEvent,
} from '../src/ticket-history.js';

const NAMES = { a: 'Person A', b: 'Person B', op: 'Operator C' };
const OPTIONS = { names: NAMES, reasonLabels: { SPARES: 'Waiting for spares' }, timeZone: 'UTC' };

const EVENTS: HistoryEvent[] = [
  { type: 'down', at: '2026-12-22T14:38:00Z', text: 'Spindle noise', actingPersonId: 'op' },
  { type: 'start', at: '2026-12-22T14:44:00Z', actingPersonId: 'a' },
  {
    type: 'update',
    at: '2026-12-22T14:50:00Z',
    text: 'Bearing worn',
    spare: '6205 bearing',
    expectedOn: '2026-12-24',
    actingPersonId: 'a',
  },
  {
    type: 'pause',
    at: '2026-12-22T14:55:00Z',
    text: 'Bearing on order',
    reason: 'SPARES',
    actingPersonId: 'a',
  },
  { type: 'resume', at: '2026-12-22T15:35:00Z', text: 'Bearing came', actingPersonId: 'a' },
  { type: 'join', at: '2026-12-22T15:36:00Z', actingPersonId: 'b' },
  {
    type: 'transfer',
    at: '2026-12-22T15:50:00Z',
    text: 'Please finish the alignment',
    actingPersonId: 'a',
    toPersonId: 'b',
  },
  {
    type: 'task',
    at: '2026-12-22T16:10:00Z',
    text: 'Order a spare bearing',
    actingPersonId: 'b',
    task: { ref: 'BD-0550-T1', stage: 'left', expectedOn: '2027-01-20' },
  },
  { type: 'close', at: '2026-12-22T16:11:00Z', actingPersonId: 'b' },
];

const text = () => historyLines(EVENTS, OPTIONS).map(historyLineText);

describe('ticket history lines (D1, D2)', () => {
  it('writes every step with its time, person and detail, in the other app’s shape', () => {
    expect(text()).toEqual([
      '22 Dec, 14:38 Reported - Operator C',
      '22 Dec, 14:44 Started - Person A',
      '22 Dec, 14:50 Update - Person A: Bearing worn · spare: 6205 bearing · expected 2026-12-24',
      '22 Dec, 14:55 Paused - Person A: Waiting for spares: Bearing on order',
      '22 Dec, 15:35 Resumed - Person A: after 40 min waiting · Bearing came',
      '22 Dec, 15:36 Joined - Person B',
      '22 Dec, 15:50 Transferred - Person A: to Person B: Please finish the alignment',
      '22 Dec, 16:10 Task created - Person B: BD-0550-T1 · Order a spare bearing · expected 2027-01-20',
      '22 Dec, 16:11 Closed - Person B',
    ]);
  });

  it('reads a done task as "Task done" and an unknown kind without its system name', () => {
    const lines = historyLines(
      [
        { type: 'task', at: '2026-12-23T10:00:00Z', task: { stage: 'done' } },
        { type: 'something_new', at: '2026-12-23T10:01:00Z' },
      ],
      OPTIONS,
    );
    expect(lines.map((line) => line.label)).toEqual(['Task done', 'Update']);
  });

  it('uses the same words as the ticket page (English catalogue)', () => {
    const catalogue = en as Record<string, string>;
    for (const key of [...Object.values(HISTORY_LABEL_KEYS), 'detail.timeline.taskDone']) {
      expect(HISTORY_LABELS_EN[key], key).toBe(catalogue[key]);
    }
  });

  it('keeps a long history to 25 lines: the first, a count, then the latest 23', () => {
    const lines = Array.from({ length: 40 }, (_, n) => `step ${n + 1}`);
    const cut = cutHistory(lines);
    expect(cut).toHaveLength(25);
    expect(cut.slice(0, 3)).toEqual(['step 1', '… 16 earlier steps …', 'step 18']);
    expect(cut.at(-1)).toBe('step 40');
  });
});

const TICKET: ShareTicket = {
  ref: 'BD-0550',
  kind: 'stopped',
  status: 'closed',
  machineSnapshot: { code: 'VC-01' },
  problem: 'Spindle noise',
  reportedAt: '2026-12-22T14:38:00Z',
};

describe('full WhatsApp message with the story (D1)', () => {
  it('adds the report, who worked, the history and the time it was written', () => {
    const message = shareText(
      TICKET,
      {
        timeZone: 'UTC',
        tenantName: 'Plant',
        story: {
          history: historyLines(EVENTS, OPTIONS),
          people: [
            { name: 'Person A', role: 'Lead', minutes: 62 },
            { name: 'Person B', role: 'Support', minutes: 35 },
          ],
          report: [
            { label: 'What was done', value: 'Replaced the bearing' },
            { label: 'Spare used', value: 'Bearing 6205' },
            { label: 'Root cause', value: null },
          ],
          now: '2026-12-22T16:20:00Z',
        },
      },
      'full',
    );
    const lines = message.split('\n');
    expect(lines).toContain('*Report*');
    expect(lines).toContain('What was done: Replaced the bearing');
    expect(lines).toContain('Spare used: Bearing 6205');
    expect(message).not.toContain('Root cause');
    expect(lines).toContain('Who worked: Person A (Lead) 1 h 2 min, Person B (Support) 35 min');
    expect(lines).toContain('*History*');
    expect(lines).toContain(
      '• 22 Dec, 14:55 Paused - Person A: Waiting for spares: Bearing on order',
    );
    expect(lines.at(-2)).toBe('As of 22 Dec, 16:20');
    expect(lines.at(-1)).toBe('— Plant');
  });

  it('stays under WhatsApp’s length the other app kept to', () => {
    const many: HistoryEvent[] = Array.from({ length: 24 }, (_, n) => ({
      type: 'update',
      at: '2026-12-22T15:00:00Z',
      text: `${n} ${'long note '.repeat(30)}`,
    }));
    const message = shareText(TICKET, { story: { history: historyLines(many, OPTIONS) } }, 'full');
    expect(message.length).toBeLessThanOrEqual(3500);
    expect(message.endsWith('\n…')).toBe(true);
  });
});
