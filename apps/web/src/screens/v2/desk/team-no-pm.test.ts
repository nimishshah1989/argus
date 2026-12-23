import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { teamModel } from './team-adapter.js';
import { teamFixture } from './team-fixture.js';

const t = ((key: string) => key) as unknown as TFunction;

/** Nimish, 23 Dec: PM jobs show on the Desk's PM tab only, so the Team tab's job lists leave them out. */
describe('the Team tab and PM jobs', () => {
  const asPm = <T extends object>(ticket: T): T => ({ ...ticket, raisedChannel: 'pm' });
  const before = teamModel(teamFixture, t);
  const after = teamModel(
    {
      ...teamFixture,
      state: { ...teamFixture.state, open: teamFixture.state.open.map(asPm) },
      cancelled: { ...teamFixture.cancelled, items: teamFixture.cancelled.items.map(asPm) },
      closed: { ...teamFixture.closed, items: teamFixture.closed.items.map(asPm) },
    },
    t,
  );

  it('leaves PM jobs out of every job list', () => {
    expect(before.notStarted.length + before.waiting.length).toBeGreaterThan(0);
    expect(before.closed.rows.length).toBeGreaterThan(0);
    expect(after.notStarted).toEqual([]);
    expect(after.waiting).toEqual([]);
    expect(after.paused).toEqual([]);
    expect(after.cancelled.rows).toEqual([]);
    expect(after.closed.rows).toEqual([]);
  });

  it('still shows who is working on a PM', () => {
    expect(before.working.length).toBeGreaterThan(0);
    expect(after.working).toEqual(before.working);
  });
});
