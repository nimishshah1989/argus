import { describe, expect, it } from 'vitest';
import { realT } from '../printed-page/test-support.js';
import { teamModel } from './team-adapter.js';
import { teamFixture } from './team-fixture.js';
import { teamBoardOf } from './team-model.js';

describe('the Team tab as job cards (Nimish, 23 Dec)', () => {
  const model = teamModel(teamFixture, realT);
  const board = teamBoardOf(model);

  it('shows each job once: working, paused or not started', () => {
    const refs = [...board.working, ...board.paused, ...board.notStarted].map((c) => c.ref);
    expect(new Set(refs).size).toBe(refs.length);
    expect(board.paused.map((c) => c.ref)).toEqual(model.waiting.map((r) => r.ref));
    expect(board.notStarted.map((c) => c.ref)).toEqual(model.notStarted.map((r) => r.ref));
  });

  it('gives a job its time once and names its people without minutes', () => {
    const shared = board.working.find((c) => c.ref === 'TKT-0414')!;
    expect(shared.time).toBe('2 h 0 min');
    expect(shared.people).toEqual([
      { name: 'Tech B', role: 'Lead' },
      { name: 'Tech A', role: 'Support' },
    ]);
  });

  it('a paused job carries its reason and the time it has waited', () => {
    for (const card of board.paused) {
      expect(card.detail).toMatch(/^Paused · /);
      expect(card.time).toBe(model.waiting.find((r) => r.id === card.id)!.time);
    }
  });

  it('keeps PM jobs on Team, marked PM (Nimish, 23 Dec: "dont remove PM from team")', () => {
    const asPm = <T extends object>(ticket: T): T => ({ ...ticket, raisedChannel: 'pm' });
    const pm = teamBoardOf(
      teamModel(
        { ...teamFixture, state: { ...teamFixture.state, open: teamFixture.state.open.map(asPm) } },
        realT,
      ),
    );
    const all = [...pm.working, ...pm.paused, ...pm.notStarted];
    expect(all.map((c) => c.id).sort()).toEqual(
      [...board.working, ...board.paused, ...board.notStarted].map((c) => c.id).sort(),
    );
    expect(all.every((c) => c.pm)).toBe(true);
    expect([...board.working, ...board.paused, ...board.notStarted].some((c) => c.pm)).toBe(false);
  });
});
