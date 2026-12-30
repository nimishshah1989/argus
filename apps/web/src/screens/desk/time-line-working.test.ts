import { describe, expect, it } from 'vitest';
import type { Ticket } from '../../api.js';
import { timeLine } from './openLists.js';

const now = '2026-11-13T09:00:00Z';
const stopped = (status: Ticket['status']): Ticket =>
  ({
    id: 't1',
    ref: 'BD-1',
    kind: 'stopped',
    status,
    handedOver: false,
    reportedAt: '2026-11-13T08:00:00Z',
    machineStoppedAt: '2026-11-13T08:00:00Z',
    machineRunningAt: null,
    figures: { downAccMin: 0 },
  }) as unknown as Ticket;

/** 29 Dec: a stopped machine being repaired read "Waiting" beside a Team tab that showed someone on it. */
describe('the time line of a stopped machine', () => {
  it('says Waiting only while nobody has started', () => {
    expect(timeLine(stopped('open'), now).key).toBe('deskLists.time.waiting');
  });

  it('says Down once someone is working on it', () => {
    expect(timeLine(stopped('working'), now)).toMatchObject({
      key: 'deskLists.time.down',
      minutes: 60,
    });
  });
});
