// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Config, Ticket } from '../../../api.js';
import { realT } from '../printed-page/test-support.js';
import { liveBoard } from '../../board/data.js';
import { attendingOf, summaryOf, waitsOutside } from './attend.js';
import { boardModel } from './adapter.js';
import { fixtureConfig, fixtureState } from './fixture.js';

/** Bhaven's review row 88 (22 Dec): the Live board's summary strip and who is on each machine. */
describe('Live board summary and crew', () => {
  it('splits the stops into four states that add up to the stopped machines', () => {
    const board = liveBoard(fixtureConfig, fixtureState.open, fixtureState.now);
    const strip = summaryOf(board, fixtureConfig, realT);
    expect(strip.map((s) => s.key)).toEqual(['notStarted', 'progress', 'paused', 'waiting']);
    expect(strip.reduce((n, s) => n + s.count, 0)).toBe(board.stopped);
    expect(strip[0]!.count).toBe(board.columns.notStarted.length);
    expect(strip[1]!.count).toBe(board.columns.repairing.length);
  });

  it('calls a pause Waiting only when its reason waits on a vendor or stops the clock', () => {
    const reason = (code: string, isVendor: boolean, pausesSla: boolean) => ({
      ...fixtureConfig.lists.wait_reason![0]!,
      code,
      isVendor,
      pausesSla,
    });
    const config = {
      ...fixtureConfig,
      lists: {
        ...fixtureConfig.lists,
        wait_reason: [
          reason('spare', true, false),
          reason('po', false, true),
          reason('tea', false, false),
        ],
      },
    } as Config;
    const on = (waitReason: string | null) => ({ waitReason }) as Ticket;
    expect(waitsOutside(on('spare'), config)).toBe(true);
    expect(waitsOutside(on('po'), config)).toBe(true);
    expect(waitsOutside(on('tea'), config)).toBe(false);
    expect(waitsOutside(on(null), config)).toBe(false);
  });

  it('names the lead first, then the crew once each, and leaves a ticket nobody is on', () => {
    const config = {
      ...fixtureConfig,
      people: [
        { id: 'p1', name: 'Asha Rao' },
        { id: 'p2', name: 'Vikram Shah' },
      ],
    } as Config;
    const open = [
      { id: 't1', leadPersonId: 'p1' },
      { id: 't2', leadPersonId: null },
    ] as Ticket[];
    const crew = [
      { ticketId: 't1', personId: 'p2', role: 'support', joinedAt: '2026-12-22T04:00:00Z' },
      { ticketId: 't1', personId: 'p1', role: 'primary', joinedAt: '2026-12-22T03:00:00Z' },
    ] as never;
    const map = attendingOf(open, crew, config);
    expect(map.get('t1')).toMatch(/^Asha.*, Vikram/);
    expect(map.has('t2')).toBe(false);
  });

  it('keeps the TV without the strip', () => {
    const tv = boardModel(
      { state: fixtureState, config: fixtureConfig, today: undefined, tv: true },
      realT,
    );
    expect(tv.summary).toBeNull();
  });
});
