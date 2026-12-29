import { describe, expect, it } from 'vitest';
import { realT } from '../printed-page/test-support.js';
import { boardModel } from './adapter.js';
import { fixtureConfig, fixtureState, fixtureToday } from './fixture.js';

/**
 * 29 Dec: Live showed "Stopped 7" under the tiles and a "Stopped 5" filter beside the machines. Both were right: the
 * line counts every machine not running (repairs too), the filter leaves out machines being repaired. The line now
 * says "Not running", and with Running it adds up to every machine.
 */
describe('the Live board line under the tiles', () => {
  const pulse = boardModel(
    { state: fixtureState, config: fixtureConfig, today: fixtureToday, tv: false },
    realT,
  ).pulse;

  it('names what it counts: not running, so it never reads as the Stopped filter', () => {
    expect(pulse.stoppedLabel).toBe('Not running');
  });

  it('adds up with Running to every machine', () => {
    expect(pulse.running + pulse.stopped).toBe(pulse.machines);
  });
});
