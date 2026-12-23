import { describe, expect, it } from 'vitest';
import { shareText, type ShareTicket } from '../src/share.js';
import { LEFT_RUNNING_NOTE, workedLine } from '../src/work-clock.js';

// Bug sweep 22 Dec: a clock left running over 12 h is named wherever "Who worked" is read, the WhatsApp text too.
const TICKET: ShareTicket = {
  ref: 'BD-1',
  kind: 'stopped',
  status: 'closed',
  machineSnapshot: { code: 'VC-01' },
  problem: 'Spindle noise',
  reportedAt: '2026-12-22T14:38:00Z',
};

const fullText = (people: { name: string; role?: string; minutes: number; ranOn?: boolean }[]) =>
  shareText(
    TICKET,
    {
      timeZone: 'UTC',
      tenantName: 'Plant',
      story: { history: [], people, now: '2026-12-22T16:20:00Z' },
    },
    'full',
  ).split('\n');

describe('the clock note in the WhatsApp text', () => {
  it('says the clock was left running beside that person only, and keeps the stored minutes', () => {
    expect(
      fullText([
        { name: 'Person A', role: 'Lead', minutes: 1620, ranOn: true },
        { name: 'Person B', role: 'Support', minutes: 35 },
      ]),
    ).toContain(
      `Who worked: Person A (Lead) 1 d 3 h, ${LEFT_RUNNING_NOTE}; Person B (Support) 35 min`,
    );
  });
  it('reads as before when no clock ran on', () => {
    expect(fullText([{ name: 'Person B', role: 'Support', minutes: 35 }])).toContain(
      'Who worked: Person B (Support) 35 min',
    );
  });
  it('words the note as the screens do', () => {
    expect(LEFT_RUNNING_NOTE).toBe('includes a clock left running over 12 h');
    expect(workedLine({ name: 'A', minutes: 5 }, (m) => `${m} min`)).toBe('A 5 min');
  });
});
