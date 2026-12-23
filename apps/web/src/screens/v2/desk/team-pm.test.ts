import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { teamModel } from './team-adapter.js';
import { teamFixture } from './team-fixture.js';

const t = ((key: string) => key) as unknown as TFunction;

/**
 * Nimish, 23 Dec: "dont remove PM from team". A PM job shows in Team's lists as any other job does, with the same
 * values; its card also carries the PM mark (ADR 0299), so the rows match rather than equal.
 */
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

  it('keeps PM jobs in every job list', () => {
    expect(before.notStarted.length + before.waiting.length).toBeGreaterThan(0);
    expect(before.closed.rows.length).toBeGreaterThan(0);
    expect(after.notStarted).toMatchObject(before.notStarted);
    expect(after.waiting).toMatchObject(before.waiting);
    expect(after.paused).toMatchObject(before.paused);
    expect(after.cancelled.rows).toMatchObject(before.cancelled.rows);
    expect(after.closed.rows).toMatchObject(before.closed.rows);
  });

  it('shows who is working on a PM', () => {
    expect(before.working.length).toBeGreaterThan(0);
    expect(after.working).toMatchObject(before.working);
  });
});
