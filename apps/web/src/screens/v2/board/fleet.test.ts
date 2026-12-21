// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { realT } from '../printed-page/test-support.js';
import { fixtureConfig, fixtureState } from './fixture.js';
import { boardModel } from './adapter.js';
import { fleetOf, machineKey, shownFleet, statusOf } from './fleet.js';

/** Bhaven's review row 80: Live shows every machine, as the old phone app did. */
describe('every machine on Live', () => {
  const fleet = fleetOf(fixtureConfig, fixtureState.open, realT);
  const tiles = fleet.segments.flatMap((s) => s.types.flatMap((x) => x.tiles));

  it('draws a tile for every machine on the board, and agrees with the columns’ counts', () => {
    const model = boardModel(
      { state: fixtureState, config: fixtureConfig, today: undefined, tv: false },
      realT,
    );
    expect(tiles).toHaveLength(model.pulse.machines);
    expect(fleet.counts.all).toBe(model.pulse.machines);
    const down = tiles.filter((x) => ['stopped', 'progress', 'waiting'].includes(x.status));
    expect(down).toHaveLength(model.pulse.stopped);
    expect(
      tiles
        .filter((x) => x.status === 'running')
        .every((x) => x.ticketId === null && x.word === ''),
    ).toBe(true);
    expect(down.every((x) => x.ticketId !== null && x.word !== '')).toBe(true);
  });

  it('keeps the TV as it is', () => {
    const tv = boardModel(
      { state: fixtureState, config: fixtureConfig, today: undefined, tv: true },
      realT,
    );
    expect(tv.fleet).toBeNull();
  });

  it('filters by state and finds a machine however its code is typed', () => {
    const stopped = shownFleet(fleet, 'stopped', '').flatMap((s) =>
      s.types.flatMap((x) => x.tiles),
    );
    expect(stopped.every((x) => x.status === 'stopped' || x.status === 'waiting')).toBe(true);
    const first = tiles[0];
    expect(first).toBeDefined();
    const typed = (first?.code ?? '').toLowerCase().replace(/-/g, ' ');
    const found = shownFleet(fleet, 'all', typed).flatMap((s) => s.types.flatMap((x) => x.tiles));
    expect(found.map((x) => x.id)).toContain(first?.id);
    expect(machineKey('VC 17')).toBe(machineKey('vc-17'));
  });

  it('reads a running machine from a ticket that no longer stops it', () => {
    expect(statusOf(undefined)).toBe('running');
  });
});
